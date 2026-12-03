import {
  HERO_TEMPLATES,
  SOLDIER_TEMPLATES,
  getActiveSquads,
  getHeroStats,
  getSoldierStats,
  getTerritoryPerBattleIncome,
} from '../data/gameData';
import {
  BattleResult,
  BattleUnitStatSummary,
  ControlPointType,
  PlayerState,
  Quest,
  SquadBattlePlan,
  SquadOrderStance,
  SquadWaypoint,
  WaypointAction,
} from '../types/game';
import { BattleAudio } from './BattleAudio';
import { COMBAT_BALANCE, calculateCombatDamage } from './CombatFormula';
import { RenderContextState, getRadarRect, renderBattleScene } from './BattleRenderer';
import { SpatialGrid } from './SpatialGrid';
import {
  BattleDecal,
  BattleOrderId,
  BattlePhase,
  BattleUnit,
  CombatLogEntry,
  ControlPointState,
  CorpseRemnant,
  DeflectedArrow,
  EngineSnapshot,
  ExplosionVfx,
  FloatingText,
  FrostFieldVfx,
  GroundArrow,
  HeroHudInfo,
  MeteorVfx,
  Particle,
  Projectile,
  RallyMarker,
  ScorchMark,
  Shockwave,
  SkillCutIn,
  SkillEffectVfx,
  SlashVfx,
  SquadHudInfo,
  StatMap,
} from './BattleTypes';

const GRAVITY = 520;
const BASE_BATTLE_PACE = 0.38;

const BATTLE_ORDER_LABELS: Record<BattleOrderId, string> = {
  charge: '全軍突擊號令',
  hold_line: '鐵壁固守號令',
  volley_focus: '集火齊射號令',
};

const STANCE_DEFAULT_BY_SOLDIER: Record<string, SquadOrderStance> = {
  shield: 'hold',
  spear: 'assault',
  sword: 'assault',
  cavalry: 'flank',
  archer: 'volley',
};

export class BattleEngine {
  readonly viewWidth = 1080;
  readonly viewHeight = 600;
  worldWidth = 1800;
  worldHeight = 1040;

  deployMinX = 105;
  deployMaxX = 445;
  deployMinY = 135;
  deployMaxY = 905;

  phase: BattlePhase = 'planning';
  paused = false;
  autoSkill = true;
  autoCamera = true;
  speedMultiplier: 0.25 | 0.5 | 1 | 2 = 1;
  elapsedSec = 0;
  totalDamageDealt = 0;
  finished = false;
  result: BattleResult | null = null;

  activeOrder: BattleOrderId | null = null;
  orderTimer = 0;
  orderCooldown = 0;

  // Camera state (world center + zoom)
  camCenterX = 900;
  camCenterY = 520;
  cameraZoom = 0.57;
  shakeIntensity = 0;
  shakeX = 0;
  shakeY = 0;
  shakeRoll = 0;
  cameraPunch = 0;
  screenFlashColor = '#ffffff';
  screenFlashAlpha = 0;
  hitstopTimer = 0;
  private hitstopCooldown = 0;

  units: BattleUnit[] = [];
  controlPoints: ControlPointState[] = [];
  plans: Record<number, SquadBattlePlan> = {};
  selectedSquadId: number | null = null;
  activeWaypointAction: WaypointAction = 'assault';

  projectiles: Projectile[] = [];
  deflectedArrows: DeflectedArrow[] = [];
  groundArrows: GroundArrow[] = [];
  battleDecals: BattleDecal[] = [];
  corpses: CorpseRemnant[] = [];
  scorchMarks: ScorchMark[] = [];
  meteors: MeteorVfx[] = [];
  texts: FloatingText[] = [];
  shockwaves: Shockwave[] = [];
  slashes: SlashVfx[] = [];
  skillEffects: SkillEffectVfx[] = [];
  explosions: ExplosionVfx[] = [];
  frostFields: FrostFieldVfx[] = [];
  particles: Particle[] = [];
  rallyMarkers: RallyMarker[] = [];
  combatLogs: CombatLogEntry[] = [];
  cutIn: SkillCutIn | null = null;
  focusedHeroId: string | null = null;
  private combatLogSeq = 0;

  allyMorale = 50;
  enemyMorale = 50;
  bannerMessage: string | null = null;
  private bannerTimer = 0;

  outroVictory: boolean | null = null;
  private outroTimer = 0;
  private readonly outroDuration = 2.6;
  private cheerTickTimer = 0;

  quest: Quest;
  audio = new BattleAudio();
  customScreenToWorld: ((sx: number, sy: number) => { x: number; y: number } | null) | null = null;

  private playerState: PlayerState;
  private imageCache: Record<string, HTMLImageElement> = {};
  private uidCounter = 0;
  private statMap: StatMap = {};
  private draggingSquadId: number | null = null;
  private moraleTickTimer = 0;
  private spatialGrid: SpatialGrid;
  private unitIdxMap = new Map<BattleUnit, number>();
  private uidUnitMap = new Map<string, BattleUnit>();
  private isLargeBattle = false;
  private shakeCooldown = 0;

  constructor(player: PlayerState, quest: Quest) {
    this.playerState = player;
    this.quest = quest;

    if (quest.largeScale) {
      this.worldWidth = 2800;
      this.worldHeight = 1520;
      this.deployMinX = 105;
      this.deployMaxX = 760;
      this.deployMinY = 150;
      this.deployMaxY = 1360;
      this.camCenterX = 1400;
      this.camCenterY = 760;
      this.cameraZoom = 0.39;
      this.isLargeBattle = true;
    }

    this.spatialGrid = new SpatialGrid(this.worldWidth, this.worldHeight, 64);

    this.initControlPoints(quest);
    this.initAllyPlansAndUnits(player);
    this.spawnEnemies(quest);

    const activeIds = Object.keys(this.plans).map(Number);
    this.selectedSquadId = activeIds.length > 0 ? activeIds[0] : null;
  }

  private nextId(prefix: string): string {
    this.uidCounter += 1;
    return `${prefix}_${this.uidCounter}`;
  }

  private loadImage = (src: string): HTMLImageElement => {
    if (!this.imageCache[src]) {
      const img = new Image();
      img.src = src;
      this.imageCache[src] = img;
    }
    return this.imageCache[src];
  };

  private clampWorldX(x: number): number {
    return Math.max(70, Math.min(this.worldWidth - 70, x));
  }

  private clampWorldY(y: number): number {
    return Math.max(90, Math.min(this.worldHeight - 90, y));
  }

  private getPanForX(x: number): number {
    return Math.max(-0.85, Math.min(0.85, (x - this.camCenterX) / 580));
  }

  private showBanner(msg: string, duration = 2.6) {
    this.bannerMessage = msg;
    this.bannerTimer = duration;
  }

  private pushCombatLog(text: string, color = '#e2e8f0') {
    this.combatLogSeq += 1;
    this.combatLogs.push({
      id: this.combatLogSeq,
      text,
      color,
      timeSec: Math.round(this.elapsedSec),
    });
    if (this.combatLogs.length > 5) {
      this.combatLogs.shift();
    }
  }

  private ensureStat(
    statKey: string,
    name: string,
    isHero: boolean,
    color: string,
    portrait?: string
  ) {
    if (!this.statMap[statKey]) {
      this.statMap[statKey] = {
        id: statKey,
        name,
        isHero,
        portrait,
        color,
        damageDealt: 0,
        damageTaken: 0,
        damageBlocked: 0,
        kills: 0,
        chargesLanded: 0,
      };
    }
  }

  private triggerShake(amount: number, source: 'soldier' | 'hero' | 'boss' | 'meteor') {
    const aliveApprox = this.units.length;
    if (this.isLargeBattle || aliveApprox > 120) {
      if (source === 'soldier') return;
      if (this.shakeCooldown > 0) return;
      this.shakeIntensity = Math.max(this.shakeIntensity, Math.min(2.8, amount * 0.34));
      this.shakeCooldown = 0.6;
      return;
    }
    if (source === 'soldier') {
      if (this.shakeCooldown > 0) return;
      this.shakeIntensity = Math.max(this.shakeIntensity, Math.min(1.6, amount * 0.42));
      this.shakeCooldown = 0.32;
      return;
    }
    this.shakeIntensity = Math.max(this.shakeIntensity, Math.min(5.8, amount * 0.7));
  }

  private triggerHitstop(duration: number, source: 'soldier' | 'hero' | 'boss') {
    if (this.isLargeBattle || this.units.length > 120) return;
    if (source === 'soldier' && this.hitstopCooldown > 0) return;
    if (this.hitstopCooldown > 0 && duration < 0.045) return;
    this.hitstopTimer = Math.max(this.hitstopTimer, Math.min(0.068, duration));
    this.hitstopCooldown = source === 'soldier' ? 0.35 : 0.16;
  }

  private triggerCameraImpulse(
    punch: number,
    shake: number,
    flashColor: string,
    flashAlpha: number,
    source: 'soldier' | 'hero' | 'boss' | 'meteor'
  ) {
    this.triggerShake(shake, source);
    if (this.isLargeBattle || this.units.length > 120) {
      if (source === 'hero' || source === 'boss') {
        this.cameraPunch = Math.max(this.cameraPunch, punch * 0.35);
      }
      return;
    }
    this.cameraPunch = Math.max(this.cameraPunch, Math.min(1.0, punch));
    this.shakeRoll = (Math.random() > 0.5 ? 1 : -1) * Math.min(0.022, punch * 0.02);
    if (flashAlpha > this.screenFlashAlpha) {
      this.screenFlashColor = flashColor;
      this.screenFlashAlpha = Math.min(0.4, flashAlpha);
    }
  }

  private integrateUnitKnockback(u: BattleUnit, dt: number, allowLandingDust = true) {
    if (u.z <= 0 && Math.abs(u.vz) <= 0.1 && Math.abs(u.vx) <= 0.5 && Math.abs(u.vy) <= 0.5) {
      return;
    }
    u.x = this.clampWorldX(u.x + u.vx * dt);
    u.y = this.clampWorldY(u.y + u.vy * dt);
    // Airborne bodies keep momentum; grounded boots/armor skid with heavy dirt friction
    const drag = u.z > 2 ? 1.55 : 6.2;
    const damp = Math.exp(-drag * dt);
    u.vx *= damp;
    u.vy *= damp;

    if (u.z > 0 || u.vz !== 0) {
      const prevVz = u.vz;
      u.vz -= GRAVITY * dt;
      u.z += u.vz * dt;
      if (u.z <= 0) {
        u.z = 0;
        if (allowLandingDust && prevVz < -85 && this.particles.length < 340) {
          for (let d = 0; d < 4; d++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 28 + Math.random() * 44;
            this.particles.push({
              x: u.x + (Math.random() - 0.5) * 8,
              y: u.y + (Math.random() - 0.5) * 6,
              z: 3,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd * 0.7,
              vz: 18 + Math.random() * 24,
              size: u.isHero || u.isBoss ? 5.6 : 4.2,
              color: 'rgba(214, 199, 169, 0.52)',
              life: 0.42,
              maxLife: 0.42,
              kind: 'dust',
            });
          }
        }
        u.vz = Math.abs(prevVz) > 175 ? Math.abs(prevVz) * 0.22 : 0;
      }
    }
  }

  private initControlPoints(quest: Quest) {
    this.randomizeControlPoints(quest);
  }

  private randomizeControlPoints(quest: Quest) {
    const isLarge = Boolean(quest.largeScale);
    const count = isLarge ? 5 : 4;
    const minX = this.deployMaxX + (isLarge ? 260 : 190);
    const maxX = this.worldWidth - (isLarge ? 780 : 450);
    const minY = isLarge ? 220 : 170;
    const maxY = this.worldHeight - (isLarge ? 220 : 170);
    const minSpacing = isLarge ? 360 : 230;
    const radius = isLarge ? 120 : 88;

    const templates: { type: ControlPointType; names: string[]; desc: string }[] = [
      { type: 'banner', names: ['中央軍旗', '高地戰旗', '先鋒軍旗'], desc: '佔領後大幅提升全軍攻擊與士氣' },
      { type: 'watchtower', names: ['北翼箭樓', '斥候哨塔', '高台箭樓'], desc: '自動射擊周邊敵軍並強化遠程射程' },
      { type: 'supply', names: ['野戰補給營', '軍需糧站', '醫療帳篷'], desc: '持續為周圍友軍恢復生命' },
      { type: 'stronghold', names: ['磐石要塞', '鐵壁關隘', '前線碉堡'], desc: '佔領後提升全軍防禦與士氣' },
      { type: 'forge', names: ['野戰鍛爐', '符文軍械營', '鋼鐵鑄造場'], desc: '佔領後全軍暴擊 +15%・破甲 +18%' },
    ];

    const points: ControlPointState[] = [];
    for (let i = 0; i < count; i++) {
      const tpl = templates[i % templates.length];
      let px = (minX + maxX) * 0.5;
      let py = (minY + maxY) * 0.5;
      for (let attempt = 0; attempt < 30; attempt++) {
        const candX = minX + Math.random() * Math.max(80, maxX - minX);
        const candY = minY + Math.random() * Math.max(80, maxY - minY);
        const ok = points.every((p) => Math.hypot(p.x - candX, p.y - candY) >= minSpacing);
        if (ok || attempt === 29) {
          px = Math.round(candX);
          py = Math.round(candY);
          if (ok) break;
        }
      }

      const initialOwner: ControlPointState['owner'] =
        !isLarge && i === 0 && (quest.difficulty === '極難' || quest.difficulty === '首領')
          ? 'enemy'
          : 'neutral';

      points.push({
        id: `${quest.id}_rcp_${i}_${Math.floor(Math.random() * 9999)}`,
        name: tpl.names[Math.floor(Math.random() * tpl.names.length)],
        type: tpl.type,
        x: px,
        y: py,
        radius,
        owner: initialOwner,
        captureProgress: initialOwner === 'enemy' ? -100 : 0,
        effectDesc: tpl.desc,
        fireTimer: 1.5,
        healTimer: 1.0,
        pulseTime: 0,
      });
    }

    this.controlPoints = points.sort((a, b) => a.y - b.y);
  }

  rerollControlPoints() {
    if (this.phase !== 'planning') return;
    this.randomizeControlPoints(this.quest);
    const sortedCps = [...this.controlPoints].sort((a, b) => a.y - b.y);
    for (const plan of Object.values(this.plans)) {
      plan.waypoints = [];
      const closest = [...sortedCps].sort(
        (a, b) => Math.hypot(a.x - plan.spawnX, a.y - plan.spawnY) - Math.hypot(b.x - plan.spawnX, b.y - plan.spawnY)
      )[0];
      plan.targetPointId = closest ? closest.id : null;
      if (plan.stance === 'flank' && closest) {
        plan.waypoints = this.computeAutoFlankWaypoints(plan.spawnX, plan.spawnY, closest);
      }
    }
  }

  private static readonly EXISTING_RIG_FILES = new Set([
    'chibi_archer.png',
    'chibi_assassin.png',
    'chibi_enemy_boss.png',
    'chibi_enemy_melee.png',
    'chibi_enemy_ranged.png',
    'chibi_frost.png',
    'chibi_mage.png',
    'chibi_priest.png',
    'chibi_soldier_archer.png',
    'chibi_soldier_shield.png',
    'chibi_soldier_spear.png',
    'chibi_valkyrie.png',
  ]);

  private spriteToRig(spritePath: string): string {
    if (spritePath.endsWith('.svg')) return spritePath;
    const filename = spritePath.split('/').pop() || '';
    if (!BattleEngine.EXISTING_RIG_FILES.has(filename)) return spritePath;
    return `assets/rigs/rig_${filename}?v=41`;
  }

  private initAllyPlansAndUnits(player: PlayerState) {
    const stressTotal = this.quest.allyStressCount ?? 0;
    const activeSquads =
      stressTotal > 0
        ? (() => {
            const allHeroIds = Object.keys(HERO_TEMPLATES);
            const hPerSquad: [string[], string[], string[]] = [
              allHeroIds.slice(0, 4),
              allHeroIds.slice(4, 7),
              allHeroIds.slice(7),
            ];
            const solBudget = Math.max(0, stressTotal - allHeroIds.length);
            const s0 = Math.floor(solBudget / 3);
            const s1 = Math.floor(solBudget / 3);
            const s2 = solBudget - s0 - s1;
            return [
              { id: 0, name: '北翼破陣軍團', lane: 'top' as const, heroIds: hPerSquad[0], soldierType: 'cavalry' as const, soldierCount: s0 },
              { id: 1, name: '中軍主力方陣', lane: 'mid' as const, heroIds: hPerSquad[1], soldierType: 'shield' as const, soldierCount: s1 },
              { id: 2, name: '南翼遠程聯軍', lane: 'bot' as const, heroIds: hPerSquad[2], soldierType: 'archer' as const, soldierCount: s2 },
            ];
          })()
        : getActiveSquads(player);

    const sortedCps = [...this.controlPoints].sort((a, b) => a.y - b.y);
    const laneTopY = this.worldHeight * 0.21;
    const laneMidY = this.worldHeight * 0.5;
    const laneBotY = this.worldHeight * 0.79;

    activeSquads.forEach((squad, idx) => {
      const laneY =
        squad.lane === 'top' ? laneTopY : squad.lane === 'bot' ? laneBotY : laneMidY;
      const defaultSpawnX =
        stressTotal > 0
          ? squad.soldierType === 'archer'
            ? 380
            : 580
          : squad.soldierType === 'archer'
          ? 210
          : 335;
      const defaultStance = STANCE_DEFAULT_BY_SOLDIER[squad.soldierType] ?? 'assault';

      let targetCp = sortedCps[Math.min(idx, sortedCps.length - 1)] || null;
      if (squad.lane === 'top' && sortedCps.length > 0) targetCp = sortedCps[0];
      else if (squad.lane === 'bot' && sortedCps.length > 0) targetCp = sortedCps[sortedCps.length - 1];
      else if (squad.lane === 'mid') {
        targetCp =
          this.controlPoints.find((c) => c.type === 'banner') ||
          sortedCps[Math.floor(sortedCps.length / 2)] ||
          null;
      }

      const plan: SquadBattlePlan = {
        squadId: squad.id,
        spawnX: defaultSpawnX,
        spawnY: laneY,
        waypoints: [],
        targetPointId: targetCp ? targetCp.id : null,
        stance: defaultStance,
      };
      if (plan.stance === 'flank' && targetCp) {
        plan.waypoints = this.computeAutoFlankWaypoints(plan.spawnX, plan.spawnY, targetCp);
      }
      this.plans[squad.id] = plan;

      // Spawn heroes
      squad.heroIds.forEach((heroId, hIdx) => {
        const owned = player.heroes.find((h) => h.id === heroId);
        const t = HERO_TEMPLATES[heroId];
        if (!t) return;
        const level = owned ? owned.level : 1;
        const stats = getHeroStats(heroId, level, player);
        const sheet = this.spriteToRig(t.sprite);
        this.loadImage(t.portrait);
        this.loadImage(t.sprite);
        this.loadImage(sheet);
        if (t.keyframeSheet) this.loadImage(t.keyframeSheet);

        const statKey = `hero_${heroId}`;
        this.ensureStat(statKey, t.name, true, t.accentColor, t.portrait);

        this.units.push({
          uid: this.nextId('ally_hero'),
          statKey,
          team: 'ally',
          name: t.name,
          isHero: true,
          heroId,
          heroClass: t.heroClass,
          squadId: squad.id,
          sprite: t.sprite,
          sheet,
          keyframeSheet: t.keyframeSheet,
          animState: 'idle',
          animTime: hIdx * 0.25,
          skillAnimTimer: 0,
          dustTimer: 0,
          x: plan.spawnX,
          y: plan.spawnY,
          z: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          moveVx: 0,
          moveVy: 0,
          mass: this.computeUnitMass({ isHero: true, heroClass: t.heroClass }),
          facing: 1,
          facingAngle: 0,
          hp: stats.hp,
          maxHp: stats.hp,
          atk: stats.atk,
          def: stats.def,
          attackRange: t.attackRange,
          moveSpeed: t.moveSpeed,
          attackCooldown: t.attackCooldown,
          attackTimer: 0.15 * hIdx,
          skillCooldown: t.skillCooldown,
          skillTimer: t.skillCooldown * 0.35,
          color: t.accentColor,
          walkPhase: hIdx * 1.1,
          hitFlash: 0,
          hitStagger: 0,
          hitAngle: 0,
          attackAnim: 0,
          deathTimer: 0,
          dead: false,
          waypointIdx: 0,
          reachedTargetPoint: false,
          isParkedAtPoint: false,
          engageLatchTimer: 0,
          engagedTargetUid: null,
          shieldRaised: t.heroClass === 'vanguard',
          blockRecoil: 0,
          chargeSpeed: 0,
          chargeCooldown: 0,
          stunTimer: 0,
          freezeTimer: 0,
          frostSlowTimer: 0,
          bossTelegraphTimer: 0,
          bossSkillPending: false,
          feintTimer: -1,
          encircled: false,
          encircledTimer: 0,
          engagedBy: {},
          passiveTriggered: false,
          flameStacks: 0,
          parryTimer: 0,
        });
      });

      // Spawn soldiers
      const stressClasses: ('shield' | 'spear' | 'sword' | 'cavalry' | 'archer')[] = [
        'shield',
        'spear',
        'sword',
        'cavalry',
        'archer',
      ];
      for (let i = 0; i < squad.soldierCount; i++) {
        const sType =
          stressTotal > 0 ? stressClasses[(i + squad.id) % stressClasses.length] : squad.soldierType;
        const st = SOLDIER_TEMPLATES[sType];
        const stStats = getSoldierStats(sType, player);
        const stSheet = this.spriteToRig(st.sprite);
        this.loadImage(st.sprite);
        this.loadImage(stSheet);

        const statKey = `sol_${sType}`;
        this.ensureStat(statKey, st.name, false, st.color, st.sprite);

        this.units.push({
          uid: this.nextId('ally_sol'),
          statKey,
          team: 'ally',
          name: st.name,
          isHero: false,
          soldierType: sType,
          squadId: squad.id,
          sprite: st.sprite,
          sheet: stSheet,
          animState: 'idle',
          animTime: Math.random() * 1.2,
          skillAnimTimer: 0,
          dustTimer: Math.random() * 0.2,
          x: plan.spawnX,
          y: plan.spawnY,
          z: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          moveVx: 0,
          moveVy: 0,
          mass: this.computeUnitMass({ soldierType: sType }),
          facing: 1,
          facingAngle: 0,
          hp: stStats.hp,
          maxHp: stStats.hp,
          atk: stStats.atk,
          def: stStats.def,
          attackRange: st.attackRange,
          moveSpeed: st.moveSpeed,
          attackCooldown: st.attackCooldown,
          attackTimer: Math.random() * 0.25,
          skillCooldown: 0,
          skillTimer: 0,
          color: st.color,
          walkPhase: Math.random() * Math.PI * 2,
          hitFlash: 0,
          hitStagger: 0,
          hitAngle: 0,
          attackAnim: 0,
          deathTimer: 0,
          dead: false,
          waypointIdx: 0,
          reachedTargetPoint: false,
          isParkedAtPoint: false,
          engageLatchTimer: 0,
          engagedTargetUid: null,
          shieldRaised: sType === 'shield',
          blockRecoil: 0,
          chargeSpeed: 0,
          chargeCooldown: 0,
          stunTimer: 0,
          freezeTimer: 0,
          frostSlowTimer: 0,
          bossTelegraphTimer: 0,
          bossSkillPending: false,
          feintTimer: -1,
          encircled: false,
          encircledTimer: 0,
          engagedBy: {},
        });
      }

      this.rebuildSquadFormation(squad.id);
    });
  }

  private computeUnitMass(opts: {
    isHero?: boolean;
    isBoss?: boolean;
    heroClass?: string;
    soldierType?: string;
  }): number {
    if (opts.isBoss) return 5.5;
    if (opts.heroClass === 'cavalry') return 2.85;
    if (opts.isHero) {
      if (opts.heroClass === 'vanguard' || opts.heroClass === 'frost') return 2.35;
      if (opts.heroClass === 'mage' || opts.heroClass === 'ranger' || opts.heroClass === 'healer' || opts.heroClass === 'gunner') {
        return 1.6;
      }
      return 1.95;
    }
    if (opts.soldierType === 'cavalry') return 2.4;
    if (opts.soldierType === 'shield') return 1.55;
    if (opts.soldierType === 'spear' || opts.soldierType === 'sword') return 1.15;
    return 0.85;
  }

  private isCavalryUnit(u: BattleUnit): boolean {
    return u.soldierType === 'cavalry' || u.heroClass === 'cavalry';
  }

  private rebuildSquadFormation(squadId: number) {
    const plan = this.plans[squadId];
    if (!plan) return;

    const squadUnits = this.units.filter((u) => u.team === 'ally' && u.squadId === squadId);
    const heroes = squadUnits.filter((u) => u.isHero);
    const soldiers = squadUnits.filter((u) => !u.isHero);

    heroes.forEach((h, idx) => {
      const offsetY = (idx - (heroes.length - 1) / 2) * 38;
      const isFront =
        h.heroClass === 'vanguard' ||
        h.heroClass === 'cavalry' ||
        h.heroClass === 'frost' ||
        h.heroClass === 'assassin' ||
        h.heroClass === 'samurai';
      h.x = this.clampWorldX(plan.spawnX + (isFront ? 28 : -16));
      h.y = this.clampWorldY(plan.spawnY + offsetY);
      h.facing = 1;
      h.facingAngle = 0;
    });

    const cols = soldiers.length > 40 ? 9 : 4;
    const isRanged = soldiers[0]?.soldierType === 'archer';
    soldiers.forEach((s, i) => {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const spacingY = soldiers.length > 40 ? 27 : s.soldierType === 'cavalry' ? 42 : 34;
      const spacingX = soldiers.length > 40 ? 27 : s.soldierType === 'cavalry' ? 44 : 34;
      const baseX = isRanged ? plan.spawnX - 38 : plan.spawnX + 12;
      s.x = this.clampWorldX(baseX - row * spacingX);
      s.y = this.clampWorldY(plan.spawnY + (col - (cols - 1) / 2) * spacingY);
      s.facing = 1;
      s.facingAngle = 0;
    });
  }

  private computeAutoFlankWaypoints(
    spawnX: number,
    spawnY: number,
    targetCp: ControlPointState
  ): SquadWaypoint[] {
    const goNorth = spawnY <= this.worldHeight * 0.5;
    const flankY = goNorth ? this.deployMinY : this.deployMaxY;
    return [
      { x: Math.max(spawnX + 220, this.worldWidth * 0.34), y: flankY, action: 'flank', label: '包圍繞翼' },
      { x: Math.min(this.worldWidth - 300, targetCp.x + 120), y: flankY, action: 'flank', label: '側翼切入' },
    ];
  }

  private spawnEnemies(quest: Quest) {
    const laneYs = [this.worldHeight * 0.5, this.worldHeight * 0.21, this.worldHeight * 0.79];
    let laneCursor = 0;
    const isLarge = Boolean(quest.largeScale);

    for (const wave of quest.waves) {
      const sprite =
        wave.sprite ||
        (wave.isBoss
          ? 'assets/sprites/chibi_enemy_boss.png'
          : wave.attackRange > 100
          ? 'assets/sprites/chibi_enemy_ranged.png'
          : 'assets/sprites/chibi_enemy_melee.png');
      const sheet = this.spriteToRig(sprite);
      this.loadImage(sprite);
      this.loadImage(sheet);

      const isRanged = wave.attackRange > 100;
      const cols = isLarge ? 9 : 4;
      const stepX = isLarge ? 27 : 38;
      const stepY = isLarge ? 27 : 34;
      for (let i = 0; i < wave.count; i++) {
        const baseLaneY = wave.isBoss && wave.count === 1 ? laneYs[0] : laneYs[laneCursor % laneYs.length];
        const waveLaneCount = Math.ceil(i / laneYs.length);
        const row = Math.floor((isLarge ? waveLaneCount : i) / cols);
        const col = (isLarge ? waveLaneCount : i) % cols;
        const baseX = wave.isBoss
          ? this.worldWidth - 260
          : isRanged
          ? this.worldWidth - 220
          : this.worldWidth - (isLarge ? 720 : 370);
        const x = this.clampWorldX(baseX + row * stepX + (col % 2) * 8);
        const y = this.clampWorldY(baseLaneY + (col - (cols - 1) / 2) * stepY);

        this.units.push({
          uid: this.nextId('enemy'),
          statKey: `enemy_${wave.unitName}`,
          team: 'enemy',
          name: wave.unitName,
          isHero: Boolean(wave.isBoss),
          isBoss: wave.isBoss,
          heroClass: wave.heroClass,
          soldierType: wave.soldierType,
          squadId: 100 + (laneCursor % laneYs.length),
          sprite,
          sheet,
          animState: 'idle',
          animTime: Math.random() * 1.2,
          skillAnimTimer: 0,
          dustTimer: Math.random() * 0.25,
          x,
          y,
          z: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          moveVx: 0,
          moveVy: 0,
          mass: this.computeUnitMass({
            isHero: Boolean(wave.isBoss),
            isBoss: wave.isBoss,
            heroClass: wave.heroClass,
            soldierType: wave.soldierType,
          }),
          facing: -1,
          facingAngle: Math.PI,
          hp: wave.hp,
          maxHp: wave.hp,
          atk: wave.atk,
          def: wave.def,
          attackRange: wave.attackRange,
          moveSpeed: wave.moveSpeed,
          attackCooldown: isRanged ? 1.25 : wave.soldierType === 'sword' ? 0.85 : 1.08,
          attackTimer: Math.random() * 0.45,
          skillCooldown: wave.isBoss ? 8.5 : 0,
          skillTimer: wave.isBoss ? 4.0 : 0,
          color: wave.color,
          walkPhase: Math.random() * Math.PI * 2,
          hitFlash: 0,
          hitStagger: 0,
          hitAngle: 0,
          attackAnim: 0,
          deathTimer: 0,
          dead: false,
          waypointIdx: 0,
          reachedTargetPoint: false,
          isParkedAtPoint: false,
          engageLatchTimer: 0,
          engagedTargetUid: null,
          shieldRaised: wave.soldierType === 'shield',
          blockRecoil: 0,
          chargeSpeed: 0,
          chargeCooldown: 0,
          stunTimer: 0,
          freezeTimer: 0,
          frostSlowTimer: 0,
          bossTelegraphTimer: 0,
          bossSkillPending: false,
          feintTimer: -1,
          encircled: false,
          encircledTimer: 0,
          engagedBy: {},
        });
        laneCursor += 1;
      }
    }
  }

  // ===== Planning & Camera API =====

  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    if (this.customScreenToWorld) {
      const hit = this.customScreenToWorld(sx, sy);
      if (hit) return hit;
    }
    return {
      x: (sx - this.viewWidth * 0.5) / this.cameraZoom + this.camCenterX,
      y: (sy - this.viewHeight * 0.5) / this.cameraZoom + this.camCenterY,
    };
  }

  panBy(dsx: number, dsy: number) {
    this.autoCamera = false;
    this.focusedHeroId = null;
    this.camCenterX = Math.max(
      200,
      Math.min(this.worldWidth - 200, this.camCenterX - dsx / this.cameraZoom)
    );
    this.camCenterY = Math.max(
      140,
      Math.min(this.worldHeight - 140, this.camCenterY - dsy / (this.cameraZoom * 0.78))
    );
  }

  zoomAt(deltaZoom: number, sx: number, sy: number) {
    const before = this.screenToWorld(sx, sy);
    const minZoom = this.isLargeBattle ? 0.34 : 0.52;
    this.cameraZoom = Math.max(minZoom, Math.min(1.45, this.cameraZoom + deltaZoom));
    const after = this.screenToWorld(sx, sy);
    this.camCenterX = Math.max(
      200,
      Math.min(this.worldWidth - 200, this.camCenterX + (before.x - after.x))
    );
    this.camCenterY = Math.max(
      140,
      Math.min(this.worldHeight - 140, this.camCenterY + (before.y - after.y))
    );
    if (this.phase === 'fighting') this.autoCamera = false;
  }

  setAutoCamera(enabled: boolean) {
    this.autoCamera = enabled;
    if (enabled) {
      this.focusedHeroId = null;
      if (this.phase === 'planning') {
        this.camCenterX = this.worldWidth * 0.5;
        this.camCenterY = this.worldHeight * 0.5;
        this.cameraZoom = this.isLargeBattle ? 0.39 : 0.57;
      }
    }
  }

  focusHero(heroId: string | null) {
    this.focusedHeroId = heroId;
    if (heroId) {
      this.autoCamera = false;
    }
  }

  selectSquad(squadId: number | null) {
    this.selectedSquadId = squadId;
  }

  setActiveWaypointAction(action: WaypointAction) {
    this.activeWaypointAction = action;
  }

  addSquadWaypoint(squadId: number, wp: SquadWaypoint) {
    if (this.phase !== 'planning') return;
    const plan = this.plans[squadId];
    if (!plan) return;
    if (plan.waypoints.length >= 5) {
      plan.waypoints.shift();
    }
    plan.waypoints.push(wp);
  }

  removeLastWaypoint(squadId: number) {
    if (this.phase !== 'planning') return;
    const plan = this.plans[squadId];
    if (plan && plan.waypoints.length > 0) {
      plan.waypoints.pop();
    }
  }

  setSquadStance(squadId: number, stance: SquadOrderStance) {
    if (this.phase !== 'planning' && this.phase !== 'fighting') return;
    const plan = this.plans[squadId];
    if (!plan) return;
    plan.stance = stance;
    const cp = this.controlPoints.find((c) => c.id === plan.targetPointId);
    if (this.phase === 'planning' && stance === 'flank' && cp && plan.waypoints.length === 0) {
      plan.waypoints = this.computeAutoFlankWaypoints(plan.spawnX, plan.spawnY, cp);
    }
    if (this.phase === 'fighting') {
      this.audio.playStanceSwitch();
      const stanceName =
        stance === 'assault' ? '突擊' : stance === 'hold' ? '固守' : stance === 'flank' ? '包抄' : '齊射';
      this.pushCombatLog(`第${squadId + 1}隊切換姿態 →【${stanceName}】`, '#7dd3fc');
    }
  }

  issueLiveSquadRally(squadId: number, wx: number, wy: number, targetPointId?: string | null): boolean {
    if (this.phase !== 'fighting') return false;
    const plan = this.plans[squadId];
    if (!plan) return false;

    const rx = this.clampWorldX(wx);
    const ry = this.clampWorldY(wy);
    const wpAction: WaypointAction =
      plan.stance === 'flank' ? 'flank' : plan.stance === 'hold' ? 'hold' : 'assault';
    const cp = targetPointId ? this.controlPoints.find((c) => c.id === targetPointId) : null;

    plan.waypoints = [
      {
        x: rx,
        y: ry,
        action: wpAction,
        cpId: targetPointId ?? undefined,
        label: cp?.name,
      },
    ];
    if (targetPointId !== undefined) {
      plan.targetPointId = targetPointId;
    }

    for (const u of this.units) {
      if (u.team === 'ally' && u.squadId === squadId && u.hp > 0) {
        u.waypointIdx = 0;
        u.reachedTargetPoint = false;
        u.isParkedAtPoint = false;
        u.engageLatchTimer = 0;
        u.feintTimer = -1;
      }
    }

    const squadColor = ['#38bdf8', '#fbbf24', '#34d399'][squadId % 3];
    this.rallyMarkers.push({
      squadId,
      x: rx,
      y: ry,
      color: squadColor,
      life: 2.4,
      maxLife: 2.4,
    });
    this.shockwaves.push({
      x: rx,
      y: ry,
      radius: 10,
      maxRadius: 72,
      color: squadColor,
      life: 0.48,
      maxLife: 0.48,
      lineWidth: 4,
    });
    this.audio.playRallyOrder();
    this.pushCombatLog(
      cp ? `第${squadId + 1}隊奉命轉進【${cp.name}】` : `第${squadId + 1}隊奉命向指定點集結`,
      squadColor
    );
    return true;
  }

  assignSquadTargetPoint(squadId: number, pointId: string) {
    if (this.phase !== 'planning') return;
    const plan = this.plans[squadId];
    const cp = this.controlPoints.find((c) => c.id === pointId);
    if (!plan || !cp) return;
    plan.targetPointId = pointId;
    if (plan.stance === 'flank' && plan.waypoints.length === 0) {
      plan.waypoints = this.computeAutoFlankWaypoints(plan.spawnX, plan.spawnY, cp);
    }
  }

  clearSquadWaypoints(squadId: number) {
    if (this.phase !== 'planning') return;
    const plan = this.plans[squadId];
    if (plan) plan.waypoints = [];
  }

  handleCanvasPointerDown(sx: number, sy: number): boolean {
    const radar = getRadarRect(this.viewWidth);
    if (sx >= radar.x && sx <= radar.x + radar.w && sy >= radar.y && sy <= radar.y + radar.h) {
      this.autoCamera = false;
      this.camCenterX = ((sx - radar.x) / radar.w) * this.worldWidth;
      this.camCenterY = ((sy - radar.y) / radar.h) * this.worldHeight;
      return true;
    }

    if (this.phase === 'fighting') {
      if (this.selectedSquadId !== null) {
        const { x: wx, y: wy } = this.screenToWorld(sx, sy);
        for (const cp of this.controlPoints) {
          if (Math.hypot(wx - cp.x, wy - cp.y) <= cp.radius + 24) {
            return this.issueLiveSquadRally(this.selectedSquadId, cp.x, cp.y, cp.id);
          }
        }
      }
      return false;
    }

    if (this.phase !== 'planning') return false;

    const { x: wx, y: wy } = this.screenToWorld(sx, sy);

    // 1. Click near any squad spawn badge / cluster
    for (const plan of Object.values(this.plans)) {
      if (
        Math.hypot(wx - plan.spawnX, wy - (plan.spawnY - 40)) <= 68 ||
        Math.hypot(wx - plan.spawnX, wy - plan.spawnY) <= 62
      ) {
        this.selectedSquadId = plan.squadId;
        this.draggingSquadId = plan.squadId;
        return true;
      }
    }

    if (this.selectedSquadId === null) return false;
    const activePlan = this.plans[this.selectedSquadId];
    if (!activePlan) return false;

    // 2. Click a Control Point -> feint/flank chains a waypoint; assault/hold sets targetPointId
    for (const cp of this.controlPoints) {
      if (Math.hypot(wx - cp.x, wy - cp.y) <= cp.radius + 20) {
        if (this.activeWaypointAction === 'feint' || this.activeWaypointAction === 'flank') {
          this.addSquadWaypoint(this.selectedSquadId, {
            x: cp.x,
            y: cp.y,
            action: this.activeWaypointAction,
            cpId: cp.id,
            label: cp.name,
          });
        } else {
          this.assignSquadTargetPoint(this.selectedSquadId, cp.id);
        }
        return true;
      }
    }

    // 3. Inside ally deployment zone -> quick relocate squad spawn
    if (wx >= 70 && wx <= this.deployMaxX + 20 && wy >= 90 && wy <= this.worldHeight - 90) {
      activePlan.spawnX = Math.max(this.deployMinX, Math.min(this.deployMaxX, wx));
      activePlan.spawnY = Math.max(this.deployMinY, Math.min(this.deployMaxY, wy));
      this.rebuildSquadFormation(activePlan.squadId);
      this.draggingSquadId = activePlan.squadId;
      return true;
    }

    // 4. Outside deploy zone -> add tactical waypoint with active action
    if (wx > this.deployMaxX + 20 && wx < this.worldWidth - 70 && wy > 90 && wy < this.worldHeight - 90) {
      this.addSquadWaypoint(this.selectedSquadId, {
        x: wx,
        y: wy,
        action: this.activeWaypointAction,
      });
      return true;
    }

    return false;
  }

  handleCanvasPointerMove(sx: number, sy: number) {
    if (this.phase !== 'planning' || this.draggingSquadId === null) return;
    const plan = this.plans[this.draggingSquadId];
    if (!plan) return;
    const { x: wx, y: wy } = this.screenToWorld(sx, sy);
    plan.spawnX = Math.max(this.deployMinX, Math.min(this.deployMaxX, wx));
    plan.spawnY = Math.max(this.deployMinY, Math.min(this.deployMaxY, wy));
    this.rebuildSquadFormation(plan.squadId);
  }

  handleCanvasPointerUp() {
    this.draggingSquadId = null;
  }

  handleCanvasRightClick(sx: number, sy: number): boolean {
    if (this.phase !== 'fighting' || this.selectedSquadId === null) return false;
    const { x: wx, y: wy } = this.screenToWorld(sx, sy);
    for (const cp of this.controlPoints) {
      if (Math.hypot(wx - cp.x, wy - cp.y) <= cp.radius + 24) {
        return this.issueLiveSquadRally(this.selectedSquadId, cp.x, cp.y, cp.id);
      }
    }
    return this.issueLiveSquadRally(this.selectedSquadId, wx, wy, null);
  }

  startBattle() {
    if (this.phase !== 'planning') return;
    this.phase = 'fighting';
    this.paused = false;
    this.draggingSquadId = null;
    this.autoCamera = true;
    this.audio.playHorn();
    this.showBanner('全軍出擊！奪取戰略據點・擊潰敵陣！', 2.8);
    this.pushCombatLog('戰鼓擂響，全軍開拔接戰！', '#fde68a');
  }

  togglePause() {
    if (this.phase !== 'fighting') return;
    this.paused = !this.paused;
  }

  setAutoSkill(enabled: boolean) {
    this.autoSkill = enabled;
  }

  manualCastHeroSkill(heroId: string): boolean {
    if (this.phase !== 'fighting') return false;
    const hero = this.units.find(
      (u) => u.team === 'ally' && u.isHero && u.heroId === heroId && u.hp > 0
    );
    if (!hero || hero.skillCooldown <= 0 || hero.skillTimer < hero.skillCooldown) {
      return false;
    }
    const aliveUnits = this.units.filter((u) => u.hp > 0);
    this.castHeroSkill(hero, aliveUnits);
    return true;
  }

  issueBattleOrder(order: BattleOrderId): boolean {
    if (this.phase !== 'fighting' || this.orderCooldown > 0) return false;
    this.activeOrder = order;
    this.orderTimer = 5.5;
    this.orderCooldown = 16.0;
    this.allyMorale = Math.min(100, this.allyMorale + 4);
    this.audio.playWarDrum();
    const msg =
      order === 'charge'
        ? '🎺 號令【全軍突擊】！全軍移速 +25%・鐵騎蓄力加速！'
        : order === 'hold_line'
        ? '🛡️ 號令【鐵壁固守】！全軍防禦 +35%・盾牌格擋率大幅提升！'
        : '🔥 號令【集火齊射】！遠程攻速大幅提升・全軍暴擊 +20%！';
    this.showBanner(msg, 3.0);
    this.pushCombatLog(msg, '#34d399');
    return true;
  }

  skipOutro() {
    if (this.phase === 'outro' && !this.finished) {
      this.finalizeBattleResult();
    }
  }

  // ===== Simulation Update =====

  update(rawDt: number) {
    const dtReal = Math.min(0.05, rawDt);

    if (this.phase === 'planning') {
      this.elapsedSec += dtReal;
      for (const u of this.units) {
        u.animTime += dtReal;
      }
      return;
    }

    if (this.finished) return;

    if (this.phase === 'outro') {
      this.updateOutro(dtReal);
      return;
    }

    if (this.paused) {
      this.updateCameraAndShake(dtReal);
      return;
    }

    if (this.hitstopCooldown > 0) {
      this.hitstopCooldown = Math.max(0, this.hitstopCooldown - dtReal);
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dtReal);
      this.updateCameraAndShake(dtReal);
      return;
    }

    const dt = dtReal * BASE_BATTLE_PACE * this.speedMultiplier;
    this.elapsedSec += dt;

    if (this.orderCooldown > 0) {
      this.orderCooldown = Math.max(0, this.orderCooldown - dtReal);
    }
    if (this.orderTimer > 0) {
      this.orderTimer = Math.max(0, this.orderTimer - dtReal);
      if (this.orderTimer === 0) this.activeOrder = null;
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dtReal;
      if (this.bannerTimer <= 0) this.bannerMessage = null;
    }

    if (this.cutIn) {
      this.cutIn.timer -= dtReal;
      if (this.cutIn.timer <= 0) this.cutIn = null;
    }

    this.updateControlPoints(dt);

    const buffState = this.computeTeamBuffs();
    const aliveUnits = this.units.filter((u) => u.hp > 0);

    this.spatialGrid.clear();
    this.unitIdxMap.clear();
    this.uidUnitMap.clear();
    for (let i = 0; i < aliveUnits.length; i++) {
      const u = aliveUnits[i];
      this.spatialGrid.insert(u);
      this.unitIdxMap.set(u, i);
      this.uidUnitMap.set(u.uid, u);
    }

    for (const u of this.units) {
      if (u.hp <= 0) {
        if (u.deathTimer > 0) {
          u.hitFlash = Math.max(0, u.hitFlash - dt);
          u.hitStagger = Math.max(0, u.hitStagger - dt);
          this.integrateUnitKnockback(u, dt, true);
          u.deathTimer = Math.max(0, u.deathTimer - dt);
          if (u.deathTimer === 0) u.dead = true;
        }
        continue;
      }

      u.hitFlash = Math.max(0, u.hitFlash - dt);
      u.hitStagger = Math.max(0, u.hitStagger - dt);
      u.attackAnim = Math.max(0, u.attackAnim - dt);
      u.skillAnimTimer = Math.max(0, u.skillAnimTimer - dt);
      u.parryTimer = Math.max(0, (u.parryTimer ?? 0) - dt);
      u.blockRecoil = Math.max(0, u.blockRecoil - dt);
      u.chargeCooldown = Math.max(0, u.chargeCooldown - dt);
      u.stunTimer = Math.max(0, u.stunTimer - dt);
      u.freezeTimer = Math.max(0, u.freezeTimer - dt);
      u.frostSlowTimer = Math.max(0, u.frostSlowTimer - dt);
      u.engageLatchTimer = Math.max(0, u.engageLatchTimer - dt);
      u.attackTimer += dt;
      u.animTime += dt;
      u.dustTimer -= dt;

      // Update encirclement engagement timers
      const activeEngKeys: number[] = [];
      for (const kStr of Object.keys(u.engagedBy)) {
        const k = Number(kStr);
        const rec = u.engagedBy[k];
        rec.timer -= dt;
        if (rec.timer <= 0) {
          delete u.engagedBy[k];
        } else {
          activeEngKeys.push(k);
        }
      }
      let flankAngleTriggered = false;
      if (activeEngKeys.length >= 2) {
        flankAngleTriggered = true;
      }
      const wasEncircled = u.encircled;
      if (flankAngleTriggered) {
        u.encircled = true;
        u.encircledTimer = 2.2;
        if (!wasEncircled && (!this.isLargeBattle || u.isHero || u.isBoss || Math.random() < 0.15)) {
          this.texts.push({
            x: u.x,
            y: u.y,
            z: u.isHero ? 74 : 54,
            text: '被包圍!',
            color: '#f97316',
            life: 0.95,
            maxLife: 0.95,
            big: true,
          });
        }
      } else if (u.encircledTimer > 0) {
        u.encircledTimer = Math.max(0, u.encircledTimer - dt);
        if (u.encircledTimer === 0) u.encircled = false;
      }

      this.integrateUnitKnockback(u, dt, true);

      if (u.freezeTimer > 0) {
        const freezeDamp = Math.exp(-12 * dt);
        u.moveVx *= freezeDamp;
        u.moveVy *= freezeDamp;
        u.animState = 'idle';
        u.chargeSpeed = 0;
        if (Math.random() < dt * 4.5 && this.particles.length < 360) {
          this.particles.push({
            x: u.x + (Math.random() - 0.5) * 20,
            y: u.y + (Math.random() - 0.5) * 14,
            z: 6 + Math.random() * 24,
            vx: (Math.random() - 0.5) * 14,
            vy: (Math.random() - 0.5) * 10,
            vz: -12 - Math.random() * 14,
            size: 3.2,
            color: '#a5f3fc',
            life: 0.45,
            maxLife: 0.45,
            kind: 'ice',
          });
        }
        continue;
      }

      if (u.stunTimer > 0 || u.z > 4) {
        const stunDamp = Math.exp(-8 * dt);
        u.moveVx *= stunDamp;
        u.moveVy *= stunDamp;
        u.animState = 'idle';
        continue;
      }

      if (u.isBoss) {
        if (u.bossSkillPending) {
          u.bossTelegraphTimer -= dt;
          if (Math.random() < dt * 16 && this.particles.length < 340) {
            const ang = Math.random() * Math.PI * 2;
            const distR = 95 + Math.random() * 50;
            this.particles.push({
              x: u.x + Math.cos(ang) * distR,
              y: u.y + Math.sin(ang) * distR,
              z: 6 + Math.random() * 14,
              vx: -Math.cos(ang) * 95,
              vy: -Math.sin(ang) * 95,
              vz: 38 + Math.random() * 35,
              size: 3.4,
              color: Math.random() < 0.5 ? '#ef4444' : '#f97316',
              life: 0.42,
              maxLife: 0.42,
              kind: 'ember',
            });
          }
          if (u.bossTelegraphTimer <= 0) {
            u.bossSkillPending = false;
            this.executeBossSlam(u);
          }
          u.animState = 'attack';
          continue;
        }
        if (u.skillCooldown > 0) {
          u.skillTimer = Math.min(u.skillCooldown, u.skillTimer + dt);
          if (u.skillTimer >= u.skillCooldown) {
            let nearbyCount = 0;
            this.spatialGrid.queryRadius(u.x, u.y, 170, (a) => {
              if (a.team === 'ally' && Math.hypot(a.x - u.x, a.y - u.y) <= 170) {
                nearbyCount += 1;
              }
            });
            if (nearbyCount >= 2) {
              u.skillTimer = 0;
              u.bossSkillPending = true;
              u.bossTelegraphTimer = 1.0;
              this.audio.playBossTelegraph();
              this.pushCombatLog(`⚠️ ${u.name} 正在蓄力毀滅震擊！`, '#f97316');
              continue;
            }
          }
        }
      }

      if (u.team === 'ally' && u.isHero && u.skillCooldown > 0) {
        u.skillTimer = Math.min(u.skillCooldown, u.skillTimer + dt);
        if (u.skillTimer >= u.skillCooldown) {
          if (!u.skillReadyNotified && !this.autoSkill) {
            u.skillReadyNotified = true;
            this.audio.playHeroReady();
          }
          if (this.autoSkill) {
            const nearEnemy = this.findBestTarget(u, aliveUnits);
            if (nearEnemy && Math.hypot(nearEnemy.x - u.x, nearEnemy.y - u.y) <= 460) {
              this.castHeroSkill(u, aliveUnits);
            }
          }
        } else {
          u.skillReadyNotified = false;
        }
      }

      this.updateUnitMovementAndCombat(u, aliveUnits, buffState, dt);
    }

    const count = aliveUnits.length;
    const minHeroDist = this.isLargeBattle ? 32 : 30;
    const minCavDist = this.isLargeBattle ? 22 : 28;
    const minSolDist = this.isLargeBattle ? 17 : 22;
    for (let i = 0; i < count; i++) {
      const a = aliveUnits[i];
      if (a.z > 12) continue;
      this.spatialGrid.queryRadius(a.x, a.y, 34, (b) => {
        const j = this.unitIdxMap.get(b) ?? -1;
        if (j <= i || b.z > 12) return;
        const minDist =
          a.isHero || b.isHero
            ? minHeroDist
            : this.isCavalryUnit(a) || this.isCavalryUnit(b)
            ? minCavDist
            : minSolDist;
        const dx = b.x - a.x;
        const dy = (b.y - a.y) * 1.25;
        const distSq = dx * dx + dy * dy;
        if (distSq > 0.01 && distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const overlap = (minDist - dist) * 0.3;
          const invA = 1 / Math.max(0.5, a.mass);
          const invB = 1 / Math.max(0.5, b.mass);
          const invSum = invA + invB;
          const shareA = (invA / invSum) * 2;
          const shareB = (invB / invSum) * 2;
          const pushX = (dx / dist) * overlap;
          const pushY = (dy / dist) * overlap * 0.8;
          a.x = this.clampWorldX(a.x - pushX * shareA);
          b.x = this.clampWorldX(b.x + pushX * shareB);
          a.y = this.clampWorldY(a.y - pushY * shareA);
          b.y = this.clampWorldY(b.y + pushY * shareB);
        }
      });
    }

    // Soft keep-out from 3D camp structures at control point centers so units ring around buildings
    const minCampStructRadius = 30;
    for (let i = 0; i < count; i++) {
      const u = aliveUnits[i];
      if (u.z > 12) continue;
      for (const cp of this.controlPoints) {
        const dx = u.x - cp.x;
        const dy = u.y - cp.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < minCampStructRadius * minCampStructRadius) {
          const dist = Math.sqrt(distSq);
          const push = (minCampStructRadius - dist) * 0.45;
          const nx = dist > 0.1 ? dx / dist : u.team === 'ally' ? -1 : 1;
          const ny = dist > 0.1 ? dy / dist : 0;
          u.x = this.clampWorldX(u.x + nx * push);
          u.y = this.clampWorldY(u.y + ny * push);
        }
      }
    }

    this.updateProjectiles(aliveUnits, dt);
    this.updateMeteors(aliveUnits, dt);
    this.updateVfxAndParticles(dt);
    this.updateCameraAndShake(dtReal);
    this.checkBattleEnd();
  }

  private computeTeamBuffs() {
    const allyCp = this.controlPoints.filter((c) => c.owner === 'ally');
    const enemyCp = this.controlPoints.filter((c) => c.owner === 'enemy');

    const allyBanner = allyCp.some((c) => c.type === 'banner');
    const enemyBanner = enemyCp.some((c) => c.type === 'banner');

    const allyTower = allyCp.some((c) => c.type === 'watchtower');
    const enemyTower = enemyCp.some((c) => c.type === 'watchtower');

    const allyKeep = allyCp.some((c) => c.type === 'stronghold');
    const enemyKeep = enemyCp.some((c) => c.type === 'stronghold');

    const allyForge = allyCp.some((c) => c.type === 'forge');
    const enemyForge = enemyCp.some((c) => c.type === 'forge');

    const allyMoraleAtk = this.allyMorale >= 70 ? 1.15 : this.allyMorale <= 25 ? 0.92 : 1.0;
    const enemyMoraleAtk = this.enemyMorale >= 70 ? 1.15 : this.enemyMorale <= 25 ? 0.92 : 1.0;

    const allyMoraleSpd = this.allyMorale >= 70 ? 1.14 : this.allyMorale <= 25 ? 0.88 : 1.0;
    const enemyMoraleSpd = this.enemyMorale >= 70 ? 1.14 : this.enemyMorale <= 25 ? 0.88 : 1.0;

    const orderMoveMult = this.activeOrder === 'charge' ? 1.25 : 1.0;
    const orderDefMult = this.activeOrder === 'hold_line' ? 1.35 : 1.0;
    const orderBlockBonus = this.activeOrder === 'hold_line' ? 0.18 : 0;
    const orderRangedCdMult = this.activeOrder === 'volley_focus' ? 0.72 : 1.0;
    const orderCritBonus = this.activeOrder === 'volley_focus' ? 0.2 : 0;

    return {
      allyAtkMult: (allyBanner ? 1.12 : 1) * allyMoraleAtk,
      enemyAtkMult: (enemyBanner ? 1.12 : 1) * enemyMoraleAtk,
      allyDefMult: (allyKeep ? 1.15 : 1) * orderDefMult,
      enemyDefMult: enemyKeep ? 1.15 : 1,
      allyRangeMult: allyTower ? 1.24 : 1,
      enemyRangeMult: enemyTower ? 1.24 : 1,
      allyCdMult: (allyTower ? 0.85 : 1) / allyMoraleSpd,
      enemyCdMult: (enemyTower ? 0.85 : 1) / enemyMoraleSpd,
      allyRangedCdMult: orderRangedCdMult,
      allyMoveMult: allyMoraleSpd * orderMoveMult,
      enemyMoveMult: enemyMoraleSpd,
      allyCritBonus: (allyForge ? 0.15 : 0) + orderCritBonus,
      enemyCritBonus: enemyForge ? 0.15 : 0,
      allyArmorPierceBonus: allyForge ? 0.18 : 0,
      enemyArmorPierceBonus: enemyForge ? 0.18 : 0,
      allyBlockBonus: orderBlockBonus,
      allyChargeBuildMult: this.activeOrder === 'charge' ? 1.5 : 1.0,
    };
  }

  private updateControlPoints(dt: number) {
    this.moraleTickTimer += dt;
    const doMoraleTick = this.moraleTickTimer >= 3.0;
    if (doMoraleTick) this.moraleTickTimer = 0;

    for (const cp of this.controlPoints) {
      let allyPower = 0;
      let enemyPower = 0;
      for (const u of this.units) {
        if (u.hp <= 0) continue;
        if (Math.hypot(u.x - cp.x, u.y - cp.y) <= cp.radius) {
          const w = u.isHero ? 2.5 : 1;
          if (u.team === 'ally') allyPower += w;
          else enemyPower += w;
        }
      }

      const diff = Math.max(-5, Math.min(5, allyPower - enemyPower));
      if (Math.abs(diff) > 0.2) {
        cp.captureProgress = Math.max(
          -100,
          Math.min(100, cp.captureProgress + diff * 11 * dt)
        );
      }

      const prevOwner = cp.owner;
      if (cp.captureProgress >= 65) cp.owner = 'ally';
      else if (cp.captureProgress <= -65) cp.owner = 'enemy';
      else if (Math.abs(cp.captureProgress) < 25) cp.owner = 'neutral';

      if (prevOwner !== cp.owner && cp.owner !== 'neutral') {
        const isAlly = cp.owner === 'ally';
        this.audio.playPointCapture(isAlly);
        this.showBanner(
          isAlly ? `🚩 我方佔領【${cp.name}】！${cp.effectDesc}` : `⚠️ 敵軍奪走【${cp.name}】！`,
          2.8
        );
        this.pushCombatLog(
          isAlly ? `🚩 我方奪下據點【${cp.name}】` : `⚠️ 敵軍佔領據點【${cp.name}】`,
          isAlly ? '#38bdf8' : '#fb7185'
        );
        this.shockwaves.push({
          x: cp.x,
          y: cp.y,
          radius: 16,
          maxRadius: cp.radius + 25,
          color: isAlly ? '#38bdf8' : '#f43f5e',
          life: 0.6,
          maxLife: 0.6,
        });
        if (isAlly) {
          this.allyMorale = Math.min(100, this.allyMorale + 10);
          this.enemyMorale = Math.max(10, this.enemyMorale - 6);
        } else {
          this.enemyMorale = Math.min(100, this.enemyMorale + 10);
          this.allyMorale = Math.max(10, this.allyMorale - 6);
        }
      }

      if (cp.owner !== 'neutral') {
        if (cp.type === 'watchtower') {
          cp.fireTimer -= dt;
          if (cp.fireTimer <= 0) {
            cp.fireTimer = 2.8;
            const targets = this.units.filter(
              (u) =>
                u.team !== cp.owner &&
                u.hp > 0 &&
                Math.hypot(u.x - cp.x, u.y - cp.y) <= 360
            );
            if (targets.length > 0) {
              const tgt = targets[Math.floor(Math.random() * targets.length)];
              this.spawnParabolicProjectile(
                cp.x,
                cp.y,
                52,
                tgt.x,
                tgt.y,
                22,
                460,
                cp.owner,
                'tower',
                `tower_${cp.id}`,
                32,
                'tower_arrow',
                cp.owner === 'ally' ? '#38bdf8' : '#f43f5e'
              );
            }
          }
        } else if (cp.type === 'supply') {
          cp.healTimer -= dt;
          if (cp.healTimer <= 0) {
            cp.healTimer = 1.6;
            for (const u of this.units) {
              if (u.team === cp.owner && u.hp > 0 && u.hp < u.maxHp) {
                const near = Math.hypot(u.x - cp.x, u.y - cp.y) <= cp.radius * 2.2;
                const heal = Math.round(u.maxHp * (near ? 0.05 : 0.02));
                if (heal > 0) {
                  u.hp = Math.min(u.maxHp, u.hp + heal);
                  if (near && this.particles.length < 280) {
                    this.particles.push({
                      x: u.x + (Math.random() - 0.5) * 14,
                      y: u.y,
                      z: 10,
                      vx: 0,
                      vy: 0,
                      vz: 28,
                      size: 3,
                      color: '#4ade80',
                      life: 0.45,
                      maxLife: 0.45,
                      kind: 'heal',
                    });
                  }
                }
              }
            }
          }
        }

        if (doMoraleTick && (cp.type === 'banner' || cp.type === 'stronghold')) {
          if (cp.owner === 'ally') this.allyMorale = Math.min(100, this.allyMorale + 1.5);
          else this.enemyMorale = Math.min(100, this.enemyMorale + 1.5);
        }
      }
    }

    if (doMoraleTick) {
      let allyAlive = 0;
      let allyEnc = 0;
      let enemyAlive = 0;
      let enemyEnc = 0;
      for (const u of this.units) {
        if (u.hp <= 0) continue;
        if (u.team === 'ally') {
          allyAlive += 1;
          if (u.encircled) allyEnc += 1;
        } else {
          enemyAlive += 1;
          if (u.encircled) enemyEnc += 1;
        }
      }
      if (allyAlive > 0 && allyEnc / allyAlive > 0.2) {
        this.allyMorale = Math.max(8, this.allyMorale - COMBAT_BALANCE.encircled.moraleDrainPerSec * 3);
      }
      if (enemyAlive > 0 && enemyEnc / enemyAlive > 0.2) {
        this.enemyMorale = Math.max(8, this.enemyMorale - COMBAT_BALANCE.encircled.moraleDrainPerSec * 3);
      }
    }
  }

  private findBestTarget(u: BattleUnit, aliveUnits: BattleUnit[]): BattleUnit | null {
    const plan = u.team === 'ally' && u.squadId !== undefined ? this.plans[u.squadId] : null;
    let best: BattleUnit | null = null;
    let bestScore = Infinity;

    const scoreCandidate = (other: BattleUnit) => {
      if (other.team === u.team || other.hp <= 0) return;
      const dist = Math.hypot(other.x - u.x, other.y - u.y);
      let score = dist;

      if (
        (this.isCavalryUnit(u) || plan?.stance === 'flank') &&
        (other.soldierType === 'archer' ||
          other.heroClass === 'mage' ||
          other.heroClass === 'ranger' ||
          other.heroClass === 'healer')
      ) {
        score -= 115;
      }
      if (
        u.heroClass === 'assassin' &&
        (other.soldierType === 'archer' ||
          other.heroClass === 'mage' ||
          other.heroClass === 'ranger' ||
          other.heroClass === 'healer' ||
          other.isBoss)
      ) {
        score -= 190;
      }
      if (u.soldierType === 'archer' && other.soldierType !== 'shield') {
        score -= 40;
      }
      if (other.feintTimer > 0) {
        score -= 70;
      }

      if (score < bestScore) {
        bestScore = score;
        best = other;
      }
    };

    const localRadius = Math.max(280, u.attackRange + 90);
    this.spatialGrid.queryRadius(u.x, u.y, localRadius, scoreCandidate);
    if (best) return best;

    const stride = aliveUnits.length > 220 ? 3 : 1;
    const offset = stride > 1 ? Math.floor(Math.random() * stride) : 0;
    for (let i = offset; i < aliveUnits.length; i += stride) {
      scoreCandidate(aliveUnits[i]);
    }
    return best;
  }

  private turnTowards(current: number, target: number, maxStep: number): number {
    const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
    if (Math.abs(diff) <= maxStep) return target;
    return Math.atan2(Math.sin(current + Math.sign(diff) * maxStep), Math.cos(current + Math.sign(diff) * maxStep));
  }

  private applyUnitFacing(u: BattleUnit, targetAngle: number, dt: number) {
    const turnRate = u.isBoss
      ? 5.0
      : this.isCavalryUnit(u)
      ? u.chargeSpeed > 0.45
        ? 4.4
        : 6.4
      : u.soldierType === 'shield' || u.heroClass === 'vanguard' || u.heroClass === 'frost'
      ? 7.2
      : 9.0;
    u.facingAngle = this.turnTowards(u.facingAngle, targetAngle, turnRate * dt);
    const cosF = Math.cos(u.facingAngle);
    if (cosF > 0.16) u.facing = 1;
    else if (cosF < -0.16) u.facing = -1;
  }

  private stepUnitVelocity(u: BattleUnit, desiredVx: number, desiredVy: number, dt: number) {
    const desiredSpd = Math.hypot(desiredVx, desiredVy);
    const isCav = this.isCavalryUnit(u);
    const isHeavy = u.mass >= 1.5;
    const accel = isCav ? 2.9 : isHeavy ? 4.2 : 5.6;
    const decel = isCav ? 4.4 : isHeavy ? 6.2 : 7.6;
    const rate = desiredSpd > 2 ? accel : decel;
    const blend = 1 - Math.exp(-rate * dt);

    u.moveVx += (desiredVx - u.moveVx) * blend;
    u.moveVy += (desiredVy - u.moveVy) * blend;

    const curSpd = Math.hypot(u.moveVx, u.moveVy);
    if (desiredSpd < 1 && curSpd < 3.5) {
      u.moveVx = 0;
      u.moveVy = 0;
    } else {
      u.x = this.clampWorldX(u.x + u.moveVx * dt);
      u.y = this.clampWorldY(u.y + u.moveVy * dt);
      u.walkPhase += dt * (curSpd * 0.18);
    }
  }

  private getControlPointSlot(u: BattleUnit, cp: ControlPointState): { x: number; y: number } {
    let hash = 2166136261;
    for (let i = 0; i < u.uid.length; i++) {
      hash ^= u.uid.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const norm = ((hash >>> 0) % 1000) / 1000;
    const isRanged = u.attackRange > 100;
    const baseFacing = u.team === 'ally' ? (isRanged ? Math.PI : 0) : isRanged ? 0 : Math.PI;
    const arcSpan = isRanged ? 1.55 : u.isHero ? 2.15 : 2.65;
    const angle = baseFacing + (norm - 0.5) * arcSpan;
    const radialJitter = (((hash >>> 12) % 100) / 100 - 0.5) * 12;
    const slotRadius = Math.max(
      40,
      Math.min(
        cp.radius * 0.79,
        (isRanged ? cp.radius * 0.7 : u.isHero ? Math.max(46, cp.radius * 0.55) : cp.radius * 0.61) + radialJitter
      )
    );
    return {
      x: this.clampWorldX(cp.x + Math.cos(angle) * slotRadius),
      y: this.clampWorldY(cp.y + Math.sin(angle) * slotRadius),
    };
  }

  private updateUnitMovementAndCombat(
    u: BattleUnit,
    aliveUnits: BattleUnit[],
    buff: ReturnType<BattleEngine['computeTeamBuffs']>,
    dt: number
  ) {
    const isAlly = u.team === 'ally';
    const atkMult = isAlly ? buff.allyAtkMult : buff.enemyAtkMult;
    const cdMult =
      (isAlly ? buff.allyCdMult : buff.enemyCdMult) * (u.frostSlowTimer > 0 ? 1.45 : 1.0);
    const moveMult =
      (isAlly ? buff.allyMoveMult : buff.enemyMoveMult) *
      (u.encircled ? COMBAT_BALANCE.encircled.moveMult : 1.0) *
      (u.frostSlowTimer > 0 ? 0.56 : 1.0);
    const isRanged = u.attackRange > 100;
    const effRange = u.attackRange * (isRanged ? (isAlly ? buff.allyRangeMult : buff.enemyRangeMult) : 1);

    const plan = isAlly && u.squadId !== undefined ? this.plans[u.squadId] : null;
    const nearestEnemy = this.findBestTarget(u, aliveUnits);
    const enemyDist = nearestEnemy ? Math.hypot(nearestEnemy.x - u.x, nearestEnemy.y - u.y) : Infinity;

    // Anti-cavalry spear brace counter
    if (u.soldierType === 'spear' && u.attackTimer >= u.attackCooldown * 0.5 && nearestEnemy) {
      const chargingCav = aliveUnits.find(
        (e) =>
          e.team !== u.team &&
          this.isCavalryUnit(e) &&
          e.chargeSpeed >= 0.55 &&
          Math.hypot(e.x - u.x, e.y - u.y) <= effRange + 18
      );
      if (chargingCav) {
        const angToCav = Math.atan2(chargingCav.y - u.y, chargingCav.x - u.x);
        if (Math.cos(angToCav - u.facingAngle) > 0.1) {
          this.triggerSpearAntiCavalry(u, chargingCav, atkMult);
          return;
        }
      }
    }

    let marchGoal: { x: number; y: number } | null = null;
    let marchCp: ControlPointState | null = null;
    let engageDistThreshold = 155;

    if (plan) {
      if (u.waypointIdx < plan.waypoints.length) {
        const wp = plan.waypoints[u.waypointIdx];
        const distToWp = Math.hypot(wp.x - u.x, wp.y - u.y);
        if (wp.action === 'feint') {
          const enterR = u.isParkedAtPoint ? 175 : 145;
          if (distToWp <= enterR) {
            u.isParkedAtPoint = true;
            if (u.feintTimer < 0) {
              u.feintTimer = 4.5;
            }
            u.feintTimer -= dt;
            engageDistThreshold = 230;
            if (u.feintTimer <= 0) {
              u.feintTimer = -1;
              u.isParkedAtPoint = false;
              u.waypointIdx += 1;
            }
          } else {
            u.isParkedAtPoint = false;
            marchGoal = wp;
            engageDistThreshold = 135;
          }
        } else if (distToWp <= 68) {
          u.isParkedAtPoint = false;
          u.waypointIdx += 1;
        } else {
          u.isParkedAtPoint = false;
          marchGoal = wp;
          engageDistThreshold = wp.action === 'flank' ? 75 : plan.stance === 'flank' ? 95 : 155;
        }
      }

      if (!marchGoal && plan.targetPointId && !u.reachedTargetPoint) {
        const cp = this.controlPoints.find((c) => c.id === plan.targetPointId);
        if (cp) {
          const distToCp = Math.hypot(cp.x - u.x, cp.y - u.y);
          if (cp.owner === 'ally' && distToCp <= cp.radius * 0.85) {
            u.reachedTargetPoint = true;
            u.isParkedAtPoint = false;
          } else {
            const slot = this.getControlPointSlot(u, cp);
            const distToSlot = Math.hypot(slot.x - u.x, slot.y - u.y);
            if (!u.isParkedAtPoint) {
              if (distToSlot <= 15 || (distToCp <= cp.radius * 0.82 && distToCp >= 33 && distToSlot <= 34)) {
                u.isParkedAtPoint = true;
              }
            } else if (distToCp > cp.radius * 0.92 || distToCp < 29 || distToSlot > 44) {
              u.isParkedAtPoint = false;
            }
            marchGoal = slot;
            marchCp = cp;
            engageDistThreshold =
              plan.stance === 'flank'
                ? 110
                : plan.stance === 'volley'
                ? effRange * 0.92
                : 185;
          }
        }
      }

      if (!marchGoal && plan.stance === 'hold' && plan.targetPointId) {
        const cp = this.controlPoints.find((c) => c.id === plan.targetPointId);
        if (cp && enemyDist > 260) {
          const distToCp = Math.hypot(cp.x - u.x, cp.y - u.y);
          const slot = this.getControlPointSlot(u, cp);
          const distToSlot = Math.hypot(slot.x - u.x, slot.y - u.y);
          if (u.isParkedAtPoint) {
            if (distToCp > cp.radius * 0.9 || distToSlot > 44) {
              u.isParkedAtPoint = false;
            }
          } else if (distToSlot <= 16 || (distToCp <= cp.radius * 0.82 && distToCp >= 33)) {
            u.isParkedAtPoint = true;
          }
          marchGoal = slot;
          marchCp = cp;
        }
      }
    } else if (!isAlly && !u.reachedTargetPoint) {
      const targetCp = this.controlPoints.find((c) => c.owner !== 'enemy');
      if (targetCp && enemyDist > 220) {
        const distToCp = Math.hypot(targetCp.x - u.x, targetCp.y - u.y);
        const slot = this.getControlPointSlot(u, targetCp);
        const distToSlot = Math.hypot(slot.x - u.x, slot.y - u.y);
        if (!u.isParkedAtPoint) {
          if (distToSlot <= 15 || (distToCp <= targetCp.radius * 0.82 && distToCp >= 33 && distToSlot <= 34)) {
            u.isParkedAtPoint = true;
          }
        } else if (distToCp > targetCp.radius * 0.92 || distToCp < 29 || distToSlot > 44) {
          u.isParkedAtPoint = false;
        }
        marchGoal = slot;
        marchCp = targetCp;
        engageDistThreshold = isRanged ? effRange * 0.9 : 190;
      } else {
        u.reachedTargetPoint = true;
        u.isParkedAtPoint = false;
      }
    }

    const baseEngageLimit = Math.max(effRange + 15, engageDistThreshold);
    const hysteresisBonus =
      nearestEnemy && u.engagedTargetUid === nearestEnemy.uid && u.engageLatchTimer > 0 ? 48 : 0;
    const shouldEngage =
      nearestEnemy && (enemyDist <= baseEngageLimit + hysteresisBonus || (!marchGoal && !u.isParkedAtPoint));

    if (shouldEngage && nearestEnemy) {
      u.engagedTargetUid = nearestEnemy.uid;
      u.engageLatchTimer = 0.85;
      u.isParkedAtPoint = false;

      const dx = nearestEnemy.x - u.x;
      const dy = nearestEnemy.y - u.y;
      const dist = Math.max(0.01, Math.hypot(dx, dy));
      this.applyUnitFacing(u, Math.atan2(dy, dx), dt);

      const tooCloseForVolley =
        u.soldierType === 'archer' &&
        plan?.stance === 'volley' &&
        dist < 95 &&
        u.attackTimer < u.attackCooldown * 0.85;

      if (tooCloseForVolley) {
        const rx = -dx / dist;
        const ry = -dy / dist;
        const kiteSpd = u.moveSpeed * 0.62 * moveMult;
        this.stepUnitVelocity(u, rx * kiteSpd, ry * kiteSpd, dt);
        u.animState = Math.hypot(u.moveVx, u.moveVy) > 5 ? 'walk' : 'idle';
        u.chargeSpeed = 0;
        return;
      }

      if (dist > effRange) {
        const isCavCharging = this.isCavalryUnit(u) && u.chargeCooldown <= 0;
        if (isCavCharging) {
          const prevCharge = u.chargeSpeed;
          const buildRate = 0.72 * (isAlly ? buff.allyChargeBuildMult : 1);
          u.chargeSpeed = Math.min(1, u.chargeSpeed + dt * buildRate);
          if (prevCharge < 0.6 && u.chargeSpeed >= 0.6) {
            this.audio.playCavalryCharge(this.getPanForX(u.x));
          }
        }
        const spd = u.moveSpeed * moveMult * (1 + u.chargeSpeed * 0.72);
        this.stepUnitVelocity(u, (dx / dist) * spd, (dy / dist) * spd, dt);
        u.animState = u.attackAnim > 0 ? 'attack' : Math.hypot(u.moveVx, u.moveVy) > 5 ? 'walk' : 'idle';
        this.emitDustIfReady(u);
        if (this.isCavalryUnit(u) && Math.random() < dt * 2.2) {
          this.audio.playHoofStep(this.getPanForX(u.x));
        }
        if (
          this.isCavalryUnit(u) &&
          u.chargeSpeed >= 0.65 &&
          this.battleDecals.length < 180 &&
          Math.random() < dt * 6.5
        ) {
          this.battleDecals.push({
            x: u.x - u.facing * 8,
            y: u.y + 4,
            angle: u.facingAngle,
            kind: 'hoof',
            color: '#451a03',
            scale: 1,
            life: 9,
            maxLife: 9,
          });
        }
      } else {
        if (this.isCavalryUnit(u) && u.chargeSpeed >= 0.65 && u.chargeCooldown <= 0) {
          this.executeCavalryChargeImpact(u, nearestEnemy, aliveUnits, atkMult);
          return;
        }

        const effCdMult = isRanged && isAlly ? cdMult * buff.allyRangedCdMult : cdMult;
        const engageStopDist = isRanged ? effRange : Math.max(22, effRange * 0.62);
        if (!isRanged && dist > engageStopDist && u.attackAnim <= 0 && u.attackTimer < u.attackCooldown * effCdMult) {
          const stepSpd = u.moveSpeed * moveMult * 0.78;
          this.stepUnitVelocity(u, (dx / dist) * stepSpd, (dy / dist) * stepSpd, dt);
        } else {
          this.stepUnitVelocity(u, 0, 0, dt);
        }

        if (u.soldierType === 'archer') {
          const volleyCd = u.attackCooldown * effCdMult;
          if (u.attackTimer >= volleyCd) {
            u.attackTimer = 0;
            u.attackAnim = 0.36;
            u.animState = 'attack';
            this.fireArcherVolleyShot(u, nearestEnemy, atkMult);
          } else {
            u.animState = u.attackAnim > 0 ? 'attack' : Math.hypot(u.moveVx, u.moveVy) > 8 ? 'walk' : 'idle';
          }
        } else if (u.attackTimer >= u.attackCooldown * effCdMult) {
          u.attackTimer = 0;
          u.attackAnim = 0.36;
          u.animState = 'attack';
          if (u.heroClass === 'healer') {
            const injured = aliveUnits
              .filter(
                (ally) =>
                  ally.team === u.team &&
                  ally.hp > 0 &&
                  ally.hp < ally.maxHp * 0.88 &&
                  Math.hypot(ally.x - u.x, ally.y - u.y) <= u.attackRange + 70
              )
              .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
            if (injured) {
              const healAmt = Math.round(u.atk * atkMult * 1.45);
              injured.hp = Math.min(injured.maxHp, injured.hp + healAmt);
              this.applyUnitFacing(u, Math.atan2(injured.y - u.y, injured.x - u.x), Math.max(dt, 0.14));
              this.texts.push({
                x: injured.x,
                y: injured.y,
                z: 52,
                text: `+${healAmt}`,
                color: '#fde047',
                life: 0.8,
                maxLife: 0.8,
              });
              for (let k = 0; k < 5; k++) {
                this.particles.push({
                  x: injured.x + (Math.random() - 0.5) * 28,
                  y: injured.y + (Math.random() - 0.5) * 18,
                  z: 10 + Math.random() * 24,
                  vx: (Math.random() - 0.5) * 18,
                  vy: (Math.random() - 0.5) * 12,
                  vz: 35 + Math.random() * 35,
                  size: 3.5,
                  color: k % 2 === 0 ? '#fde047' : '#4ade80',
                  life: 0.45,
                  maxLife: 0.45,
                  kind: 'heal',
                });
              }
            } else {
              this.performStandardAttack(u, nearestEnemy, atkMult, buff, aliveUnits);
            }
          } else {
            this.performStandardAttack(u, nearestEnemy, atkMult, buff, aliveUnits);
          }
        } else {
          u.animState = u.attackAnim > 0 ? 'attack' : Math.hypot(u.moveVx, u.moveVy) > 8 ? 'walk' : 'idle';
        }
      }
    } else if (marchGoal) {
      if ((marchCp || u.isParkedAtPoint) && u.isParkedAtPoint) {
        this.stepUnitVelocity(u, 0, 0, dt);
        const standAngle = nearestEnemy
          ? Math.atan2(nearestEnemy.y - u.y, nearestEnemy.x - u.x)
          : isAlly
          ? 0
          : Math.PI;
        this.applyUnitFacing(u, standAngle, dt);
        u.animState = 'idle';
        u.chargeSpeed = Math.max(0, u.chargeSpeed - dt * 1.4);
      } else {
        const dx = marchGoal.x - u.x;
        const dy = marchGoal.y - u.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 8) {
          this.stepUnitVelocity(u, 0, 0, dt);
          u.animState = 'idle';
          u.chargeSpeed = Math.max(0, u.chargeSpeed - dt * 1.4);
        } else {
          this.applyUnitFacing(u, Math.atan2(dy, dx), dt);
          if (this.isCavalryUnit(u) && u.chargeCooldown <= 0 && dist > 60) {
            u.chargeSpeed = Math.min(0.85, u.chargeSpeed + dt * 0.45);
          } else if (dist <= 60) {
            u.chargeSpeed = Math.max(0, u.chargeSpeed - dt * 1.1);
          }
          const approachEase = dist < 36 ? Math.max(0.32, dist / 36) : 1.0;
          const spd = u.moveSpeed * moveMult * (1 + u.chargeSpeed * 0.45) * approachEase;
          this.stepUnitVelocity(u, (dx / dist) * spd, (dy / dist) * spd, dt);
          u.animState = Math.hypot(u.moveVx, u.moveVy) > 5 ? 'walk' : 'idle';
          this.emitDustIfReady(u);
        }
      }
    } else {
      this.stepUnitVelocity(u, 0, 0, dt);
      u.animState = 'idle';
      u.chargeSpeed = Math.max(0, u.chargeSpeed - dt * 1.2);
    }
  }

  private emitDustIfReady(u: BattleUnit) {
    const maxParticles = this.isLargeBattle ? 350 : 280;
    if (u.dustTimer > 0 || this.particles.length >= maxParticles) return;
    if (Math.hypot(u.moveVx, u.moveVy) < 12) return;
    const isCav = this.isCavalryUnit(u);
    u.dustTimer = isCav ? 0.09 : u.isHero ? 0.16 : 0.28;
    if (this.isLargeBattle && !u.isHero && Math.random() > 0.25) return;
    const bx = Math.cos(u.facingAngle);
    const by = Math.sin(u.facingAngle);
    this.particles.push({
      x: u.x - bx * 10 + (Math.random() - 0.5) * 8,
      y: u.y - by * 8 + 2,
      z: 2,
      vx: -bx * (isCav ? 34 : 16),
      vy: -by * (isCav ? 24 : 12) + (Math.random() - 0.5) * 10,
      vz: 12 + Math.random() * 14,
      size: isCav ? 7.2 : u.isHero ? 5.2 : 3.8,
      color: isCav && u.chargeSpeed >= 0.55 ? '#d9b678' : '#b8a992',
      life: 0.44,
      maxLife: 0.44,
      kind: 'dust',
    });
  }

  private performStandardAttack(
    u: BattleUnit,
    target: BattleUnit,
    atkMult: number,
    buff: ReturnType<BattleEngine['computeTeamBuffs']>,
    aliveUnits: BattleUnit[]
  ) {
    const rawDmg = u.atk * atkMult;
    const isRanged = u.attackRange > 100;
    const extraCrit = u.team === 'ally' ? buff.allyCritBonus : buff.enemyCritBonus;
    const extraAp = u.team === 'ally' ? buff.allyArmorPierceBonus : buff.enemyArmorPierceBonus;

    if (isRanged) {
      if (u.heroClass === 'gunner') {
        this.audio.playGunshot();
        const mx = u.x + Math.cos(u.facingAngle) * 24;
        const my = u.y + Math.sin(u.facingAngle) * 16;
        this.skillEffects.push({
          kind: 'muzzle_flash',
          x: mx,
          y: my,
          z: 28,
          tx: mx + Math.cos(u.facingAngle) * 32,
          ty: my + Math.sin(u.facingAngle) * 32,
          tz: 32,
          scale: 6.5,
          color: '#7dd3fc',
          life: 0.14,
          maxLife: 0.14,
        });

        for (let s = 0; s < 5; s++) {
          if (this.particles.length >= 340) break;
          this.particles.push({
            x: u.x + Math.cos(u.facingAngle) * 24,
            y: u.y + Math.sin(u.facingAngle) * 16,
            z: 28 + Math.random() * 6,
            vx: Math.cos(u.facingAngle) * (80 + Math.random() * 60),
            vy: Math.sin(u.facingAngle) * (60 + Math.random() * 40),
            vz: 20 + Math.random() * 30,
            size: 4.5,
            color: s % 2 === 0 ? '#38bdf8' : '#cbd5e1',
            life: 0.35,
            maxLife: 0.35,
            kind: 'dust',
          });
        }
        this.spawnParabolicProjectile(
          u.x + Math.cos(u.facingAngle) * 22,
          u.y + Math.sin(u.facingAngle) * 18,
          28,
          target.x,
          target.y,
          20,
          720,
          u.team,
          u.uid,
          u.statKey,
          rawDmg,
          'cannonball',
          '#38bdf8',
          undefined,
          undefined,
          Math.min(0.85, 0.6 + extraAp)
        );
        return;
      }

      if (u.heroClass === 'dancer') {
        this.audio.playKatanaSlash();
        if (u.team === 'ally') {
          this.allyMorale = Math.min(100, this.allyMorale + 0.6);
          for (const ally of aliveUnits) {
            if (ally.team === 'ally' && ally.hp > 0 && ally.hp < ally.maxHp && Math.hypot(ally.x - u.x, ally.y - u.y) <= 165) {
              ally.hp = Math.min(ally.maxHp, ally.hp + Math.round(u.atk * 0.25));
            }
          }
        }
        this.spawnParabolicProjectile(
          u.x + Math.cos(u.facingAngle) * 18,
          u.y + Math.sin(u.facingAngle) * 14,
          28,
          target.x,
          target.y,
          22,
          520,
          u.team,
          u.uid,
          u.statKey,
          rawDmg,
          'chakram',
          '#f59e0b',
          46,
          undefined,
          extraAp
        );
        return;
      }

      if (u.heroClass === 'mage') {
        u.flameStacks = Math.min(5, (u.flameStacks ?? 0) + 1);
      }

      const isFire = u.heroClass === 'mage';
      const isEnemyDark = u.team === 'enemy';
      this.spawnParabolicProjectile(
        u.x + Math.cos(u.facingAngle) * 16,
        u.y + Math.sin(u.facingAngle) * 16,
        28,
        target.x,
        target.y,
        22,
        isFire ? 430 : 540,
        u.team,
        u.uid,
        u.statKey,
        rawDmg,
        isFire ? 'fireball' : isEnemyDark ? 'shadow_bolt' : 'arrow',
        isFire ? '#fb923c' : isEnemyDark ? '#c084fc' : '#86efac',
        isFire && u.isHero ? 68 : undefined,
        undefined,
        extraAp
      );
      return;
    }

    const isSword = u.soldierType === 'sword';
    const isSpear = u.soldierType === 'spear';
    const isValkyrie = u.heroClass === 'vanguard';
    const isKnight = u.heroClass === 'cavalry';
    const isAssassin = u.heroClass === 'assassin';
    const isSamurai = u.heroClass === 'samurai';
    const isFrost = u.heroClass === 'frost';
    const isCrit = isAssassin
      ? Math.random() < 0.4 + extraCrit
      : isSamurai
      ? Math.random() < 0.34 + extraCrit
      : isSword
      ? Math.random() < 0.28 + extraCrit
      : u.isHero
      ? Math.random() < 0.2 + extraCrit
      : Math.random() < extraCrit;

    const slashColor = !isCrit && !u.isHero
      ? '#cbd5e1'
      : isSamurai
      ? '#e11d48'
      : isAssassin
      ? '#a855f7'
      : isFrost
      ? '#7dd3fc'
      : isValkyrie
      ? '#fca5a5'
      : isKnight
      ? '#93c5fd'
      : isSword
      ? '#e2e8f0'
      : u.team === 'ally'
      ? u.isHero
        ? u.color
        : '#cbd5e1'
      : '#cbd5e1';

    const isThrust = (isSpear || isValkyrie || isKnight) && !isCrit;
    const tiltBase = isThrust
      ? 0
      : isSamurai || isAssassin
      ? (Math.random() > 0.5 ? 1 : -1) * (0.48 + Math.random() * 0.28)
      : (Math.random() > 0.5 ? 1 : -1) * (0.24 + Math.random() * 0.22);

    const strikeDist = Math.hypot(target.x - u.x, target.y - u.y);
    const contactReach = Math.min(u.isHero ? 26 : 19, strikeDist * 0.62);
    const contactX = u.x + Math.cos(u.facingAngle) * contactReach;
    const contactY = u.y + Math.sin(u.facingAngle) * contactReach;

    this.slashes.push({
      x: contactX,
      y: contactY,
      z: 23,
      angle: u.facingAngle,
      tilt: tiltBase,
      spinDir: Math.random() > 0.5 ? 1 : -1,
      kind: isThrust ? 'thrust' : isCrit ? 'cleave' : 'blade',
      color: slashColor,
      coreColor: isCrit ? '#fef08a' : '#f8fafc',
      radius: u.isHero ? (isSword || isFrost || isSamurai ? 27 : 24) : isSword ? 21 : 17,
      heavy: isCrit || u.isHero,
      life: isThrust ? 0.12 : 0.16,
      maxLife: isThrust ? 0.12 : 0.16,
    });

    if (isAssassin && isCrit) {
      this.slashes.push({
        x: contactX,
        y: contactY,
        z: 25,
        angle: u.facingAngle,
        tilt: -tiltBase,
        spinDir: -1,
        kind: 'cleave',
        color: '#c084fc',
        coreColor: '#ffffff',
        radius: 25,
        heavy: true,
        life: 0.16,
        maxLife: 0.16,
      });
    }

    const atkPan = this.getPanForX(u.x);
    if (isSamurai) {
      this.audio.playKatanaSlash(atkPan);
      if (isCrit) {
        this.triggerHitstop(0.03, 'hero');
        this.triggerCameraImpulse(0.32, 4.2, '#f43f5e', 0.1, 'hero');
        for (let p = 0; p < 3 && this.particles.length < 340; p++) {
          this.particles.push({
            x: target.x + (Math.random() - 0.5) * 18,
            y: target.y + (Math.random() - 0.5) * 12,
            z: 28 + Math.random() * 14,
            vx: Math.cos(u.facingAngle) * 55 + (Math.random() - 0.5) * 45,
            vy: Math.sin(u.facingAngle) * 45 + (Math.random() - 0.5) * 35,
            vz: 40 + Math.random() * 45,
            size: 3.2,
            color: '#fda4af',
            life: 0.6,
            maxLife: 0.6,
            kind: 'petal',
          });
        }
      }
    } else if (isSword || isFrost || isAssassin) {
      this.audio.playSwordHit(isCrit, isFrost || isSword, atkPan);
      if (isFrost && isCrit) {
        target.frostSlowTimer = Math.max(target.frostSlowTimer, 1.8);
        for (let ic = 0; ic < 5 && this.particles.length < 360; ic++) {
          const ang = Math.random() * Math.PI * 2;
          const pspd = 65 + Math.random() * 85;
          this.particles.push({
            x: target.x,
            y: target.y,
            z: 20 + Math.random() * 12,
            vx: Math.cos(ang) * pspd,
            vy: Math.sin(ang) * pspd,
            vz: 55 + Math.random() * 65,
            size: 3.4,
            color: ic % 2 === 0 ? '#a5f3fc' : '#e0f2fe',
            life: 0.48,
            maxLife: 0.48,
            kind: 'ice_shard',
          });
        }
      }
      if (isCrit) {
        this.triggerHitstop(0.028, u.isHero ? 'hero' : 'soldier');
        this.triggerCameraImpulse(0.28, 4.0, slashColor, 0.08, u.isHero ? 'hero' : 'soldier');
      }
    } else if (isSpear || isValkyrie || isKnight) {
      this.audio.playSpearThrust(atkPan);
      if (isCrit && u.isHero) {
        this.triggerHitstop(0.026, 'hero');
        this.triggerShake(3.6, 'hero');
      }
    } else {
      this.audio.playSwordHit(isCrit, false, atkPan);
    }

    this.applyDamage(u.uid, u.statKey, u.team, u.soldierType, target, rawDmg, {
      isCrit,
      incomingAngle: u.facingAngle,
      armorPierce: Math.min(0.85, (isSpear || isValkyrie ? 0.55 : isSamurai ? 0.28 : 0) + extraAp),
      knockback: isSword || isSamurai || isFrost ? 16 : isValkyrie ? 12 : 7,
      launchZ: isCrit && (isSword || isFrost || isValkyrie) ? 72 : 0,
    });
  }

  private fireArcherVolleyShot(u: BattleUnit, target: BattleUnit, atkMult: number) {
    this.audio.playArrowVolley();
    const rawDmg = u.atk * atkMult * 0.56;
    for (let k = 0; k < 2; k++) {
      const spreadX = (Math.random() - 0.5) * 58;
      const spreadY = (Math.random() - 0.5) * 46;
      const speed = 440 + Math.random() * 55;
      this.spawnParabolicProjectile(
        u.x + Math.cos(u.facingAngle) * 14,
        u.y + Math.sin(u.facingAngle) * 14,
        26,
        target.x + spreadX,
        target.y + spreadY,
        10,
        speed,
        u.team,
        u.uid,
        u.statKey,
        rawDmg,
        u.team === 'ally' ? 'arrow' : 'shadow_bolt',
        u.team === 'ally' ? '#4ade80' : '#f472b6'
      );
    }
  }

  private triggerSpearAntiCavalry(spear: BattleUnit, cav: BattleUnit, atkMult: number) {
    spear.attackTimer = 0;
    spear.attackAnim = 0.38;
    cav.chargeSpeed = 0;
    cav.chargeCooldown = 4.8;
    cav.stunTimer = 0.85;

    const dx = cav.x - spear.x;
    const dy = cav.y - spear.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    cav.vx = (dx / dist) * 165;
    cav.vy = (dy / dist) * 125;
    cav.vz = 75;

    this.audio.playSpearThrust();
    this.triggerHitstop(0.032, 'soldier');
    this.triggerShake(5.0, 'soldier');
    const spearAng = Math.atan2(dy, dx);
    this.slashes.push({
      x: spear.x + Math.cos(spearAng) * 20,
      y: spear.y + Math.sin(spearAng) * 20,
      z: 26,
      angle: spearAng,
      kind: 'thrust',
      color: '#fde047',
      coreColor: '#ffffff',
      radius: 38,
      heavy: true,
      life: 0.2,
      maxLife: 0.2,
    });
    this.shockwaves.push({
      x: cav.x,
      y: cav.y,
      radius: 10,
      maxRadius: 58,
      color: '#fde047',
      life: 0.28,
      maxLife: 0.28,
    });
    this.texts.push({
      x: cav.x,
      y: cav.y,
      z: 62,
      text: '拒馬反制!',
      color: '#fde047',
      life: 0.9,
      maxLife: 0.9,
      big: true,
    });

    this.applyDamage(spear.uid, spear.statKey, spear.team, 'spear', cav, spear.atk * atkMult * 1.9, {
      isSkill: true,
      armorPierce: 0.65,
      incomingAngle: Math.atan2(dy, dx),
    });
  }

  private executeCavalryChargeImpact(
    cav: BattleUnit,
    primaryTarget: BattleUnit,
    aliveUnits: BattleUnit[],
    atkMult: number
  ) {
    cav.chargeSpeed = 0;
    cav.chargeCooldown = 4.6;
    cav.attackTimer = 0;
    cav.attackAnim = 0.42;

    this.audio.playCavalryImpact();
    this.triggerCameraImpulse(
      cav.isHero ? 0.48 : 0.26,
      cav.isHero ? 9.5 : 7.5,
      cav.team === 'ally' ? '#e879f9' : '#fb7185',
      cav.isHero ? 0.14 : 0.08,
      cav.isHero ? 'hero' : 'soldier'
    );
    this.triggerHitstop(0.046, cav.isHero ? 'hero' : 'soldier');
    this.slashes.push({
      x: cav.x + Math.cos(cav.facingAngle) * 24,
      y: cav.y + Math.sin(cav.facingAngle) * 24,
      z: 24,
      angle: cav.facingAngle,
      kind: 'thrust',
      color: cav.team === 'ally' ? '#e879f9' : '#fb7185',
      coreColor: '#ffffff',
      radius: 46,
      heavy: true,
      life: 0.22,
      maxLife: 0.22,
    });

    this.shockwaves.push({
      x: primaryTarget.x,
      y: primaryTarget.y,
      radius: 14,
      maxRadius: 95,
      color: cav.team === 'ally' ? '#e879f9' : '#fb7185',
      life: 0.36,
      maxLife: 0.36,
      lineWidth: 5,
    });

    this.texts.push({
      x: cav.x,
      y: cav.y,
      z: 68,
      text: '衝鋒破陣!',
      color: '#e879f9',
      life: 0.9,
      maxLife: 0.9,
      big: true,
    });

    if (cav.team === 'ally') {
      this.allyMorale = Math.min(100, this.allyMorale + 3);
      if (this.statMap[cav.statKey]) {
        this.statMap[cav.statKey].chargesLanded += 1;
      }
    } else {
      this.enemyMorale = Math.min(100, this.enemyMorale + 3);
    }

    let hitCount = 0;
    for (const e of aliveUnits) {
      if (e.team === cav.team || e.hp <= 0) continue;
      if (Math.hypot(e.x - primaryTarget.x, e.y - primaryTarget.y) <= 72 && hitCount < 4) {
        hitCount += 1;
        const dx = e.x - cav.x;
        const dy = e.y - cav.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        e.vx = (dx / d) * 230;
        e.vy = (dy / d) * 175;
        e.vz = e.isBoss ? 70 : 175 + Math.random() * 65;
        e.stunTimer = e.isBoss ? 0.25 : 0.78;

        this.applyDamage(cav.uid, cav.statKey, cav.team, 'cavalry', e, cav.atk * atkMult * 2.15, {
          isSkill: true,
          incomingAngle: Math.atan2(dy, dx),
        });
      }
    }
  }

  private spawnParabolicProjectile(
    x: number,
    y: number,
    z: number,
    tx: number,
    ty: number,
    tz: number,
    speed: number,
    team: 'ally' | 'enemy',
    attackerUid: string,
    attackerStatKey: string,
    damage: number,
    kind: Projectile['kind'],
    color: string,
    aoeRadius?: number,
    pierceLeft?: number,
    armorPierce?: number
  ) {
    const dx = tx - x;
    const dy = ty - y;
    const dist = Math.max(20, Math.hypot(dx, dy));
    const flightTime = dist / speed;
    const vx = dx / flightTime;
    const vy = dy / flightTime;
    const vz = (tz - z) / flightTime + 0.5 * GRAVITY * flightTime;

    this.projectiles.push({
      x,
      y,
      z,
      vx,
      vy,
      vz,
      team,
      attackerUid,
      attackerStatKey,
      damage,
      kind,
      color,
      aoeRadius,
      armorPierce,
      pierceLeft,
      hitUids: pierceLeft ? new Set<string>() : undefined,
      trail: [{ x, y, z }],
      alive: true,
    });
  }

  private castHeroSkill(hero: BattleUnit, aliveUnits: BattleUnit[]) {
    if (!hero.heroId) return;
    const t = HERO_TEMPLATES[hero.heroId];
    hero.skillTimer = 0;
    hero.attackAnim = 0.45;
    hero.skillAnimTimer = 0.95;
    this.audio.playSkillCast();

    this.cutIn = {
      heroName: t.name,
      skillName: t.skillName,
      portrait: t.portrait,
      color: t.accentColor,
      timer: 1.35,
    };
    this.pushCombatLog(`★ ${t.name} 發動奧義【${t.skillName}】`, '#fde047');

    this.allyMorale = Math.min(100, this.allyMorale + 4);
    const enemies = aliveUnits.filter((u) => u.team === 'enemy' && u.hp > 0);

    if (hero.heroId === 'valkyrie') {
      const healSelf = Math.round(hero.maxHp * 0.2);
      hero.hp = Math.min(hero.maxHp, hero.hp + healSelf);
      this.texts.push({
        x: hero.x,
        y: hero.y,
        z: 66,
        text: `+${healSelf}`,
        color: '#4ade80',
        life: 0.9,
        maxLife: 0.9,
        big: true,
      });

      const sx = hero.x + Math.cos(hero.facingAngle) * 32;
      const sy = hero.y + Math.sin(hero.facingAngle) * 32;
      this.shockwaves.push({
        x: sx,
        y: sy,
        radius: 16,
        maxRadius: 210,
        color: '#fb7185',
        life: 0.5,
        maxLife: 0.5,
        lineWidth: 6,
      });
      this.skillEffects.push(
        {
          kind: 'light_pillar',
          x: hero.x,
          y: hero.y,
          z: 0,
          scale: 28,
          height: 165,
          color: '#fb7185',
          coreColor: '#fef08a',
          life: 0.58,
          maxLife: 0.58,
        },
        {
          kind: 'halo_ring',
          x: sx,
          y: sy,
          z: 16,
          scale: 135,
          color: '#fbbf24',
          life: 0.52,
          maxLife: 0.52,
        }
      );
      this.slashes.push({
        x: sx,
        y: sy,
        z: 26,
        angle: hero.facingAngle,
        tilt: 0.16,
        spinDir: 1,
        kind: 'cleave',
        color: '#fb7185',
        coreColor: '#fef08a',
        radius: 68,
        heavy: true,
        life: 0.28,
        maxLife: 0.28,
      });
      this.audio.playShieldBash();
      this.triggerCameraImpulse(0.68, 9, '#fb7185', 0.2, 'hero');
      this.triggerHitstop(0.055, 'hero');

      for (const e of enemies) {
        const d = Math.hypot(e.x - hero.x, e.y - hero.y);
        if (d <= 215) {
          const ang = Math.atan2(e.y - hero.y, e.x - hero.x);
          e.vx = Math.cos(ang) * 215;
          e.vy = Math.sin(ang) * 165;
          e.vz = e.isBoss ? 60 : 165;
          e.stunTimer = 0.68;
          this.applyDamage(hero.uid, hero.statKey, 'ally', undefined, e, hero.atk * 2.5, {
            isSkill: true,
            incomingAngle: ang,
          });
        }
      }
    } else if (hero.heroId === 'mage') {
      const target = this.findBestTarget(hero, aliveUnits) || enemies[0];
      const cx = target ? target.x : hero.x + 260;
      const cy = target ? target.y : hero.y;
      const flameMult = 1 + (hero.flameStacks ?? 0) * 0.08;
      hero.flameStacks = 0;

      this.audio.playMagicCast('fire');
      this.triggerCameraImpulse(0.45, 6.5, '#f97316', 0.16, 'hero');
      this.skillEffects.push({
        kind: 'halo_ring',
        x: hero.x,
        y: hero.y,
        z: 24,
        scale: 52,
        color: '#fb923c',
        life: 0.55,
        maxLife: 0.55,
      });

      for (let i = 0; i < 5; i++) {
        const ox = (Math.random() - 0.5) * 170;
        const oy = (Math.random() - 0.5) * 130;
        this.meteors.push({
          x: this.clampWorldX(cx + ox),
          y: this.clampWorldY(cy + oy),
          z: 360 + i * 75,
          vz: -540,
          team: 'ally',
          attackerUid: hero.uid,
          attackerStatKey: hero.statKey,
          damage: hero.atk * 1.15 * flameMult,
          radius: 125,
          exploded: false,
        });
      }
    } else if (hero.heroId === 'archer') {
      const sorted = [...enemies].sort(
        (a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y)
      );
      this.audio.playMagicCast('wind');
      this.audio.playArrowVolley();
      this.triggerCameraImpulse(0.35, 5, '#34d399', 0.12, 'hero');
      for (let r = 0; r < 3; r++) {
        this.skillEffects.push({
          kind: 'wind_vortex',
          x: hero.x,
          y: hero.y,
          z: 8 + r * 12,
          rot: r * 1.2,
          scale: 32 + r * 14,
          color: r % 2 === 0 ? '#34d399' : '#a7f3d0',
          life: 0.55 + r * 0.1,
          maxLife: 0.65,
        });
      }
      for (let i = 0; i < 16; i++) {
        const tgt = sorted[i % Math.max(1, sorted.length)];
        if (!tgt) break;
        const tx = tgt.x + (Math.random() - 0.5) * 75;
        const ty = tgt.y + (Math.random() - 0.5) * 60;
        if (i < 4) {
          this.skillEffects.push({
            kind: 'dash_beam',
            x: hero.x + 12,
            y: hero.y,
            z: 36,
            tx,
            ty,
            tz: 16,
            scale: 1.4,
            color: '#6ee7b7',
            life: 0.22,
            maxLife: 0.22,
          });
        }
        this.spawnParabolicProjectile(
          hero.x + 12,
          hero.y + (Math.random() - 0.5) * 20,
          36,
          tx,
          ty,
          12,
          560 + Math.random() * 80,
          'ally',
          hero.uid,
          hero.statKey,
          hero.atk * 0.52,
          'wind_arrow',
          '#34d399',
          undefined,
          2
        );
      }
    } else if (hero.heroId === 'knight') {
      const target = this.findBestTarget(hero, aliveUnits) || enemies[0];
      const ang = target ? Math.atan2(target.y - hero.y, target.x - hero.x) : 0;
      const sx = hero.x;
      const sy = hero.y;
      const ex = this.clampWorldX(sx + Math.cos(ang) * 250);
      const ey = this.clampWorldY(sy + Math.sin(ang) * 250);

      hero.x = ex;
      hero.y = ey;
      hero.facing = ex >= sx ? 1 : -1;
      hero.facingAngle = ang;
      hero.chargeSpeed = 0;
      hero.chargeCooldown = 3.5;

      this.allyMorale = Math.min(100, this.allyMorale + 8);
      this.audio.playCavalryImpact();
      this.triggerCameraImpulse(0.72, 10, '#38bdf8', 0.22, 'hero');
      this.triggerHitstop(0.058, 'hero');

      this.skillEffects.push(
        {
          kind: 'dash_beam',
          x: sx,
          y: sy,
          z: 24,
          tx: ex,
          ty: ey,
          tz: 24,
          scale: 7.5,
          color: '#7dd3fc',
          life: 0.45,
          maxLife: 0.45,
        },
        {
          kind: 'light_pillar',
          x: ex,
          y: ey,
          z: 0,
          scale: 24,
          height: 150,
          color: '#38bdf8',
          coreColor: '#ffffff',
          life: 0.52,
          maxLife: 0.52,
        }
      );
      this.slashes.push(
        {
          x: ex,
          y: ey,
          z: 26,
          angle: ang,
          tilt: 0.45,
          spinDir: 1,
          kind: 'cleave',
          color: '#7dd3fc',
          coreColor: '#ffffff',
          radius: 56,
          heavy: true,
          life: 0.25,
          maxLife: 0.25,
        },
        {
          x: ex,
          y: ey,
          z: 26,
          angle: ang,
          tilt: -0.45,
          spinDir: -1,
          kind: 'cleave',
          color: '#38bdf8',
          coreColor: '#fef08a',
          radius: 56,
          heavy: true,
          life: 0.25,
          maxLife: 0.25,
        }
      );

      for (const ratio of [0.25, 0.65, 1.0]) {
        const px = sx + (ex - sx) * ratio;
        const py = sy + (ey - sy) * ratio;
        this.shockwaves.push({
          x: px,
          y: py,
          radius: 14,
          maxRadius: 120,
          color: '#38bdf8',
          life: 0.45,
          maxLife: 0.45,
          lineWidth: 5,
        });
      }
      for (let k = 0; k < 16; k++) {
        const ratio = Math.random();
        this.particles.push({
          x: sx + (ex - sx) * ratio + (Math.random() - 0.5) * 40,
          y: sy + (ey - sy) * ratio + (Math.random() - 0.5) * 32,
          z: 20 + Math.random() * 20,
          vx: Math.cos(ang) * 90 + (Math.random() - 0.5) * 65,
          vy: Math.sin(ang) * 90 + (Math.random() - 0.5) * 65,
          vz: 75 + Math.random() * 95,
          size: 4.2,
          color: k % 2 === 0 ? '#7dd3fc' : '#fef08a',
          life: 0.5,
          maxLife: 0.5,
          kind: 'spark',
        });
      }

      const segDx = ex - sx;
      const segDy = ey - sy;
      const segLenSq = Math.max(1, segDx * segDx + segDy * segDy);
      for (const e of enemies) {
        const tProj = Math.max(0, Math.min(1, ((e.x - sx) * segDx + (e.y - sy) * segDy) / segLenSq));
        const closestX = sx + tProj * segDx;
        const closestY = sy + tProj * segDy;
        if (Math.hypot(e.x - closestX, e.y - closestY) <= 95) {
          e.vx = Math.cos(ang) * 230;
          e.vy = Math.sin(ang) * 180;
          e.vz = e.isBoss ? 80 : 230;
          e.stunTimer = e.isBoss ? 0.28 : 0.9;
          this.applyDamage(hero.uid, hero.statKey, 'ally', 'cavalry', e, hero.atk * 2.8, {
            isSkill: true,
            incomingAngle: ang,
          });
        }
      }
    } else if (hero.heroId === 'priest') {
      this.allyMorale = Math.min(100, this.allyMorale + 10);
      this.audio.playMagicCast('holy');
      this.triggerCameraImpulse(0.4, 4.5, '#fbbf24', 0.16, 'hero');
      this.shockwaves.push({
        x: hero.x,
        y: hero.y,
        radius: 20,
        maxRadius: 340,
        color: '#fbbf24',
        life: 0.65,
        maxLife: 0.65,
        lineWidth: 6,
      });
      this.skillEffects.push({
        kind: 'light_pillar',
        x: hero.x,
        y: hero.y,
        z: 0,
        scale: 34,
        height: 220,
        color: '#fbbf24',
        coreColor: '#fffbeb',
        life: 0.85,
        maxLife: 0.85,
      });
      for (let r = 0; r < 3; r++) {
        this.skillEffects.push({
          kind: 'halo_ring',
          x: hero.x,
          y: hero.y,
          z: 10 + r * 22,
          scale: 95 + r * 65,
          color: r % 2 === 0 ? '#fef08a' : '#fbbf24',
          life: 0.72 + r * 0.1,
          maxLife: 0.82,
        });
      }
      const allies = aliveUnits.filter((u) => u.team === 'ally' && u.hp > 0);
      for (const a of allies) {
        if (Math.hypot(a.x - hero.x, a.y - hero.y) <= 380) {
          const healAmt = Math.round(a.maxHp * 0.35);
          a.hp = Math.min(a.maxHp, a.hp + healAmt);
          a.stunTimer = 0;
          if (a.isHero && a.uid !== hero.uid) {
            this.skillEffects.push({
              kind: 'light_pillar',
              x: a.x,
              y: a.y,
              z: 0,
              scale: 12,
              height: 110,
              color: '#fef08a',
              coreColor: '#ffffff',
              life: 0.55,
              maxLife: 0.55,
            });
          }
          this.texts.push({
            x: a.x,
            y: a.y,
            z: 60,
            text: `+${healAmt}`,
            color: '#fde047',
            life: 0.95,
            maxLife: 0.95,
            big: a.isHero,
          });
          for (let k = 0; k < 4; k++) {
            this.particles.push({
              x: a.x + (Math.random() - 0.5) * 26,
              y: a.y + (Math.random() - 0.5) * 16,
              z: 10 + Math.random() * 25,
              vx: (Math.random() - 0.5) * 20,
              vy: (Math.random() - 0.5) * 14,
              vz: 45 + Math.random() * 45,
              size: 4,
              color: k % 2 === 0 ? '#fde047' : '#4ade80',
              life: 0.55,
              maxLife: 0.55,
              kind: 'heal',
            });
          }
        }
      }
    } else if (hero.heroId === 'assassin') {
      const target =
        enemies
          .filter(
            (e) =>
              e.isBoss ||
              e.soldierType === 'archer' ||
              e.heroClass === 'mage' ||
              e.heroClass === 'ranger'
          )
          .sort((a, b) => b.maxHp - a.maxHp)[0] ||
        this.findBestTarget(hero, aliveUnits) ||
        enemies[0];
      if (target) {
        const sx = hero.x;
        const sy = hero.y;
        const destX = this.clampWorldX(target.x + (hero.x < target.x ? 34 : -34));
        const destY = this.clampWorldY(target.y + (Math.random() - 0.5) * 24);
        hero.x = destX;
        hero.y = destY;
        hero.facing = target.x >= hero.x ? 1 : -1;
        hero.facingAngle = Math.atan2(target.y - hero.y, target.x - hero.x);

        this.audio.playAssassinBlink();
        this.triggerCameraImpulse(0.65, 9, '#c084fc', 0.2, 'hero');
        this.triggerHitstop(0.056, 'hero');
        this.skillEffects.push({
          kind: 'dash_beam',
          x: sx,
          y: sy,
          z: 24,
          tx: destX,
          ty: destY,
          tz: 24,
          scale: 5.5,
          color: '#c084fc',
          life: 0.38,
          maxLife: 0.38,
        });
        for (let sh = 0; sh < 8; sh++) {
          const sa = (sh / 8) * Math.PI * 2;
          this.skillEffects.push({
            kind: 'shadow_shard',
            x: target.x + Math.cos(sa) * 48,
            y: target.y + Math.sin(sa) * 38,
            z: 0,
            rot: sa,
            tilt: 0.38,
            scale: 7.5,
            height: 55,
            color: sh % 2 === 0 ? '#c084fc' : '#e879f9',
            life: 0.5,
            maxLife: 0.5,
          });
        }
        this.shockwaves.push({
          x: target.x,
          y: target.y,
          radius: 14,
          maxRadius: 135,
          color: '#c084fc',
          life: 0.45,
          maxLife: 0.45,
          lineWidth: 5,
        });
        for (let k = 0; k < 6; k++) {
          this.slashes.push({
            x: target.x + (Math.random() - 0.5) * 28,
            y: target.y + (Math.random() - 0.5) * 22,
            z: 24 + k * 4,
            angle: (k * Math.PI) / 3,
            tilt: (k % 2 === 0 ? 1 : -1) * 0.65,
            spinDir: k % 2 === 0 ? 1 : -1,
            kind: 'cleave',
            color: k % 2 === 0 ? '#e879f9' : '#c084fc',
            coreColor: '#ffffff',
            radius: 38,
            heavy: true,
            life: 0.25,
            maxLife: 0.25,
          });
        }
        for (const e of enemies) {
          if (Math.hypot(e.x - target.x, e.y - target.y) <= 110) {
            const mult = e.uid === target.uid ? 3.2 : 1.45;
            e.stunTimer = Math.max(e.stunTimer, e.isBoss ? 0.35 : 0.9);
            this.applyDamage(hero.uid, hero.statKey, 'ally', undefined, e, hero.atk * mult, {
              isSkill: true,
              isCrit: true,
              armorPierce: 0.4,
              launchZ: e.uid === target.uid ? 110 : 65,
            });
          }
        }
      }
    } else if (hero.heroId === 'frost') {
      this.enemyMorale = Math.max(0, this.enemyMorale - 10);
      this.audio.playFrostShatter();
      this.triggerCameraImpulse(0.7, 9.5, '#67e8f9', 0.22, 'hero');
      this.triggerHitstop(0.06, 'hero');
      const fx = hero.x + Math.cos(hero.facingAngle) * 40;
      const fy = hero.y + Math.sin(hero.facingAngle) * 40;
      this.shockwaves.push({
        x: fx,
        y: fy,
        radius: 18,
        maxRadius: 255,
        color: '#67e8f9',
        life: 0.6,
        maxLife: 0.6,
        lineWidth: 7,
      });
      this.slashes.push({
        x: fx,
        y: fy,
        z: 28,
        angle: hero.facingAngle,
        tilt: 0.25,
        spinDir: 1,
        kind: 'cleave',
        color: '#67e8f9',
        coreColor: '#ffffff',
        radius: 76,
        heavy: true,
        life: 0.32,
        maxLife: 0.32,
      });
      this.skillEffects.push({
        kind: 'halo_ring',
        x: fx,
        y: fy,
        z: 10,
        scale: 210,
        color: '#a5f3fc',
        life: 0.72,
        maxLife: 0.72,
      });
      this.frostFields.push({
        x: fx,
        y: fy,
        radius: 265,
        life: 3.8,
        maxLife: 3.8,
      });
      for (let sp = 0; sp < 16; sp++) {
        const a = (sp / 16) * Math.PI * 2 + Math.random() * 0.22;
        const rad = 48 + (sp % 3) * 62;
        this.skillEffects.push({
          kind: 'frost_spire',
          x: this.clampWorldX(fx + Math.cos(a) * rad),
          y: this.clampWorldY(fy + Math.sin(a) * rad * 0.85),
          z: 0,
          rot: a,
          tilt: 0.24 + (sp % 2) * 0.16,
          scale: 10 + (sp % 3) * 2.8,
          height: 54 + (sp % 3) * 24,
          color: sp % 2 === 0 ? '#67e8f9' : '#e0f2fe',
          life: 1.55,
          maxLife: 1.55,
        });
      }
      if (this.battleDecals.length < 180) {
        this.battleDecals.push({
          x: fx,
          y: fy,
          angle: Math.random() * Math.PI * 2,
          kind: 'frost',
          color: '#67e8f9',
          scale: 2.3,
          life: 7.5,
          maxLife: 7.5,
        });
      }
      for (let k = 0; k < 20; k++) {
        const a = (k / 20) * Math.PI * 2 + Math.random() * 0.2;
        this.particles.push({
          x: fx + Math.cos(a) * (25 + Math.random() * 45),
          y: fy + Math.sin(a) * (18 + Math.random() * 35),
          z: 4 + Math.random() * 10,
          vx: Math.cos(a) * (85 + Math.random() * 75),
          vy: Math.sin(a) * (65 + Math.random() * 55),
          vz: 14 + Math.random() * 18,
          size: 9.5 + Math.random() * 5.5,
          color: k % 2 === 0 ? '#bae6fd' : '#e0f2fe',
          life: 1.15 + Math.random() * 0.4,
          maxLife: 1.55,
          kind: 'frost_mist',
        });
      }
      for (let k = 0; k < 22; k++) {
        const a = (k / 22) * Math.PI * 2;
        this.particles.push({
          x: hero.x + Math.cos(a) * 35,
          y: hero.y + Math.sin(a) * 26,
          z: 18 + Math.random() * 22,
          vx: Math.cos(a) * (120 + Math.random() * 85),
          vy: Math.sin(a) * (90 + Math.random() * 60),
          vz: 75 + Math.random() * 85,
          size: 4.8,
          color: k % 2 === 0 ? '#67e8f9' : '#f0f9ff',
          life: 0.72,
          maxLife: 0.72,
          kind: 'ice_shard',
        });
      }
      for (const e of enemies) {
        if (Math.hypot(e.x - hero.x, e.y - hero.y) <= 265) {
          e.freezeTimer = Math.max(e.freezeTimer, e.isBoss ? 1.1 : 2.5);
          e.frostSlowTimer = Math.max(e.frostSlowTimer, e.isBoss ? 2.8 : 4.2);
          e.stunTimer = Math.max(e.stunTimer, e.isBoss ? 0.9 : 2.3);
          this.applyDamage(hero.uid, hero.statKey, 'ally', undefined, e, hero.atk * 2.7, {
            isSkill: true,
          });
        }
      }
    } else if (hero.heroId === 'samurai') {
      const target = this.findBestTarget(hero, aliveUnits) || enemies[0];
      const ang = target ? Math.atan2(target.y - hero.y, target.x - hero.x) : hero.facingAngle;
      const sx = hero.x;
      const sy = hero.y;
      const dashDist = target ? Math.min(200, Math.hypot(target.x - sx, target.y - sy) + 36) : 160;
      hero.x = this.clampWorldX(sx + Math.cos(ang) * dashDist);
      hero.y = this.clampWorldY(sy + Math.sin(ang) * dashDist);
      hero.facing = hero.x >= sx ? 1 : -1;
      hero.facingAngle = ang;
      hero.parryTimer = 2.0;

      this.audio.playKatanaSlash();
      this.audio.playMagicCast('shadow');
      this.triggerCameraImpulse(0.68, 9, '#f43f5e', 0.2, 'hero');
      this.triggerHitstop(0.058, 'hero');

      this.skillEffects.push({
        kind: 'dash_beam',
        x: sx,
        y: sy,
        z: 24,
        tx: hero.x,
        ty: hero.y,
        tz: 24,
        scale: 6.2,
        color: '#fb7185',
        life: 0.36,
        maxLife: 0.36,
      });

      for (let k = 0; k < 7; k++) {
        const px = sx + (hero.x - sx) * (k / 6);
        const py = sy + (hero.y - sy) * (k / 6);
        this.slashes.push({
          x: px + (Math.random() - 0.5) * 44,
          y: py + (Math.random() - 0.5) * 34,
          z: 24 + k * 3,
          angle: ang + (k - 3) * 0.45,
          tilt: (k % 2 === 0 ? 1 : -1) * 0.62,
          spinDir: k % 2 === 0 ? 1 : -1,
          kind: 'cleave',
          color: k % 2 === 0 ? '#f43f5e' : '#fda4af',
          coreColor: '#fff1f2',
          radius: 48,
          heavy: true,
          life: 0.3,
          maxLife: 0.3,
        });
      }
      for (let k = 0; k < 20; k++) {
        const a = (k / 20) * Math.PI * 2;
        this.skillEffects.push({
          kind: 'petal',
          x: hero.x + Math.cos(a) * 28,
          y: hero.y + Math.sin(a) * 22,
          z: 20 + Math.random() * 28,
          vx: Math.cos(a) * (75 + Math.random() * 75),
          vy: Math.sin(a) * (55 + Math.random() * 55),
          vz: 42 + Math.random() * 48,
          rot: a,
          scale: 3.4,
          color: k % 2 === 0 ? '#fda4af' : '#f43f5e',
          life: 1.05,
          maxLife: 1.05,
        });
      }
      this.shockwaves.push({
        x: hero.x,
        y: hero.y,
        radius: 16,
        maxRadius: 195,
        color: '#f43f5e',
        life: 0.48,
        maxLife: 0.48,
        lineWidth: 6,
      });
      for (const e of enemies) {
        if (Math.hypot(e.x - hero.x, e.y - hero.y) <= 185) {
          e.stunTimer = Math.max(e.stunTimer, e.isBoss ? 0.35 : 0.9);
          this.applyDamage(hero.uid, hero.statKey, 'ally', undefined, e, hero.atk * 2.9, {
            isSkill: true,
            isCrit: true,
            armorPierce: 0.55,
            incomingAngle: ang,
            launchZ: 95,
          });
        }
      }
    } else if (hero.heroId === 'dancer') {
      this.allyMorale = Math.min(100, this.allyMorale + 12);
      this.audio.playMagicCast('fire');
      this.triggerCameraImpulse(0.5, 7, '#f59e0b', 0.16, 'hero');
      this.shockwaves.push({
        x: hero.x,
        y: hero.y,
        radius: 20,
        maxRadius: 270,
        color: '#f59e0b',
        life: 0.6,
        maxLife: 0.6,
        lineWidth: 6,
      });
      this.explosions.push({
        x: hero.x,
        y: hero.y,
        z: 8,
        radius: 105,
        color: '#f97316',
        coreColor: '#fef08a',
        kind: 'lotus',
        life: 0.72,
        maxLife: 0.72,
      });
      this.skillEffects.push(
        {
          kind: 'light_pillar',
          x: hero.x,
          y: hero.y,
          z: 0,
          scale: 26,
          height: 155,
          color: '#f59e0b',
          coreColor: '#fef08a',
          life: 0.65,
          maxLife: 0.65,
        },
        {
          kind: 'halo_ring',
          x: hero.x,
          y: hero.y,
          z: 24,
          tilt: 0.25,
          scale: 165,
          color: '#fbbf24',
          life: 0.65,
          maxLife: 0.65,
        },
        {
          kind: 'halo_ring',
          x: hero.x,
          y: hero.y,
          z: 36,
          tilt: -0.25,
          scale: 195,
          color: '#fb7185',
          life: 0.7,
          maxLife: 0.7,
        }
      );
      for (let p = 0; p < 18; p++) {
        const a = (p / 18) * Math.PI * 2;
        this.skillEffects.push({
          kind: 'petal',
          x: hero.x + Math.cos(a) * 26,
          y: hero.y + Math.sin(a) * 20,
          z: 18 + Math.random() * 24,
          vx: Math.cos(a) * 95,
          vy: Math.sin(a) * 75,
          vz: 55 + Math.random() * 45,
          rot: a,
          scale: 3.6,
          color: p % 2 === 0 ? '#fbbf24' : '#fb7185',
          life: 0.95,
          maxLife: 0.95,
        });
      }
      for (const a of aliveUnits) {
        if (a.team === 'ally' && a.hp > 0 && Math.hypot(a.x - hero.x, a.y - hero.y) <= 280) {
          const healAmt = Math.round(a.maxHp * 0.18);
          a.hp = Math.min(a.maxHp, a.hp + healAmt);
          this.texts.push({
            x: a.x,
            y: a.y,
            z: 56,
            text: `+${healAmt}`,
            color: '#fde047',
            life: 0.85,
            maxLife: 0.85,
          });
        }
      }
      for (const e of enemies) {
        const d = Math.hypot(e.x - hero.x, e.y - hero.y);
        if (d <= 240) {
          const ang = Math.atan2(e.y - hero.y, e.x - hero.x);
          e.vx = Math.cos(ang) * 195;
          e.vy = Math.sin(ang) * 145;
          e.vz = e.isBoss ? 50 : 145;
          this.applyDamage(hero.uid, hero.statKey, 'ally', undefined, e, hero.atk * 2.3, {
            isSkill: true,
            incomingAngle: ang,
          });
        }
      }
    } else if (hero.heroId === 'gunner') {
      const target = this.findBestTarget(hero, aliveUnits) || enemies[0];
      const cx = target ? target.x : hero.x + 280;
      const cy = target ? target.y : hero.y;
      this.audio.playGunshot();
      this.triggerCameraImpulse(0.55, 8.5, '#38bdf8', 0.16, 'hero');
      const mx = hero.x + Math.cos(hero.facingAngle) * 26;
      const my = hero.y + Math.sin(hero.facingAngle) * 18;
      this.skillEffects.push(
        {
          kind: 'muzzle_flash',
          x: mx,
          y: my,
          z: 30,
          tx: mx + Math.cos(hero.facingAngle) * 58,
          ty: my + Math.sin(hero.facingAngle) * 58,
          tz: 42,
          scale: 12,
          color: '#7dd3fc',
          life: 0.2,
          maxLife: 0.2,
        },
        {
          kind: 'halo_ring',
          x: mx,
          y: my,
          z: 30,
          tilt: Math.PI * 0.45,
          scale: 38,
          color: '#38bdf8',
          life: 0.3,
          maxLife: 0.3,
        }
      );
      for (let i = 0; i < 4; i++) {
        const ox = (Math.random() - 0.5) * 150;
        const oy = (Math.random() - 0.5) * 110;
        this.spawnParabolicProjectile(
          mx,
          my,
          30,
          this.clampWorldX(cx + ox),
          this.clampWorldY(cy + oy),
          10,
          640 + i * 45,
          'ally',
          hero.uid,
          hero.statKey,
          hero.atk * 1.15,
          'cannonball',
          '#38bdf8',
          115,
          undefined,
          0.75
        );
      }
    }
  }

  private executeBossSlam(boss: BattleUnit) {
    boss.attackAnim = 0.45;
    this.audio.playBossSlam();
    this.triggerCameraImpulse(0.85, 11, '#ef4444', 0.26, 'boss');
    this.triggerHitstop(0.064, 'boss');
    this.shockwaves.push(
      {
        x: boss.x,
        y: boss.y,
        radius: 16,
        maxRadius: 165,
        color: '#ef4444',
        life: 0.5,
        maxLife: 0.5,
        lineWidth: 7,
      },
      {
        x: boss.x,
        y: boss.y,
        radius: 8,
        maxRadius: 110,
        color: '#f97316',
        life: 0.35,
        maxLife: 0.35,
        lineWidth: 5,
      }
    );
    this.skillEffects.push({
      kind: 'light_pillar',
      x: boss.x,
      y: boss.y,
      z: 0,
      scale: 34,
      height: 185,
      color: '#ef4444',
      coreColor: '#fed7aa',
      life: 0.65,
      maxLife: 0.65,
    });
    this.explosions.push({
      x: boss.x,
      y: boss.y,
      z: 6,
      radius: 145,
      color: '#ef4444',
      coreColor: '#fed7aa',
      kind: 'abyss',
      life: 0.88,
      maxLife: 0.88,
    });
    for (let s = 0; s < 14 && this.particles.length < 360; s++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 85;
      this.particles.push({
        x: boss.x + Math.cos(a) * 18,
        y: boss.y + Math.sin(a) * 14,
        z: 10 + Math.random() * 14,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        vz: 38 + Math.random() * 48,
        size: 8.5 + Math.random() * 5,
        color: s % 2 === 0 ? '#450a0a' : '#27272a',
        life: 0.75 + Math.random() * 0.35,
        maxLife: 1.1,
        kind: 'smoke',
      });
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      this.skillEffects.push({
        kind: 'shadow_shard',
        x: boss.x + Math.cos(a) * 70,
        y: boss.y + Math.sin(a) * 58,
        z: 0,
        rot: a,
        tilt: 0.3,
        scale: 9,
        height: 60,
        color: '#dc2626',
        life: 0.6,
        maxLife: 0.6,
      });
    }
    for (const ally of this.units) {
      if (ally.team === 'ally' && ally.hp > 0) {
        const d = Math.hypot(ally.x - boss.x, ally.y - boss.y);
        if (d <= 155) {
          const ang = Math.atan2(ally.y - boss.y, ally.x - boss.x);
          ally.vx = Math.cos(ang) * 185;
          ally.vy = Math.sin(ang) * 140;
          ally.vz = 135;
          this.applyDamage(boss.uid, boss.statKey, 'enemy', undefined, ally, boss.atk * 1.8, {
            isSkill: true,
            incomingAngle: ang,
          });
        }
      }
    }
  }

  private applyDamage(
    _attackerUid: string,
    attackerStatKey: string,
    attackerTeam: 'ally' | 'enemy',
    attackerSoldierType: BattleUnit['soldierType'],
    target: BattleUnit,
    rawDmg: number,
    opts: {
      isSkill?: boolean;
      isCrit?: boolean;
      isProjectile?: boolean;
      incomingAngle?: number;
      armorPierce?: number;
      knockback?: number;
      launchZ?: number;
      projVx?: number;
      projVy?: number;
    } = {}
  ) {
    if (target.hp <= 0) return;

    const buff = this.computeTeamBuffs();
    const defMult =
      (target.team === 'ally' ? buff.allyDefMult : buff.enemyDefMult) *
      ((target.parryTimer ?? 0) > 0 ? 1.4 : 1.0);

    // Samurai 心眼彈反 (melee parry)
    if (
      target.heroClass === 'samurai' &&
      !opts.isProjectile &&
      !opts.isSkill &&
      Math.random() < ((target.parryTimer ?? 0) > 0 ? 0.36 : 0.22)
    ) {
      const reduced = Math.max(2, Math.round(rawDmg * 0.2));
      target.hp = Math.max(1, target.hp - reduced);
      target.attackAnim = 0.28;
      this.audio.playParryClang(this.getPanForX(target.x));
      this.triggerHitstop(0.032, 'hero');
      this.triggerCameraImpulse(0.3, 4.5, '#fef08a', 0.1, 'hero');
      for (let s = 0; s < 8 && this.particles.length < 400; s++) {
        const pang = target.facingAngle + (Math.random() - 0.5) * 2.2;
        const pspd = 165 + Math.random() * 130;
        this.particles.push({
          x: target.x + target.facing * 16,
          y: target.y,
          z: 24 + Math.random() * 6,
          vx: Math.cos(pang) * pspd,
          vy: Math.sin(pang) * pspd,
          vz: 75 + Math.random() * 95,
          size: 3.0,
          color: '#fef08a',
          life: 0.28 + Math.random() * 0.12,
          maxLife: 0.4,
          kind: 'spark',
        });
      }
      this.texts.push({
        x: target.x,
        y: target.y,
        z: 62,
        text: '心眼彈反!',
        color: '#fda4af',
        life: 0.75,
        maxLife: 0.75,
        big: true,
      });
      this.slashes.push(
        {
          x: target.x + target.facing * 24,
          y: target.y,
          z: 26,
          angle: target.facingAngle,
          tilt: 0.45,
          spinDir: 1,
          kind: 'parry',
          color: '#fef08a',
          coreColor: '#ffffff',
          radius: 36,
          heavy: true,
          life: 0.2,
          maxLife: 0.2,
        },
        {
          x: target.x + target.facing * 24,
          y: target.y,
          z: 26,
          angle: target.facingAngle,
          tilt: -0.45,
          spinDir: -1,
          kind: 'parry',
          color: '#fda4af',
          coreColor: '#ffffff',
          radius: 36,
          heavy: true,
          life: 0.2,
          maxLife: 0.2,
        }
      );
      this.shockwaves.push({
        x: target.x + target.facing * 18,
        y: target.y,
        radius: 8,
        maxRadius: 62,
        color: '#fef08a',
        life: 0.24,
        maxLife: 0.24,
      });
      const attackerUnit = this.uidUnitMap.get(_attackerUid);
      if (attackerUnit && attackerUnit.hp > 0 && Math.hypot(attackerUnit.x - target.x, attackerUnit.y - target.y) <= 95) {
        attackerUnit.hp = Math.max(0, attackerUnit.hp - Math.round(target.atk * 0.65));
        attackerUnit.hitFlash = 0.16;
        attackerUnit.hitStagger = 0.14;
        attackerUnit.hitAngle = target.facingAngle;
      }
      return;
    }

    // Shield physical projectile & melee frontal deflection
    if (target.soldierType === 'shield' && opts.incomingAngle !== undefined) {
      const fromOriginX = -Math.cos(opts.incomingAngle);
      const fromOriginY = -Math.sin(opts.incomingAngle);
      const faceX = Math.cos(target.facingAngle);
      const faceY = Math.sin(target.facingAngle);
      const frontDot = fromOriginX * faceX + fromOriginY * faceY;
      const blockChance = (opts.isProjectile ? 0.76 : 0.24) + (target.team === 'ally' ? buff.allyBlockBonus : 0);

      if (frontDot > 0.25 && !opts.isSkill && Math.random() < blockChance) {
        const blocked = Math.max(1, Math.round(rawDmg * (opts.isProjectile ? 0.84 : 0.72)));
        const chip = Math.max(1, Math.round(rawDmg * (opts.isProjectile ? 0.14 : 0.26)));
        target.hp = Math.max(0, target.hp - chip);
        target.blockRecoil = 0.24;
        this.audio.playShieldBlock(this.getPanForX(target.x));

        const blkAttacker = !opts.isProjectile ? this.uidUnitMap.get(_attackerUid) : undefined;
        if (blkAttacker && blkAttacker.hp > 0) {
          blkAttacker.hitStagger = Math.max(blkAttacker.hitStagger, 0.11);
          blkAttacker.hitAngle = opts.incomingAngle + Math.PI;
        }

        if (target.team === 'ally' && this.statMap[target.statKey]) {
          this.statMap[target.statKey].damageBlocked += blocked;
        }

        const contactX = target.x + faceX * 13;
        const contactY = target.y + faceY * 11;
        if (opts.isProjectile) {
          const pvx = opts.projVx ?? Math.cos(opts.incomingAngle) * 300;
          const pvy = opts.projVy ?? Math.sin(opts.incomingAngle) * 300;
          this.deflectedArrows.push({
            x: contactX,
            y: contactY,
            z: 24,
            vx: -pvx * 0.28 + (Math.random() - 0.5) * 110,
            vy: -pvy * 0.28 + (Math.random() - 0.5) * 110,
            vz: 115 + Math.random() * 75,
            angle: Math.random() * Math.PI * 2,
            spin: (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 8),
            color: '#93c5fd',
            life: 0.7,
            maxLife: 0.7,
          });
        }

        const sparkCnt = opts.isProjectile ? 6 : 8;
        const deflectBase = opts.incomingAngle + Math.PI;
        for (let s = 0; s < sparkCnt && this.particles.length < 400; s++) {
          const ang = deflectBase + (Math.random() - 0.5) * 1.9;
          const spd = 145 + Math.random() * 125;
          this.particles.push({
            x: contactX,
            y: contactY,
            z: 22 + Math.random() * 6,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            vz: 65 + Math.random() * 95,
            size: 2.8,
            color: '#fde68a',
            life: 0.24 + Math.random() * 0.1,
            maxLife: 0.34,
            kind: 'spark',
          });
        }

        this.texts.push({
          x: target.x,
          y: target.y,
          z: 52,
          text: '格擋!',
          color: '#bae6fd',
          life: 0.58,
          maxLife: 0.58,
        });
        return;
      }
    }

    const attacker = this.uidUnitMap.get(_attackerUid);
    if (attacker && opts.incomingAngle !== undefined) {
      const groupId =
        attacker.squadId !== undefined
          ? attacker.squadId
          : (attackerTeam === 'ally' ? 0 : 100) +
            Math.max(0, Math.min(2, Math.floor(attacker.y / (this.worldHeight / 3))));
      target.engagedBy[groupId] = { angle: opts.incomingAngle, timer: 2.8 };
    }

    // Check rear flank & use unified CombatFormula
    let isRearFlank = false;
    if (opts.incomingAngle !== undefined) {
      const fromOriginX = -Math.cos(opts.incomingAngle);
      const fromOriginY = -Math.sin(opts.incomingAngle);
      const frontDot =
        fromOriginX * Math.cos(target.facingAngle) + fromOriginY * Math.sin(target.facingAngle);
      if (frontDot < -0.2) {
        isRearFlank = true;
      }
    }

    let isCrit = opts.isCrit;
    if (
      !isCrit &&
      attacker &&
      attacker.heroClass === 'ranger' &&
      Math.hypot(attacker.x - target.x, attacker.y - target.y) >= 180 &&
      Math.random() < 0.25
    ) {
      isCrit = true;
    }

    const { damage: dmg, isCounter: counterTag } = calculateCombatDamage({
      attackerTeam,
      rawAtk: rawDmg,
      attackerEncircled: attacker?.encircled ?? false,
      targetDef: target.def,
      targetDefMult: defMult,
      targetEncircled: target.encircled,
      armorPierce: opts.armorPierce,
      isCrit,
      isRearFlank,
      attackerSoldierType,
      targetSoldierType: target.soldierType,
      targetHeroClass: target.heroClass,
    });

    target.hp = Math.max(0, target.hp - dmg);
    target.hitFlash = opts.isCrit || opts.isSkill ? 0.2 : 0.15;
    target.hitStagger = opts.isCrit || opts.isSkill ? 0.17 : 0.11;
    if (opts.incomingAngle !== undefined) {
      target.hitAngle = opts.incomingAngle;
    }

    // Valkyrie 不屈誓約 passive (once per battle at HP < 35%)
    if (
      target.heroClass === 'vanguard' &&
      target.isHero &&
      !target.passiveTriggered &&
      target.hp > 0 &&
      target.hp < target.maxHp * 0.35
    ) {
      target.passiveTriggered = true;
      target.parryTimer = 4.0;
      const healAmt = Math.round(target.maxHp * 0.12);
      target.hp = Math.min(target.maxHp, target.hp + healAmt);
      this.shockwaves.push({
        x: target.x,
        y: target.y,
        radius: 12,
        maxRadius: 120,
        color: '#fb7185',
        life: 0.42,
        maxLife: 0.42,
        lineWidth: 4,
      });
      this.texts.push({
        x: target.x,
        y: target.y,
        z: 66,
        text: `不屈誓約! +${healAmt}`,
        color: '#fda4af',
        life: 1.0,
        maxLife: 1.0,
        big: true,
      });
    }

    if (opts.incomingAngle !== undefined && !target.isBoss) {
      const massFactor = Math.max(0.35, Math.min(1.25, 1.15 / Math.sqrt(Math.max(0.5, target.mass))));
      if (opts.knockback) {
        target.vx += Math.cos(opts.incomingAngle) * opts.knockback * 4.8 * massFactor;
        target.vy += Math.sin(opts.incomingAngle) * opts.knockback * 3.8 * massFactor;
      }
      if (opts.launchZ && opts.launchZ > 0) {
        target.vz = Math.max(target.vz, opts.launchZ * massFactor);
      }
    }

    if (target.freezeTimer > 0 && this.particles.length < 360) {
      for (let ic = 0; ic < 4; ic++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 70 + Math.random() * 80;
        this.particles.push({
          x: target.x,
          y: target.y,
          z: 18 + Math.random() * 14,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          vz: 65 + Math.random() * 75,
          size: 3.8,
          color: ic % 2 === 0 ? '#a5f3fc' : '#ffffff',
          life: 0.45,
          maxLife: 0.45,
          kind: 'ice_shard',
        });
      }
    }

    if (attackerTeam === 'ally') {
      this.totalDamageDealt += dmg;
      if (this.statMap[attackerStatKey]) {
        this.statMap[attackerStatKey].damageDealt += dmg;
      }
    } else if (this.statMap[target.statKey]) {
      this.statMap[target.statKey].damageTaken += dmg;
    }

    if (target.hp <= 0) {
      const fatalLaunch = Boolean(opts.isCrit || opts.isSkill || target.vz > 40);
      target.deathTimer = fatalLaunch ? 0.68 : 0.52;
      if (fatalLaunch && opts.incomingAngle !== undefined && !target.isBoss) {
        target.vx += Math.cos(opts.incomingAngle) * 145;
        target.vy += Math.sin(opts.incomingAngle) * 110;
        target.vz = Math.max(target.vz, 95 + Math.random() * 55);
      }
      this.corpses.push({
        x: target.x,
        y: target.y,
        facing: target.facing,
        color: target.color,
        life: 7.5,
        maxLife: 7.5,
      });
      if (this.battleDecals.length < 180) {
        this.battleDecals.push({
          x: target.x + (Math.random() - 0.5) * 10,
          y: target.y + (Math.random() - 0.5) * 6,
          angle: Math.random() * Math.PI * 2,
          kind: 'blood',
          color: '#7f1d1d',
          scale: target.isHero || target.isBoss ? 1.45 : 0.9 + Math.random() * 0.35,
          life: 32,
          maxLife: 32,
        });
        if (this.battleDecals.length < 180 && Math.random() < 0.65) {
          this.battleDecals.push({
            x: target.x + (Math.random() - 0.5) * 18,
            y: target.y + (Math.random() - 0.5) * 10,
            angle: (Math.random() - 0.5) * 2.2,
            kind: target.soldierType === 'shield' ? 'shield' : 'weapon',
            color: target.color,
            scale: 1,
            life: 32,
            maxLife: 32,
          });
        }
      }
      if (attackerTeam === 'ally') {
        if (this.statMap[attackerStatKey]) this.statMap[attackerStatKey].kills += 1;
        this.allyMorale = Math.min(100, this.allyMorale + (target.isBoss ? 8 : 1));
        this.enemyMorale = Math.max(8, this.enemyMorale - (target.isBoss ? 10 : 1));
        if (target.isBoss) {
          this.pushCombatLog(`🏆 敵軍統帥【${target.name}】已被擊破！`, '#fbbf24');
        }
      } else {
        this.enemyMorale = Math.min(100, this.enemyMorale + (target.isHero ? 6 : 1));
        this.allyMorale = Math.max(8, this.allyMorale - (target.isHero ? 7 : 1));
        if (target.isHero) {
          this.pushCombatLog(`💔 我方英雄【${target.name}】重傷退場！`, '#fda4af');
        }
      }
    }

    const pCount = this.isLargeBattle
      ? opts.isSkill || opts.isCrit
        ? 4
        : 2
      : opts.isSkill || opts.isCrit
      ? 9
      : 4;
    const maxParticles = this.isLargeBattle ? 380 : 350;
    const baseAng = opts.incomingAngle ?? 0;
    const hitX = target.x - Math.cos(baseAng) * 7;
    const hitY = target.y - Math.sin(baseAng) * 7;
    for (let s = 0; s < pCount; s++) {
      if (this.particles.length >= maxParticles) break;
      const isBlood = !opts.isProjectile && s === 0 && Math.random() < 0.55;
      const ang = isBlood
        ? baseAng + (Math.random() - 0.5) * 1.1
        : baseAng + Math.PI * (Math.random() > 0.45 ? 1 : 0) + (Math.random() - 0.5) * 1.45;
      const spd = isBlood ? 55 + Math.random() * 75 : 125 + Math.random() * 140;
      this.particles.push({
        x: hitX + (Math.random() - 0.5) * 6,
        y: hitY + (Math.random() - 0.5) * 6,
        z: 19 + Math.random() * 10,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        vz: isBlood ? 42 + Math.random() * 55 : 68 + Math.random() * 98,
        size: isBlood ? 2.4 : opts.isCrit || opts.isSkill ? 3.4 : 2.5,
        color: isBlood ? '#7f1d1d' : opts.isCrit ? '#fef08a' : '#fbbf24',
        life: 0.24 + Math.random() * 0.14,
        maxLife: 0.38,
        kind: isBlood ? 'blood' : 'spark',
      });
    }

    const label = opts.isCrit
      ? `暴擊 -${dmg}!`
      : opts.isSkill
      ? `-${dmg}!`
      : counterTag
      ? `剋制 -${dmg}`
      : `-${dmg}`;
    const color = opts.isCrit
      ? '#fb7185'
      : opts.isSkill
      ? '#fde047'
      : attackerTeam === 'ally'
      ? counterTag
        ? '#34d399'
        : '#ffffff'
      : '#f87171';

    const showText =
      !this.isLargeBattle || target.isHero || target.isBoss || Boolean(opts.isCrit) || Boolean(opts.isSkill);
    if (showText) {
      this.texts.push({
        x: target.x + (Math.random() - 0.5) * 16,
        y: target.y,
        z: target.isHero ? 62 : 44,
        text: label,
        color,
        life: 0.72,
        maxLife: 0.72,
        big: opts.isCrit || opts.isSkill,
      });
    }
  }

  private updateProjectiles(aliveUnits: BattleUnit[], dt: number) {
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vz -= GRAVITY * dt;
      p.z += p.vz * dt;
      if (p.trail) {
        p.trail.push({ x: p.x, y: p.y, z: p.z });
        if (p.trail.length > 5) p.trail.shift();
      }

      const projAngle = Math.atan2(p.vy, p.vx);

      if (p.z <= 34 && p.z >= -4) {
        this.spatialGrid.queryRadius(p.x, p.y, 40, (t) => {
          if (!p.alive || t.team === p.team || t.hp <= 0) return;
          if (p.hitUids?.has(t.uid)) return;
          const hitRadius = t.isBoss ? 36 : t.isHero ? 28 : 22;
          if (Math.hypot(t.x - p.x, t.y - p.y) <= hitRadius) {
            if (p.aoeRadius) {
              this.explodeAoe(p, aliveUnits);
              p.alive = false;
              return;
            }
            this.applyDamage(p.attackerUid, p.attackerStatKey, p.team, 'archer', t, p.damage, {
              isProjectile: true,
              incomingAngle: projAngle,
              armorPierce: p.armorPierce,
              projVx: p.vx,
              projVy: p.vy,
            });
            if (p.pierceLeft && p.pierceLeft > 0) {
              p.pierceLeft -= 1;
              p.hitUids?.add(t.uid);
            } else {
              p.alive = false;
            }
          }
        });
      }

      if (p.alive && p.z <= 0) {
        p.alive = false;
        if (p.aoeRadius) {
          this.explodeAoe(p, aliveUnits);
        } else if (
          p.kind === 'arrow' ||
          p.kind === 'wind_arrow' ||
          p.kind === 'tower_arrow' ||
          p.kind === 'shadow_bolt'
        ) {
          this.audio.playArrowThud();
          if (this.groundArrows.length < 360) {
            this.groundArrows.push({
              x: p.x,
              y: p.y,
              angle: Math.atan2(p.vy, p.vx) * 0.25 + (Math.random() - 0.5) * 0.35,
              color: p.color,
              wobble: 0.35,
              life: 26,
              maxLife: 26,
            });
          }
        }
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.alive);
  }

  private explodeAoe(p: Projectile, aliveUnits: BattleUnit[]) {
    const r = p.aoeRadius ?? 68;
    if (p.kind === 'cannonball') {
      this.audio.playCannonExplosion();
      this.triggerCameraImpulse(0.34, 6.8, '#38bdf8', 0.12, 'hero');
      this.scorchMarks.push({
        x: p.x,
        y: p.y,
        radius: r * 0.52,
        life: 14,
        maxLife: 14,
      });
      this.explosions.push({
        x: p.x,
        y: p.y,
        z: 6,
        radius: r * 0.92,
        color: '#38bdf8',
        coreColor: '#f0f9ff',
        kind: 'cannon',
        life: 0.72,
        maxLife: 0.72,
      });
      for (let k = 0; k < 14 && this.particles.length < 380; k++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 75 + Math.random() * 115;
        this.particles.push({
          x: p.x,
          y: p.y,
          z: 10,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          vz: 95 + Math.random() * 105,
          size: 3.8,
          color: k % 2 === 0 ? '#7dd3fc' : '#fde047',
          life: 0.48,
          maxLife: 0.48,
          kind: 'ember',
        });
      }
      for (let s = 0; s < 10 && this.particles.length < 360; s++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 30 + Math.random() * 55;
        this.particles.push({
          x: p.x + Math.cos(ang) * 10,
          y: p.y + Math.sin(ang) * 8,
          z: 8 + Math.random() * 10,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          vz: 38 + Math.random() * 44,
          size: 7.5 + Math.random() * 4.5,
          color: s % 2 === 0 ? '#475569' : '#1e293b',
          life: 0.72 + Math.random() * 0.35,
          maxLife: 1.07,
          kind: 'smoke',
        });
      }
    } else if (p.kind === 'fireball') {
      this.audio.playMeteorImpact(this.getPanForX(p.x));
      this.explosions.push({
        x: p.x,
        y: p.y,
        z: 8,
        radius: r * 0.76,
        color: '#f97316',
        coreColor: '#fffbeb',
        kind: 'fire',
        life: 0.56,
        maxLife: 0.56,
      });
      for (let k = 0; k < 8 && this.particles.length < 360; k++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 50 + Math.random() * 85;
        this.particles.push({
          x: p.x,
          y: p.y,
          z: 10,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          vz: 70 + Math.random() * 75,
          size: 3.6,
          color: k % 2 === 0 ? '#fb923c' : '#fde047',
          life: 0.42,
          maxLife: 0.42,
          kind: k < 4 ? 'ember' : 'smoke',
        });
      }
    }
    this.shockwaves.push({
      x: p.x,
      y: p.y,
      radius: 8,
      maxRadius: r,
      color: p.color,
      life: 0.34,
      maxLife: 0.34,
    });
    for (const t of aliveUnits) {
      if (t.team === p.team || t.hp <= 0) continue;
      if (Math.hypot(t.x - p.x, t.y - p.y) <= r) {
        const ang = Math.atan2(t.y - p.y, t.x - p.x);
        if (p.kind === 'cannonball' && !t.isBoss) {
          const mf = Math.max(0.45, 1.15 / Math.sqrt(Math.max(0.5, t.mass)));
          t.vx += Math.cos(ang) * 145 * mf;
          t.vy += Math.sin(ang) * 110 * mf;
          t.vz = Math.max(t.vz, 125 * mf);
        }
        this.applyDamage(p.attackerUid, p.attackerStatKey, p.team, undefined, t, p.damage, {
          isSkill: true,
          armorPierce: p.armorPierce,
          incomingAngle: ang,
        });
      }
    }
  }

  private updateMeteors(aliveUnits: BattleUnit[], dt: number) {
    for (const m of this.meteors) {
      if (m.exploded) continue;
      m.z += m.vz * dt;
      if (m.z > 24 && Math.random() < dt * 32 && this.particles.length < 360) {
        this.particles.push({
          x: m.x + (Math.random() - 0.5) * 16,
          y: m.y + (Math.random() - 0.5) * 12,
          z: m.z + 6,
          vx: (Math.random() - 0.5) * 40,
          vy: (Math.random() - 0.5) * 32,
          vz: 65 + Math.random() * 65,
          size: 5.2,
          color: Math.random() < 0.65 ? '#fb923c' : '#57534e',
          life: 0.38,
          maxLife: 0.38,
          kind: Math.random() < 0.7 ? 'ember' : 'smoke',
        });
      }
      if (m.z <= 0) {
        m.exploded = true;
        this.audio.playMeteorImpact();
        this.triggerCameraImpulse(0.48, 8.2, '#f97316', 0.16, 'meteor');
        this.scorchMarks.push({
          x: m.x,
          y: m.y,
          radius: m.radius * 0.72,
          life: 11,
          maxLife: 11,
        });
        this.explosions.push({
          x: m.x,
          y: m.y,
          z: 8,
          radius: m.radius * 0.96,
          color: '#f97316',
          coreColor: '#fffbeb',
          kind: 'fire',
          life: 0.85,
          maxLife: 0.85,
        });
        this.shockwaves.push({
          x: m.x,
          y: m.y,
          radius: 14,
          maxRadius: m.radius,
          color: '#f97316',
          life: 0.48,
          maxLife: 0.48,
          lineWidth: 5,
        });
        for (let k = 0; k < 18 && this.particles.length < 380; k++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 75 + Math.random() * 145;
          this.particles.push({
            x: m.x,
            y: m.y,
            z: 8,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            vz: 105 + Math.random() * 135,
            size: 4.5,
            color: k % 2 === 0 ? '#fb923c' : '#fde047',
            life: 0.56,
            maxLife: 0.56,
            kind: 'ember',
          });
        }
        for (let s = 0; s < 12 && this.particles.length < 360; s++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 28 + Math.random() * 68;
          this.particles.push({
            x: m.x + Math.cos(ang) * 14,
            y: m.y + Math.sin(ang) * 10,
            z: 8 + Math.random() * 14,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            vz: 42 + Math.random() * 52,
            size: 9.0 + Math.random() * 5.5,
            color: s % 2 === 0 ? '#3f2e26' : '#1c1917',
            life: 0.85 + Math.random() * 0.4,
            maxLife: 1.25,
            kind: 'smoke',
          });
        }
        for (const t of aliveUnits) {
          if (t.team === m.team || t.hp <= 0) continue;
          if (Math.hypot(t.x - m.x, t.y - m.y) <= m.radius) {
            const ang = Math.atan2(t.y - m.y, t.x - m.x);
            const mf = Math.max(0.42, 1.15 / Math.sqrt(Math.max(0.5, t.mass)));
            if (!t.isBoss) {
              t.vx += Math.cos(ang) * 115 * mf;
              t.vy += Math.sin(ang) * 85 * mf;
            }
            t.vz = t.isBoss ? 40 : 135 * mf;
            this.applyDamage(m.attackerUid, m.attackerStatKey, m.team, undefined, t, m.damage, {
              isSkill: true,
              incomingAngle: ang,
            });
          }
        }
      }
    }
    this.meteors = this.meteors.filter((m) => !m.exploded);
  }

  private updateVfxAndParticles(dt: number) {
    for (const da of this.deflectedArrows) {
      da.x += da.vx * dt;
      da.y += da.vy * dt;
      da.vz -= GRAVITY * dt;
      da.z = Math.max(0, da.z + da.vz * dt);
      if (da.z > 0) da.angle += da.spin * dt;
      da.life -= dt;
    }
    this.deflectedArrows = this.deflectedArrows.filter((d) => d.life > 0);

    for (const ga of this.groundArrows) {
      ga.wobble = Math.max(0, ga.wobble - dt);
      ga.life -= dt;
    }
    this.groundArrows = this.groundArrows.filter((g) => g.life > 0);

    for (const c of this.corpses) c.life -= dt;
    this.corpses = this.corpses.filter((c) => c.life > 0);

    for (const d of this.battleDecals) d.life -= dt;
    this.battleDecals = this.battleDecals.filter((d) => d.life > 0);

    for (const m of this.scorchMarks) m.life -= dt;
    this.scorchMarks = this.scorchMarks.filter((m) => m.life > 0);

    for (const txt of this.texts) {
      txt.z += 28 * dt;
      txt.life -= dt;
    }
    this.texts = this.texts.filter((t) => t.life > 0);

    for (const sw of this.shockwaves) {
      sw.life -= dt;
      const progress = 1 - sw.life / sw.maxLife;
      sw.radius = sw.maxRadius * progress;
    }
    this.shockwaves = this.shockwaves.filter((s) => s.life > 0);

    for (const sl of this.slashes) sl.life -= dt;
    this.slashes = this.slashes.filter((s) => s.life > 0);

    for (const fx of this.skillEffects) {
      if (fx.vx) fx.x += fx.vx * dt;
      if (fx.vy) fx.y += fx.vy * dt;
      if (fx.kind === 'petal') {
        fx.z = Math.max(2, fx.z + (fx.vz ?? 20) * dt);
        fx.vz = (fx.vz ?? 20) - 55 * dt;
        fx.vx = (fx.vx ?? 0) * Math.exp(-1.5 * dt);
        fx.vy = (fx.vy ?? 0) * Math.exp(-1.5 * dt);
      }
      fx.life -= dt;
    }
    this.skillEffects = this.skillEffects.filter((f) => f.life > 0);

    for (const ex of this.explosions) ex.life -= dt;
    this.explosions = this.explosions.filter((e) => e.life > 0);

    for (const ff of this.frostFields) ff.life -= dt;
    this.frostFields = this.frostFields.filter((f) => f.life > 0);

    for (const pt of this.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.kind === 'dust' || pt.kind === 'heal' || pt.kind === 'smoke' || pt.kind === 'frost_mist') {
        pt.z += pt.vz * dt;
        pt.vx *= Math.exp(-1.6 * dt);
        pt.vy *= Math.exp(-1.6 * dt);
        pt.size += (pt.kind === 'smoke' ? 8.5 : pt.kind === 'frost_mist' ? 6.5 : 3.5) * dt;
      } else if (pt.kind === 'petal') {
        pt.vz -= 65 * dt;
        pt.z = Math.max(1, pt.z + pt.vz * dt);
        pt.vx *= Math.exp(-1.8 * dt);
        pt.vy *= Math.exp(-1.8 * dt);
      } else {
        pt.vz -= GRAVITY * 0.85 * dt;
        const nextZ = pt.z + pt.vz * dt;
        if ((pt.kind === 'spark' || pt.kind === 'ice_shard') && nextZ <= 0 && pt.vz < -25) {
          pt.z = 0.5;
          pt.vz = -pt.vz * 0.38;
          pt.vx *= 0.65;
          pt.vy *= 0.65;
        } else {
          pt.z = Math.max(0, nextZ);
        }
      }
      pt.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const rm of this.rallyMarkers) rm.life -= dt;
    this.rallyMarkers = this.rallyMarkers.filter((r) => r.life > 0);
  }

  private updateCameraAndShake(dtReal: number) {
    this.shakeCooldown = Math.max(0, this.shakeCooldown - dtReal);
    if (this.shakeIntensity > 0.1) {
      this.shakeX = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      this.shakeY = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      this.shakeIntensity *= Math.exp(-14 * dtReal);
    } else {
      this.shakeIntensity = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }

    if (this.cameraPunch > 0.005) {
      this.cameraPunch *= Math.exp(-11 * dtReal);
    } else {
      this.cameraPunch = 0;
    }
    if (Math.abs(this.shakeRoll) > 0.0005) {
      this.shakeRoll *= Math.exp(-18 * dtReal);
    } else {
      this.shakeRoll = 0;
    }
    if (this.screenFlashAlpha > 0.005) {
      this.screenFlashAlpha *= Math.exp(-9.5 * dtReal);
    } else {
      this.screenFlashAlpha = 0;
    }

    if (this.phase === 'fighting' && this.focusedHeroId) {
      const hero = this.units.find(
        (u) => u.team === 'ally' && u.isHero && u.heroId === this.focusedHeroId && u.hp > 0
      );
      if (hero) {
        const lerp = Math.min(1, dtReal * 5.2);
        this.camCenterX += (hero.x - this.camCenterX) * lerp;
        this.camCenterY += (hero.y - this.camCenterY) * lerp;
        this.cameraZoom += (1.05 - this.cameraZoom) * Math.min(1, dtReal * 3.5);
        return;
      }
      this.focusedHeroId = null;
    }

    if ((this.phase === 'fighting' || this.phase === 'outro') && this.autoCamera) {
      let sumX = 0;
      let sumY = 0;
      let count = 0;
      for (const u of this.units) {
        if (u.hp <= 0) continue;
        const weight =
          this.phase === 'outro'
            ? u.isHero
              ? 3.5
              : 1
            : u.attackAnim > 0 || u.hitFlash > 0 || u.skillAnimTimer > 0
            ? 5.5
            : u.isHero || u.isBoss
            ? 3.0
            : u.chargeSpeed > 0.5
            ? 2.8
            : 0.6;
        sumX += u.x * weight;
        sumY += u.y * weight;
        count += weight;
      }
      if (count > 0) {
        const tx = Math.max(260, Math.min(this.worldWidth - 260, sumX / count));
        const ty = Math.max(180, Math.min(this.worldHeight - 180, sumY / count));
        const lerp = Math.min(1, dtReal * 3.5);
        const targetZoom = this.phase === 'outro' ? 0.92 : this.isLargeBattle ? 0.58 : 0.86;
        this.camCenterX += (tx - this.camCenterX) * lerp;
        this.camCenterY += (ty - this.camCenterY) * lerp;
        this.cameraZoom += (targetZoom - this.cameraZoom) * Math.min(1, dtReal * 2.4);
      }
    }
  }

  private updateOutro(dtReal: number) {
    this.outroTimer = Math.max(0, this.outroTimer - dtReal);
    const elapsedOutro = this.outroDuration - this.outroTimer;
    // Slow-motion finisher for first 0.7s so final kills are clearly visible
    const simDt = elapsedOutro < 0.7 ? dtReal * 0.35 : dtReal;

    if (this.cutIn) {
      this.cutIn.timer -= dtReal;
      if (this.cutIn.timer <= 0) this.cutIn = null;
    }

    const aliveUnits = this.units.filter((u) => u.hp > 0);
    for (const u of this.units) {
      if (u.hp <= 0) {
        if (u.deathTimer > 0) {
          u.hitFlash = Math.max(0, u.hitFlash - simDt);
          u.hitStagger = Math.max(0, u.hitStagger - simDt);
          this.integrateUnitKnockback(u, simDt, true);
          u.deathTimer = Math.max(0, u.deathTimer - simDt);
          if (u.deathTimer === 0) u.dead = true;
        }
        continue;
      }

      u.hitFlash = Math.max(0, u.hitFlash - simDt);
      u.hitStagger = Math.max(0, u.hitStagger - simDt);
      u.attackAnim = Math.max(0, u.attackAnim - simDt);
      u.animTime += simDt;
      u.animState = u.attackAnim > 0 ? 'attack' : 'idle';

      this.integrateUnitKnockback(u, simDt, true);
    }

    // Victory cheer jumps & celebratory confetti sparks
    if (this.outroVictory && elapsedOutro >= 0.35) {
      this.cheerTickTimer -= dtReal;
      if (this.cheerTickTimer <= 0) {
        this.cheerTickTimer = 0.28;
        const aliveAllies = aliveUnits.filter((u) => u.team === 'ally');
        const confettiColors = ['#fbbf24', '#38bdf8', '#4ade80', '#fb7185', '#fef08a'];

        for (const u of aliveAllies) {
          if (u.z === 0 && Math.random() < (u.isHero ? 0.65 : 0.35)) {
            u.vz = 110 + Math.random() * 60;
            u.attackAnim = 0.28;
          }
          if (u.isHero && this.particles.length < 320) {
            for (let k = 0; k < 5; k++) {
              const ang = Math.random() * Math.PI * 2;
              const spd = 40 + Math.random() * 95;
              this.particles.push({
                x: u.x + (Math.random() - 0.5) * 20,
                y: u.y,
                z: 48,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd,
                vz: 110 + Math.random() * 120,
                size: 3.6,
                color: confettiColors[Math.floor(Math.random() * confettiColors.length)],
                life: 0.75 + Math.random() * 0.35,
                maxLife: 1.1,
                kind: 'spark',
              });
            }
          }
        }

        const heroCheer = aliveAllies.find((u) => u.isHero);
        if (heroCheer) {
          this.shockwaves.push({
            x: heroCheer.x,
            y: heroCheer.y,
            radius: 12,
            maxRadius: 95,
            color: '#fbbf24',
            life: 0.45,
            maxLife: 0.45,
            lineWidth: 3.5,
          });
        }
      }
    }

    this.updateProjectiles(aliveUnits, simDt);
    this.updateMeteors(aliveUnits, simDt);
    this.updateVfxAndParticles(simDt);
    this.updateCameraAndShake(dtReal);

    if (this.outroTimer <= 0) {
      this.finalizeBattleResult();
    }
  }

  private checkBattleEnd() {
    if (this.phase !== 'fighting') return;
    const alliesAlive = this.units.filter((u) => u.team === 'ally' && u.hp > 0).length;
    const enemiesAlive = this.units.filter((u) => u.team === 'enemy' && u.hp > 0).length;

    if (alliesAlive === 0 || enemiesAlive === 0) {
      const victory = enemiesAlive === 0 && alliesAlive > 0;
      this.phase = 'outro';
      this.outroVictory = victory;
      this.outroTimer = this.outroDuration;
      this.cheerTickTimer = 0.25;
      this.autoCamera = true;
      this.bannerMessage = null;
      this.triggerShake(4.0, 'boss');
      this.audio.playBattleEnd(victory);
    }
  }

  private finalizeBattleResult() {
    const alliesAlive = this.units.filter((u) => u.team === 'ally' && u.hp > 0).length;
    const victory = this.outroVictory ?? alliesAlive > 0;
    this.finished = true;
    this.phase = 'finished';

    const critTriggered =
      victory &&
      this.playerState.systemTalent === 'plunder_x10' &&
      Math.random() < 0.5;
    const critMult = critTriggered ? 2.5 : 1;
    const tavernExpMult = 1 + (this.playerState.buildings.goddess_tavern - 1) * 0.15;
    const passive = getTerritoryPerBattleIncome(this.playerState);
    const territoryCaptured =
      victory && !this.playerState.clearedQuests.includes(this.quest.id);

    const unitStats: BattleUnitStatSummary[] = Object.values(this.statMap).sort(
      (a, b) =>
        b.damageDealt + b.damageBlocked * 0.8 + b.kills * 100 -
        (a.damageDealt + a.damageBlocked * 0.8 + a.kills * 100)
    );
    const mvp =
      unitStats.find((s) => s.isHero && s.damageDealt > 0) || unitStats[0];

    const pointsCaptured = this.controlPoints.filter((c) => c.owner === 'ally').length;

    this.result = {
      victory,
      quest: this.quest,
      goldEarned: Math.round(
        (victory ? this.quest.rewardGold : this.quest.rewardGold * 0.2) * critMult
      ),
      woodEarned: Math.round(
        (victory ? this.quest.rewardWood : this.quest.rewardWood * 0.25) * critMult
      ),
      crystalEarned: Math.round(
        (victory ? this.quest.rewardCrystal : this.quest.rewardCrystal * 0.2) * critMult
      ),
      expEarned: Math.round(
        (victory ? this.quest.rewardExp : this.quest.rewardExp * 0.25) * tavernExpMult
      ),
      critTriggered,
      territoryCaptured,
      passiveGold: passive.gold,
      passiveWood: passive.wood,
      passiveCrystal: passive.crystal,
      damageDealt: this.totalDamageDealt,
      survivors: alliesAlive,
      durationSec: Math.round(this.elapsedSec),
      mvpName: mvp?.name,
      mvpPortrait: mvp?.portrait,
      mvpDamage: mvp?.damageDealt,
      mvpKills: mvp?.kills,
      unitStats,
      pointsCaptured,
      totalPoints: this.controlPoints.length,
      finalAllyMorale: Math.round(this.allyMorale),
      finalEnemyMorale: Math.round(this.enemyMorale),
    };
  }

  // ===== HUD Snapshot & Render =====

  getHeroHudList(): HeroHudInfo[] {
    return this.units
      .filter((u) => u.team === 'ally' && u.isHero && u.heroId)
      .map((u) => {
        const t = HERO_TEMPLATES[u.heroId!];
        return {
          heroId: u.heroId!,
          name: t.name,
          portrait: t.portrait,
          hp: u.hp,
          maxHp: u.maxHp,
          skillProgress: u.skillCooldown > 0 ? u.skillTimer / u.skillCooldown : 0,
          skillReady: u.hp > 0 && u.skillTimer >= u.skillCooldown,
          skillName: t.skillName,
          alive: u.hp > 0,
        };
      });
  }

  getSnapshot(): EngineSnapshot {
    const alliesAlive = this.units.filter((u) => u.team === 'ally' && u.hp > 0).length;
    const enemiesAlive = this.units.filter((u) => u.team === 'enemy' && u.hp > 0).length;

    const allHeroIds = Object.keys(HERO_TEMPLATES);
    const activeSquads = this.isLargeBattle
      ? [
          { id: 0, name: '北翼破陣軍團', soldierType: 'cavalry' as const, heroIds: allHeroIds.slice(0, 4) },
          { id: 1, name: '中軍主力方陣', soldierType: 'shield' as const, heroIds: allHeroIds.slice(4, 7) },
          { id: 2, name: '南翼遠程聯軍', soldierType: 'archer' as const, heroIds: allHeroIds.slice(7) },
        ]
      : getActiveSquads(this.playerState);
    const squadHud: SquadHudInfo[] = activeSquads.map((sq) => {
      const plan = this.plans[sq.id];
      const members = this.units.filter((u) => u.team === 'ally' && u.squadId === sq.id);
      const aliveMembers = members.filter((u) => u.hp > 0);
      const totalHp = members.reduce((s, u) => s + u.maxHp, 0);
      const curHp = aliveMembers.reduce((s, u) => s + u.hp, 0);
      const targetCp = this.controlPoints.find((c) => c.id === plan?.targetPointId);

      let statusLabel = '待命';
      if (this.phase === 'planning') {
        statusLabel = targetCp ? `目標：${targetCp.name}` : '自由推進';
      } else if (aliveMembers.length === 0) {
        statusLabel = '全隊陣亡';
      } else if (aliveMembers.some((u) => u.attackAnim > 0)) {
        statusLabel =
          sq.soldierType === 'archer'
            ? '齊射壓制中'
            : sq.soldierType === 'cavalry'
            ? '鐵騎交鋒中'
            : sq.soldierType === 'shield'
            ? '盾牆扛線中'
            : '白刃激戰中';
      } else if (aliveMembers.some((u) => u.chargeSpeed >= 0.5)) {
        statusLabel = '全速衝鋒！';
      } else if (targetCp && targetCp.owner !== 'ally') {
        statusLabel = `進軍：${targetCp.name}`;
      } else {
        statusLabel = '推進掃蕩中';
      }

      const encircledCount = aliveMembers.filter((u) => u.encircled).length;

      return {
        squadId: sq.id,
        name: sq.name,
        soldierType: sq.soldierType,
        soldierName: SOLDIER_TEMPLATES[sq.soldierType].name,
        color: SOLDIER_TEMPLATES[sq.soldierType].color,
        aliveCount: aliveMembers.length,
        totalCount: members.length,
        hpRatio: totalHp > 0 ? curHp / totalHp : 0,
        stance: plan?.stance ?? 'assault',
        targetPointId: plan?.targetPointId ?? null,
        targetPointName: targetCp?.name ?? '未指定',
        waypointCount: plan?.waypoints.length ?? 0,
        waypoints: plan?.waypoints ?? [],
        encircledCount,
        statusLabel,
        heroPortraits: sq.heroIds.map((id) => HERO_TEMPLATES[id]?.portrait).filter(Boolean),
      };
    });

    const boss = this.units.find((u) => u.team === 'enemy' && u.isBoss && u.hp > 0);

    return {
      phase: this.phase,
      paused: this.paused,
      autoSkill: this.autoSkill,
      outroVictory: this.outroVictory,
      alliesAlive,
      enemiesAlive,
      allyMorale: Math.round(this.allyMorale),
      enemyMorale: Math.round(this.enemyMorale),
      selectedSquadId: this.selectedSquadId,
      activeWaypointAction: this.activeWaypointAction,
      autoCamera: this.autoCamera,
      cameraZoom: this.cameraZoom,
      elapsedSec: Math.round(this.elapsedSec),
      bannerMessage: this.bannerMessage,
      activeOrder:
        this.activeOrder && this.orderTimer > 0
          ? {
              id: this.activeOrder,
              label: BATTLE_ORDER_LABELS[this.activeOrder],
              remainingSec: Math.ceil(this.orderTimer),
            }
          : null,
      orderCooldownSec: Math.ceil(this.orderCooldown),
      bossHud: boss
        ? {
            name: boss.name,
            hp: boss.hp,
            maxHp: boss.maxHp,
            casting: boss.bossSkillPending,
          }
        : null,
      heroHud: this.getHeroHudList(),
      squadHud,
      controlPoints: this.controlPoints.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        owner: c.owner,
        captureProgress: Math.round(c.captureProgress),
        effectDesc: c.effectDesc,
      })),
      plans: this.plans,
      combatLogs: [...this.combatLogs],
      focusedHeroId: this.focusedHeroId,
    };
  }

  getRenderState(): RenderContextState {
    return {
      viewWidth: this.viewWidth,
      viewHeight: this.viewHeight,
      worldWidth: this.worldWidth,
      worldHeight: this.worldHeight,
      camCenterX: this.camCenterX,
      camCenterY: this.camCenterY,
      cameraZoom: this.cameraZoom,
      shakeX: this.shakeX,
      shakeY: this.shakeY,
      phase: this.phase,
      quest: this.quest,
      units: this.units,
      controlPoints: this.controlPoints,
      plans: this.plans,
      selectedSquadId: this.selectedSquadId,
      projectiles: this.projectiles,
      deflectedArrows: this.deflectedArrows,
      groundArrows: this.groundArrows,
      battleDecals: this.battleDecals,
      corpses: this.corpses,
      scorchMarks: this.scorchMarks,
      meteors: this.meteors,
      shockwaves: this.shockwaves,
      slashes: this.slashes,
      particles: this.particles,
      texts: this.texts,
      cutIn: this.cutIn,
      outroVictory: this.outroVictory,
      outroProgress: this.phase === 'outro' ? 1 - this.outroTimer / this.outroDuration : 0,
      elapsedSec: this.elapsedSec,
      loadImage: this.loadImage,
      rallyMarkers: this.rallyMarkers,
      activeOrder: this.activeOrder,
      orderTimer: this.orderTimer,
      skillEffects: this.skillEffects,
      explosions: this.explosions,
      frostFields: this.frostFields,
      cameraPunch: this.cameraPunch,
      shakeRoll: this.shakeRoll,
      screenFlash:
        this.screenFlashAlpha > 0.01
          ? { color: this.screenFlashColor, alpha: this.screenFlashAlpha }
          : null,
    };
  }

  render(ctx: CanvasRenderingContext2D) {
    renderBattleScene(ctx, this.getRenderState());
  }
}
