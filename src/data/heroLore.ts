import { HeroClass } from '../types/game';

export interface HeroLore {
  rarity: 3 | 4 | 5;
  element: string;
  age: string;
  height: string;
  birthday: string;
  likes: string;
  bio: string;
  traitName: string;
  traitDesc: string;
  quotes: string[];
}

export const HERO_CLASS_INFO: Record<HeroClass, { label: string; role: string; color: string }> = {
  vanguard: { label: '先鋒', role: '前排坦克・守護隊友', color: '#fb7185' },
  mage: { label: '法師', role: '後排爆發・範圍轟炸', color: '#f97316' },
  ranger: { label: '遊俠', role: '遠程輸出・穩定點殺', color: '#34d399' },
  cavalry: { label: '騎將', role: '側翼突擊・衝鋒破陣', color: '#38bdf8' },
};

export const HERO_LORE: Record<string, HeroLore> = {
  valkyrie: {
    rarity: 4,
    element: '聖光',
    age: '22 歲',
    height: '172 cm',
    birthday: '3 月 14 日',
    likes: '擦亮盾牌、熱湯、清晨的號角聲',
    bio: '出身沒落騎士家族的女武神，揹著一面刻滿傷痕的緋紅巨盾流浪各地。被系統選中後成為領主的第一位誓約戰姬，發誓「只要盾還在，身後的人就一個都不會倒下」。',
    traitName: '不屈誓約',
    traitDesc: '生命低於 30% 時防禦提升 40%，並嘲諷周圍敵軍 2 秒（每場一次）。',
    quotes: [
      '「領主大人，前線防線交給我的槍盾就夠了！」',
      '「有我在，沒有任何一支箭能傷到後排姐妹！」',
      '「只要你一聲令下，聖光必將貫穿敵陣！」',
    ],
  },
  mage: {
    rarity: 5,
    element: '烈焰',
    age: '24 歲',
    height: '165 cm',
    birthday: '8 月 1 日',
    likes: '甜點、禁忌魔導書、看別人手忙腳亂',
    bio: '魔導學院百年一遇的天才，因為「不小心」燒掉半座學院而被逐出。性格慵懶又愛捉弄人，一旦詠唱開始，整片戰場都會被流星火海吞沒。',
    traitName: '魔力沸騰',
    traitDesc: '每次普攻累積 1 層灼熱（上限 5 層），奧義傷害每層額外 +8%。',
    quotes: [
      '「呵呵，想看敵人的陣地化作流星火海嗎？」',
      '「別離火焰太近哦……除了領主大人你♪」',
      '「魔力已經沸騰了，隨時準備轟炸全場！」',
    ],
  },
  archer: {
    rarity: 4,
    element: '疾風',
    age: '19 歲',
    height: '160 cm',
    birthday: '5 月 21 日',
    likes: '森林的風聲、烤野莓、安靜的高處',
    bio: '翡翠森林守望者的末裔，能聽風辨位、三百步外一箭貫喉。話不多但觀察入微，總是默默站在最高處守護整支戰隊。',
    traitName: '鷹眼',
    traitDesc: '對距離 200 以上的目標暴擊率 +25%，優先鎖定敵方後排與首領。',
    quotes: [
      '「風向完美，三百步外也能貫穿敵將咽喉。」',
      '「聽見弓弦齊鳴的聲音了嗎？那就是勝利的訊號。」',
      '「領主大人的視線，比敵人的箭還要讓人心跳加速呢。」',
    ],
  },
  knight: {
    rarity: 5,
    element: '銀翼',
    age: '21 歲',
    height: '170 cm',
    birthday: '11 月 9 日',
    likes: '愛馬「霜月」、騎士小說、競速',
    bio: '王國銀翼騎士團史上最年輕的女團長，因拒絕政治聯姻而率領親衛投奔領主。白馬長槍所指之處，敵陣無不崩潰。',
    traitName: '銀翼衝鋒',
    traitDesc: '開戰與奧義後 3 秒內移動速度 +50%，衝鋒命中時對目標造成短暫擊飛。',
    quotes: [
      '「銀翼騎士團整裝待發！讓我們從側翼撕碎敵陣！」',
      '「白馬所指之處，便是戰線崩潰之時！跟上我，領主大人！」',
      '「想和我的長槍比速度？他們連塵土都追不上！」',
    ],
  },
};

export function getHeroLore(heroId: string): HeroLore {
  return (
    HERO_LORE[heroId] ?? {
      rarity: 3,
      element: '未知',
      age: '???',
      height: '???',
      birthday: '???',
      likes: '???',
      bio: '關於她的過去，系統資料庫中尚無紀錄。',
      traitName: '潛能未知',
      traitDesc: '尚未覺醒。',
      quotes: ['「……」'],
    }
  );
}
