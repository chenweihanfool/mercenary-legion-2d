export type HeroClass = 'vanguard' | 'mage' | 'ranger';

export type SoldierType = 'shield' | 'spear' | 'archer';

export interface HeroTemplate {
  id: string;
  name: string;
  title: string;
  heroClass: HeroClass;
  portrait: string;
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
  hireCost: number;
  hp: number;
  atk: number;
  def: number;
  attackRange: number;
  moveSpeed: number;
  attackCooldown: number;
  color: string;
}

export interface QuestEnemyWave {
  unitName: string;
  isBoss?: boolean;
  heroClass?: HeroClass;
  soldierType?: SoldierType;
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
  title: string;
  client: string;
  difficulty: '簡單' | '普通' | '困難' | '極難' | '首領';
  recommendedPower: number;
  description: string;
  rewardGold: number;
  rewardExp: number;
  waves: QuestEnemyWave[];
  arenaTheme: 'plains' | 'ruins' | 'volcano';
}

export interface PlayerState {
  gold: number;
  reputation: number;
  clearedQuests: string[];
  heroes: OwnedHero[];
  soldiers: Record<SoldierType, number>;
  maxSquadSoldiers: number;
}

export interface BattleResult {
  victory: boolean;
  quest: Quest;
  goldEarned: number;
  expEarned: number;
  damageDealt: number;
  survivors: number;
  durationSec: number;
}
