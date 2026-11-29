import {
  BattleUnitStatSummary,
  ControlPointType,
  HeroClass,
  SoldierType,
  SquadBattlePlan,
  SquadOrderStance,
  SquadWaypoint,
  WaypointAction,
} from '../types/game';

export type BattlePhase = 'planning' | 'fighting' | 'outro' | 'finished';

export interface BattleUnit {
  uid: string;
  statKey: string;
  team: 'ally' | 'enemy';
  name: string;
  isHero: boolean;
  isBoss?: boolean;
  heroId?: string;
  heroClass?: HeroClass;
  soldierType?: SoldierType;
  squadId?: number;
  sprite: string;
  sheet: string;
  animState: 'idle' | 'walk' | 'attack';
  animTime: number;
  dustTimer: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: 1 | -1;
  facingAngle: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  attackRange: number;
  moveSpeed: number;
  attackCooldown: number;
  attackTimer: number;
  skillCooldown: number;
  skillTimer: number;
  color: string;
  walkPhase: number;
  hitFlash: number;
  attackAnim: number;
  deathTimer: number;
  dead: boolean;
  // Tactical & war physics state
  waypointIdx: number;
  reachedTargetPoint: boolean;
  shieldRaised: boolean;
  blockRecoil: number;
  chargeSpeed: number; // 0..1 for cavalry
  chargeCooldown: number;
  stunTimer: number;
  bossTelegraphTimer: number;
  bossSkillPending: boolean;
  feintTimer: number;
  encircled: boolean;
  encircledTimer: number;
  engagedBy: Record<number, { angle: number; timer: number }>;
}

export interface ControlPointState {
  id: string;
  name: string;
  type: ControlPointType;
  x: number;
  y: number;
  radius: number;
  owner: 'neutral' | 'ally' | 'enemy';
  captureProgress: number; // -100 (enemy) .. +100 (ally)
  effectDesc: string;
  fireTimer: number;
  healTimer: number;
  pulseTime: number;
}

export interface Projectile {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  team: 'ally' | 'enemy';
  attackerUid: string;
  attackerStatKey: string;
  damage: number;
  kind: 'arrow' | 'fireball' | 'wind_arrow' | 'shadow_bolt' | 'tower_arrow';
  color: string;
  aoeRadius?: number;
  pierceLeft?: number;
  hitUids?: Set<string>;
  alive: boolean;
}

export interface DeflectedArrow {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  angle: number;
  spin: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface GroundArrow {
  x: number;
  y: number;
  angle: number;
  color: string;
  wobble: number;
  life: number;
  maxLife: number;
}

export interface CorpseRemnant {
  x: number;
  y: number;
  facing: 1 | -1;
  color: string;
  life: number;
  maxLife: number;
}

export interface ScorchMark {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
}

export interface MeteorVfx {
  x: number;
  y: number;
  z: number;
  vz: number;
  team: 'ally' | 'enemy';
  attackerUid: string;
  attackerStatKey: string;
  damage: number;
  radius: number;
  exploded: boolean;
}

export interface FloatingText {
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  big?: boolean;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
  lineWidth?: number;
}

export interface SlashVfx {
  x: number;
  y: number;
  z: number;
  angle: number;
  color: string;
  radius: number;
  heavy?: boolean;
  life: number;
  maxLife: number;
}

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  kind: 'dust' | 'spark' | 'blood' | 'heal' | 'ember';
}

export interface SkillCutIn {
  heroName: string;
  skillName: string;
  portrait: string;
  color: string;
  timer: number;
}

export interface HeroHudInfo {
  heroId: string;
  name: string;
  portrait: string;
  hp: number;
  maxHp: number;
  skillProgress: number;
  skillReady: boolean;
  skillName: string;
  alive: boolean;
}

export interface SquadHudInfo {
  squadId: number;
  name: string;
  soldierType: SoldierType;
  soldierName: string;
  color: string;
  aliveCount: number;
  totalCount: number;
  hpRatio: number;
  stance: SquadOrderStance;
  targetPointId: string | null;
  targetPointName: string;
  waypointCount: number;
  waypoints: SquadWaypoint[];
  encircledCount: number;
  statusLabel: string;
  heroPortraits: string[];
}

export interface ControlPointHudInfo {
  id: string;
  name: string;
  type: ControlPointType;
  owner: 'neutral' | 'ally' | 'enemy';
  captureProgress: number;
  effectDesc: string;
}

export interface EngineSnapshot {
  phase: BattlePhase;
  outroVictory: boolean | null;
  alliesAlive: number;
  enemiesAlive: number;
  allyMorale: number;
  enemyMorale: number;
  selectedSquadId: number | null;
  activeWaypointAction: WaypointAction;
  autoCamera: boolean;
  cameraZoom: number;
  elapsedSec: number;
  bannerMessage: string | null;
  bossHud: { name: string; hp: number; maxHp: number; casting: boolean } | null;
  heroHud: HeroHudInfo[];
  squadHud: SquadHudInfo[];
  controlPoints: ControlPointHudInfo[];
  plans: Record<number, SquadBattlePlan>;
}

export type StatMap = Record<string, BattleUnitStatSummary>;
