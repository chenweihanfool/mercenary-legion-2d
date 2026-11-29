import {
  HeroTemplate,
  MAX_HEROES_PER_SQUAD,
  MAX_SQUADS,
  MAX_UNITS_PER_SQUAD,
  PlayerState,
  Quest,
  SoldierTemplate,
  SoldierType,
  SquadConfig,
} from '../types/game';

export const HERO_TEMPLATES: Record<string, HeroTemplate> = {
  valkyrie: {
    id: 'valkyrie',
    name: '蕾娜',
    title: '緋紅槍盾女武神',
    heroClass: 'vanguard',
    portrait: '/assets/heroes/hero_valkyrie.jpg',
    sprite: '/assets/sprites/chibi_valkyrie.png',
    recruitCost: 0,
    baseHp: 560,
    baseAtk: 42,
    baseDef: 18,
    attackRange: 64,
    moveSpeed: 76,
    attackCooldown: 1.0,
    skillName: '聖光盾擊',
    skillDesc: '對前方敵軍造成 240% 範圍傷害與擊退，並恢復自身 20% 生命。',
    skillCooldown: 7.5,
    accentColor: '#fb7185',
  },
  mage: {
    id: 'mage',
    name: '瑟琳娜',
    title: '烈焰大魔導士',
    heroClass: 'mage',
    portrait: '/assets/heroes/hero_mage.jpg',
    sprite: '/assets/sprites/chibi_mage.png',
    recruitCost: 260,
    baseHp: 320,
    baseAtk: 68,
    baseDef: 7,
    attackRange: 255,
    moveSpeed: 64,
    attackCooldown: 1.35,
    skillName: '流星火雨',
    skillDesc: '召喚烈焰隕石轟炸敵陣，造成大範圍 290% 火焰傷害。',
    skillCooldown: 8.5,
    accentColor: '#f97316',
  },
  archer: {
    id: 'archer',
    name: '艾莉亞',
    title: '疾風翡翠遊俠',
    heroClass: 'ranger',
    portrait: '/assets/heroes/hero_archer.jpg',
    sprite: '/assets/sprites/chibi_archer.png',
    recruitCost: 220,
    baseHp: 360,
    baseAtk: 56,
    baseDef: 9,
    attackRange: 285,
    moveSpeed: 80,
    attackCooldown: 0.85,
    skillName: '疾風箭雨',
    skillDesc: '連續射出 5 發貫穿風矢，對敵軍造成 260% 總傷害。',
    skillCooldown: 7.0,
    accentColor: '#34d399',
  },
};

export const SOLDIER_TEMPLATES: Record<SoldierType, SoldierTemplate> = {
  shield: {
    id: 'shield',
    name: '鐵衛盾兵',
    role: '前排坦克',
    sprite: '/assets/sprites/chibi_soldier_shield.png',
    hireCost: 35,
    hp: 195,
    atk: 14,
    def: 10,
    attackRange: 46,
    moveSpeed: 66,
    attackCooldown: 1.15,
    color: '#38bdf8',
  },
  spear: {
    id: 'spear',
    name: '帝國長槍兵',
    role: '近戰輸出',
    sprite: '/assets/sprites/chibi_soldier_spear.png',
    hireCost: 45,
    hp: 145,
    atk: 24,
    def: 5,
    attackRange: 58,
    moveSpeed: 76,
    attackCooldown: 0.95,
    color: '#fbbf24',
  },
  archer: {
    id: 'archer',
    name: '翡翠弓箭手',
    role: '遠程支援',
    sprite: '/assets/sprites/chibi_soldier_archer.png',
    hireCost: 50,
    hp: 110,
    atk: 22,
    def: 3,
    attackRange: 240,
    moveSpeed: 68,
    attackCooldown: 1.1,
    color: '#4ade80',
  },
};

export const DEFAULT_SQUADS: SquadConfig[] = [
  {
    id: 0,
    name: '第一先鋒隊（中路）',
    lane: 'mid',
    heroIds: ['valkyrie'],
    soldierType: 'shield',
    soldierCount: 6,
  },
  {
    id: 1,
    name: '第二突擊隊（上路）',
    lane: 'top',
    heroIds: [],
    soldierType: 'spear',
    soldierCount: 0,
  },
  {
    id: 2,
    name: '第三援護隊（下路）',
    lane: 'bot',
    heroIds: [],
    soldierType: 'archer',
    soldierCount: 0,
  },
];

export const QUESTS: Quest[] = [
  {
    id: 'q1_goblin_scouts',
    title: '邊境哥布林驅逐',
    client: '艾爾登村長',
    difficulty: '簡單',
    recommendedPower: 220,
    description: '一群哥布林斥候在商道附近劫掠商隊，請率領傭兵團將牠們擊退。',
    rewardGold: 160,
    rewardExp: 80,
    arenaTheme: 'plains',
    waves: [
      {
        unitName: '哥布林刀兵',
        soldierType: 'spear',
        sprite: '/assets/sprites/chibi_enemy_melee.png',
        count: 6,
        hp: 85,
        atk: 11,
        def: 2,
        attackRange: 44,
        moveSpeed: 70,
        color: '#84cc16',
      },
      {
        unitName: '暗影投石手',
        soldierType: 'archer',
        sprite: '/assets/sprites/chibi_enemy_ranged.png',
        count: 3,
        hp: 65,
        atk: 13,
        def: 1,
        attackRange: 210,
        moveSpeed: 64,
        color: '#a3e635',
      },
    ],
  },
  {
    id: 'q2_bandit_ambush',
    title: '荒野強盜團攔截',
    client: '商會會長馬可',
    difficulty: '普通',
    recommendedPower: 450,
    description: '赤狼盜賊團佔據了峽谷遺跡，護送商隊強行突破並擊敗他們的頭目！',
    rewardGold: 290,
    rewardExp: 150,
    arenaTheme: 'ruins',
    waves: [
      {
        unitName: '強盜掠奪者',
        soldierType: 'shield',
        sprite: '/assets/sprites/chibi_enemy_melee.png',
        count: 8,
        hp: 145,
        atk: 14,
        def: 6,
        attackRange: 46,
        moveSpeed: 64,
        color: '#f97316',
      },
      {
        unitName: '強盜暗弩手',
        soldierType: 'archer',
        sprite: '/assets/sprites/chibi_enemy_ranged.png',
        count: 5,
        hp: 95,
        atk: 18,
        def: 2,
        attackRange: 225,
        moveSpeed: 64,
        color: '#fb923c',
      },
      {
        unitName: '赤狼頭目',
        isBoss: true,
        heroClass: 'vanguard',
        sprite: '/assets/sprites/chibi_enemy_boss.png',
        count: 1,
        hp: 460,
        atk: 32,
        def: 11,
        attackRange: 58,
        moveSpeed: 70,
        color: '#ef4444',
      },
    ],
  },
  {
    id: 'q3_iron_mercenaries',
    title: '黑鐵傭兵團決鬥',
    client: '王城治安官',
    difficulty: '困難',
    recommendedPower: 760,
    description: '叛變的黑鐵傭兵團拒絕繳械，這是一場正規軍團間的正面硬仗。',
    rewardGold: 460,
    rewardExp: 250,
    arenaTheme: 'ruins',
    waves: [
      {
        unitName: '黑鐵重步兵',
        soldierType: 'shield',
        sprite: '/assets/sprites/chibi_enemy_melee.png',
        count: 12,
        hp: 210,
        atk: 19,
        def: 10,
        attackRange: 48,
        moveSpeed: 62,
        color: '#94a3b8',
      },
      {
        unitName: '黑鐵魔弩手',
        soldierType: 'archer',
        sprite: '/assets/sprites/chibi_enemy_ranged.png',
        count: 7,
        hp: 130,
        atk: 25,
        def: 4,
        attackRange: 235,
        moveSpeed: 64,
        color: '#cbd5e1',
      },
      {
        unitName: '黑鐵指揮官',
        isBoss: true,
        heroClass: 'vanguard',
        sprite: '/assets/sprites/chibi_enemy_boss.png',
        count: 1,
        hp: 680,
        atk: 44,
        def: 15,
        attackRange: 62,
        moveSpeed: 70,
        color: '#e11d48',
      },
    ],
  },
  {
    id: 'q4_crimson_cult',
    title: '焦土魔導教團討伐',
    client: '大主教艾琳',
    difficulty: '極難',
    recommendedPower: 1150,
    description: '火焰教團正在火山遺跡召喚魔物，小心敵方後排暗影術士的高額轟炸！',
    rewardGold: 720,
    rewardExp: 400,
    arenaTheme: 'volcano',
    waves: [
      {
        unitName: '黑曜魔衛',
        soldierType: 'shield',
        sprite: '/assets/sprites/chibi_enemy_melee.png',
        count: 16,
        hp: 270,
        atk: 24,
        def: 13,
        attackRange: 50,
        moveSpeed: 58,
        color: '#a855f7',
      },
      {
        unitName: '赤焰暗術士',
        soldierType: 'archer',
        sprite: '/assets/sprites/chibi_enemy_ranged.png',
        count: 12,
        hp: 140,
        atk: 32,
        def: 4,
        attackRange: 245,
        moveSpeed: 62,
        color: '#f43f5e',
      },
      {
        unitName: '煉獄大魔將',
        isBoss: true,
        heroClass: 'mage',
        sprite: '/assets/sprites/chibi_enemy_boss.png',
        count: 2,
        hp: 860,
        atk: 56,
        def: 14,
        attackRange: 215,
        moveSpeed: 62,
        color: '#dc2626',
      },
    ],
  },
  {
    id: 'q5_demon_vanguard',
    title: '魔王軍先鋒・百人會戰',
    client: '帝國女皇',
    difficulty: '首領',
    recommendedPower: 1850,
    description: '魔王軍 60 人滿編軍團兵臨城下！率領你的 3 支女神小隊展開 60 vs 60 史詩對決！',
    rewardGold: 1500,
    rewardExp: 850,
    arenaTheme: 'volcano',
    waves: [
      {
        unitName: '深淵重裝兵',
        soldierType: 'shield',
        sprite: '/assets/sprites/chibi_enemy_melee.png',
        count: 34,
        hp: 310,
        atk: 28,
        def: 14,
        attackRange: 50,
        moveSpeed: 62,
        color: '#7c3aed',
      },
      {
        unitName: '虛空暗影弩手',
        soldierType: 'archer',
        sprite: '/assets/sprites/chibi_enemy_ranged.png',
        count: 23,
        hp: 175,
        atk: 36,
        def: 6,
        attackRange: 250,
        moveSpeed: 65,
        color: '#ec4899',
      },
      {
        unitName: '深淵魔將・卡爾',
        isBoss: true,
        heroClass: 'vanguard',
        sprite: '/assets/sprites/chibi_enemy_boss.png',
        count: 3,
        hp: 1250,
        atk: 68,
        def: 20,
        attackRange: 66,
        moveSpeed: 72,
        color: '#991b1b',
      },
    ],
  },
];

export const INITIAL_PLAYER_STATE: PlayerState = {
  gold: 350,
  reputation: 0,
  clearedQuests: [],
  heroes: [{ id: 'valkyrie', level: 1, exp: 0, deployed: true }],
  soldiers: {
    shield: 6,
    spear: 0,
    archer: 0,
  },
  maxSquadSoldiers: 10,
  unlockedSquads: 1,
  maxUnitsPerSquad: 10,
  squads: DEFAULT_SQUADS.map((s) => ({ ...s, heroIds: [...s.heroIds] })),
};

export function normalizePlayerState(raw: Partial<PlayerState> | null | undefined): PlayerState {
  if (!raw) return INITIAL_PLAYER_STATE;
  const heroes = Array.isArray(raw.heroes) && raw.heroes.length > 0
    ? raw.heroes
    : INITIAL_PLAYER_STATE.heroes;
  const unlockedSquads = Math.min(MAX_SQUADS, Math.max(1, raw.unlockedSquads ?? 1));
  const maxUnitsPerSquad = Math.min(
    MAX_UNITS_PER_SQUAD,
    Math.max(10, raw.maxUnitsPerSquad ?? Math.max(10, raw.maxSquadSoldiers ?? 10))
  );

  let squads: SquadConfig[];
  if (Array.isArray(raw.squads) && raw.squads.length === MAX_SQUADS) {
    squads = raw.squads.map((s, idx) => ({
      ...DEFAULT_SQUADS[idx],
      ...s,
      heroIds: (s.heroIds || []).slice(0, MAX_HEROES_PER_SQUAD),
      soldierCount: Math.max(0, Math.min(maxUnitsPerSquad - (s.heroIds?.length ?? 0), s.soldierCount ?? 0)),
    }));
  } else {
    // Migrate v0.1.0 save cleanly
    const deployedHeroIds = heroes.filter((h) => h.deployed).map((h) => h.id).slice(0, MAX_HEROES_PER_SQUAD);
    const oldSoldiers = raw.soldiers ?? INITIAL_PLAYER_STATE.soldiers;
    const totalOld = (oldSoldiers.shield || 0) + (oldSoldiers.spear || 0) + (oldSoldiers.archer || 0);
    squads = DEFAULT_SQUADS.map((s, idx) => {
      if (idx === 0) {
        return {
          ...s,
          heroIds: deployedHeroIds.length > 0 ? deployedHeroIds : [heroes[0].id],
          soldierType: 'shield',
          soldierCount: Math.min(maxUnitsPerSquad - deployedHeroIds.length, Math.max(4, totalOld)),
        };
      }
      return { ...s, heroIds: [] };
    });
  }

  return {
    gold: typeof raw.gold === 'number' ? raw.gold : INITIAL_PLAYER_STATE.gold,
    reputation: typeof raw.reputation === 'number' ? raw.reputation : 0,
    clearedQuests: Array.isArray(raw.clearedQuests) ? raw.clearedQuests : [],
    heroes,
    soldiers: raw.soldiers ?? INITIAL_PLAYER_STATE.soldiers,
    maxSquadSoldiers: unlockedSquads * maxUnitsPerSquad,
    unlockedSquads,
    maxUnitsPerSquad,
    squads,
  };
}

export function getActiveSquads(state: PlayerState): SquadConfig[] {
  return state.squads.slice(0, state.unlockedSquads);
}

export function getTotalDeployedCount(state: PlayerState): {
  heroes: number;
  soldiers: number;
  total: number;
  maxTotal: number;
  maxHeroes: number;
} {
  const active = getActiveSquads(state);
  let heroes = 0;
  let soldiers = 0;
  for (const sq of active) {
    heroes += sq.heroIds.length;
    soldiers += sq.soldierCount;
  }
  return {
    heroes,
    soldiers,
    total: heroes + soldiers,
    maxTotal: state.unlockedSquads * state.maxUnitsPerSquad,
    maxHeroes: state.unlockedSquads * MAX_HEROES_PER_SQUAD,
  };
}

export function expToNextLevel(level: number): number {
  return level * 100;
}

export function getHeroStats(heroId: string, level: number) {
  const t = HERO_TEMPLATES[heroId];
  const scale = 1 + (level - 1) * 0.22;
  return {
    hp: Math.round(t.baseHp * scale),
    atk: Math.round(t.baseAtk * scale),
    def: Math.round(t.baseDef * (1 + (level - 1) * 0.16)),
  };
}

export function calculateSquadPower(state: PlayerState): number {
  let power = 0;
  const active = getActiveSquads(state);
  for (const sq of active) {
    for (const hid of sq.heroIds) {
      const owned = state.heroes.find((h) => h.id === hid);
      const level = owned ? owned.level : 1;
      const stats = getHeroStats(hid, level);
      power += Math.round(stats.hp * 0.25 + stats.atk * 2.5 + stats.def * 2);
    }
    const st = SOLDIER_TEMPLATES[sq.soldierType];
    power += sq.soldierCount * Math.round(st.hp * 0.2 + st.atk * 2.0 + st.def * 1.5);
  }
  return power;
}
