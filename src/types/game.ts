export type HeroClass =
  | 'vanguard'
  | 'mage'
  | 'ranger'
  | 'cavalry'
  | 'healer'
  | 'assassin'
  | 'frost'
  | 'samurai'
  | 'dancer'
  | 'gunner';

export type HeroPersonality =
  | 'guardian'
  | 'nuker'
  | 'sniper'
  | 'charger'
  | 'medic'
  | 'assassin'
  | 'commander'
  | 'duelist'
  | 'tactician'
  | 'artillery';

export type SoldierType = 'shield' | 'spear' | 'sword' | 'cavalry' | 'archer';

export type SquadLane = 'top' | 'mid' | 'bot';

export type ControlPointType = 'banner' | 'watchtower' | 'supply' | 'stronghold' | 'forge';

export type SquadOrderStance = 'assault' | 'hold' | 'flank' | 'volley';

export type WaypointAction = 'assault' | 'feint' | 'flank' | 'hold';

export interface SquadWaypoint {
  x: number;
  y: number;
  action: WaypointAction;
  cpId?: string;
  label?: string;
}

export interface ControlPointConfig {
  id: string;
  name: string;
  type: ControlPointType;
  x: number;
  y: number;
  radius: number;
  initialOwner: 'neutral' | 'ally' | 'enemy';
  effectDesc: string;
}

export interface SquadBattlePlan {
  squadId: number;
  spawnX: number;
  spawnY: number;
  waypoints: SquadWaypoint[];
  targetPointId: string | null;
  stance: SquadOrderStance;
}

export interface BattleUnitStatSummary {
  id: string;
  name: string;
  isHero: boolean;
  portrait?: string;
  color: string;
  damageDealt: number;
  damageTaken: number;
  damageBlocked: number;
  kills: number;
  chargesLanded: number;
}

export type SystemTalentId = 'plunder_x10' | 'infinite_legion' | 'goddess_charm';

export type BuildingId = 'lord_hall' | 'resource_mill' | 'goddess_tavern' | 'war_academy';

export const MAX_SQUADS = 3;
export const MAX_HEROES_PER_SQUAD = 4;
export const MAX_UNITS_PER_SQUAD = 20;
export const MAX_TOTAL_HEROES = MAX_SQUADS * MAX_HEROES_PER_SQUAD; // 12
export const MAX_TOTAL_UNITS = MAX_SQUADS * MAX_UNITS_PER_SQUAD; // 60

export interface SystemTalent {
  id: SystemTalentId;
  name: string;
  tagline: string;
  description: string;
  color: string;
}

export interface BuildingTemplate {
  id: BuildingId;
  name: string;
  role: string;
  maxLevel: number;
  baseGold: number;
  baseWood: number;
  baseCrystal: number;
  effectSummary: (level: number) => string;
  nextEffect: (level: number) => string;
}

export interface HeroTemplate {
  id: string;
  name: string;
  title: string;
  heroClass: HeroClass;
  portrait: string;
  sprite: string;
  keyframeSheet?: string;
  recruitCost: number;
  baseHp: number;
  baseAtk: number;
  baseDef: number;
  attackRange: number;
  moveSpeed: number;
  attackCooldown: number; // seconds
  skillName: string;
  skillDesc: string;
  skillCooldown: number; // seconds
  accentColor: string;
  personality: HeroPersonality;
  captureQuestId?: string;
}

export interface OwnedHero {
  id: string;
  level: number;
  exp: number;
  deployed: boolean;
}

export interface SoldierTemplate {
  id: SoldierType;
  name: string;
  role: string;
  sprite: string;
  hireCost: number;
  hp: number;
  atk: number;
  def: number;
  attackRange: number;
  moveSpeed: number;
  attackCooldown: number;
  color: string;
}

export interface SquadConfig {
  id: number;
  name: string;
  lane: SquadLane;
  heroIds: string[]; // max 4 per squad
  soldierType: SoldierType;
  soldierCount: number; // heroIds.length + soldierCount <= maxUnitsPerSquad
}

export interface QuestEnemyWave {
  unitName: string;
  isBoss?: boolean;
  heroClass?: HeroClass;
  soldierType?: SoldierType;
  sprite?: string;
  count: number;
  hp: number;
  atk: number;
  def: number;
  attackRange: number;
  moveSpeed: number;
  color: string;
}

export interface Quest {
  id: string;
  regionName: string;
  title: string;
  client: string;
  difficulty: '簡單' | '普通' | '困難' | '極難' | '首領';
  recommendedPower: number;
  description: string;
  rewardGold: number;
  rewardWood: number;
  rewardCrystal: number;
  rewardExp: number;
  territoryIncomeGold: number;
  territoryIncomeWood: number;
  waves: QuestEnemyWave[];
  controlPoints: ControlPointConfig[];
  arenaTheme: 'plains' | 'ruins' | 'volcano';
  capturableHeroId?: string;
  largeScale?: boolean;
  allyStressCount?: number;
}

export interface PlayerState {
  gold: number;
  wood: number;
  crystal: number;
  reputation: number;
  systemTalent: SystemTalentId | null;
  buildings: Record<BuildingId, number>;
  systemLogs: string[];
  clearedQuests: string[];
  heroes: OwnedHero[];
  soldiers: Record<SoldierType, number>;
  maxSquadSoldiers: number;
  unlockedSquads: number; // 1..3
  maxUnitsPerSquad: number; // 10..20
  squads: SquadConfig[];
}

export interface BattleResult {
  victory: boolean;
  quest: Quest;
  goldEarned: number;
  woodEarned: number;
  crystalEarned: number;
  expEarned: number;
  critTriggered: boolean;
  territoryCaptured: boolean;
  passiveGold: number;
  passiveWood: number;
  passiveCrystal: number;
  damageDealt: number;
  survivors: number;
  durationSec: number;
  mvpName?: string;
  mvpPortrait?: string;
  mvpDamage?: number;
  mvpKills?: number;
  unitStats?: BattleUnitStatSummary[];
  pointsCaptured?: number;
  totalPoints?: number;
  finalAllyMorale?: number;
  finalEnemyMorale?: number;
}
