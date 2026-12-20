// 產生英雄名冊（150 位）與 10 個勢力：public/prototypes/opus-legion/data/roster.json
// 固定亂數種子，重跑結果一樣；立繪需求單（docs/art/requests/003）依這份名冊的 id 對應檔名。
// 用法：node scripts/gen-roster.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

let seed = 20261214;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const ri = (a, b) => Math.floor(a + rnd() * (b - a + 1));
const pick = (a) => a[Math.floor(rnd() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 職業＝戰場模板（沿用原型 5 位英雄的數值與奧義）
const CLS = {
  lancer: { name: '槍盾', tpl: 'hiyu', titles: ['女武神', '槍騎士', '盾衛長', '聖騎士'], weapon: '長槍與紋章盾', lea: [60, 95], str: [70, 98], int: [25, 70] },
  mage: { name: '魔導', tpl: 'seiei', titles: ['魔導士', '星術師', '咒術師', '元素術士'], weapon: '鑲寶石的魔杖', lea: [35, 80], str: [15, 50], int: [75, 99] },
  archer: { name: '弓術', tpl: 'hekigen', titles: ['遊俠', '弓姬', '神射手', '獵手'], weapon: '長弓與箭袋', lea: [45, 85], str: [55, 90], int: [40, 85] },
  priest: { name: '祭禮', tpl: 'hakurei', titles: ['祭司', '聖女', '巫女', '神官'], weapon: '聖杖或法器', lea: [40, 80], str: [15, 45], int: [65, 95] },
  blade: { name: '劍技', tpl: 'sougetsu', titles: ['劍姬', '劍聖', '刺客', '雙刃使'], weapon: '長劍或雙刀', lea: [45, 88], str: [72, 99], int: [30, 75] },
};
// 勢力：每個有自己的視覺主題（給立繪用）、配色、取名音節
const W = ['艾', '莉', '娜', '薇', '安', '蕾', '瑟', '琳', '菲', '雅', '黛', '絲', '卡', '羅', '貝', '拉', '伊', '芙', '諾', '塔', '茉', '妮', '珂', '緹', '歐', '菈', '希', '露', '茜', '蒂'];
const F = [
  { id: 'crimson', name: '緋紅王國', color: '#e0485a', theme: '西洋騎士王國，紅白金配色的華麗鎧甲、玫瑰紋章、披風', bg: '黃昏的城堡與戰旗', ep: ['緋', '紅', '薔薇', '烈', '炎'], syl: W, hairs: [['#3a2420', '#7a4a36', '深棕'], ['#d9b26a', '#fff0b8', '金'], ['#7a1a22', '#c04050', '酒紅']], mail: ['#f2b2c0', '#e8e0d8', '#d4a05a'], ruler: 'hiyu' },
  { id: 'frost', name: '霜北公國', color: '#7fd6ff', theme: '北境冰雪公國，銀藍鎧甲配白毛皮領、冰晶飾品', bg: '雪山與極光', ep: ['霜', '雪', '冰', '凜', '銀'], syl: W, hairs: [['#e2eaf2', '#ffffff', '銀白'], ['#9cc2e6', '#e6f4ff', '淺藍'], ['#c8b090', '#f0e0c0', '亞麻']], mail: ['#9cc2e6', '#d8e4f0', '#6a8ab0'], ruler: 'sougetsu' },
  { id: 'sakura', name: '櫻花皇國', color: '#ff8ab0', theme: '和風東方島國，赤黑武者鎧、巫女服、和服與櫻花髮飾', bg: '鳥居、櫻花與燈籠', ep: ['櫻', '月', '朧', '緋', '雪'], syl: ['千', '鶴', '紗', '夜', '櫻', '鈴', '楓', '綾', '葵', '霞', '澪', '凜', '紫', '椿', '玲', '朱', '音', '彩', '雛', '咲'], hairs: [['#1a1418', '#4a3a48', '黑'], ['#3a2030', '#6a4058', '紫黑'], ['#f0c0d0', '#fff0f4', '櫻粉']], mail: ['#a02030', '#2a2a3a', '#f4f0f0'], art: 'samurai' },
  { id: 'sand', name: '金沙王朝', color: '#f0b040', theme: '沙漠黃金王朝，紅金紗衣、黃金首飾、頭紗', bg: '沙丘、宮殿圓頂與夕陽', ep: ['金', '沙', '日', '赤', '琥珀'], syl: ['莎', '哈', '蒂', '娜', '法', '瑪', '雅', '茲', '拉', '米', '伊', '絲', '阿', '茵', '萊', '妮', '珊', '蘿', '嘉', '黎'], hairs: [['#2a1810', '#6a4028', '深棕'], ['#1a1010', '#4a3030', '黑'], ['#8a4a20', '#d08a50', '赤褐']], mail: ['#d04030', '#e8b040', '#f0e0c0'], art: 'dancer' },
  { id: 'steam', name: '鐵輪城邦', color: '#c8a060', theme: '蒸汽龐克城邦，深藍軍裝大衣、黃銅齒輪、護目鏡', bg: '鐘樓、飛空艇與蒸汽', ep: ['鐵', '鋼', '齒輪', '雷', '黃銅'], syl: W, hairs: [['#d8d8e0', '#ffffff', '銀灰'], ['#5a3a28', '#8a6040', '栗色'], ['#2a2a30', '#5a5a68', '炭黑']], mail: ['#2a3a5a', '#5a3a2a', '#c8a060'], art: 'gunner' },
  { id: 'elf', name: '翠森聯邦', color: '#4ff0b0', theme: '森林精靈聯邦，翡翠綠皮甲、藤蔓與葉片飾品、尖耳', bg: '巨木森林與螢光', ep: ['翠', '風', '森', '葉', '晨'], syl: ['艾', '爾', '菲', '希', '莉', '雅', '露', '恩', '緹', '薇', '瑟', '蘭', '妮', '芙', '琪', '黎', '茵', '諾', '璃', '嵐'], hairs: [['#e2b860', '#fff0b8', '金'], ['#a0d8a0', '#e0ffe0', '淺綠'], ['#f0f0e0', '#ffffff', '白金']], mail: ['#2c6a52', '#5a8a3a', '#8a6a48'], ruler: 'hekigen' },
  { id: 'holy', name: '聖光教國', color: '#ffd36a', theme: '天界聖光教國，白金聖袍與輕甲、天使羽翼髮飾、光環', bg: '大教堂與光柱', ep: ['聖', '天', '光', '晨星', '白'], syl: W, hairs: [['#e6c06a', '#fff2c4', '金'], ['#f4f0e8', '#ffffff', '白'], ['#c8a0e0', '#f0e0ff', '淡紫']], mail: ['#f6f0e2', '#e6dcc2', '#d8c070'], ruler: 'hakurei' },
  { id: 'flame', name: '焰之魔導院', color: '#ff7a3a', theme: '火焰魔導學院，緋紅與黑的魔導長袍、金邊、火焰紋', bg: '燃燒的高塔與魔法陣', ep: ['焰', '熾', '灼', '星', '緋'], syl: W, hairs: [['#d9d4de', '#ffffff', '銀白'], ['#c03020', '#ff7050', '火紅'], ['#1a1010', '#4a2020', '黑']], mail: ['#8a1a2a', '#2a1018', '#d08030'], ruler: 'seiei' },
  { id: 'moon', name: '暗月公國', color: '#a070ff', theme: '哥德暗月公國，黑紫皮甲與蕾絲、銀飾、月亮紋章', bg: '月夜古堡與蝙蝠', ep: ['暗', '夜', '月', '影', '冥'], syl: W, hairs: [['#2a2040', '#5a4a80', '紫黑'], ['#e0e0f0', '#ffffff', '銀白'], ['#6a1a3a', '#a04070', '暗紅']], mail: ['#2a1a3a', '#4a2a5a', '#1a1a24'], art: 'assassin' },
  { id: 'steppe', name: '蒼原汗國', color: '#6ab0ff', theme: '草原遊牧汗國，皮甲與毛氈、毛皮尖帽或銀飾額帶（不要北美原住民式羽毛頭冠）、彎刀與騎弓', bg: '無邊草原與藍天', ep: ['蒼', '狼', '鷹', '風', '雷'], syl: ['托', '雅', '烏', '蘭', '其', '格', '薩', '仁', '阿', '古', '娜', '圖', '朵', '蘇', '琪', '瑪', '爾', '哈', '沁', '蓮'], hairs: [['#2a1a10', '#5a3a20', '深棕'], ['#1a1414', '#3a3030', '黑'], ['#a06030', '#d09060', '赤褐']], mail: ['#6a4a30', '#2a4a7a', '#a08060'], art: 'cavalry' },
];

// 原型既有 5 位（有戰場小人與立繪）＋5 張未用的原版立繪
const FIXED = {
  hiyu: { name: '蕾娜', title: '緋紅槍盾女武神', cls: 'lancer', pers: 'brave', art: 'valkyrie', stats: [88, 95, 52, 61, 90] },
  sougetsu: { name: '艾絲蒂爾', title: '極北冰霜女將軍', cls: 'blade', pers: 'opport', art: 'frost', stats: [90, 93, 70, 66, 84] },
  hekigen: { name: '艾莉亞', title: '疾風翡翠遊俠', cls: 'archer', pers: 'steady', art: 'archer', stats: [82, 84, 76, 70, 88] },
  hakurei: { name: '賽拉菲娜', title: '天界聖光大祭司', cls: 'priest', pers: 'guard', art: 'priest', stats: [74, 30, 90, 85, 97] },
  seiei: { name: '瑟琳娜', title: '烈焰大魔導士', cls: 'mage', pers: 'schemer', art: 'mage', stats: [78, 36, 98, 72, 80] },
};
const PERS = ['brave', 'steady', 'guard', 'opport', 'schemer'];
const STYLE = ['長直髮', '高馬尾', '雙馬尾', '短髮', '辮子', '盤髮', '波浪長髮'];
const EYES = [['#7a4a30', '褐'], ['#3fd08a', '翠綠'], ['#7fd6ff', '冰藍'], ['#ff5a3a', '赤紅'], ['#a070ff', '紫'], ['#e8b040', '金'], ['#4a70c0', '藍']];

const used = new Set(Object.values(FIXED).map((h) => h.name));
// 西式名：開頭＋（中間）＋女性名常見結尾，讀起來比較像名字；東方、草原名照音節隨機組
const END = ['娜', '雅', '絲', '菈', '妮', '緹', '琳', '蕾', '薇', '莉', '亞', '黛'];
const heads = new Set();
function genName(syl) {
  for (let t = 0; t < 400; t++) {
    const n = ri(2, 3);
    let s = '';
    for (let i = 0; i < n - 1; i++) s += pick(syl);
    s += syl === W ? pick(END) : pick(syl);
    if (!used.has(s) && !heads.has(s.slice(0, 2)) && !/(.)\1/.test(s)) { used.add(s); heads.add(s.slice(0, 2)); return s; }
  }
  throw new Error('取名失敗');
}
const jitter = (hex, a = 18) => '#' + [1, 3, 5].map((i) => clamp(parseInt(hex.slice(i, i + 2), 16) + ri(-a, a), 0, 255).toString(16).padStart(2, '0')).join('');
function persOf(st, cls) {
  const [lea, str, int, , cha] = st;
  if (str >= 88 && int < 60) return 'brave';
  if (int >= 88 && cls !== 'priest') return 'schemer';
  if (cls === 'priest' && cha >= 75) return 'guard';
  if (lea >= 86) return 'steady';
  return pick(cls === 'blade' ? ['opport', 'brave', 'opport'] : cls === 'archer' ? ['steady', 'opport'] : cls === 'lancer' ? ['brave', 'steady', 'guard'] : PERS);
}
function stats(cls, ruler) {
  const C = CLS[cls];
  const s = [ri(...C.lea), ri(...C.str), ri(...C.int), ri(20, 90), ri(30, 92)];
  if (ruler) { s[0] = Math.max(s[0], ri(82, 96)); s[4] = Math.max(s[4], ri(85, 99)); s[3] = Math.max(s[3], ri(60, 90)); }
  return s;
}

const heroes = [];
const factions = F.map((f) => ({ id: f.id, name: f.name, color: f.color, theme: f.theme, bg: f.bg, ruler: null }));
let n = 0;
function makeHero(fi, opts = {}) {
  const f = fi == null ? pick(F) : F[fi];
  const fx = opts.fixed;
  const cls = fx ? fx.cls : opts.cls || pick(['lancer', 'lancer', 'blade', 'blade', 'archer', 'archer', 'mage', 'priest']);
  const st = fx ? fx.stats : stats(cls, opts.ruler);
  const hair = pick(f.hairs), eye = pick(EYES), mail = jitter(pick(f.mail));
  const id = opts.id || `h${String(++n).padStart(3, '0')}`;
  const h = {
    id, name: fx ? fx.name : genName(f.syl),
    title: fx ? fx.title : `${pick(f.ep)}${pick(CLS[cls].titles)}`,
    faction: fi == null ? null : f.id, origin: f.id, cls, tpl: CLS[cls].tpl,
    pers: fx ? fx.pers : persOf(st, cls),
    stats: { lea: st[0], str: st[1], int: st[2], pol: st[3], cha: st[4] },
    look: { hair: jitter(hair[0], 10), hair2: hair[1], hairName: hair[2], style: pick(STYLE), eye: eye[0], eyeName: eye[1], mail, accent: jitter(f.color, 14), cape: jitter(f.mail[0], 30) },
    art: fx ? fx.art : opts.art || null,
  };
  h.prompt = `${h.name}（${h.title}）：${f.theme}；${h.look.hairName}${h.look.style}、${h.look.eyeName}色眼睛；手持${CLS[cls].weapon}；背景${f.bg}`;
  heroes.push(h);
  return h;
}
F.forEach((f, fi) => {
  const r = f.ruler ? makeHero(fi, { id: f.ruler, fixed: FIXED[f.ruler] }) : makeHero(fi, { ruler: true, art: f.art, cls: { samurai: 'blade', dancer: 'priest', gunner: 'archer', assassin: 'blade', cavalry: 'lancer' }[f.art] });
  factions[fi].ruler = r.id;
  for (let i = 0; i < 12; i++) makeHero(fi);
});
for (let i = 0; i < 20; i++) makeHero(null);   // 在野武將

// 個性標籤（docs/design/core-gameplay.md 第 2.3 節）：主性格 pers 不變，另加 1 個專長＋0～1 個品格。
// 用另一組亂數種子，加標籤不會改動上面已產生的名字、外貌與立繪對應。
const TRAITS = {
  finance: { name: '理財', kind: 'job', seat: 'chancellor', col: '#ffd36a', desc: '任首席宰相效果 +15%；封地稅收 +10%' },
  drill: { name: '練兵', kind: 'job', seat: 'marshal', col: '#ff9a62', desc: '任軍務大元帥效果 +15%；封地募兵上限 +10%' },
  vanguard: { name: '先鋒', kind: 'job', seat: 'champion', col: '#ff6b6b', desc: '任征討騎士長效果 +15%' },
  intel: { name: '諜報', kind: 'job', seat: 'spymaster', col: '#a0a8ff', desc: '任密探總管效果 +15%' },
  orator: { name: '辯才', kind: 'job', seat: 'envoy', col: '#ff9ad0', desc: '任宮廷大禮官效果 +15%' },
  engineer: { name: '築城', kind: 'job', seat: 'steward', col: '#c8b48a', desc: '任築城總監效果 +15%；封地城防成長 +1/月' },
  loyal: { name: '忠義', kind: 'char', conflict: 'ambitious', col: '#7fe0a8', desc: '所有忠誠下降減半；叛變機率減半' },
  ambitious: { name: '野心', kind: 'char', conflict: 'loyal', col: '#ff7a5a', desc: '受封時忠誠額外 +5；身為封臣每月忠誠 -1' },
  magnanimous: { name: '豁達', kind: 'char', conflict: 'jealous', col: '#9fe0ff', desc: '不會因封賞不均而嫉妒' },
  jealous: { name: '善妒', kind: 'char', conflict: 'magnanimous', col: '#d0a0ff', desc: '封賞不均時的嫉妒扣忠加倍' },
  honest: { name: '清廉', kind: 'char', conflict: 'greedy', col: '#e8f0ff', desc: '封地稅金上繳比例 +5 個百分點' },
  greedy: { name: '貪財', kind: 'char', conflict: 'honest', col: '#e8b040', desc: '封地稅金上繳比例 -10 個百分點' },
  proud: { name: '驕傲', kind: 'char', col: '#ffb0b0', desc: '入閣忠誠額外 +5；被罷免或收回封地時扣忠 ×1.5' },
};
// 品格依主性格加權：投機偏貪財善妒、護衛偏忠義、遠謀偏野心驕傲
const CHAR_W = {
  brave: { loyal: 2, ambitious: 1, magnanimous: 2, jealous: 1, honest: 1, greedy: 1, proud: 2 },
  steady: { loyal: 2, ambitious: 0.5, magnanimous: 2, jealous: 0.5, honest: 3, greedy: 0.5, proud: 1 },
  guard: { loyal: 4, ambitious: 0.3, magnanimous: 2, jealous: 0.5, honest: 2, greedy: 0.3, proud: 0.5 },
  opport: { loyal: 0.3, ambitious: 2, magnanimous: 0.5, jealous: 3, honest: 0.5, greedy: 3, proud: 1 },
  schemer: { loyal: 0.5, ambitious: 3, magnanimous: 1, jealous: 1, honest: 1, greedy: 1, proud: 2 },
};
const JOB_VAL = { finance: (s) => s.pol, drill: (s) => s.lea, vanguard: (s) => s.str, intel: (s) => s.int, orator: (s) => s.cha, engineer: (s) => (s.pol + s.int) / 2 };
seed = 20261220;
// 每項跟全名冊比（標準分數），看誰在哪一項相對突出；武力普遍偏高，直接比數值會讓先鋒過多
const JOB_STAT = Object.fromEntries(Object.entries(JOB_VAL).map(([k, f]) => {
  const v = heroes.map((h) => f(h.stats)), m = v.reduce((a, b) => a + b, 0) / v.length;
  return [k, { m, sd: Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1 }];
}));
for (const h of heroes) {
  // 專長：相對最突出的席位為主，加一點亂數讓同類型的人不全拿同一個
  const job = Object.entries(JOB_VAL).map(([k, f]) => [k, (f(h.stats) - JOB_STAT[k].m) / JOB_STAT[k].sd + rnd() * 0.8]).sort((a, b) => b[1] - a[1])[0][0];
  h.traits = [job];
  if (rnd() < 0.7) {
    const w = Object.entries(CHAR_W[h.pers]), tot = w.reduce((a, [, v]) => a + v, 0);
    let r = rnd() * tot;
    for (const [k, v] of w) { r -= v; if (r <= 0) { h.traits.push(k); break; } }
    if (h.traits.length === 1) h.traits.push(w[w.length - 1][0]);
  }
}
const out = { version: 1, generated: 'scripts/gen-roster.mjs', statNames: { lea: '統率', str: '武力', int: '智力', pol: '政治', cha: '魅力' }, traitDefs: TRAITS, classes: Object.fromEntries(Object.entries(CLS).map(([k, c]) => [k, { name: c.name, tpl: c.tpl }])), factions, heroes };
const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'public/prototypes/opus-legion/data/roster.json');
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, JSON.stringify(out, null, 1));
console.log(`heroes ${heroes.length}，有原版立繪 ${heroes.filter((h) => h.art).length}，在野 ${heroes.filter((h) => !h.faction).length}`);
