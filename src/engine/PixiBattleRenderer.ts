import {
  Application,
  Assets,
  Container,
  Graphics,
  Rectangle,
  RendererType,
  Sprite,
  Text,
  TextStyle,
  Texture,
} from 'pixi.js';
import { SquadOrderStance, WaypointAction } from '../types/game';
import { RenderContextState, getRadarRect } from './BattleRenderer';
import { BattleUnit } from './BattleTypes';
import { getCampTexture } from './CampArtRenderer';
import { buildBattlefieldTerrainCanvas } from './TerrainArtRenderer';

export type RenderBackendType = 'WebGPU' | 'WebGL2';

const STANCE_LABELS: Record<SquadOrderStance, string> = {
  assault: '全速突擊',
  hold: '鐵壁固守',
  flank: '側翼包抄',
  volley: '齊射壓制',
};

const WAYPOINT_COLORS: Record<WaypointAction, number> = {
  assault: 0xfacc15,
  feint: 0xf97316,
  flank: 0xc084fc,
  hold: 0x38bdf8,
};

const WAYPOINT_SHORT: Record<WaypointAction, string> = {
  assault: '攻',
  feint: '佯',
  flank: '圍',
  hold: '守',
};

const SQUAD_COLORS = [0x38bdf8, 0xfbbf24, 0x34d399];

function hexToNumber(hex: string, fallback = 0xffffff): number {
  if (!hex || !hex.startsWith('#')) return fallback;
  const parsed = Number.parseInt(hex.slice(1), 16);
  return Number.isNaN(parsed) ? fallback : parsed;
}

interface RigParts {
  torso: Texture;
  backLeg: Texture;
  frontLeg: Texture;
}

interface KeyframeFrames {
  idle: Texture;
  run: Texture;
  attack: Texture;
  skill: Texture;
}

interface UnitVisualNode {
  root: Container;
  body: Container;
  afterimage: Sprite;
  afterimage2: Sprite;
  backLeg: Sprite;
  frontLeg: Sprite;
  torso: Sprite;
  fullSprite: Sprite;
  keyframeSprite: Sprite;
  nameText: Text | null;
  lastSheet: string;
  lastSprite: string;
}

export class PixiBattleRenderer {
  private app: Application | null = null;
  private destroyed = false;
  private initialized = false;
  backend: RenderBackendType = 'WebGL2';

  private worldContainer = new Container();
  private terrainSprite = new Sprite();
  private groundGfx = new Graphics();
  private campContainer = new Container();
  private campSprites: Sprite[] = [];
  private unitShadowGfx = new Graphics();
  private unitContainer = new Container();
  private unitEquipAndHpGfx = new Graphics();
  private vfxGfx = new Graphics();
  private atmosphereGfx = new Graphics();
  private hudContainer = new Container();
  private vignetteGfx = new Graphics();
  private radarGfx = new Graphics();
  private radarLabel: Text;
  private cutInContainer = new Container();
  private cutInGfx = new Graphics();
  private cutInPortrait = new Sprite();
  private cutInTitleText: Text;
  private cutInSkillText: Text;
  private outroContainer = new Container();
  private outroGfx = new Graphics();
  private outroTitleText: Text;
  private outroSubText: Text;

  private textureCache = new Map<string, Texture>();
  private loadingUrls = new Set<string>();
  private rigCache = new Map<string, RigParts>();
  private keyframeCache = new Map<string, KeyframeFrames>();
  private terrainKey = '';
  private terrainTexture: Texture | null = null;

  private unitNodes = new Map<string, UnitVisualNode>();
  private floatingTextPool: Text[] = [];
  private cpLabelPool: { pill: Text; desc: Text }[] = [];
  private squadBadgeTexts: Text[] = [];
  private waypointTexts: Text[] = [];
  private deployTitleLeft: Text;
  private deployTitleRight: Text;

  constructor() {
    this.unitContainer.sortableChildren = true;

    this.radarLabel = new Text({
      text: '戰術雷達（點擊跳轉）',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 10,
        fontWeight: 'bold',
        fill: 0xcbd5e1,
      }),
    });

    this.deployTitleLeft = new Text({
      text: '我方佈陣區（拖曳小隊旗幟調位）',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 20,
        fontWeight: 'bold',
        fill: 0x7dd3fc,
      }),
    });
    this.deployTitleRight = new Text({
      text: '敵軍集結陣地',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 20,
        fontWeight: 'bold',
        fill: 0xfda4af,
      }),
    });
    this.deployTitleRight.anchor.set(1, 0);

    this.cutInTitleText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 14,
        fontWeight: 'bold',
        fill: 0xfbbf24,
      }),
    });
    this.cutInSkillText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 26,
        fontWeight: '900',
        fill: 0xffffff,
      }),
    });

    this.outroTitleText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 30,
        fontWeight: '900',
        fill: 0xfef08a,
        dropShadow: { color: 0x000000, distance: 2, alpha: 0.9 },
      }),
    });
    this.outroTitleText.anchor.set(0.5);

    this.outroSubText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 13,
        fontWeight: 'bold',
        fill: 0xf8fafc,
      }),
    });
    this.outroSubText.anchor.set(0.5);

    // Pre-allocate floating text pool (48 entries)
    for (let i = 0; i < 48; i++) {
      const txt = new Text({
        text: '',
        style: new TextStyle({
          fontFamily: 'sans-serif',
          fontSize: 13,
          fontWeight: 'bold',
          fill: 0xffffff,
          stroke: { color: 0x000000, width: 3 },
        }),
      });
      txt.anchor.set(0.5);
      txt.visible = false;
      this.floatingTextPool.push(txt);
    }
  }

  async init(
    hostElement: HTMLElement,
    viewWidth: number,
    viewHeight: number
  ): Promise<RenderBackendType> {
    const baseOpts = {
      width: viewWidth,
      height: viewHeight,
      backgroundColor: 0x070b14,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      powerPreference: 'high-performance' as const,
    };

    let app = new Application();
    try {
      await app.init({ ...baseOpts, preference: 'webgpu' });
    } catch {
      app = new Application();
      await app.init({ ...baseOpts, preference: 'webgl' });
    }

    if (this.destroyed) {
      app.destroy(true, { children: true });
      return 'WebGL2';
    }

    this.app = app;
    this.backend = app.renderer.type === RendererType.WEBGPU ? 'WebGPU' : 'WebGL2';

    const canvas = app.canvas;
    canvas.className = 'battle-canvas';
    canvas.style.width = '';
    canvas.style.height = '';
    hostElement.insertBefore(canvas, hostElement.firstChild);

    // Assemble Scene Graph
    this.worldContainer.addChild(
      this.terrainSprite,
      this.groundGfx,
      this.campContainer,
      this.unitShadowGfx,
      this.unitContainer,
      this.unitEquipAndHpGfx,
      this.vfxGfx,
      this.atmosphereGfx,
      this.deployTitleLeft,
      this.deployTitleRight
    );
    for (const ft of this.floatingTextPool) {
      this.worldContainer.addChild(ft);
    }

    this.cutInContainer.addChild(
      this.cutInGfx,
      this.cutInPortrait,
      this.cutInTitleText,
      this.cutInSkillText
    );
    this.cutInContainer.visible = false;

    this.outroContainer.addChild(this.outroGfx, this.outroTitleText, this.outroSubText);
    this.outroContainer.visible = false;

    this.hudContainer.addChild(
      this.vignetteGfx,
      this.radarGfx,
      this.radarLabel,
      this.cutInContainer,
      this.outroContainer
    );

    app.stage.addChild(this.worldContainer, this.hudContainer);
    this.initialized = true;
    return this.backend;
  }

  private getTexture(url: string): Texture | null {
    if (!url) return null;
    const cached = this.textureCache.get(url);
    if (cached) return cached;

    if (!this.loadingUrls.has(url)) {
      this.loadingUrls.add(url);
      Assets.load<Texture>(url)
        .then((tex) => {
          if (!this.destroyed && tex) {
            this.textureCache.set(url, tex);
          }
        })
        .catch(() => {
          // ignore transient asset load error
        });
    }
    return null;
  }

  private getRigParts(sheetUrl: string): RigParts | null {
    if (!sheetUrl || sheetUrl.endsWith('.svg')) return null;
    const cached = this.rigCache.get(sheetUrl);
    if (cached) return cached;

    const tex = this.getTexture(sheetUrl);
    if (!tex || tex.width < 768 || tex.height < 256) return null;

    const torso = new Texture({
      source: tex.source,
      frame: new Rectangle(0, 0, 256, 256),
    });
    const backLeg = new Texture({
      source: tex.source,
      frame: new Rectangle(256, 0, 256, 256),
    });
    const frontLeg = new Texture({
      source: tex.source,
      frame: new Rectangle(512, 0, 256, 256),
    });
    const parts = { torso, backLeg, frontLeg };
    this.rigCache.set(sheetUrl, parts);
    return parts;
  }

  private getKeyframeFrames(sheetUrl: string): KeyframeFrames | null {
    if (!sheetUrl) return null;
    const cached = this.keyframeCache.get(sheetUrl);
    if (cached) return cached;

    const tex = this.getTexture(sheetUrl);
    if (!tex || tex.width < 1024 || tex.height < 256) return null;

    const frames: KeyframeFrames = {
      idle: new Texture({ source: tex.source, frame: new Rectangle(0, 0, 256, 256) }),
      run: new Texture({ source: tex.source, frame: new Rectangle(256, 0, 256, 256) }),
      attack: new Texture({ source: tex.source, frame: new Rectangle(512, 0, 256, 256) }),
      skill: new Texture({ source: tex.source, frame: new Rectangle(768, 0, 256, 256) }),
    };
    this.keyframeCache.set(sheetUrl, frames);
    return frames;
  }

  private ensureTerrain(state: RenderContextState) {
    const cpKey = state.controlPoints.map((c) => `${Math.round(c.x)},${Math.round(c.y)}`).join(';');
    const key = `${state.quest.id}_${state.worldWidth}_${state.worldHeight}_${state.quest.arenaTheme}_${cpKey}`;
    if (this.terrainKey === key && this.terrainTexture) return;
    this.terrainKey = key;

    let seed = 1337;
    for (let i = 0; i < key.length; i++) {
      seed = (seed * 31 + key.charCodeAt(i)) | 0;
    }

    const canvas = buildBattlefieldTerrainCanvas(
      state.worldWidth,
      state.worldHeight,
      state.quest.arenaTheme,
      state.controlPoints,
      seed
    );

    if (this.terrainTexture) {
      this.terrainTexture.destroy(true);
    }
    this.terrainTexture = Texture.from(canvas);
    this.terrainSprite.texture = this.terrainTexture;
  }

  render(state: RenderContextState) {
    if (!this.initialized || !this.app || this.destroyed) return;

    this.ensureTerrain(state);

    // Camera transform
    this.worldContainer.position.set(
      state.viewWidth * 0.5 + state.shakeX,
      state.viewHeight * 0.5 + state.shakeY
    );
    this.worldContainer.scale.set(state.cameraZoom);
    this.worldContainer.pivot.set(state.camCenterX, state.camCenterY);

    this.renderGroundAndOverlay(state);
    this.renderUnits(state);
    this.renderVfx(state);
    this.renderAtmosphere(state);
    this.renderFloatingTexts(state);
    this.renderHud(state);

    this.app.render();
  }

  private renderGroundAndOverlay(state: RenderContextState) {
    const g = this.groundGfx;
    g.clear();

    const { worldWidth, worldHeight, phase } = state;
    const isPlanning = phase === 'planning';
    const zoneAlpha = isPlanning ? 1 : 0.22;
    const allyZoneW = worldWidth > 2000 ? 700 : 385;
    const enemyZoneW = worldWidth > 2000 ? 740 : 405;
    const enemyZoneX = worldWidth - enemyZoneW - 85;

    // Ally & Enemy deployment zones
    g.rect(85, 105, allyZoneW, worldHeight - 210).fill({ color: 0x38bdf8, alpha: 0.08 * zoneAlpha });
    g.rect(85, 105, allyZoneW, worldHeight - 210).stroke({
      color: 0x38bdf8,
      width: 2.5,
      alpha: 0.65 * zoneAlpha,
    });

    g.rect(enemyZoneX, 105, enemyZoneW, worldHeight - 210).fill({
      color: 0xf43f5e,
      alpha: 0.07 * zoneAlpha,
    });
    g.rect(enemyZoneX, 105, enemyZoneW, worldHeight - 210).stroke({
      color: 0xf43f5e,
      width: 2.5,
      alpha: 0.5 * zoneAlpha,
    });

    this.deployTitleLeft.visible = isPlanning;
    this.deployTitleRight.visible = isPlanning;
    if (isPlanning) {
      this.deployTitleLeft.position.set(105, 114);
      this.deployTitleRight.position.set(worldWidth - 105, 114);
    }

    // Scorch marks
    for (const m of state.scorchMarks) {
      const a = Math.min(0.6, (m.life / m.maxLife) * 0.7);
      g.ellipse(m.x, m.y, m.radius, m.radius * 0.65).fill({ color: 0x1c0d07, alpha: a * 0.85 });
      g.ellipse(m.x, m.y, m.radius * 0.55, m.radius * 0.35).fill({ color: 0x7c2d12, alpha: a * 0.5 });
    }

    // Battle decals (persistent bloodstains, fallen gear, frost runes, hoofprints)
    for (const d of state.battleDecals) {
      const a = Math.min(0.75, (d.life / d.maxLife) * 0.8);
      if (d.kind === 'blood') {
        g.ellipse(d.x, d.y, 13 * d.scale, 6.5 * d.scale).fill({ color: 0x7f1d1d, alpha: a * 0.65 });
      } else if (d.kind === 'hoof') {
        g.ellipse(d.x, d.y, 4.5, 2.5).fill({ color: 0x291509, alpha: a * 0.48 });
      } else if (d.kind === 'frost') {
        g.ellipse(d.x, d.y, 38 * d.scale, 24 * d.scale).fill({ color: 0x67e8f9, alpha: a * 0.16 });
        g.ellipse(d.x, d.y, 38 * d.scale, 24 * d.scale).stroke({ color: 0xe0f2fe, width: 2, alpha: a * 0.55 });
      } else if (d.kind === 'shield') {
        g.roundRect(d.x - 5, d.y - 4, 10, 8, 2).fill({ color: 0x1e3a8a, alpha: a * 0.78 });
        g.roundRect(d.x - 5, d.y - 4, 10, 8, 2).stroke({ color: 0xfbbf24, width: 1.2, alpha: a * 0.7 });
      } else {
        const cos = Math.cos(d.angle);
        const sin = Math.sin(d.angle);
        g.moveTo(d.x - 7 * cos, d.y - 7 * sin)
          .lineTo(d.x + 7 * cos, d.y + 7 * sin)
          .stroke({ color: 0xcbd5e1, width: 2.2, alpha: a * 0.78 });
      }
    }

    // Corpses
    for (const c of state.corpses) {
      const a = Math.max(0, (c.life / c.maxLife) * 0.55);
      g.ellipse(c.x, c.y, 18, 8).fill({ color: 0x0f172a, alpha: a });
      g.ellipse(c.x - c.facing * 4, c.y - 2, 10, 5).fill({
        color: hexToNumber(c.color, 0x64748b),
        alpha: a,
      });
    }

    // Control points (2.5D architectural camp dioramas + animated banners/lights)
    while (this.campSprites.length < state.controlPoints.length) {
      const sp = new Sprite();
      sp.anchor.set(0.5, 0.54);
      this.campContainer.addChild(sp);
      this.campSprites.push(sp);
    }
    while (this.cpLabelPool.length < state.controlPoints.length) {
      const pill = new Text({
        text: '',
        style: new TextStyle({ fontFamily: 'sans-serif', fontSize: 15, fontWeight: 'bold', fill: 0xf8fafc }),
      });
      pill.anchor.set(0.5);
      const desc = new Text({
        text: '',
        style: new TextStyle({ fontFamily: 'sans-serif', fontSize: 11, fontWeight: 'bold', fill: 0xcbd5e1 }),
      });
      desc.anchor.set(0.5);
      this.worldContainer.addChild(pill, desc);
      this.cpLabelPool.push({ pill, desc });
    }
    for (let i = 0; i < this.campSprites.length; i++) {
      this.campSprites[i].visible = i < state.controlPoints.length;
    }
    for (let i = 0; i < this.cpLabelPool.length; i++) {
      const pair = this.cpLabelPool[i];
      if (i >= state.controlPoints.length) {
        pair.pill.visible = false;
        pair.desc.visible = false;
        continue;
      }
      const cp = state.controlPoints[i];
      const ownerColor =
        cp.owner === 'ally' ? 0x38bdf8 : cp.owner === 'enemy' ? 0xf43f5e : 0xeab308;
      const fillAlpha = cp.owner === 'neutral' ? 0.08 : 0.13;

      g.ellipse(cp.x, cp.y, cp.radius, cp.radius * 0.84).fill({ color: ownerColor, alpha: fillAlpha });
      g.ellipse(cp.x, cp.y, cp.radius, cp.radius * 0.84).stroke({
        color: ownerColor,
        width: 2.5,
        alpha: 0.88,
      });

      const pct = Math.abs(cp.captureProgress) / 100;
      if (pct > 0.02) {
        const ringColor = cp.captureProgress > 0 ? 0x38bdf8 : 0xf43f5e;
        const rx = cp.radius - 7;
        const ry = rx * 0.84;
        const startA = -Math.PI / 2;
        const endA = startA + Math.PI * 2 * pct;
        const steps = Math.max(8, Math.ceil(pct * 36));
        g.moveTo(cp.x + Math.cos(startA) * rx, cp.y + Math.sin(startA) * ry);
        for (let s = 1; s <= steps; s++) {
          const a = startA + ((endA - startA) * s) / steps;
          g.lineTo(cp.x + Math.cos(a) * rx, cp.y + Math.sin(a) * ry);
        }
        g.stroke({ color: ringColor, width: 6, alpha: 0.95 });
      }

      // 2.5D architectural diorama sprite
      const campSp = this.campSprites[i];
      campSp.texture = getCampTexture(cp.type, cp.owner);
      campSp.position.set(cp.x, cp.y + 4);
      const campScale = cp.radius > 105 ? 1.18 : 0.96;
      campSp.scale.set(campScale);

      // Animated wind-rippling faction banner & flickering camp glow
      const wave = Math.sin(state.elapsedSec * 4.5 + cp.x * 0.02) * 3.5;
      const flicker = 0.2 + Math.sin(state.elapsedSec * 9 + cp.y * 0.03) * 0.07;
      if (cp.type === 'forge' || cp.type === 'banner') {
        const gx = cp.type === 'forge' ? cp.x - 19 * campScale : cp.x;
        const gy = cp.type === 'forge' ? cp.y - 2 * campScale : cp.y + 10 * campScale;
        g.circle(gx, gy, 24 * campScale).fill({ color: 0xf97316, alpha: flicker });
      } else if (cp.type === 'supply') {
        g.circle(cp.x, cp.y - 14 * campScale, 20 * campScale).fill({ color: 0x4ade80, alpha: flicker * 0.8 });
      }

      const poleX = cp.type === 'watchtower' ? cp.x : cp.x + (cp.type === 'banner' ? 0 : 28 * campScale);
      const poleBaseY = cp.type === 'watchtower' ? cp.y - 52 * campScale : cp.y - 12 * campScale;
      const poleTopY = poleBaseY - 30 * campScale;
      g.moveTo(poleX, poleBaseY).lineTo(poleX, poleTopY).stroke({ color: 0xf8fafc, width: 2.5 });
      g.poly([
        poleX + 1,
        poleTopY,
        poleX + 22 * campScale,
        poleTopY + 5 + wave,
        poleX + 1,
        poleTopY + 13,
      ]).fill(ownerColor);

      pair.pill.visible = true;
      pair.pill.text = cp.name;
      const pillW = Math.max(88, pair.pill.width + 24);
      const pillY = cp.y - cp.radius * 0.84 - 18;
      g.roundRect(cp.x - pillW / 2, pillY - 13, pillW, 26, 8).fill({ color: 0x0f172a, alpha: 0.88 });
      g.roundRect(cp.x - pillW / 2, pillY - 13, pillW, 26, 8).stroke({ color: ownerColor, width: 1.5 });
      pair.pill.position.set(cp.x, pillY);

      pair.desc.visible = true;
      pair.desc.text = cp.effectDesc;
      pair.desc.position.set(cp.x, cp.y + cp.radius * 0.84 + 16);
    }

    // Boss telegraphs
    for (const u of state.units) {
      if (!u.isBoss || u.hp <= 0 || !u.bossSkillPending) continue;
      const progress = 1 - Math.max(0, u.bossTelegraphTimer) / 1.0;
      g.ellipse(u.x, u.y, 150, 120).fill({ color: 0xef4444, alpha: 0.18 });
      g.ellipse(u.x, u.y, 150, 120).stroke({ color: 0xef4444, width: 3 });
      g.ellipse(u.x, u.y, 150 * progress, 120 * progress).fill({ color: 0xef4444, alpha: 0.32 });
    }

    // Shockwaves
    for (const sw of state.shockwaves) {
      const alpha = Math.max(0, sw.life / sw.maxLife) * 0.85;
      g.ellipse(sw.x, sw.y, sw.radius, sw.radius * 0.62).stroke({
        color: hexToNumber(sw.color, 0xffffff),
        width: sw.lineWidth ?? 4,
        alpha,
      });
    }

    // Ground arrows (detailed shaft + fletching + subtle shadow)
    for (const ga of state.groundArrows) {
      const alpha = Math.min(1, ga.life / 2.2) * 0.88;
      const wobble = ga.wobble > 0 ? Math.sin(ga.wobble * 48) * ga.wobble * 0.25 : 0;
      const a = ga.angle + wobble;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const tx = ga.x + (-15 * cos - -19 * sin);
      const ty = ga.y + (-15 * sin + -19 * cos);
      g.moveTo(ga.x + 1, ga.y + 2).lineTo(tx + 3, ty + 3).stroke({ color: 0x000000, width: 2, alpha: alpha * 0.32 });
      g.moveTo(ga.x, ga.y).lineTo(tx, ty).stroke({ color: 0xe2e8f0, width: 2, alpha });
      g.circle(tx, ty, 1.8).fill({ color: hexToNumber(ga.color, 0x4ade80), alpha });
    }

    // Planning overlay
    const plans = Object.values(state.plans);
    let wpTextIdx = 0;
    while (this.squadBadgeTexts.length < plans.length) {
      const t = new Text({
        text: '',
        style: new TextStyle({ fontFamily: 'sans-serif', fontSize: 14, fontWeight: 'bold', fill: 0xffffff }),
      });
      t.anchor.set(0.5);
      this.worldContainer.addChild(t);
      this.squadBadgeTexts.push(t);
    }

    if (isPlanning) {
      for (let idx = 0; idx < plans.length; idx++) {
        const plan = plans[idx];
        const isSelected = plan.squadId === state.selectedSquadId;
        const col = SQUAD_COLORS[plan.squadId % SQUAD_COLORS.length];
        const lineCol = isSelected ? 0xfde047 : col;
        const alpha = isSelected ? 0.95 : 0.45;

        const pts: { x: number; y: number; color: number }[] = [
          { x: plan.spawnX, y: plan.spawnY, color: lineCol },
        ];
        for (const wp of plan.waypoints) {
          pts.push({ x: wp.x, y: wp.y, color: WAYPOINT_COLORS[wp.action] ?? lineCol });
        }
        const targetCp = state.controlPoints.find((c) => c.id === plan.targetPointId);
        if (targetCp) pts.push({ x: targetCp.x, y: targetCp.y, color: lineCol });

        if (pts.length >= 2) {
          for (let i = 1; i < pts.length; i++) {
            g.moveTo(pts[i - 1].x, pts[i - 1].y)
              .lineTo(pts[i].x, pts[i].y)
              .stroke({
                color: isSelected ? pts[i].color : col,
                width: isSelected ? 5 : 3,
                alpha,
              });
          }

          const last = pts[pts.length - 1];
          const prev = pts[pts.length - 2];
          const ang = Math.atan2(last.y - prev.y, last.x - prev.x);
          g.poly([
            last.x,
            last.y,
            last.x - Math.cos(ang - 0.4) * 20,
            last.y - Math.sin(ang - 0.4) * 20,
            last.x - Math.cos(ang + 0.4) * 20,
            last.y - Math.sin(ang + 0.4) * 20,
          ]).fill({ color: isSelected ? last.color : col, alpha });

          for (let i = 0; i < plan.waypoints.length; i++) {
            const wp = plan.waypoints[i];
            const wpCol = WAYPOINT_COLORS[wp.action] ?? lineCol;
            g.circle(wp.x, wp.y, 14).fill({ color: 0x0f172a, alpha: Math.max(0.75, alpha) });
            g.circle(wp.x, wp.y, 14).stroke({ color: wpCol, width: 3, alpha });

            while (this.waypointTexts.length <= wpTextIdx) {
              const wt = new Text({
                text: '',
                style: new TextStyle({ fontFamily: 'sans-serif', fontSize: 11, fontWeight: 'bold', fill: 0xffffff }),
              });
              wt.anchor.set(0.5);
              this.worldContainer.addChild(wt);
              this.waypointTexts.push(wt);
            }
            const wt = this.waypointTexts[wpTextIdx++];
            wt.visible = true;
            wt.text = `${i + 1}${WAYPOINT_SHORT[wp.action]}`;
            wt.style.fill = wpCol;
            wt.position.set(wp.x, wp.y);
          }
        }

        // Squad command badge
        const bx = plan.spawnX;
        const by = plan.spawnY - 58;
        if (isSelected) {
          g.roundRect(bx - 64, by - 22, 128, 38, 12).stroke({ color: 0xfde047, width: 3 });
        }
        g.roundRect(bx - 60, by - 18, 120, 30, 10).fill({ color: 0x0f172a, alpha: 0.92 });
        g.roundRect(bx - 60, by - 18, 120, 30, 10).stroke({ color: col, width: 2 });

        const st = this.squadBadgeTexts[idx];
        st.visible = true;
        st.text = `第${plan.squadId + 1}隊・${STANCE_LABELS[plan.stance]}`;
        st.style.fill = col;
        st.position.set(bx, by - 3);
      }
    } else {
      for (const st of this.squadBadgeTexts) st.visible = false;
    }
    for (let i = wpTextIdx; i < this.waypointTexts.length; i++) {
      this.waypointTexts[i].visible = false;
    }

    // Ground dust particles
    for (const pt of state.particles) {
      if (pt.kind !== 'dust') continue;
      const a = Math.max(0, (pt.life / pt.maxLife) * 0.45);
      const col = pt.color.includes('251') ? 0xfbbf24 : 0xe2e8f0;
      g.circle(pt.x, pt.y - pt.z, pt.size).fill({ color: col, alpha: a });
    }
  }

  private getOrCreateUnitNode(u: BattleUnit): UnitVisualNode {
    let node = this.unitNodes.get(u.uid);
    if (node) return node;

    const root = new Container();
    const body = new Container();

    const afterimage = new Sprite();
    afterimage.anchor.set(0.5, 0.79);
    afterimage.visible = false;

    const afterimage2 = new Sprite();
    afterimage2.anchor.set(0.5, 0.93);
    afterimage2.visible = false;

    const backLeg = new Sprite();
    backLeg.anchor.set(0.5, 0.79);

    const frontLeg = new Sprite();
    frontLeg.anchor.set(0.5, 0.79);

    const torso = new Sprite();
    torso.anchor.set(0.5, 0.79);

    const fullSprite = new Sprite();
    fullSprite.anchor.set(0.5, 0.85);
    fullSprite.visible = false;

    const keyframeSprite = new Sprite();
    keyframeSprite.anchor.set(0.5, 0.93);
    keyframeSprite.visible = false;

    body.addChild(afterimage2, afterimage, backLeg, frontLeg, torso, fullSprite, keyframeSprite);
    root.addChild(body);

    let nameText: Text | null = null;
    if (u.isHero || u.isBoss) {
      nameText = new Text({
        text: u.name,
        style: new TextStyle({
          fontFamily: 'sans-serif',
          fontSize: 11,
          fontWeight: 'bold',
          fill: u.isBoss ? 0xfca5a5 : 0xfef08a,
          stroke: { color: 0x000000, width: 2.5 },
        }),
      });
      nameText.anchor.set(0.5, 1);
      root.addChild(nameText);
    }

    this.unitContainer.addChild(root);
    node = {
      root,
      body,
      afterimage,
      afterimage2,
      backLeg,
      frontLeg,
      torso,
      fullSprite,
      keyframeSprite,
      nameText,
      lastSheet: '',
      lastSprite: '',
    };
    this.unitNodes.set(u.uid, node);
    return node;
  }

  private renderUnits(state: RenderContextState) {
    const sg = this.unitShadowGfx;
    const eg = this.unitEquipAndHpGfx;
    sg.clear();
    eg.clear();

    const activeUids = new Set<string>();
    const largeCount = state.units.length > 200;
    const heroNameScale = state.cameraZoom < 0.65 ? Math.min(1.65, 0.78 / Math.max(0.3, state.cameraZoom)) : 1;

    for (let i = 0; i < state.units.length; i++) {
      const u = state.units[i];
      if (u.hp <= 0 && u.deathTimer <= 0) continue;

      activeUids.add(u.uid);
      const isCavalry = u.soldierType === 'cavalry' || u.heroClass === 'cavalry';
      const drawSize = largeCount
        ? u.isBoss
          ? 98
          : u.isHero
          ? isCavalry
            ? 94
            : 84
          : isCavalry
          ? 46
          : 34
        : u.isBoss
        ? 90
        : u.isHero
        ? isCavalry
          ? 86
          : 76
        : isCavalry
        ? 68
        : 50;

      const isDying = u.hp <= 0 && u.deathTimer > 0;
      const deathProgress = isDying ? 1 - u.deathTimer / 0.5 : 0;
      const isStunned = u.stunTimer > 0 || u.z > 4;
      const isWalking = !isDying && !isStunned && u.animState === 'walk' && u.attackAnim <= 0;
      const isAttacking = !isDying && u.attackAnim > 0;
      const isWindup = isAttacking && u.attackAnim > 0.2;
      const isStrike = isAttacking && u.attackAnim <= 0.2;

      let backLegAngle = 0;
      let frontLegAngle = 0;
      let backLegLift = 0;
      let frontLegLift = 0;
      let bodyAngle = 0;
      let bodyBob = 0;
      let breatheScaleY = 1;
      let lungeX = 0;

      if (isWalking) {
        const s = Math.sin(u.walkPhase);
        const c = Math.cos(u.walkPhase);
        frontLegAngle = -s * 0.52;
        backLegAngle = s * 0.52;
        const liftAmp = drawSize * 0.085;
        frontLegLift = c > 0 ? c * liftAmp : 0;
        backLegLift = c < 0 ? -c * liftAmp : 0;
        bodyAngle = 0.08 + Math.abs(s) * 0.03;
        bodyBob = Math.abs(s) * 2.2;
      } else if (isWindup) {
        frontLegAngle = 0.16;
        backLegAngle = -0.16;
        bodyAngle = -0.18;
        lungeX = -u.facing * 4;
      } else if (isStrike) {
        const strikeT = Math.sin((u.attackAnim / 0.2) * Math.PI);
        frontLegAngle = 0.26;
        backLegAngle = -0.26;
        bodyAngle = 0.25 * strikeT;
        lungeX = u.facing * (u.isHero ? 10 : 7) * strikeT;
      } else if (!isDying) {
        breatheScaleY = 1 + Math.sin(u.animTime * 3.2) * 0.02;
      }

      // Ground shadow
      const shadowScale = Math.max(0.42, 1 - u.z / 240);
      sg.ellipse(
        u.x,
        u.y + 3,
        drawSize * (isCavalry ? 0.36 : 0.26) * shadowScale,
        drawSize * 0.11 * shadowScale
      ).fill({ color: 0x000000, alpha: isDying ? 0.42 * (1 - deathProgress) : 0.42 });

      // Encircled debuff pulsing ring
      if (u.encircled && !isDying && u.z < 12) {
        const pulse = 1 + Math.sin(state.elapsedSec * 9) * 0.14;
        sg.ellipse(u.x, u.y + 2, drawSize * 0.48 * pulse, drawSize * 0.21 * pulse).stroke({
          color: 0xf97316,
          width: 2.2,
          alpha: 0.88,
        });
        sg.ellipse(u.x, u.y + 2, drawSize * 0.34, drawSize * 0.14).stroke({
          color: 0xef4444,
          width: 1.5,
          alpha: 0.72,
        });
      }

      // Hero / Boss double pulsing ground aura ring
      if ((u.isHero || u.isBoss) && !isDying && u.z < 5) {
        const heroColor = u.isBoss ? 0xef4444 : hexToNumber(u.color, 0xfbbf24);
        const auraPulse = 1 + Math.sin(state.elapsedSec * 4.5 + (u.isHero ? 1.2 : 0)) * 0.1;
        sg.ellipse(u.x, u.y + 3, drawSize * 0.42 * auraPulse, drawSize * 0.17 * auraPulse).fill({
          color: heroColor,
          alpha: 0.16,
        });
        sg.ellipse(u.x, u.y + 3, drawSize * 0.44 * auraPulse, drawSize * 0.18 * auraPulse).stroke({
          color: heroColor,
          width: isStrike ? 3.6 : 2.6,
          alpha: 0.92,
        });
        sg.ellipse(u.x, u.y + 3, drawSize * 0.32, drawSize * 0.12).stroke({
          color: 0xffffff,
          width: 1.4,
          alpha: 0.55,
        });
      }

      // Cavalry charge lines
      if (isCavalry && u.chargeSpeed >= 0.45 && !isDying) {
        const lineColor = u.team === 'ally' ? 0xe879f9 : 0xfb7185;
        for (let k = -1; k <= 1; k++) {
          sg.moveTo(u.x - u.facing * 18, u.y - u.z - 22 + k * 9)
            .lineTo(u.x - u.facing * (44 + u.chargeSpeed * 22), u.y - u.z - 22 + k * 9)
            .stroke({ color: lineColor, width: 3, alpha: u.chargeSpeed * 0.55 });
        }
      }

      // Sprite / 3-part Rig node
      const node = this.getOrCreateUnitNode(u);
      node.root.visible = true;
      node.root.position.set(u.x + lungeX, u.y - u.z);
      node.root.zIndex = u.y;
      node.root.alpha = isDying ? Math.max(0, 1 - deathProgress) : 1;

      node.body.scale.set(u.facing, 1);
      if (isDying) {
        node.body.rotation = -u.facing * deathProgress * 1.45;
      } else if (u.z > 3) {
        node.body.rotation = -u.facing * Math.min(0.65, u.z * 0.008);
      } else {
        node.body.rotation = 0;
      }

      const tintColor = u.hitFlash > 0 ? 0xff9f9f : 0xffffff;
      const kfFrames = u.keyframeSheet ? this.getKeyframeFrames(u.keyframeSheet) : null;
      const rigParts =
        !kfFrames && !isCavalry && u.soldierType !== 'sword' ? this.getRigParts(u.sheet) : null;

      if (kfFrames) {
        // 4-Keyframe Action Sprite Sheet rendering (Idle / Run / Attack / Skill)
        node.backLeg.visible = false;
        node.frontLeg.visible = false;
        node.torso.visible = false;
        node.fullSprite.visible = false;
        node.keyframeSprite.visible = true;

        const baseScale = (drawSize * 1.18) / 256;
        let activeTex = kfFrames.idle;
        let sx = baseScale;
        let sy = baseScale;
        let tilt = 0;
        let bounce = 0;

        if (u.skillAnimTimer > 0 && !isDying) {
          activeTex = kfFrames.skill;
          const prog = 1 - u.skillAnimTimer / 0.95;
          bounce = Math.sin(prog * Math.PI) * 14;
          sx = baseScale * 1.1;
          sy = baseScale * 1.06;
          tilt = 0.04;

          node.afterimage.visible = true;
          node.afterimage.texture = activeTex;
          node.afterimage.anchor.set(0.5, 0.93);
          node.afterimage.alpha = 0.38;
          node.afterimage.tint = hexToNumber(u.color, 0xfbbf24);
          node.afterimage.position.set(-14, 6 - bounce * 0.7);
          node.afterimage.scale.set(sx, sy);

          node.afterimage2.visible = true;
          node.afterimage2.texture = activeTex;
          node.afterimage2.alpha = 0.2;
          node.afterimage2.tint = hexToNumber(u.color, 0xfbbf24);
          node.afterimage2.position.set(-24, 6 - bounce * 0.4);
          node.afterimage2.scale.set(sx, sy);
        } else if (isStrike && !isDying) {
          activeTex = kfFrames.attack;
          const strikeT = Math.sin((u.attackAnim / 0.2) * Math.PI);
          sx = baseScale * (1 + 0.09 * strikeT);
          sy = baseScale * (1 - 0.06 * strikeT);
          tilt = 0.1 * strikeT;
          bounce = 2 * strikeT;

          node.afterimage.visible = true;
          node.afterimage.texture = activeTex;
          node.afterimage.anchor.set(0.5, 0.93);
          node.afterimage.alpha = 0.28;
          node.afterimage.tint = hexToNumber(u.color, 0xffffff);
          node.afterimage.position.set(-10, 6);
          node.afterimage.scale.set(baseScale, baseScale);
          node.afterimage2.visible = false;
        } else if (isWindup && !isDying) {
          activeTex = kfFrames.idle;
          sx = baseScale * 0.94;
          sy = baseScale * 1.05;
          tilt = -0.14;
          node.afterimage.visible = false;
          node.afterimage2.visible = false;
        } else if (isWalking) {
          activeTex = kfFrames.run;
          const stride = Math.abs(Math.sin(u.walkPhase * 0.85));
          bounce = stride * 4.5;
          tilt = 0.07;
          sx = baseScale * (1 + stride * 0.03);
          sy = baseScale * (1 - stride * 0.03);
          node.afterimage.visible = false;
          node.afterimage2.visible = false;
        } else {
          activeTex = kfFrames.idle;
          sy = baseScale * breatheScaleY;
          node.afterimage.visible = false;
          node.afterimage2.visible = false;
        }

        node.keyframeSprite.texture = activeTex;
        node.keyframeSprite.position.set(0, 6 - bounce);
        node.keyframeSprite.rotation = tilt;
        node.keyframeSprite.scale.set(sx, sy);
        node.keyframeSprite.tint = tintColor;
      } else if (rigParts) {
        const scale = drawSize / 256;
        node.keyframeSprite.visible = false;
        node.afterimage2.visible = false;
        node.fullSprite.visible = false;
        node.backLeg.visible = true;
        node.frontLeg.visible = true;
        node.torso.visible = true;
        node.afterimage.anchor.set(0.5, 0.79);
        node.afterimage.tint = 0xffffff;

        if (node.lastSheet !== u.sheet) {
          node.backLeg.texture = rigParts.backLeg;
          node.frontLeg.texture = rigParts.frontLeg;
          node.torso.texture = rigParts.torso;
          node.afterimage.texture = rigParts.torso;
          node.lastSheet = u.sheet;
        }

        const hipY = -drawSize + 8 + (203 / 256) * drawSize;
        node.backLeg.position.set(-drawSize * 0.04, hipY - bodyBob - backLegLift);
        node.backLeg.rotation = backLegAngle;
        node.backLeg.scale.set(scale, scale);
        node.backLeg.tint = tintColor;

        node.frontLeg.position.set(drawSize * 0.04, hipY - bodyBob - frontLegLift);
        node.frontLeg.rotation = frontLegAngle;
        node.frontLeg.scale.set(scale, scale);
        node.frontLeg.tint = tintColor;

        node.torso.position.set(0, hipY - bodyBob);
        node.torso.rotation = bodyAngle;
        node.torso.scale.set(scale, scale * breatheScaleY);
        node.torso.tint = tintColor;

        if (u.isHero && isStrike && !isDying) {
          node.afterimage.visible = true;
          node.afterimage.alpha = 0.25;
          node.afterimage.position.set(-8, hipY);
          node.afterimage.rotation = bodyAngle * 0.6;
          node.afterimage.scale.set(scale, scale);
        } else {
          node.afterimage.visible = false;
        }
      } else {
        node.keyframeSprite.visible = false;
        node.afterimage2.visible = false;
        node.backLeg.visible = false;
        node.frontLeg.visible = false;
        node.torso.visible = false;
        node.afterimage.visible = false;

        const fullTex = this.getTexture(u.sprite);
        if (fullTex) {
          node.fullSprite.visible = true;
          if (node.lastSprite !== u.sprite) {
            node.fullSprite.texture = fullTex;
            node.lastSprite = u.sprite;
          }
          const scale = drawSize / Math.max(1, Math.max(fullTex.width, fullTex.height));
          let sx = scale;
          let sy = scale;
          let tilt = bodyAngle;
          let bounce = 0;

          if (isCavalry && isWalking) {
            const phase = u.walkPhase * 1.15;
            const sinP = Math.sin(phase);
            bounce = Math.pow(Math.abs(sinP), 0.72) * (6.5 + u.chargeSpeed * 6.5);
            tilt = Math.sin(phase - 0.55) * (0.14 + u.chargeSpeed * 0.08) + u.chargeSpeed * 0.1;
            sx = scale * (1 + sinP * 0.065);
            sy = scale * (1 - sinP * 0.065);
          } else if (isCavalry && !isDying) {
            const idleBreathe = Math.sin(u.animTime * 3.4) * 0.025;
            sx = scale * (1 - idleBreathe * 0.5);
            sy = scale * (1 + idleBreathe);
            tilt = isStrike ? bodyAngle * 1.15 : isWindup ? -0.14 : 0;
            bounce = isStrike ? 3.5 : 0;
          } else if (isWalking) {
            tilt = Math.sin(u.walkPhase * 1.4) * 0.08;
            bounce = Math.abs(Math.sin(u.walkPhase * 1.4)) * 2.5;
          }

          node.fullSprite.position.set(0, 6 - bounce);
          node.fullSprite.rotation = tilt;
          node.fullSprite.scale.set(sx, sy);
          node.fullSprite.tint = tintColor;
        } else {
          node.fullSprite.visible = false;
          eg.circle(u.x, u.y - u.z - 20, 14).fill(hexToNumber(u.color, 0x38bdf8));
        }
      }

      // Shield / Spear tactical equipment highlight (batched)
      if (!isDying && !u.isHero) {
        if (u.soldierType === 'shield') {
          const recoil = u.blockRecoil > 0 ? -4 : 0;
          const sx = u.x + lungeX + u.facing * ((u.shieldRaised ? 16 : 12) + recoil);
          const sy = u.y - u.z - 34;
          eg.roundRect(sx - 5, sy, 10, 22, 3).fill(u.blockRecoil > 0 ? 0xe0f2fe : 0x1e3a8a);
          eg.roundRect(sx - 5, sy, 10, 22, 3).stroke({
            color: u.blockRecoil > 0 ? 0x7dd3fc : 0xfbbf24,
            width: 2,
          });
        } else if (u.soldierType === 'spear') {
          const thrust = isStrike ? 11 : 0;
          const ux = u.x + lungeX;
          const uy = u.y - u.z;
          eg.moveTo(ux - u.facing * 4, uy - 22)
            .lineTo(ux + u.facing * (28 + thrust), uy - 26)
            .stroke({ color: 0xe2e8f0, width: 2.4 });
          eg.poly([
            ux + u.facing * (33 + thrust),
            uy - 26.5,
            ux + u.facing * (25 + thrust),
            uy - 29,
            ux + u.facing * (25 + thrust),
            uy - 23,
          ]).fill(0xfde047);
        }
      }

      // HP bar (heroes/bosses always, damaged soldiers)
      if (!isDying && (u.isHero || u.isBoss || u.hp < u.maxHp)) {
        const barW = u.isBoss ? 50 : u.isHero ? 40 : 24;
        const barH = u.isHero || u.isBoss ? 5 : 3;
        const barX = u.x + lungeX - barW / 2;
        const barY = u.y - u.z - drawSize - 2;
        const ratio = Math.max(0, u.hp / u.maxHp);

        eg.rect(barX - 1, barY - 1, barW + 2, barH + 2).fill({ color: 0x0f172a, alpha: 0.88 });
        eg.rect(barX, barY, barW * ratio, barH).fill(
          u.team === 'ally' ? (u.isHero ? 0xfbbf24 : 0x22c55e) : 0xef4444
        );

        if (node.nameText) {
          node.nameText.visible = true;
          node.nameText.text = u.isBoss ? `☠️ ${u.name}` : `★ ${u.name}`;
          node.nameText.scale.set(heroNameScale);
          node.nameText.position.set(0, -drawSize - 5);
          const pillW = Math.max(54, node.nameText.width + 12);
          const pillH = 16 * heroNameScale;
          const pillX = u.x + lungeX - pillW / 2;
          const pillY = barY - pillH - 4;
          eg.roundRect(pillX, pillY, pillW, pillH, 5).fill({ color: 0x020617, alpha: 0.78 });
          eg.roundRect(pillX, pillY, pillW, pillH, 5).stroke({
            color: u.isBoss ? 0xef4444 : hexToNumber(u.color, 0xfbbf24),
            width: 1.2,
            alpha: 0.9,
          });
        }
      } else if (node.nameText) {
        node.nameText.visible = false;
      }
    }

    // Hide / reclaim removed units
    for (const [uid, node] of this.unitNodes) {
      if (!activeUids.has(uid)) {
        node.root.visible = false;
      }
    }
  }

  private renderVfx(state: RenderContextState) {
    const g = this.vfxGfx;
    g.clear();

    // Slashes
    for (const sl of state.slashes) {
      const progress = 1 - sl.life / sl.maxLife;
      const alpha = (1 - progress) * 0.92;
      const sx = sl.x;
      const sy = sl.y - sl.z;
      g.arc(sx, sy, sl.radius, sl.angle - Math.PI * 0.48, sl.angle + Math.PI * 0.42).stroke({
        color: hexToNumber(sl.color, 0xffffff),
        width: (sl.heavy ? 7 : 4) * (1 - progress * 0.45),
        alpha,
      });
      if (sl.heavy) {
        g.arc(sx, sy, sl.radius * 0.85, sl.angle - Math.PI * 0.4, sl.angle + Math.PI * 0.32).stroke({
          color: 0xffffff,
          width: 2.5 * (1 - progress * 0.5),
          alpha,
        });
      }
    }

    // Projectiles + motion trails
    for (const p of state.projectiles) {
      const shadowAlpha = Math.max(0.15, 0.45 - p.z / 320);
      g.ellipse(p.x, p.y + 2, 6, 2.5).fill({ color: 0x000000, alpha: shadowAlpha });

      const screenVy = p.vy - p.vz * 0.85;
      const angle = Math.atan2(screenVy, p.vx);
      const px = p.x;
      const py = p.y - p.z;
      const col = hexToNumber(p.color, 0xfef08a);

      if (p.trail && p.trail.length >= 2) {
        for (let tIdx = 1; tIdx < p.trail.length; tIdx++) {
          const prev = p.trail[tIdx - 1];
          const cur = p.trail[tIdx];
          const ta = (tIdx / p.trail.length) * 0.45;
          g.moveTo(prev.x, prev.y - prev.z)
            .lineTo(cur.x, cur.y - cur.z)
            .stroke({
              color: col,
              width: p.kind === 'cannonball' ? 4 : p.kind === 'chakram' ? 3 : 1.8,
              alpha: ta,
            });
        }
      }

      if (p.kind === 'cannonball') {
        g.circle(px, py, 10).fill({ color: col, alpha: 0.3 });
        g.circle(px, py, 5.5).fill(0x1e293b);
        g.circle(px, py, 3.5).fill(0x7dd3fc);
      } else if (p.kind === 'chakram') {
        const spin = state.elapsedSec * 22;
        g.circle(px, py, 9).stroke({ color: 0xfbbf24, width: 3 });
        g.circle(px + Math.cos(spin) * 5, py + Math.sin(spin) * 5, 2.2).fill(0xfef08a);
      } else if (p.kind === 'fireball' || p.kind === 'shadow_bolt') {
        const rad = p.kind === 'fireball' ? 7 : 5;
        g.circle(px, py, rad + 4).fill({ color: col, alpha: 0.28 });
        g.circle(px, py, rad).fill(col);
        g.circle(px + Math.cos(angle) * 2, py + Math.sin(angle) * 2, 3).fill(0xfef08a);
      } else {
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        g.moveTo(px - 13 * cos, py - 13 * sin)
          .lineTo(px + 9 * cos, py + 9 * sin)
          .stroke({ color: 0xf8fafc, width: p.kind === 'wind_arrow' ? 3 : 2 });
        g.moveTo(px - 13 * cos, py - 13 * sin)
          .lineTo(px - 7 * cos, py - 7 * sin)
          .stroke({ color: col, width: 2 });
        g.poly([
          px + 12 * cos,
          py + 12 * sin,
          px + 5 * cos - -3 * sin,
          py + 5 * sin + -3 * cos,
          px + 5 * cos - 3 * sin,
          py + 5 * sin + 3 * cos,
        ]).fill(0xe2e8f0);
      }
    }

    // Deflected arrows
    for (const da of state.deflectedArrows) {
      const alpha = Math.max(0, da.life / da.maxLife);
      const cos = Math.cos(da.angle);
      const sin = Math.sin(da.angle);
      const px = da.x;
      const py = da.y - da.z;
      g.moveTo(px - 10 * cos, py - 10 * sin)
        .lineTo(px + 9 * cos, py + 9 * sin)
        .stroke({ color: 0xe2e8f0, width: 2.2, alpha });
    }

    // Meteors
    for (const m of state.meteors) {
      const prox = Math.max(0.2, 1 - m.z / 420);
      g.ellipse(m.x, m.y, m.radius * 0.45 * prox, m.radius * 0.28 * prox).stroke({
        color: 0xf97316,
        width: 2.5,
        alpha: 0.4 + prox * 0.5,
      });
      const my = m.y - m.z;
      g.poly([m.x - 14, my, m.x, my - 65, m.x + 14, my]).fill({ color: 0xfb923c, alpha: 0.85 });
      g.circle(m.x, my, 18).fill({ color: 0xf97316, alpha: 0.35 });
      g.circle(m.x, my, 12).fill(0xfef08a);
    }

    // Air particles (velocity-aligned metallic clash streaks + blood droplets + orbs)
    for (const pt of state.particles) {
      if (pt.kind === 'dust') continue;
      const alpha = Math.max(0, pt.life / pt.maxLife);
      const col = hexToNumber(pt.color, 0xffffff);
      const py = pt.y - pt.z;
      if (pt.kind === 'blood') {
        g.ellipse(pt.x, py, pt.size * 1.35, pt.size * 0.85).fill({ color: col, alpha });
      } else if (pt.kind === 'spark') {
        const len = Math.max(4, Math.hypot(pt.vx, pt.vy - pt.vz) * 0.045);
        const ang = Math.atan2(pt.vy - pt.vz, pt.vx);
        g.moveTo(pt.x, py)
          .lineTo(pt.x - Math.cos(ang) * len, py - Math.sin(ang) * len)
          .stroke({ color: col, width: Math.max(1.8, pt.size * 0.75), alpha });
      } else {
        g.circle(pt.x, py, pt.size).fill({ color: col, alpha });
      }
    }
  }

  private renderAtmosphere(state: RenderContextState) {
    const ag = this.atmosphereGfx;
    ag.clear();
    const { worldWidth, worldHeight, elapsedSec, quest } = state;
    const theme = quest.arenaTheme;

    if (theme === 'plains') {
      // Soft diagonal warm sunbeams & gliding cloud shadows
      for (let i = 0; i < 4; i++) {
        const bx = ((i * 520 + elapsedSec * 14) % (worldWidth + 320)) - 160;
        ag.poly([
          bx,
          0,
          bx + 150,
          0,
          bx + 360,
          worldHeight,
          bx + 190,
          worldHeight,
        ]).fill({ color: 0xfef9c3, alpha: 0.032 });
      }
    } else if (theme === 'ruins') {
      // Drifting valley mist & snow/ash motes
      for (let i = 0; i < 24; i++) {
        const mx = (i * 173 + elapsedSec * 28) % worldWidth;
        const my = (i * 97 + Math.sin(elapsedSec * 0.8 + i) * 30 + elapsedSec * 12) % worldHeight;
        ag.circle(mx, my, 2 + (i % 3)).fill({ color: 0xe0f2fe, alpha: 0.25 });
      }
    } else {
      // Rising glowing volcanic embers
      for (let i = 0; i < 26; i++) {
        const ex = (i * 157 + Math.sin(elapsedSec + i) * 35) % worldWidth;
        const ey = worldHeight - ((i * 89 + elapsedSec * 42) % worldHeight);
        ag.circle(ex, ey, 2 + (i % 2)).fill({
          color: i % 2 === 0 ? 0xfb923c : 0xfde047,
          alpha: 0.38,
        });
      }
    }
  }

  private renderFloatingTexts(state: RenderContextState) {
    const count = Math.min(state.texts.length, this.floatingTextPool.length);
    for (let i = 0; i < this.floatingTextPool.length; i++) {
      const ft = this.floatingTextPool[i];
      if (i >= count) {
        ft.visible = false;
        continue;
      }
      const t = state.texts[state.texts.length - 1 - i];
      ft.visible = true;
      ft.text = t.text;
      ft.alpha = Math.max(0, t.life / t.maxLife);
      ft.style.fontSize = t.big ? 17 : 13;
      ft.style.fill = hexToNumber(t.color, 0xffffff);
      ft.position.set(t.x, t.y - t.z);
    }
  }

  private renderHud(state: RenderContextState) {
    const vg = this.vignetteGfx;
    vg.clear();
    // Subtle dark framing along top/bottom viewport edges
    vg.rect(0, 0, state.viewWidth, 26).fill({ color: 0x020617, alpha: 0.22 });
    vg.rect(0, state.viewHeight - 22, state.viewWidth, 22).fill({ color: 0x020617, alpha: 0.25 });

    const { x: rx, y: ry, w: rw, h: rh } = getRadarRect(state.viewWidth);
    const { worldWidth, worldHeight } = state;
    const rg = this.radarGfx;
    rg.clear();

    // Radar panel
    rg.roundRect(rx, ry, rw, rh, 10).fill({ color: 0x0f172a, alpha: 0.84 });
    rg.roundRect(rx, ry, rw, rh, 10).stroke({ color: 0xfbbf24, width: 1.5, alpha: 0.5 });

    // Control points
    for (const cp of state.controlPoints) {
      const cx = rx + (cp.x / worldWidth) * rw;
      const cy = ry + (cp.y / worldHeight) * rh;
      const col = cp.owner === 'ally' ? 0x38bdf8 : cp.owner === 'enemy' ? 0xf43f5e : 0xfacc15;
      rg.circle(cx, cy, 4.2).fill(col);
      rg.circle(cx, cy, 4.2).stroke({ color: 0x0f172a, width: 1 });
    }

    // Units on radar (fast batched rectangles/circles)
    for (let i = 0; i < state.units.length; i++) {
      const u = state.units[i];
      if (u.hp <= 0) continue;
      const px = rx + (u.x / worldWidth) * rw;
      const py = ry + (u.y / worldHeight) * rh;
      const col =
        u.team === 'ally'
          ? u.isHero
            ? 0xfbbf24
            : 0x38bdf8
          : u.isBoss
          ? 0xf43f5e
          : 0xfb7185;
      if (u.isHero || u.isBoss) {
        rg.circle(px, py, 2.6).fill(col);
      } else {
        rg.rect(px - 1, py - 1, 2.2, 2.2).fill(col);
      }
    }

    // Viewport rectangle
    const halfW = state.viewWidth / (2 * state.cameraZoom);
    const halfH = state.viewHeight / (2 * state.cameraZoom);
    const vx = rx + (Math.max(0, state.camCenterX - halfW) / worldWidth) * rw;
    const vy = ry + (Math.max(0, state.camCenterY - halfH) / worldHeight) * rh;
    const vw = Math.min(rw, ((halfW * 2) / worldWidth) * rw);
    const vh = Math.min(rh, ((halfH * 2) / worldHeight) * rh);
    rg.rect(vx, vy, vw, vh).stroke({ color: 0xffffff, width: 1.2, alpha: 0.78 });

    this.radarLabel.position.set(rx + 8, ry + rh - 16);

    // Skill Cut-In banner
    if (state.cutIn) {
      const cutIn = state.cutIn;
      const col = hexToNumber(cutIn.color, 0xfbbf24);
      this.cutInContainer.visible = true;
      this.cutInContainer.alpha = Math.min(1, cutIn.timer * 2.5);
      const cg = this.cutInGfx;
      cg.clear();
      cg.rect(0, 26, state.viewWidth * 0.65, 92).fill({ color: 0x0f172a, alpha: 0.92 });
      cg.rect(state.viewWidth * 0.65, 26, state.viewWidth * 0.14, 92).fill({
        color: 0x0f172a,
        alpha: 0.45,
      });
      cg.moveTo(0, 26).lineTo(state.viewWidth * 0.65, 26).stroke({ color: col, width: 2.5 });
      cg.moveTo(0, 118).lineTo(state.viewWidth * 0.65, 118).stroke({ color: col, width: 2.5 });

      const pTex = this.getTexture(cutIn.portrait);
      if (pTex) {
        this.cutInPortrait.visible = true;
        this.cutInPortrait.texture = pTex;
        this.cutInPortrait.position.set(20, 30);
        this.cutInPortrait.width = 76;
        this.cutInPortrait.height = 84;
      } else {
        this.cutInPortrait.visible = false;
      }

      this.cutInTitleText.text = `★ ${cutIn.heroName} 奧義發動 ★`;
      this.cutInTitleText.style.fill = col;
      this.cutInTitleText.position.set(114, 42);

      this.cutInSkillText.text = cutIn.skillName;
      this.cutInSkillText.position.set(114, 68);
    } else {
      this.cutInContainer.visible = false;
    }

    // Outro banner
    if (state.phase === 'outro' && state.outroVictory !== null) {
      const victory = state.outroVictory;
      const progress = state.outroProgress;
      const ease = Math.min(1, progress * 3.8);
      const scale = 0.84 + 0.16 * Math.sin(ease * Math.PI * 0.5);
      this.outroContainer.visible = true;
      this.outroContainer.alpha = Math.min(1, progress * 3.2);
      this.outroContainer.position.set(state.viewWidth * 0.5, 118);
      this.outroContainer.scale.set(scale);

      const og = this.outroGfx;
      og.clear();
      const w = 520;
      const h = 86;
      const bgCol = victory ? 0xb45309 : 0x7f1d1d;
      const borderCol = victory ? 0xfbbf24 : 0xf43f5e;
      og.roundRect(-w / 2, -h / 2, w, h, 14).fill({ color: bgCol, alpha: 0.9 });
      og.moveTo(-w * 0.36, -h / 2).lineTo(w * 0.36, -h / 2).stroke({ color: borderCol, width: 2.5 });
      og.moveTo(-w * 0.36, h / 2).lineTo(w * 0.36, h / 2).stroke({ color: borderCol, width: 2.5 });

      this.outroTitleText.text = victory ? '★ 凱旋大勝・敵軍全滅！ ★' : '軍團潰退・整軍再戰';
      this.outroTitleText.style.fill = victory ? 0xfef08a : 0xfda4af;
      this.outroTitleText.position.set(0, -10);

      this.outroSubText.text = victory
        ? '將士齊聲歡呼・即將展開戰利品結算'
        : '殘部有序撤離・準備清點戰損';
      this.outroSubText.position.set(0, 22);
    } else {
      this.outroContainer.visible = false;
    }
  }

  destroy() {
    this.destroyed = true;
    this.initialized = false;
    if (this.terrainTexture) {
      this.terrainTexture.destroy(true);
      this.terrainTexture = null;
    }
    if (this.app) {
      const canvas = this.app.canvas;
      if (canvas && canvas.parentElement) {
        canvas.parentElement.removeChild(canvas);
      }
      this.app.destroy(true, { children: true });
      this.app = null;
    }
    this.unitNodes.clear();
    this.rigCache.clear();
    this.keyframeCache.clear();
    this.textureCache.clear();
  }
}
