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
  healer: { label: '祭司', role: '後排治療・全隊續航', color: '#fbbf24' },
  assassin: { label: '刺客', role: '高爆突襲・瞬殺後排', color: '#c084fc' },
  frost: { label: '冰將', role: '重裝控場・冰霜領域', color: '#67e8f9' },
  samurai: { label: '劍姬', role: '居合破甲・格擋反擊', color: '#f43f5e' },
  dancer: { label: '舞姬', role: '飛輪連擊・團隊激勵', color: '#f59e0b' },
  gunner: { label: '炮姬', role: '超遠重砲・穿甲轟炸', color: '#38bdf8' },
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
  priest: {
    rarity: 4,
    element: '聖光',
    age: '23 歲',
    height: '167 cm',
    birthday: '6 月 18 日',
    likes: '蜂蜜花茶、聖歌合唱、照顧傷兵',
    bio: '原為王都聖堂的見習大祭司，因看不慣教廷對邊境領民見死不救而帶著太陽聖杖出走。在戰場上總能精準照料每一名受傷的夥伴，是戰隊最溫柔的後盾。',
    traitName: '聖光慈愛',
    traitDesc: '普攻優先治療射程內生命低於 85% 的友軍；友軍全員健康時則發射聖光彈攻擊敵人。',
    quotes: [
      '「願聖光庇佑你，領主大人。受傷了就請回到我身邊吧。」',
      '「只要這根聖杖還在閃耀，我絕不會讓任何一位夥伴倒下。」',
      '「偶爾也請放下軍務，讓我替您泡一杯蜂蜜花茶吧♪」',
    ],
  },
  assassin: {
    rarity: 5,
    element: '暗影',
    age: '20 歲',
    height: '163 cm',
    birthday: '10 月 31 日',
    likes: '夜色、黑貓、鋒利的短刃',
    bio: '暗月公會排名第一的王牌殺手，原本接下刺殺領主的委託，卻在交手瞬間被系統氣場震懾而當場倒戈。擅長隱匿切入敵方後排，在敵軍弓手與法師反應前便將其瞬殺。',
    traitName: '暗月切影',
    traitDesc: '優先鎖定敵方後排遠程與首領單位，近戰普攻擁有 40% 高暴擊率與暗影連斬。',
    quotes: [
      '「敵方主將的頭顱，三秒內就能替領主大人取來。」',
      '「別回頭哦……我一直都在你的影子里守著呢。」',
      '「暗夜是我的主場，至於白天嘛，就歸領主大人管囉。」',
    ],
  },
  frost: {
    rarity: 5,
    element: '冰霜',
    age: '25 歲',
    height: '174 cm',
    birthday: '1 月 12 日',
    likes: '雪夜獨酌、極光、堂堂正正的對決',
    bio: '鎮守極北霜翼要塞的帝國冰霜女將軍，以冷冽劍術聞名大陸。在要塞攻防戰落敗後觸發系統「魅力收服」，立誓將極寒大劍獻給唯一擊敗她的領主大人。',
    traitName: '極寒威壓',
    traitDesc: '揮擊附帶霜寒劍氣，奧義可大範圍凍結敵軍 2.2 秒並大幅打擊敵軍士氣。',
    quotes: [
      '「……真是屈辱，居然敗在你的軍團手下。既然立下誓約，我的劍便為你而揮。」',
      '「極北的風雪不會融化，但如果是領主大人的命令……我可以稍微收斂寒氣。」',
      '「膽敢阻擋在前的敵人，就由我親手將他們封進永恆冰晶吧。」',
    ],
  },
  samurai: {
    rarity: 5,
    element: '緋櫻',
    age: '21 歲',
    height: '166 cm',
    birthday: '4 月 4 日',
    likes: '夜櫻、磨刀石、抹茶糰子',
    bio: '來自東方戰國異域的緋櫻劍姬，身披朱漆金菊鎧甲、精通拔刀居合術與兵刃彈反。為追尋配得上她手中名刀的主君而橫渡大海，誓言以一閃千本斬盡領主大人面前的一切阻礙。',
    traitName: '心眼彈反',
    traitDesc: '近戰受擊時 22% 機率觸發心眼格擋，減免 80% 傷害並迸發火星反擊周圍敵軍。',
    quotes: [
      '「刀鋒所指，櫻落無聲。領主大人，請在後方靜觀勝負吧。」',
      '「千軍萬馬之中，吾亦能一刀兩斷！」',
      '「只有在賞櫻與擦拭刀刃時，我才會稍微放下戒心……但你的話，隨時都可以靠近。」',
    ],
  },
  dancer: {
    rarity: 5,
    element: '紅蓮',
    age: '20 歲',
    height: '164 cm',
    birthday: '9 月 15 日',
    likes: '大漠落日、金鈴、香薰與葡萄酒',
    bio: '絲路敦煌綠洲王國的紅蓮戰舞姬，能將沉重的黃金雙月輪拋擲如飛燕。她的戰舞不僅能焚燒敵陣，更能鼓舞身旁將士忘卻疲憊、士氣高昂地逆轉戰局。',
    traitName: '蓮華鼓舞',
    traitDesc: '飛輪攻擊時同步為周圍友軍振奮微幅士氣；奧義可大幅回血並點燃全軍戰意。',
    quotes: [
      '「聽見金鈴與戰鼓的節奏了嗎？這一支紅蓮戰舞，專為領主大人而獻♪」',
      '「別被我的絲綢飄帶迷惑了喔——下一秒飛輪就會落在敵陣正中央。」',
      '「大漠的星光雖美，卻不及領主大人眼中的光芒耀眼呢。」',
    ],
  },
  gunner: {
    rarity: 5,
    element: '星鋼',
    age: '22 歲',
    height: '169 cm',
    birthday: '12 月 20 日',
    likes: '精密齒輪、紅茶、校正砲口仰角',
    bio: '來自蒸氣齒輪帝國的皇家重砲少校，親手改造出融合藍晶魔導核心的長管狙擊火砲。只要架起砲架，三百步外的重裝鐵盾與敵將堡壘都在她的彈道射程之內。',
    traitName: '穿甲砲火',
    traitDesc: '普攻發射高速魔導重砲彈，無視目標 60% 防禦並附帶濃煙破甲衝擊。',
    quotes: [
      '「風速、仰角、魔晶壓力全部校準完畢！皇家重砲隊，隨時可以轟平敵營。」',
      '「再堅固的鐵盾，在三百磅重的魔導穿甲彈面前也跟紙糊的一樣。」',
      '「作戰結束後，能請領主大人陪我喝一杯加了雙倍方糖的伯爵紅茶嗎？」',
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
