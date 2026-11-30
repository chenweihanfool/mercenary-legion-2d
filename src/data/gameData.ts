import {
  BuildingId,
  BuildingTemplate,
  HeroTemplate,
  MAX_HEROES_PER_SQUAD,
  MAX_SQUADS,
  MAX_UNITS_PER_SQUAD,
  PlayerState,
  Quest,
  SoldierTemplate,
  SoldierType,
  SquadConfig,
  SystemTalent,
  SystemTalentId,
} from '../types/game';

export const SYSTEM_TALENTS: Record<SystemTalentId, SystemTalent> = {
  plunder_x10: {
    id: 'plunder_x10',
    name: '神級掠奪・資源暴擊',
    tagline: '叮！十倍收菜爽感流',
    description: '戰鬥勝利時 50% 機率觸發【系統暴擊】，金幣／建材／魔晶翻倍（2.5x），且領地每戰自動稅收 +35%！',
    color: '#fbbf24',
  },
  infinite_legion: {
    id: 'infinite_legion',
    name: '無限暴兵・鐵血兵工廠',
    tagline: '叮！60 人海輾壓流',
    description: '全軍士兵招募費用 -50%，且領主大廳每升 1 級額外賦予全軍士兵生命 +12%、攻擊 +8%！',
    color: '#38bdf8',
  },
  goddess_charm: {
    id: 'goddess_charm',
    name: '女神親和・魅惑領主',
    tagline: '叮！12 美女無雙流',
    description: '女英雄招募費用 -35%、訓練升級費用 -25%，全體女英雄實戰生命／攻擊／奧義威力永久 +20%！',
    color: '#fb7185',
  },
};

export const BUILDING_TEMPLATES: Record<BuildingId, BuildingTemplate> = {
  lord_hall: {
    id: 'lord_hall',
    name: '領主大廳',
    role: '領地核心・解鎖小隊與上限',
    maxLevel: 6,
    baseGold: 180,
    baseWood: 80,
    baseCrystal: 15,
    effectSummary: (lv) =>
      `解鎖 ${Math.min(3, lv)} 支小隊・單隊上限 ${Math.min(20, 10 + (lv - 1) * 2)} 人`,
    nextEffect: (lv) =>
      lv === 1
        ? '解鎖【第 2 支軍團小隊】且單隊上限 +2'
        : lv === 2
        ? '解鎖【第 3 支軍團小隊】且單隊上限 +2'
        : '所有小隊上限再 +2（最高 60 人滿編）',
  },
  resource_mill: {
    id: 'resource_mill',
    name: '資源工坊 & 魔晶礦',
    role: '領地產出・每戰自動收菜',
    maxLevel: 6,
    baseGold: 140,
    baseWood: 60,
    baseCrystal: 10,
    effectSummary: (lv) =>
      `每戰自動產出 +${lv * 45} 金幣 / +${lv * 30} 建材 / +${lv * 8} 魔晶`,
    nextEffect: () => '每戰自動稅收大幅提升（+45G / +30 建材 / +8 魔晶）',
  },
  goddess_tavern: {
    id: 'goddess_tavern',
    name: '女神酒館',
    role: '女神光環・強化全體女英雄',
    maxLevel: 6,
    baseGold: 160,
    baseWood: 70,
    baseCrystal: 20,
    effectSummary: (lv) =>
      `全體女英雄攻擊 +${(lv - 1) * 10}%・戰後經驗 +${(lv - 1) * 15}%`,
    nextEffect: () => '全體女英雄攻擊 +10%、戰後經驗獲取 +15%',
  },
  war_academy: {
    id: 'war_academy',
    name: '皇家練兵場',
    role: '軍團光環・強化全體士兵',
    maxLevel: 6,
    baseGold: 150,
    baseWood: 75,
    baseCrystal: 12,
    effectSummary: (lv) =>
      `全軍士兵生命 +${(lv - 1) * 12}%・攻擊 +${(lv - 1) * 10}%`,
    nextEffect: () => '全軍士兵生命 +12%、攻擊 +10%',
  },
};

export function getBuildingUpgradeCost(id: BuildingId, currentLevel: number) {
  const b = BUILDING_TEMPLATES[id];
  const scale = Math.pow(1.55, currentLevel - 1);
  return {
    gold: Math.round(b.baseGold * scale),
    wood: Math.round(b.baseWood * scale),
    crystal: Math.round(b.baseCrystal * scale),
  };
}

export function getTerritoryTitle(state: PlayerState): string {
  const hallLv = state.buildings.lord_hall;
  const conquered = state.clearedQuests.length;
  const score = hallLv + conquered;
  if (score >= 9) return '黃金女神帝國・浮空王都';
  if (score >= 7) return '翡翠公爵領・鋼鐵要塞';
  if (score >= 5) return '開拓伯爵領・繁榮主城';
  if (score >= 3) return '邊境男爵領・石牆堡壘';
  return '邊境開拓營地・破敗小村';
}

export function getTerritoryPerBattleIncome(state: PlayerState) {
  const millLv = state.buildings.resource_mill;
  let gold = millLv * 45;
  let wood = millLv * 30;
  let crystal = millLv * 8;

  for (const q of QUESTS) {
    if (state.clearedQuests.includes(q.id)) {
      gold += q.territoryIncomeGold;
      wood += q.territoryIncomeWood;
      crystal += 4;
    }
  }

  if (state.systemTalent === 'plunder_x10') {
    gold = Math.round(gold * 1.35);
    wood = Math.round(wood * 1.35);
    crystal = Math.round(crystal * 1.35);
  }
  return { gold, wood, crystal };
}

export const HERO_TEMPLATES: Record<string, HeroTemplate> = {
  valkyrie: {
    id: 'valkyrie',
    name: '蕾娜',
    title: '緋紅槍盾女武神',
    heroClass: 'vanguard',
    portrait: '/assets/heroes/hero_valkyrie.jpg',
    sprite: '/assets/sprites/chibi_valkyrie.png',
    keyframeSheet: '/assets/keyframes/kf_valkyrie.png',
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
    personality: 'guardian',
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
    personality: 'nuker',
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
    personality: 'sniper',
  },
  knight: {
    id: 'knight',
    name: '芙蕾雅',
    title: '銀翼皇家女騎將',
    heroClass: 'cavalry',
    portrait: '/assets/heroes/hero_cavalry.jpg',
    sprite: '/assets/sprites/chibi_cavalry_hero.png',
    recruitCost: 320,
    baseHp: 490,
    baseAtk: 58,
    baseDef: 14,
    attackRange: 62,
    moveSpeed: 118,
    attackCooldown: 0.95,
    skillName: '銀翼聖槍貫陣',
    skillDesc: '駕馭白馬直線貫穿敵陣，造成 280% 衝鋒傷害並高空撞飛敵軍，同時大幅振奮我軍士氣。',
    skillCooldown: 7.5,
    accentColor: '#38bdf8',
    personality: 'charger',
  },
  priest: {
    id: 'priest',
    name: '賽拉菲娜',
    title: '天界聖光大祭司',
    heroClass: 'healer',
    portrait: '/assets/heroes/hero_priest.jpg',
    sprite: '/assets/sprites/chibi_priest.png',
    recruitCost: 280,
    baseHp: 390,
    baseAtk: 46,
    baseDef: 11,
    attackRange: 250,
    moveSpeed: 68,
    attackCooldown: 1.15,
    skillName: '天界聖光洗禮',
    skillDesc: '降下神聖金色光幕，立即恢復範圍內全體友軍 35% 最大生命、解除眩暈並大幅提振士氣。',
    skillCooldown: 8.5,
    accentColor: '#fbbf24',
    personality: 'medic',
  },
  assassin: {
    id: 'assassin',
    name: '影璃',
    title: '暗月雙刃刺客',
    heroClass: 'assassin',
    portrait: '/assets/heroes/hero_assassin.jpg',
    sprite: '/assets/sprites/chibi_assassin.png',
    recruitCost: 340,
    baseHp: 380,
    baseAtk: 74,
    baseDef: 10,
    attackRange: 58,
    moveSpeed: 114,
    attackCooldown: 0.68,
    skillName: '影舞瞬殺陣',
    skillDesc: '化作紫黑殘影瞬移切入敵方後排核心，發動 5 連段必暴擊斬擊造成 320% 總傷害並短暫眩暈目標。',
    skillCooldown: 7.0,
    accentColor: '#c084fc',
    personality: 'assassin',
  },
  frost: {
    id: 'frost',
    name: '艾絲蒂爾',
    title: '極北冰霜女將軍',
    heroClass: 'frost',
    portrait: '/assets/heroes/hero_frost.jpg',
    sprite: '/assets/sprites/chibi_frost.png',
    recruitCost: 480,
    baseHp: 590,
    baseAtk: 64,
    baseDef: 19,
    attackRange: 70,
    moveSpeed: 78,
    attackCooldown: 1.05,
    skillName: '絕對零度・冰霜斬',
    skillDesc: '揮出極寒冰晶衝擊波，對大範圍敵軍造成 270% 冰霜傷害並凍結 2.2 秒，同時大幅壓制敵軍士氣。',
    skillCooldown: 8.0,
    accentColor: '#67e8f9',
    personality: 'commander',
    captureQuestId: 'q6_frost_citadel',
  },
  samurai: {
    id: 'samurai',
    name: '千鶴',
    title: '緋櫻居合劍姬',
    heroClass: 'samurai',
    portrait: '/assets/heroes/hero_samurai.jpg',
    sprite: '/assets/sprites/chibi_samurai.png',
    keyframeSheet: '/assets/keyframes/kf_samurai.png',
    recruitCost: 360,
    baseHp: 450,
    baseAtk: 72,
    baseDef: 13,
    attackRange: 64,
    moveSpeed: 98,
    attackCooldown: 0.78,
    skillName: '緋櫻・一閃千本',
    skillDesc: '化作緋櫻殘影貫穿敵陣，斬出 6 道花瓣劍氣造成 290% 破甲斬擊並伴隨心眼彈反。',
    skillCooldown: 7.2,
    accentColor: '#f43f5e',
    personality: 'duelist',
  },
  dancer: {
    id: 'dancer',
    name: '霓裳',
    title: '紅蓮飛輪舞姬',
    heroClass: 'dancer',
    portrait: '/assets/heroes/hero_dancer.jpg',
    sprite: '/assets/sprites/chibi_dancer.png',
    keyframeSheet: '/assets/keyframes/kf_dancer.png',
    recruitCost: 310,
    baseHp: 410,
    baseAtk: 54,
    baseDef: 11,
    attackRange: 175,
    moveSpeed: 84,
    attackCooldown: 1.02,
    skillName: '霓裳焚天舞',
    skillDesc: '起舞迸發金紅蓮華氣浪，恢復周圍友軍 18% 生命、大幅振奮我方士氣並對敵造成 230% 範圍傷害與擊退。',
    skillCooldown: 8.0,
    accentColor: '#f59e0b',
    personality: 'tactician',
  },
  gunner: {
    id: 'gunner',
    name: '維多利亞',
    title: '黑鐵魔導炮姬',
    heroClass: 'gunner',
    portrait: '/assets/heroes/hero_gunner.jpg',
    sprite: '/assets/sprites/chibi_gunner.png',
    keyframeSheet: '/assets/keyframes/kf_gunner.png',
    recruitCost: 390,
    baseHp: 350,
    baseAtk: 78,
    baseDef: 9,
    attackRange: 305,
    moveSpeed: 66,
    attackCooldown: 1.38,
    skillName: '皇家魔導齊射砲',
    skillDesc: '超載射出 4 發重型穿甲魔導砲彈轟炸敵陣，造成 300% 破甲爆破傷害與劇烈擊飛。',
    skillCooldown: 8.6,
    accentColor: '#38bdf8',
    personality: 'artillery',
  },
};

export const SOLDIER_TEMPLATES: Record<SoldierType, SoldierTemplate> = {
  shield: {
    id: 'shield',
    name: '鐵衛盾兵',
    role: '正面格擋彈箭・前排鐵壁',
    sprite: '/assets/sprites/chibi_soldier_shield.png',
    hireCost: 35,
    hp: 205,
    atk: 14,
    def: 11,
    attackRange: 46,
    moveSpeed: 68,
    attackCooldown: 1.15,
    color: '#38bdf8',
  },
  spear: {
    id: 'spear',
    name: '帝國長槍兵',
    role: '破甲突刺・反騎拒馬',
    sprite: '/assets/sprites/chibi_soldier_spear.png',
    hireCost: 45,
    hp: 150,
    atk: 23,
    def: 6,
    attackRange: 62,
    moveSpeed: 76,
    attackCooldown: 0.96,
    color: '#fbbf24',
  },
  sword: {
    id: 'sword',
    name: '猩紅重劍士',
    role: '白刃斬殺・高暴擊',
    sprite: '/assets/sprites/chibi_soldier_sword.svg',
    hireCost: 50,
    hp: 155,
    atk: 27,
    def: 6,
    attackRange: 48,
    moveSpeed: 84,
    attackCooldown: 0.78,
    color: '#f43f5e',
  },
  cavalry: {
    id: 'cavalry',
    name: '鐵騎突擊隊',
    role: '衝鋒破陣・繞翼奇襲',
    sprite: '/assets/sprites/chibi_soldier_cavalry.png',
    hireCost: 65,
    hp: 190,
    atk: 26,
    def: 8,
    attackRange: 54,
    moveSpeed: 112,
    attackCooldown: 1.05,
    color: '#c084fc',
  },
  archer: {
    id: 'archer',
    name: '翡翠長弓手',
    role: '齊射箭雨・遠程壓制',
    sprite: '/assets/sprites/chibi_soldier_archer.png',
    hireCost: 50,
    hp: 112,
    atk: 22,
    def: 3,
    attackRange: 270,
    moveSpeed: 70,
    attackCooldown: 1.15,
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
    regionName: '翡翠林道・伐木據點',
    title: '邊境哥布林驅逐',
    client: '艾爾登村長',
    difficulty: '簡單',
    recommendedPower: 220,
    description: '收復被哥布林佔據的林道伐木場，為你的領地打通首批建材補給線！',
    rewardGold: 160,
    rewardWood: 90,
    rewardCrystal: 18,
    rewardExp: 80,
    territoryIncomeGold: 35,
    territoryIncomeWood: 30,
    arenaTheme: 'plains',
    controlPoints: [
      {
        id: 'cp_north_tower',
        name: '林道瞭望台',
        type: 'watchtower',
        x: 840,
        y: 230,
        radius: 95,
        initialOwner: 'neutral',
        effectDesc: '遠程射程 +24%・自動支援箭矢',
      },
      {
        id: 'cp_mid_banner',
        name: '伐木場軍旗',
        type: 'banner',
        x: 920,
        y: 520,
        radius: 105,
        initialOwner: 'neutral',
        effectDesc: '全軍士氣大振・攻擊 +12%',
      },
      {
        id: 'cp_south_supply',
        name: '林間補給堆',
        type: 'supply',
        x: 860,
        y: 810,
        radius: 95,
        initialOwner: 'neutral',
        effectDesc: '持續恢復友軍生命',
      },
    ],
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
    regionName: '赤狼峽谷・商貿關卡',
    title: '荒野強盜團攔截',
    client: '商會會長馬可',
    difficulty: '普通',
    recommendedPower: 450,
    description: '擊潰佔據峽谷關卡的赤狼盜賊團，將這條黃金商道納入你的領地版圖！',
    rewardGold: 290,
    rewardWood: 140,
    rewardCrystal: 30,
    rewardExp: 150,
    territoryIncomeGold: 65,
    territoryIncomeWood: 40,
    arenaTheme: 'ruins',
    controlPoints: [
      {
        id: 'cp_ridge_tower',
        name: '峽谷北哨塔',
        type: 'watchtower',
        x: 860,
        y: 215,
        radius: 95,
        initialOwner: 'neutral',
        effectDesc: '遠程射程 +24%・自動支援箭矢',
      },
      {
        id: 'cp_canyon_banner',
        name: '赤狼關隘旗',
        type: 'banner',
        x: 910,
        y: 520,
        radius: 105,
        initialOwner: 'enemy',
        effectDesc: '奪下後全軍攻擊 +12%・士氣暴漲',
      },
      {
        id: 'cp_south_camp',
        name: '商隊醫療營',
        type: 'supply',
        x: 830,
        y: 825,
        radius: 95,
        initialOwner: 'neutral',
        effectDesc: '持續恢復友軍生命',
      },
    ],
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
    regionName: '黑鐵堡壘・精鋼礦脈',
    title: '黑鐵傭兵團決鬥',
    client: '王城治安官',
    difficulty: '困難',
    recommendedPower: 760,
    description: '攻克叛變黑鐵傭兵團盤踞的要塞，奪取高純度建材與魔晶礦脈！',
    rewardGold: 460,
    rewardWood: 220,
    rewardCrystal: 50,
    rewardExp: 250,
    territoryIncomeGold: 95,
    territoryIncomeWood: 65,
    arenaTheme: 'ruins',
    controlPoints: [
      {
        id: 'cp_iron_north',
        name: '北翼箭樓',
        type: 'watchtower',
        x: 840,
        y: 220,
        radius: 95,
        initialOwner: 'enemy',
        effectDesc: '遠程射程 +24%・自動支援箭矢',
      },
      {
        id: 'cp_iron_banner',
        name: '黑鐵中庭旗',
        type: 'banner',
        x: 880,
        y: 520,
        radius: 105,
        initialOwner: 'neutral',
        effectDesc: '全軍士氣大振・攻擊 +12%',
      },
      {
        id: 'cp_iron_south',
        name: '南翼軍備庫',
        type: 'supply',
        x: 840,
        y: 820,
        radius: 95,
        initialOwner: 'neutral',
        effectDesc: '持續恢復友軍生命',
      },
      {
        id: 'cp_iron_keep',
        name: '堡壘主城門',
        type: 'stronghold',
        x: 1220,
        y: 520,
        radius: 110,
        initialOwner: 'enemy',
        effectDesc: '全軍防禦 +15%・壓制敵軍士氣',
      },
    ],
    waves: [
      {
        unitName: '黑鐵重步兵',
        soldierType: 'shield',
        sprite: '/assets/sprites/chibi_enemy_melee.png',
        count: 9,
        hp: 210,
        atk: 19,
        def: 10,
        attackRange: 48,
        moveSpeed: 62,
        color: '#94a3b8',
      },
      {
        unitName: '黑鐵斬劍衛',
        soldierType: 'sword',
        sprite: '/assets/sprites/chibi_enemy_melee.png',
        count: 5,
        hp: 150,
        atk: 26,
        def: 5,
        attackRange: 48,
        moveSpeed: 82,
        color: '#f43f5e',
      },
      {
        unitName: '黑鐵魔弩手',
        soldierType: 'archer',
        sprite: '/assets/sprites/chibi_enemy_ranged.png',
        count: 6,
        hp: 130,
        atk: 25,
        def: 4,
        attackRange: 255,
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
    regionName: '焦土高地・烈焰魔晶礦',
    title: '焦土魔導教團討伐',
    client: '大主教艾琳',
    difficulty: '極難',
    recommendedPower: 1150,
    description: '清剿火山遺跡的魔導教團，收歸整座高能魔晶礦場為女神戰隊供能！',
    rewardGold: 720,
    rewardWood: 340,
    rewardCrystal: 95,
    rewardExp: 400,
    territoryIncomeGold: 140,
    territoryIncomeWood: 90,
    arenaTheme: 'volcano',
    controlPoints: [
      {
        id: 'cp_cult_north',
        name: '焦土北高台',
        type: 'watchtower',
        x: 840,
        y: 215,
        radius: 95,
        initialOwner: 'neutral',
        effectDesc: '遠程射程 +24%・自動支援箭矢',
      },
      {
        id: 'cp_cult_altar',
        name: '魔晶祭壇旗',
        type: 'banner',
        x: 900,
        y: 520,
        radius: 105,
        initialOwner: 'enemy',
        effectDesc: '奪下後全軍攻擊 +12%・士氣暴漲',
      },
      {
        id: 'cp_cult_spring',
        name: '聖泉療癒陣',
        type: 'supply',
        x: 820,
        y: 825,
        radius: 95,
        initialOwner: 'neutral',
        effectDesc: '持續恢復友軍生命',
      },
      {
        id: 'cp_cult_gate',
        name: '教團結界堡',
        type: 'stronghold',
        x: 1240,
        y: 520,
        radius: 110,
        initialOwner: 'enemy',
        effectDesc: '全軍防禦 +15%・壓制敵軍士氣',
      },
    ],
    waves: [
      {
        unitName: '黑曜魔衛',
        soldierType: 'shield',
        sprite: '/assets/sprites/chibi_enemy_melee.png',
        count: 12,
        hp: 270,
        atk: 24,
        def: 13,
        attackRange: 50,
        moveSpeed: 60,
        color: '#a855f7',
      },
      {
        unitName: '血焰突襲騎兵',
        soldierType: 'cavalry',
        sprite: '/assets/sprites/chibi_soldier_cavalry.png',
        count: 5,
        hp: 225,
        atk: 29,
        def: 8,
        attackRange: 54,
        moveSpeed: 108,
        color: '#f97316',
      },
      {
        unitName: '赤焰暗術士',
        soldierType: 'archer',
        sprite: '/assets/sprites/chibi_enemy_ranged.png',
        count: 11,
        hp: 140,
        atk: 32,
        def: 4,
        attackRange: 265,
        moveSpeed: 64,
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
    regionName: '深淵王座前哨・帝國邊界',
    title: '魔王軍先鋒・百人會戰',
    client: '帝國女皇',
    difficulty: '首領',
    recommendedPower: 1850,
    description: '魔王軍 60 人滿編軍團兵臨城下！率領你的 3 支女神小隊展開 60 vs 60 史詩征服戰！',
    rewardGold: 1500,
    rewardWood: 650,
    rewardCrystal: 180,
    rewardExp: 850,
    territoryIncomeGold: 260,
    territoryIncomeWood: 160,
    arenaTheme: 'volcano',
    controlPoints: [
      {
        id: 'cp_abyss_north',
        name: '魔淵北箭塔',
        type: 'watchtower',
        x: 840,
        y: 200,
        radius: 100,
        initialOwner: 'enemy',
        effectDesc: '遠程射程 +24%・自動支援箭矢',
      },
      {
        id: 'cp_abyss_banner',
        name: '皇道中央軍旗',
        type: 'banner',
        x: 860,
        y: 520,
        radius: 110,
        initialOwner: 'neutral',
        effectDesc: '全軍士氣大振・攻擊 +12%',
      },
      {
        id: 'cp_abyss_south',
        name: '帝國醫療前哨',
        type: 'supply',
        x: 820,
        y: 840,
        radius: 100,
        initialOwner: 'neutral',
        effectDesc: '持續恢復友軍生命',
      },
      {
        id: 'cp_abyss_throne',
        name: '深淵前哨要塞',
        type: 'stronghold',
        x: 1260,
        y: 520,
        radius: 115,
        initialOwner: 'enemy',
        effectDesc: '全軍防禦 +15%・壓制敵軍士氣',
      },
    ],
    waves: [
      {
        unitName: '深淵重裝兵',
        soldierType: 'shield',
        sprite: '/assets/sprites/chibi_enemy_melee.png',
        count: 18,
        hp: 310,
        atk: 28,
        def: 14,
        attackRange: 50,
        moveSpeed: 62,
        color: '#7c3aed',
      },
      {
        unitName: '深淵狂劍衛',
        soldierType: 'sword',
        sprite: '/assets/sprites/chibi_enemy_melee.png',
        count: 10,
        hp: 230,
        atk: 35,
        def: 8,
        attackRange: 50,
        moveSpeed: 84,
        color: '#f43f5e',
      },
      {
        unitName: '冥界鐵騎隊',
        soldierType: 'cavalry',
        sprite: '/assets/sprites/chibi_soldier_cavalry.png',
        count: 8,
        hp: 270,
        atk: 34,
        def: 10,
        attackRange: 56,
        moveSpeed: 112,
        color: '#a855f7',
      },
      {
        unitName: '虛空暗影弩手',
        soldierType: 'archer',
        sprite: '/assets/sprites/chibi_enemy_ranged.png',
        count: 21,
        hp: 175,
        atk: 36,
        def: 6,
        attackRange: 270,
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
  {
    id: 'q6_frost_citadel',
    regionName: '極北冰川・霜翼要塞',
    title: '冰霜女將軍討伐・收服戰',
    client: '女神領主系統（特殊收服任務）',
    difficulty: '首領',
    recommendedPower: 980,
    description:
      '極北冰川的傳說女將軍「艾絲蒂爾」率領霜翼軍團駐守要塞。擊敗她即可觸發【系統魅力收服】事件，免費將 5★ 冰霜女將軍納入後宮戰隊！',
    rewardGold: 520,
    rewardWood: 220,
    rewardCrystal: 85,
    rewardExp: 240,
    territoryIncomeGold: 95,
    territoryIncomeWood: 45,
    arenaTheme: 'ruins',
    capturableHeroId: 'frost',
    controlPoints: [
      {
        id: 'q6_cp_top',
        name: '冰晶箭樓',
        type: 'watchtower',
        x: 840,
        y: 230,
        radius: 85,
        initialOwner: 'enemy',
        effectDesc: '壓制敵方遠程火力並為我軍提供射擊支援',
      },
      {
        id: 'q6_cp_mid',
        name: '霜翼軍旗',
        type: 'banner',
        x: 920,
        y: 520,
        radius: 95,
        initialOwner: 'neutral',
        effectDesc: '奪下中軍旗幟大幅提升全軍攻勢與士氣',
      },
      {
        id: 'q6_cp_bot',
        name: '極寒補給站',
        type: 'supply',
        x: 840,
        y: 800,
        radius: 85,
        initialOwner: 'neutral',
        effectDesc: '持續為附近友軍恢復生命',
      },
    ],
    waves: [
      {
        unitName: '霜甲盾衛',
        soldierType: 'shield',
        sprite: '/assets/sprites/chibi_enemy_melee.png',
        count: 14,
        hp: 250,
        atk: 26,
        def: 15,
        attackRange: 44,
        moveSpeed: 56,
        color: '#38bdf8',
      },
      {
        unitName: '冰霜重劍衛',
        soldierType: 'sword',
        sprite: '/assets/sprites/chibi_soldier_sword.svg',
        count: 10,
        hp: 210,
        atk: 36,
        def: 10,
        attackRange: 50,
        moveSpeed: 68,
        color: '#67e8f9',
      },
      {
        unitName: '雪原冰弩手',
        soldierType: 'archer',
        sprite: '/assets/sprites/chibi_enemy_ranged.png',
        count: 12,
        hp: 145,
        atk: 30,
        def: 5,
        attackRange: 260,
        moveSpeed: 64,
        color: '#818cf8',
      },
      {
        unitName: '冰霜女將軍・艾絲蒂爾',
        isBoss: true,
        heroClass: 'frost',
        sprite: '/assets/sprites/chibi_frost.png',
        count: 1,
        hp: 1450,
        atk: 62,
        def: 18,
        attackRange: 72,
        moveSpeed: 76,
        color: '#67e8f9',
      },
    ],
  },
  {
    id: 'q7_grand_battle_500',
    regionName: '帝國中央大平原・千人會戰演武場',
    title: '🔥 500 vs 500 千人軍團大決戰（WebGPU 壓測）',
    client: 'PixiJS v8 WebGPU 千人戰場模擬',
    difficulty: '首領',
    recommendedPower: 1,
    description:
      'PixiJS v8 WebGPU ＋ SpatialGrid O(N) 引擎實戰演練！入場即自動出動全 7 位女英雄 ＋ 493 名五兵種聯軍（共 500 人）正面迎戰 500 名敵軍大軍團，體驗千人同屏廝殺！',
    rewardGold: 900,
    rewardWood: 400,
    rewardCrystal: 150,
    rewardExp: 350,
    territoryIncomeGold: 150,
    territoryIncomeWood: 70,
    arenaTheme: 'plains',
    largeScale: true,
    allyStressCount: 500,
    controlPoints: [
      {
        id: 'q7_cp_top',
        name: '北翼箭樓',
        type: 'watchtower',
        x: 1320,
        y: 310,
        radius: 120,
        initialOwner: 'neutral',
        effectDesc: '壓制敵方遠程並提供遠距火力支援',
      },
      {
        id: 'q7_cp_mid',
        name: '中央皇旗',
        type: 'banner',
        x: 1400,
        y: 760,
        radius: 135,
        initialOwner: 'neutral',
        effectDesc: '奪下中軍皇旗大幅提升千人軍團士氣與攻擊',
      },
      {
        id: 'q7_cp_bot',
        name: '南翼補給營',
        type: 'supply',
        x: 1320,
        y: 1210,
        radius: 120,
        initialOwner: 'neutral',
        effectDesc: '持續為周圍百人方陣恢復生命',
      },
    ],
    waves: [
      {
        unitName: '帝國鐵衛盾陣',
        soldierType: 'shield',
        sprite: '/assets/sprites/chibi_enemy_melee.png',
        count: 130,
        hp: 210,
        atk: 17,
        def: 11,
        attackRange: 44,
        moveSpeed: 62,
        color: '#64748b',
      },
      {
        unitName: '禁衛長槍方陣',
        soldierType: 'spear',
        sprite: '/assets/sprites/chibi_soldier_spear.png',
        count: 90,
        hp: 165,
        atk: 24,
        def: 7,
        attackRange: 60,
        moveSpeed: 72,
        color: '#f59e0b',
      },
      {
        unitName: '狂戰重劍方陣',
        soldierType: 'sword',
        sprite: '/assets/sprites/chibi_soldier_sword.svg',
        count: 90,
        hp: 170,
        atk: 28,
        def: 6,
        attackRange: 48,
        moveSpeed: 76,
        color: '#f43f5e',
      },
      {
        unitName: '黑鐵重裝騎團',
        soldierType: 'cavalry',
        sprite: '/assets/sprites/chibi_soldier_cavalry.png',
        count: 75,
        hp: 205,
        atk: 27,
        def: 8,
        attackRange: 52,
        moveSpeed: 108,
        color: '#a855f7',
      },
      {
        unitName: '連弩弓手兵團',
        soldierType: 'archer',
        sprite: '/assets/sprites/chibi_enemy_ranged.png',
        count: 110,
        hp: 125,
        atk: 23,
        def: 4,
        attackRange: 255,
        moveSpeed: 64,
        color: '#ec4899',
      },
      {
        unitName: '深淵五魔將',
        isBoss: true,
        heroClass: 'vanguard',
        sprite: '/assets/sprites/chibi_enemy_boss.png',
        count: 5,
        hp: 1400,
        atk: 58,
        def: 18,
        attackRange: 66,
        moveSpeed: 74,
        color: '#ef4444',
      },
    ],
  },
];

export const INITIAL_BUILDINGS: Record<BuildingId, number> = {
  lord_hall: 1,
  resource_mill: 1,
  goddess_tavern: 1,
  war_academy: 1,
};

export const INITIAL_PLAYER_STATE: PlayerState = {
  gold: 380,
  wood: 120,
  crystal: 30,
  reputation: 0,
  systemTalent: null,
  buildings: { ...INITIAL_BUILDINGS },
  systemLogs: ['叮！【女神領主系統】已載入！請覺醒你的初始金手指天賦，開始打造最強美女領地！'],
  clearedQuests: [],
  heroes: [{ id: 'valkyrie', level: 1, exp: 0, deployed: true }],
  soldiers: {
    shield: 6,
    spear: 0,
    sword: 0,
    cavalry: 0,
    archer: 0,
  },
  maxSquadSoldiers: 10,
  unlockedSquads: 1,
  maxUnitsPerSquad: 10,
  squads: DEFAULT_SQUADS.map((s) => ({ ...s, heroIds: [...s.heroIds] })),
};

export function normalizePlayerState(raw: Partial<PlayerState> | null | undefined): PlayerState {
  if (!raw) return INITIAL_PLAYER_STATE;
  const heroes =
    Array.isArray(raw.heroes) && raw.heroes.length > 0
      ? raw.heroes
      : INITIAL_PLAYER_STATE.heroes;
  const buildings: Record<BuildingId, number> = {
    lord_hall: Math.max(1, raw.buildings?.lord_hall ?? (raw.unlockedSquads ?? 1)),
    resource_mill: Math.max(1, raw.buildings?.resource_mill ?? 1),
    goddess_tavern: Math.max(1, raw.buildings?.goddess_tavern ?? 1),
    war_academy: Math.max(1, raw.buildings?.war_academy ?? 1),
  };
  const unlockedSquads = Math.min(
    MAX_SQUADS,
    Math.max(1, raw.unlockedSquads ?? 1, buildings.lord_hall)
  );
  const maxUnitsPerSquad = Math.min(
    MAX_UNITS_PER_SQUAD,
    Math.max(10, raw.maxUnitsPerSquad ?? 10, 10 + (buildings.lord_hall - 1) * 2)
  );

  let squads: SquadConfig[];
  if (Array.isArray(raw.squads) && raw.squads.length === MAX_SQUADS) {
    squads = raw.squads.map((s, idx) => ({
      ...DEFAULT_SQUADS[idx],
      ...s,
      heroIds: (s.heroIds || []).slice(0, MAX_HEROES_PER_SQUAD),
      soldierCount: Math.max(
        0,
        Math.min(maxUnitsPerSquad - (s.heroIds?.length ?? 0), s.soldierCount ?? 0)
      ),
    }));
  } else {
    const deployedHeroIds = heroes
      .filter((h) => h.deployed)
      .map((h) => h.id)
      .slice(0, MAX_HEROES_PER_SQUAD);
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
    wood: typeof raw.wood === 'number' ? raw.wood : INITIAL_PLAYER_STATE.wood,
    crystal: typeof raw.crystal === 'number' ? raw.crystal : INITIAL_PLAYER_STATE.crystal,
    reputation: typeof raw.reputation === 'number' ? raw.reputation : 0,
    systemTalent: raw.systemTalent ?? null,
    buildings,
    systemLogs:
      Array.isArray(raw.systemLogs) && raw.systemLogs.length > 0
        ? raw.systemLogs.slice(0, 5)
        : INITIAL_PLAYER_STATE.systemLogs,
    clearedQuests: Array.isArray(raw.clearedQuests) ? raw.clearedQuests : [],
    heroes,
    soldiers: {
      ...INITIAL_PLAYER_STATE.soldiers,
      ...(raw.soldiers || {}),
    },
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

export function getHeroStats(heroId: string, level: number, state?: PlayerState) {
  const t = HERO_TEMPLATES[heroId];
  const scale = 1 + (level - 1) * 0.22;
  const charmBonus = state?.systemTalent === 'goddess_charm' ? 1.2 : 1.0;
  const tavernBonus = state ? 1 + (state.buildings.goddess_tavern - 1) * 0.1 : 1.0;
  return {
    hp: Math.round(t.baseHp * scale * charmBonus),
    atk: Math.round(t.baseAtk * scale * charmBonus * tavernBonus),
    def: Math.round(t.baseDef * (1 + (level - 1) * 0.16) * charmBonus),
  };
}

export function getSoldierStats(type: SoldierType, state?: PlayerState) {
  const st = SOLDIER_TEMPLATES[type];
  const academyLv = state ? state.buildings.war_academy - 1 : 0;
  const hallBonusHp =
    state?.systemTalent === 'infinite_legion' ? state.buildings.lord_hall * 0.12 : 0;
  const hallBonusAtk =
    state?.systemTalent === 'infinite_legion' ? state.buildings.lord_hall * 0.08 : 0;
  return {
    hp: Math.round(st.hp * (1 + academyLv * 0.12 + hallBonusHp)),
    atk: Math.round(st.atk * (1 + academyLv * 0.1 + hallBonusAtk)),
    def: st.def,
  };
}

export function getEffectiveHeroRecruitCost(heroId: string, state: PlayerState): number {
  const base = HERO_TEMPLATES[heroId].recruitCost;
  return state.systemTalent === 'goddess_charm' ? Math.round(base * 0.65) : base;
}

export function getEffectiveHeroTrainCost(level: number, state: PlayerState): number {
  const base = 70 + level * 45;
  return state.systemTalent === 'goddess_charm' ? Math.round(base * 0.75) : base;
}

export function getEffectiveSoldierHireCost(type: SoldierType, state: PlayerState): number {
  const base = SOLDIER_TEMPLATES[type].hireCost;
  return state.systemTalent === 'infinite_legion' ? Math.round(base * 0.5) : base;
}

export function calculateSquadPower(state: PlayerState): number {
  let power = 0;
  const active = getActiveSquads(state);
  for (const sq of active) {
    for (const hid of sq.heroIds) {
      const owned = state.heroes.find((h) => h.id === hid);
      const level = owned ? owned.level : 1;
      const stats = getHeroStats(hid, level, state);
      power += Math.round(stats.hp * 0.25 + stats.atk * 2.5 + stats.def * 2);
    }
    const stStats = getSoldierStats(sq.soldierType, state);
    power += sq.soldierCount * Math.round(stStats.hp * 0.2 + stStats.atk * 2.0 + stStats.def * 1.5);
  }
  return power;
}
