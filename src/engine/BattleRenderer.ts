import { Quest, SquadBattlePlan, SquadOrderStance } from '../types/game';
import {
  BattleDecal,
  BattleOrderId,
  BattlePhase,
  BattleUnit,
  ControlPointState,
  CorpseRemnant,
  DeflectedArrow,
  ExplosionVfx,
  FloatingText,
  FrostFieldVfx,
  GroundArrow,
  MeteorVfx,
  Particle,
  Projectile,
  RallyMarker,
  ScorchMark,
  Shockwave,
  SkillCutIn,
  SkillEffectVfx,
  SlashVfx,
} from './BattleTypes';

export interface RenderContextState {
  viewWidth: number;
  viewHeight: number;
  worldWidth: number;
  worldHeight: number;
  camCenterX: number;
  camCenterY: number;
  cameraZoom: number;
  shakeX: number;
  shakeY: number;
  phase: BattlePhase;
  quest: Quest;
  units: BattleUnit[];
  controlPoints: ControlPointState[];
  plans: Record<number, SquadBattlePlan>;
  selectedSquadId: number | null;
  projectiles: Projectile[];
  deflectedArrows: DeflectedArrow[];
  groundArrows: GroundArrow[];
  battleDecals: BattleDecal[];
  corpses: CorpseRemnant[];
  scorchMarks: ScorchMark[];
  meteors: MeteorVfx[];
  shockwaves: Shockwave[];
  slashes: SlashVfx[];
  particles: Particle[];
  texts: FloatingText[];
  cutIn: SkillCutIn | null;
  outroVictory: boolean | null;
  outroProgress: number;
  elapsedSec: number;
  loadImage: (src: string) => HTMLImageElement;
  rallyMarkers?: RallyMarker[];
  activeOrder?: BattleOrderId | null;
  orderTimer?: number;
  skillEffects?: SkillEffectVfx[];
  explosions?: ExplosionVfx[];
  frostFields?: FrostFieldVfx[];
  cameraPunch?: number;
  shakeRoll?: number;
  screenFlash?: { color: string; alpha: number } | null;
}

const STANCE_LABELS: Record<SquadOrderStance, string> = {
  assault: '全速突擊',
  hold: '鐵壁固守',
  flank: '側翼包抄',
  volley: '齊射壓制',
};

const SQUAD_COLORS = ['#38bdf8', '#fbbf24', '#34d399'];

export function getRadarRect(viewWidth: number) {
  const rw = 240;
  const rh = 138;
  return { x: viewWidth - rw - 14, y: 12, w: rw, h: rh };
}

export function renderBattleScene(ctx: CanvasRenderingContext2D, state: RenderContextState) {
  const { viewWidth, viewHeight } = state;

  ctx.clearRect(0, 0, viewWidth, viewHeight);
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, viewWidth, viewHeight);

  ctx.save();
  ctx.translate(viewWidth * 0.5 + state.shakeX, viewHeight * 0.5 + state.shakeY);
  ctx.scale(state.cameraZoom, state.cameraZoom);
  ctx.translate(-state.camCenterX, -state.camCenterY);

  drawArenaTerrain(ctx, state);
  drawScorchMarks(ctx, state.scorchMarks);
  drawCorpses(ctx, state.corpses);

  for (const cp of state.controlPoints) {
    drawControlPoint(ctx, cp, state.elapsedSec);
  }

  drawBossTelegraphs(ctx, state.units);
  drawShockwaves(ctx, state.shockwaves);
  drawGroundArrows(ctx, state.groundArrows);

  if (state.phase === 'planning') {
    drawPlanningOverlay(ctx, state);
  }

  drawGroundParticles(ctx, state.particles);

  // Depth sort visible units by Y (and Z slightly)
  const visibleUnits = state.units
    .filter((u) => u.hp > 0 || u.deathTimer > 0)
    .sort((a, b) => a.y - b.y || a.z - b.z);

  for (const u of visibleUnits) {
    drawUnit(ctx, u, state.loadImage);
  }

  drawSlashes(ctx, state.slashes);
  drawProjectiles(ctx, state.projectiles);
  drawDeflectedArrows(ctx, state.deflectedArrows);
  drawMeteors(ctx, state.meteors);
  drawAirParticles(ctx, state.particles);
  drawFloatingTexts(ctx, state.texts);

  ctx.restore();

  // Screen-space HUD elements
  drawMiniRadar(ctx, state);
  if (state.cutIn) {
    drawCutIn(ctx, state.viewWidth, state.cutIn, state.loadImage);
  }
  if (state.phase === 'outro' && state.outroVictory !== null) {
    drawOutroBanner(ctx, state.viewWidth, state.outroVictory, state.outroProgress);
  }
}

function drawArenaTerrain(ctx: CanvasRenderingContext2D, state: RenderContextState) {
  const { worldWidth, worldHeight, quest, phase } = state;
  const theme = quest.arenaTheme;

  // Base terrain plane
  const bg = ctx.createLinearGradient(0, 0, 0, worldHeight);
  if (theme === 'plains') {
    bg.addColorStop(0, '#1e3a1e');
    bg.addColorStop(0.5, '#2b4c22');
    bg.addColorStop(1, '#1a3219');
  } else if (theme === 'ruins') {
    bg.addColorStop(0, '#1e293b');
    bg.addColorStop(0.5, '#293548');
    bg.addColorStop(1, '#172033');
  } else {
    bg.addColorStop(0, '#2a120b');
    bg.addColorStop(0.5, '#3b1910');
    bg.addColorStop(1, '#220e09');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, worldWidth, worldHeight);

  // Subtle tactical roads connecting west -> 3 lanes -> east
  ctx.save();
  ctx.strokeStyle =
    theme === 'plains'
      ? 'rgba(161, 130, 88, 0.25)'
      : theme === 'ruins'
      ? 'rgba(148, 163, 184, 0.16)'
      : 'rgba(234, 88, 12, 0.18)';
  ctx.lineWidth = 64;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const laneY of [220, 520, 820]) {
    ctx.beginPath();
    ctx.moveTo(140, 520);
    ctx.quadraticCurveTo(500, laneY, 900, laneY);
    ctx.quadraticCurveTo(1300, laneY, 1640, 520);
    ctx.stroke();
  }
  ctx.restore();

  // Tactical grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 1.2;
  for (let gx = 120; gx < worldWidth; gx += 120) {
    ctx.beginPath();
    ctx.moveTo(gx, 60);
    ctx.lineTo(gx, worldHeight - 60);
    ctx.stroke();
  }
  for (let gy = 120; gy < worldHeight; gy += 120) {
    ctx.beginPath();
    ctx.moveTo(60, gy);
    ctx.lineTo(worldWidth - 60, gy);
    ctx.stroke();
  }

  // Decorative terrain accents (deterministic positions)
  const props = [
    { x: 560, y: 120, r: 22 },
    { x: 1120, y: 135, r: 24 },
    { x: 640, y: 925, r: 26 },
    { x: 1160, y: 910, r: 22 },
    { x: 740, y: 365, r: 16 },
    { x: 1080, y: 690, r: 18 },
    { x: 1480, y: 140, r: 22 },
    { x: 260, y: 940, r: 20 },
  ];
  for (const p of props) {
    ctx.fillStyle =
      theme === 'plains'
        ? 'rgba(21, 128, 61, 0.35)'
        : theme === 'ruins'
        ? 'rgba(71, 85, 105, 0.45)'
        : 'rgba(249, 115, 22, 0.22)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Outer battlefield border
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 68, worldWidth - 96, worldHeight - 136);

  // Deployment zones (stronger during planning, subtle during fight)
  const zoneAlpha = phase === 'planning' ? 1 : 0.22;
  ctx.save();
  ctx.globalAlpha = zoneAlpha;

  // Ally deployment zone (West)
  ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.fillRect(85, 105, 385, worldHeight - 210);
  ctx.setLineDash([12, 8]);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(85, 105, 385, worldHeight - 210);

  // Enemy deployment zone (East)
  ctx.fillStyle = 'rgba(244, 63, 94, 0.07)';
  ctx.fillRect(1310, 105, 405, worldHeight - 210);
  ctx.strokeStyle = 'rgba(244, 63, 94, 0.5)';
  ctx.strokeRect(1310, 105, 405, worldHeight - 210);
  ctx.setLineDash([]);

  if (phase === 'planning') {
    ctx.font = 'bold 20px sans-serif';
    ctx.fillStyle = 'rgba(125, 211, 252, 0.9)';
    ctx.fillText('我方佈陣區（拖曳小隊旗幟調位）', 105, 138);

    ctx.fillStyle = 'rgba(253, 164, 175, 0.85)';
    ctx.textAlign = 'right';
    ctx.fillText('敵軍集結陣地', 1695, 138);
    ctx.textAlign = 'left';
  }
  ctx.restore();
}

function drawControlPoint(
  ctx: CanvasRenderingContext2D,
  cp: ControlPointState,
  elapsedSec: number
) {
  const ownerColor =
    cp.owner === 'ally' ? '#38bdf8' : cp.owner === 'enemy' ? '#f43f5e' : '#eab308';
  const fillTint =
    cp.owner === 'ally'
      ? 'rgba(56, 189, 248, 0.14)'
      : cp.owner === 'enemy'
      ? 'rgba(244, 63, 94, 0.14)'
      : 'rgba(234, 179, 8, 0.09)';

  ctx.save();
  ctx.translate(cp.x, cp.y);

  // Territory radius circle
  ctx.fillStyle = fillTint;
  ctx.beginPath();
  ctx.ellipse(0, 0, cp.radius, cp.radius * 0.84, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = ownerColor;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([10, 6]);
  ctx.beginPath();
  ctx.ellipse(0, 0, cp.radius, cp.radius * 0.84, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Capture progress ring
  const pct = Math.abs(cp.captureProgress) / 100;
  if (pct > 0.02) {
    ctx.strokeStyle = cp.captureProgress > 0 ? '#38bdf8' : '#f43f5e';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(
      0,
      0,
      cp.radius - 7,
      (cp.radius - 7) * 0.84,
      0,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * pct
    );
    ctx.stroke();
  }

  // Center structure icon
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ownerColor;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Flag / tower silhouette
  const wave = Math.sin(elapsedSec * 4 + cp.x * 0.01) * 3;
  if (cp.type === 'watchtower') {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-7, -14, 14, 22);
    ctx.fillStyle = ownerColor;
    ctx.fillRect(-10, -20, 20, 7);
  } else if (cp.type === 'supply') {
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(-3, -11, 6, 22);
    ctx.fillRect(-11, -3, 22, 6);
  } else if (cp.type === 'stronghold') {
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-12, -10, 24, 18);
    ctx.fillStyle = ownerColor;
    ctx.fillRect(-14, -15, 7, 6);
    ctx.fillRect(-3, -15, 7, 6);
    ctx.fillRect(8, -15, 7, 6);
  } else {
    // Banner flag
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-4, 14);
    ctx.lineTo(-4, -22);
    ctx.stroke();
    ctx.fillStyle = ownerColor;
    ctx.beginPath();
    ctx.moveTo(-2, -22);
    ctx.lineTo(18, -16 + wave);
    ctx.lineTo(-2, -9);
    ctx.closePath();
    ctx.fill();
  }

  // Label pill above point
  ctx.font = 'bold 16px sans-serif';
  const label = cp.name;
  const tw = ctx.measureText(label).width;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.beginPath();
  ctx.roundRect(-tw / 2 - 12, -cp.radius * 0.84 - 30, tw + 24, 26, 8);
  ctx.fill();
  ctx.strokeStyle = ownerColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.fillText(label, 0, -cp.radius * 0.84 - 11);

  ctx.font = 'bold 12px sans-serif';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(cp.effectDesc, 0, cp.radius * 0.84 + 20);

  ctx.restore();
}

function drawPlanningOverlay(ctx: CanvasRenderingContext2D, state: RenderContextState) {
  const { plans, controlPoints, selectedSquadId } = state;
  const entries = Object.values(plans);

  // Draw march routes first
  for (const plan of entries) {
    const isSelected = plan.squadId === selectedSquadId;
    const color = SQUAD_COLORS[plan.squadId % SQUAD_COLORS.length];
    const pts: { x: number; y: number }[] = [{ x: plan.spawnX, y: plan.spawnY }];
    for (const wp of plan.waypoints) pts.push(wp);
    const targetCp = controlPoints.find((c) => c.id === plan.targetPointId);
    if (targetCp) pts.push({ x: targetCp.x, y: targetCp.y });

    if (pts.length >= 2) {
      ctx.save();
      ctx.globalAlpha = isSelected ? 0.95 : 0.45;
      ctx.strokeStyle = isSelected ? '#fde047' : color;
      ctx.lineWidth = isSelected ? 5 : 3;
      ctx.setLineDash([14, 10]);
      ctx.lineDashOffset = -state.elapsedSec * 28;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw arrowhead on final segment
      const last = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      const ang = Math.atan2(last.y - prev.y, last.x - prev.x);
      ctx.fillStyle = isSelected ? '#fde047' : color;
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(last.x - Math.cos(ang - 0.4) * 20, last.y - Math.sin(ang - 0.4) * 20);
      ctx.lineTo(last.x - Math.cos(ang + 0.4) * 20, last.y - Math.sin(ang + 0.4) * 20);
      ctx.closePath();
      ctx.fill();

      // Waypoint markers
      for (let i = 0; i < plan.waypoints.length; i++) {
        const wp = plan.waypoints[i];
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = isSelected ? '#fde047' : color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(wp.x, wp.y, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${i + 1}`, wp.x, wp.y + 4);
      }
      ctx.restore();
    }
  }

  // Draw squad command badges
  for (const plan of entries) {
    const isSelected = plan.squadId === selectedSquadId;
    const color = SQUAD_COLORS[plan.squadId % SQUAD_COLORS.length];

    ctx.save();
    ctx.translate(plan.spawnX, plan.spawnY - 58);

    if (isSelected) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-64, -22, 128, 38, 12);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-60, -18, 120, 30, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`第${plan.squadId + 1}隊・${STANCE_LABELS[plan.stance]}`, 0, 2);
    ctx.restore();
  }
}

function drawScorchMarks(ctx: CanvasRenderingContext2D, marks: ScorchMark[]) {
  for (const m of marks) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.6, (m.life / m.maxLife) * 0.7);
    const grad = ctx.createRadialGradient(m.x, m.y, 4, m.x, m.y, m.radius);
    grad.addColorStop(0, 'rgba(15, 10, 8, 0.9)');
    grad.addColorStop(0.6, 'rgba(124, 45, 18, 0.5)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(m.x, m.y, m.radius, m.radius * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawCorpses(ctx: CanvasRenderingContext2D, corpses: CorpseRemnant[]) {
  for (const c of corpses) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, (c.life / c.maxLife) * 0.55);
    ctx.translate(c.x, c.y);
    ctx.scale(c.facing, 1);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, 0, 18, 8, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.ellipse(-4, -2, 10, 5, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawBossTelegraphs(ctx: CanvasRenderingContext2D, units: BattleUnit[]) {
  for (const u of units) {
    if (!u.isBoss || u.hp <= 0 || !u.bossSkillPending) continue;
    const progress = 1 - Math.max(0, u.bossTelegraphTimer) / 1.0;
    ctx.save();
    ctx.fillStyle = 'rgba(239, 68, 68, 0.18)';
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(u.x, u.y, 150, 120, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(239, 68, 68, 0.32)';
    ctx.beginPath();
    ctx.ellipse(u.x, u.y, 150 * progress, 120 * progress, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawShockwaves(ctx: CanvasRenderingContext2D, shockwaves: Shockwave[]) {
  for (const sw of shockwaves) {
    const alpha = Math.max(0, sw.life / sw.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha * 0.85;
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = sw.lineWidth ?? 4;
    ctx.beginPath();
    ctx.ellipse(sw.x, sw.y, sw.radius, sw.radius * 0.62, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawGroundArrows(ctx: CanvasRenderingContext2D, arrows: GroundArrow[]) {
  for (const ga of arrows) {
    const alpha = Math.min(1, ga.life / 1.5);
    const wobble = ga.wobble > 0 ? Math.sin(ga.wobble * 48) * ga.wobble * 0.25 : 0;
    ctx.save();
    ctx.globalAlpha = alpha * 0.88;
    ctx.translate(ga.x, ga.y);
    ctx.rotate(ga.angle + wobble);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-14, -18);
    ctx.stroke();
    ctx.strokeStyle = ga.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-11, -14);
    ctx.lineTo(-16, -20);
    ctx.stroke();
    ctx.restore();
  }
}

function drawGroundParticles(ctx: CanvasRenderingContext2D, particles: Particle[]) {
  for (const pt of particles) {
    if (pt.kind !== 'dust') continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, (pt.life / pt.maxLife) * 0.5);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y - pt.z, pt.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawAirParticles(ctx: CanvasRenderingContext2D, particles: Particle[]) {
  for (const pt of particles) {
    if (pt.kind === 'dust') continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    if (pt.kind === 'blood') {
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y - pt.z, pt.size * 1.3, pt.size * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y - pt.z, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawUnit(
  ctx: CanvasRenderingContext2D,
  u: BattleUnit,
  loadImage: (src: string) => HTMLImageElement
) {
  const isCavalry = u.soldierType === 'cavalry' || u.heroClass === 'cavalry';
  const drawSize = u.isBoss ? 86 : u.isHero ? (isCavalry ? 84 : 74) : isCavalry ? 70 : 52;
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

  ctx.save();

  // Ground shadow stays on ground (z = 0) and shrinks with height u.z
  const shadowScale = Math.max(0.42, 1 - u.z / 240);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.ellipse(
    u.x,
    u.y + 3,
    drawSize * (isCavalry ? 0.36 : 0.26) * shadowScale,
    drawSize * 0.11 * shadowScale,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // Translate to elevated position (x, y - z)
  ctx.translate(u.x + lungeX, u.y - u.z);

  if (isDying) {
    ctx.globalAlpha = Math.max(0, 1 - deathProgress);
  }

  // Cavalry charge golden/violet speed aura behind horse
  if (isCavalry && u.chargeSpeed >= 0.45 && !isDying) {
    ctx.save();
    ctx.globalAlpha = u.chargeSpeed * 0.55;
    ctx.strokeStyle = u.team === 'ally' ? '#e879f9' : '#fb7185';
    ctx.lineWidth = 3;
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.moveTo(-u.facing * 18, -22 + k * 9);
      ctx.lineTo(-u.facing * (44 + u.chargeSpeed * 22), -22 + k * 9);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Hero / Boss ground aura ring
  if ((u.isHero || u.isBoss) && !isDying && u.z < 5) {
    ctx.strokeStyle = u.isBoss ? '#ef4444' : u.color;
    ctx.lineWidth = isStrike ? 3.2 : 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 3, drawSize * 0.35, drawSize * 0.14, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Sprite / Rig body
  ctx.save();
  if (isDying) {
    ctx.rotate(-u.facing * deathProgress * 1.45);
  } else if (u.z > 3) {
    ctx.rotate(-u.facing * Math.min(0.65, u.z * 0.008));
  }
  ctx.scale(u.facing, 1);

  const rigImg = loadImage(u.sheet);
  const partW = 256;
  const baseTop = -drawSize + 8;
  const baseLeft = -drawSize * 0.5;
  const hipY = baseTop + (203 / 256) * drawSize;

  const drawRigPart = (
    partIdx: number,
    px: number,
    py: number,
    angle: number,
    sy = 1,
    liftY = 0
  ) => {
    ctx.save();
    ctx.translate(px, py - bodyBob - liftY);
    ctx.rotate(angle);
    if (sy !== 1) ctx.scale(1, sy);
    ctx.drawImage(
      rigImg,
      partIdx * partW,
      0,
      partW,
      partW,
      baseLeft - px,
      baseTop - py,
      drawSize,
      drawSize
    );
    ctx.restore();
  };

  if (u.hitFlash > 0) {
    ctx.filter = 'brightness(2.2) contrast(1.15)';
  }

  if (!isCavalry && u.soldierType !== 'sword' && rigImg.complete && rigImg.naturalWidth >= partW * 3) {
    if (u.isHero && isStrike && !isDying) {
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.translate(-8, 0);
      drawRigPart(0, 0, hipY, bodyAngle * 0.6, 1, 0);
      ctx.restore();
    }
    drawRigPart(1, -drawSize * 0.04, hipY, backLegAngle, 1, backLegLift);
    drawRigPart(2, drawSize * 0.04, hipY, frontLegAngle, 1, frontLegLift);
    drawRigPart(0, 0, hipY, bodyAngle, breatheScaleY, 0);
  } else {
    const img = loadImage(u.sprite);
    ctx.save();
    const tilt = isWalking ? Math.sin(u.walkPhase * 1.4) * 0.08 : bodyAngle;
    const bounce = isWalking ? Math.abs(Math.sin(u.walkPhase * 1.4)) * (isCavalry ? 4 : 2.5) : 0;
    ctx.translate(0, -bounce);
    ctx.rotate(tilt);
    if (img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, baseLeft, baseTop, drawSize, drawSize);
    } else {
      ctx.fillStyle = u.color;
      ctx.beginPath();
      ctx.arc(0, -24, 15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.filter = 'none';

  // Soldier tactical equipment highlights (Shield wall / Spear brace / Sword glint)
  if (!isDying && !u.isHero) {
    if (u.soldierType === 'shield') {
      const recoil = u.blockRecoil > 0 ? -4 : 0;
      const sx = (u.shieldRaised ? 16 : 12) + recoil;
      ctx.fillStyle = u.blockRecoil > 0 ? '#e0f2fe' : '#1e3a8a';
      ctx.strokeStyle = u.blockRecoil > 0 ? '#7dd3fc' : '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(sx - 5, -34, 10, 22, 3);
      ctx.fill();
      ctx.stroke();
    } else if (u.soldierType === 'spear') {
      const thrust = isStrike ? 11 : 0;
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-4, -22);
      ctx.lineTo(28 + thrust, -26);
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(33 + thrust, -26.5);
      ctx.lineTo(25 + thrust, -29);
      ctx.lineTo(25 + thrust, -23);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.restore(); // undo scale(facing)

  // HP bar (show for heroes/bosses always, and damaged soldiers)
  if (!isDying && (u.isHero || u.isBoss || u.hp < u.maxHp)) {
    const barW = u.isBoss ? 50 : u.isHero ? 40 : 26;
    const barH = u.isHero || u.isBoss ? 5 : 3;
    const barY = -drawSize - 2;
    const ratio = Math.max(0, u.hp / u.maxHp);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(-barW / 2 - 1, barY - 1, barW + 2, barH + 2);
    ctx.fillStyle =
      u.team === 'ally' ? (u.isHero ? '#fbbf24' : '#22c55e') : '#ef4444';
    ctx.fillRect(-barW / 2, barY, barW * ratio, barH);

    if (u.isHero || u.isBoss) {
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000000';
      ctx.fillText(u.name, 1, barY - 4);
      ctx.fillStyle = u.isBoss ? '#fca5a5' : '#fef08a';
      ctx.fillText(u.name, 0, barY - 5);
    }
  }

  ctx.restore();
}

function drawSlashes(ctx: CanvasRenderingContext2D, slashes: SlashVfx[]) {
  for (const sl of slashes) {
    const progress = 1 - sl.life / sl.maxLife;
    ctx.save();
    ctx.translate(sl.x, sl.y - sl.z);
    ctx.rotate(sl.angle);
    ctx.globalAlpha = (1 - progress) * 0.92;
    ctx.strokeStyle = sl.color;
    ctx.lineWidth = (sl.heavy ? 7 : 4) * (1 - progress * 0.45);
    ctx.beginPath();
    ctx.arc(0, 0, sl.radius, -Math.PI * 0.48, Math.PI * 0.42);
    ctx.stroke();

    if (sl.heavy) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5 * (1 - progress * 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, sl.radius * 0.85, -Math.PI * 0.4, Math.PI * 0.32);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawProjectiles(ctx: CanvasRenderingContext2D, projectiles: Projectile[]) {
  for (const p of projectiles) {
    // Ground shadow beneath airborne projectile
    const shadowAlpha = Math.max(0.15, 0.45 - p.z / 320);
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 2, 6, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Actual projectile at (x, y - z)
    ctx.save();
    const screenVy = p.vy - p.vz * 0.85;
    const angle = Math.atan2(screenVy, p.vx);
    ctx.translate(p.x, p.y - p.z);
    ctx.rotate(angle);

    if (p.kind === 'fireball' || p.kind === 'shadow_bolt') {
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(0, 0, p.kind === 'fireball' ? 7 : 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(2, 0, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = p.kind === 'wind_arrow' ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(-13, 0);
      ctx.lineTo(9, 0);
      ctx.stroke();

      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-13, 0);
      ctx.lineTo(-7, 0);
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(5, -3);
      ctx.lineTo(5, 3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawDeflectedArrows(ctx: CanvasRenderingContext2D, list: DeflectedArrow[]) {
  for (const da of list) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, da.life / da.maxLife);
    ctx.translate(da.x, da.y - da.z);
    ctx.rotate(da.angle);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.lineTo(9, 0);
    ctx.stroke();
    ctx.fillStyle = da.color;
    ctx.fillRect(-10, -1.5, 5, 3);
    ctx.restore();
  }
}

function drawMeteors(ctx: CanvasRenderingContext2D, meteors: MeteorVfx[]) {
  for (const m of meteors) {
    // Target warning circle on ground
    const prox = Math.max(0.2, 1 - m.z / 420);
    ctx.save();
    ctx.strokeStyle = `rgba(249, 115, 22, ${0.4 + prox * 0.5})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(m.x, m.y, m.radius * 0.45 * prox, m.radius * 0.28 * prox, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Falling meteor ball + blazing tail
    const my = m.y - m.z;
    const grad = ctx.createLinearGradient(m.x, my - 55, m.x, my);
    grad.addColorStop(0, 'rgba(249, 115, 22, 0)');
    grad.addColorStop(1, 'rgba(251, 146, 60, 0.92)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(m.x - 14, my);
    ctx.lineTo(m.x, my - 65);
    ctx.lineTo(m.x + 14, my);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fef08a';
    ctx.shadowColor = '#f97316';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(m.x, my, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawFloatingTexts(ctx: CanvasRenderingContext2D, texts: FloatingText[]) {
  for (const t of texts) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, t.life / t.maxLife);
    ctx.font = t.big ? 'bold 17px sans-serif' : 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000000';
    ctx.fillText(t.text, t.x + 1, t.y - t.z + 1);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, t.y - t.z);
    ctx.restore();
  }
}

function drawMiniRadar(ctx: CanvasRenderingContext2D, state: RenderContextState) {
  const { x: rx, y: ry, w: rw, h: rh } = getRadarRect(state.viewWidth);
  const { worldWidth, worldHeight } = state;

  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(rx, ry, rw, rh, 10);
  ctx.fill();
  ctx.stroke();

  // Control points on radar
  for (const cp of state.controlPoints) {
    const cx = rx + (cp.x / worldWidth) * rw;
    const cy = ry + (cp.y / worldHeight) * rh;
    ctx.fillStyle =
      cp.owner === 'ally' ? '#38bdf8' : cp.owner === 'enemy' ? '#f43f5e' : '#facc15';
    ctx.beginPath();
    ctx.arc(cx, cy, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Units on radar
  for (const u of state.units) {
    if (u.hp <= 0) continue;
    const px = rx + (u.x / worldWidth) * rw;
    const py = ry + (u.y / worldHeight) * rh;
    ctx.fillStyle =
      u.team === 'ally'
        ? u.isHero
          ? '#fbbf24'
          : '#38bdf8'
        : u.isBoss
        ? '#f43f5e'
        : '#fb7185';
    ctx.beginPath();
    ctx.arc(px, py, u.isHero || u.isBoss ? 2.6 : 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Viewport rectangle
  const halfW = state.viewWidth / (2 * state.cameraZoom);
  const halfH = state.viewHeight / (2 * state.cameraZoom);
  const vx = rx + (Math.max(0, state.camCenterX - halfW) / worldWidth) * rw;
  const vy = ry + (Math.max(0, state.camCenterY - halfH) / worldHeight) * rh;
  const vw = Math.min(rw, ((halfW * 2) / worldWidth) * rw);
  const vh = Math.min(rh, ((halfH * 2) / worldHeight) * rh);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(vx, vy, vw, vh);

  ctx.font = 'bold 10px sans-serif';
  ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
  ctx.fillText('戰術雷達（點擊跳轉）', rx + 8, ry + rh - 6);
  ctx.restore();
}

function drawCutIn(
  ctx: CanvasRenderingContext2D,
  viewWidth: number,
  cutIn: SkillCutIn,
  loadImage: (src: string) => HTMLImageElement
) {
  const alpha = Math.min(1, cutIn.timer * 2.5);
  ctx.save();
  ctx.globalAlpha = alpha;

  const grad = ctx.createLinearGradient(0, 26, viewWidth * 0.75, 118);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.94)');
  grad.addColorStop(0.6, 'rgba(15, 23, 42, 0.84)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 26, viewWidth * 0.75, 92);

  ctx.strokeStyle = cutIn.color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, 26);
  ctx.lineTo(viewWidth * 0.65, 26);
  ctx.moveTo(0, 118);
  ctx.lineTo(viewWidth * 0.65, 118);
  ctx.stroke();

  const img = loadImage(cutIn.portrait);
  if (img.complete && img.naturalWidth > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(20, 32, 78, 80, 10);
    ctx.clip();
    ctx.drawImage(img, 20, 28, 78, 104);
    ctx.restore();
  }

  ctx.fillStyle = cutIn.color;
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText(`★ ${cutIn.heroName} 奧義自動發動 ★`, 114, 58);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 26px sans-serif';
  ctx.fillText(cutIn.skillName, 114, 96);

  ctx.restore();
}

function drawOutroBanner(
  ctx: CanvasRenderingContext2D,
  viewWidth: number,
  victory: boolean,
  progress: number
) {
  const ease = Math.min(1, progress * 3.8);
  const scale = 0.84 + 0.16 * Math.sin(ease * Math.PI * 0.5);
  const alpha = Math.min(1, progress * 3.2);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(viewWidth * 0.5, 118);
  ctx.scale(scale, scale);

  const w = 520;
  const h = 86;
  const grad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  if (victory) {
    grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
    grad.addColorStop(0.18, 'rgba(120, 53, 15, 0.88)');
    grad.addColorStop(0.5, 'rgba(180, 83, 9, 0.94)');
    grad.addColorStop(0.82, 'rgba(120, 53, 15, 0.88)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  } else {
    grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
    grad.addColorStop(0.2, 'rgba(69, 10, 10, 0.9)');
    grad.addColorStop(0.5, 'rgba(127, 29, 29, 0.94)');
    grad.addColorStop(0.8, 'rgba(69, 10, 10, 0.9)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(-w / 2, -h / 2, w, h);

  ctx.strokeStyle = victory ? '#fbbf24' : '#f43f5e';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-w * 0.36, -h / 2);
  ctx.lineTo(w * 0.36, -h / 2);
  ctx.moveTo(-w * 0.36, h / 2);
  ctx.lineTo(w * 0.36, h / 2);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#000000';
  ctx.font = '900 30px sans-serif';
  const mainTitle = victory ? '★ 凱旋大勝・敵軍全滅！ ★' : '軍團潰退・整軍再戰';
  ctx.fillText(mainTitle, 2, 4);

  ctx.fillStyle = victory ? '#fef08a' : '#fda4af';
  ctx.fillText(mainTitle, 0, 2);

  ctx.font = 'bold 13px sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(
    victory ? '將士齊聲歡呼・即將展開戰利品結算' : '殘部有序撤離・準備清點戰損',
    0,
    27
  );

  ctx.restore();
}
