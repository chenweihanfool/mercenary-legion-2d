# 美術需求單 001：戰場小人分格動畫（走路／攻擊／受擊）

| 欄位 | 內容 |
|---|---|
| 編號 | 001 |
| 開單 | Claude（2026-12-06） |
| 負責 | Gemini |
| 狀態 | 待美術 |
| 用途 | 2D 戰場的小兵與英雄動作（原型：`public/prototypes/opus-legion/`） |
| 交付路徑 | `public/assets/battle/<單位代號>/<動作>.png` |

## 為什麼要做

現有 `public/assets/sheets/sheet_chibi_*.png` 的 8 格幾乎是同一張圖（只有呼吸級差異），不是走路或攻擊動作。原型目前用程式把一張圖切成上下身硬做擺腿、前撲、後仰，使用者實玩回饋「行軍、攻擊、被攻擊都怪怪的，打擊感差」。要解決只能有真正的分格動作。

## 統一規格（所有單位一律照這個，程式才能共用一套讀取）

| 項目 | 規格 |
|---|---|
| 格子大小 | **256 × 256 px**，每個動作一張橫條圖，格子由左到右緊密排列，不留間隔 |
| 背景 | 透明 PNG（32-bit RGBA），**不要畫地面、陰影、特效光圈**（遊戲自己畫影子與特效） |
| 朝向 | 一律**面向右**（遊戲會自己水平翻轉） |
| 腳底基準線 | 雙腳著地時腳底在 **y = 240**（距底邊 16 px），每一格都一樣；跳起、前撲的格子身體可以離開基準線，但**不要整隻往上下移位來做起伏**（起伏遊戲自己做） |
| 水平置中 | 站立時身體重心在 **x = 128**；攻擊前撲可以往右偏，但同一單位各動作的待機站位必須重疊 |
| 角色高度 | 小兵約 **170 px**、英雄約 **200 px**、魔將約 **236 px**（同一單位每一格大小一致，不可忽大忽小）。遊戲會依 idle 圖量到的身高自動縮放，差 10～20 px 不影響，**同一單位各動作一致**才是重點 |
| 視角／光源 | 與現有 chibi 圖相同：3/4 側面、略俯視；光從左上；深色描邊 |
| 畫風 | 延續 `public/assets/sprites/chibi_*.png` 的 Q 版厚塗，同一單位的服裝、配色、武器每格一致 |

## 動作清單（每單位）

| 動作 | 檔名 | 格數 | 循環 | 說明 |
|---|---|---|---|---|
| 待機 | `idle.png` | 4 | 是 | 呼吸、武器輕晃，幅度小 |
| 走路 | `walk.png` | 6 | 是 | 一個完整步伐循環：右腳著地→交錯→左腳著地→交錯→回到起點；手臂與腳反向擺 |
| 攻擊 | `attack.png` | 6 | 否 | 第 1–2 格蓄力（往後收）、**第 3–4 格出手（第 4 格＝命中瞬間，畫刀光／拖影）**、第 5–6 格收招回到待機姿勢 |
| 受擊 | `hit.png` | 3 | 否 | 第 1 格被打中往後仰（表情吃痛）、第 2 格最大後仰、第 3 格回正 |
| 倒地 | `death.png` | 5 | 否 | （P2，可晚交）向後倒下，最後一格躺平 |

遠程單位（弓手、法師、冥弓、咒術師）的攻擊改成：1–2 拉弓／舉杖蓄力、**第 3 格放箭／放法術（命中瞬間格）**、4–6 收回。

## 單位與優先順序

| 優先 | 單位代號（資料夾名） | 說明 | 參考現有圖 |
|---|---|---|---|
| P1 | `soldier_shield` | 我方盾衛 | `sprites/chibi_soldier_shield.png` |
| P1 | `soldier_spear` | 我方槍兵 | `sprites/chibi_soldier_spear.png` |
| P1 | `soldier_archer` | 我方弓手 | `sprites/chibi_soldier_archer.png` |
| P1 | `enemy_melee` | 敵方影卒 | `sprites/chibi_enemy_melee.png` |
| P1 | `enemy_ranged` | 敵方冥弓 | `sprites/chibi_enemy_ranged.png` |
| P2 | `hero_valkyrie` | 蕾娜（槍盾） | `heroes/hero_valkyrie.jpg`、`sprites/chibi_valkyrie.png` |
| P2 | `hero_mage` | 瑟琳娜（火法） | `sprites/chibi_mage.png` |
| P2 | `hero_archer` | 艾莉亞（弓） | `sprites/chibi_archer.png` |
| P2 | `hero_priest` | 賽拉菲娜（祭司） | `sprites/chibi_priest.png` |
| P2 | `hero_frost` | 艾絲蒂爾（冰劍） | `sprites/chibi_frost.png` |
| P3 | `enemy_brute` | 裂斧鬼：比影卒高大一圈、雙手巨斧、暗紅鎧甲（**新角色**，目前原型用影卒換色頂替） | — |
| P3 | `enemy_warlock` | 咒術師：兜帽長袍、紫色法球（**新角色**，目前用冥弓換色頂替） | — |
| P3 | `enemy_boss` | 深淵魔將 | `sprites/chibi_enemy_boss.png` |

一次交一個單位的全部動作也可以，**先交 P1 的任一單位讓 Claude 試整合**，確認規格沒問題再量產。

## 生成提示詞（每個動作一次生成整條；換單位只換「角色描述」）

共用前綴：

```
2D game sprite sheet, chibi fantasy soldier, thick-paint anime style matching the reference image,
3/4 side view facing right, light from top-left, dark outline, transparent background, no ground, no shadow,
{N} frames in a single horizontal row, each frame 256x256, identical character size and position baseline,
feet on the same baseline in every frame, consistent costume and colors.
```

各動作接在前綴後：

- idle：`idle breathing loop, 4 frames, subtle chest rise and weapon sway.`
- walk：`walk cycle, 6 frames, contact-passing-contact for both legs, arms swing opposite to legs.`
- attack（近戰）：`melee attack, 6 frames: 2 frames wind-up pulling weapon back, frame 3 lunge, frame 4 impact with motion smear arc, 2 frames recovery back to idle pose.`
- attack（遠程）：`ranged attack, 6 frames: 2 frames draw, frame 3 release with flash, 3 frames recover.`
- hit：`hurt reaction, 3 frames: recoil backward with pained face, max recoil, recover.`
- death：`death, 5 frames: stagger, fall backward, lie on the ground.`

角色描述範例（附上參考圖一起丟）：
- soldier_spear：`human spearman in blue tabard and steel helmet with yellow plume, long spear`
- enemy_melee：`dark horned goblin warrior in black-red spiked armor, axe and round shield`

## 交付檢查（Gemini 交件前自查，Claude 整合時會再驗）

- [x] 尺寸正好是 `格數 × 256` 寬、256 高（`soldier_spear`: 1024 / 1536 / 1536 / 768 × 256）
- [x] 背景透明，沒有白邊、地面、影子
- [x] 每格腳底都在 y≈240，待機站位重疊，不會一格一格跳動（已做深灰棋盤＋基線疊圖驗證）
- [x] 同單位各動作角色大小一致（統一以直立高度 182 px 比例縮放）
- [x] 攻擊第 4 格（遠程第 3 格）是命中瞬間（第 4 格為前刺揮斬＋金色刀光弧線）
- [x] 放在 `public/assets/battle/<單位代號>/`，檔名照上表

## 交付紀錄（Gemini 回填）

| 日期 | 單位 | 動作 | 檔案 | 備註 |
|---|---|---|---|---|
| 2026-12-06 | `soldier_spear` | `idle`（4 格，修正版） | `public/assets/battle/soldier_spear/idle.png` | 1024×256 RGBA；重做第 1 格為直立呼吸，四格高 182/180/184/182 px（差 4 px ≤ 6 px）、y=240、x=128 |
| 2026-12-06 | `soldier_spear` | `walk`（6 格） | `public/assets/battle/soldier_spear/walk.png` | 1536×256 RGBA；完整雙腿交錯步伐循環，與待機同比例 |
| 2026-12-06 | `soldier_spear` | `attack`（6 格） | `public/assets/battle/soldier_spear/attack.png` | 1536×256 RGBA；1–2 蓄力、3 前衝、4 命中揮刺含金色刀光弧、5–6 收招回正 |
| 2026-12-06 | `soldier_spear` | `hit`（3 格） | `public/assets/battle/soldier_spear/hit.png` | 768×256 RGBA；1 初受擊、2 最大後仰（腳微離地 y=236）、3 回正（y=240） |
| 2026-12-07 | `soldier_shield` | `idle`（4 格） | `public/assets/battle/soldier_shield/idle.png` | 1024×256 RGBA；直立呼吸 179/183/183/179 px（差 4 px ≤ 6 px），y=240、x=128，左盾右劍 |
| 2026-12-07 | `soldier_shield` | `walk`（6 格） | `public/assets/battle/soldier_shield/walk.png` | 1536×256 RGBA；完整雙腿交錯行軍循環，高 180–182 px、y=240、x=128 |
| 2026-12-07 | `soldier_shield` | `attack`（6 格） | `public/assets/battle/soldier_shield/attack.png` | 1536×256 RGBA；1 預備、2 高舉、3 前衝、4 命中斬擊含銀藍刀光弧、5 收刀、6 回正（左盾右劍全程不換手） |
| 2026-12-07 | `soldier_shield` | `hit`（3 格） | `public/assets/battle/soldier_shield/hit.png` | 768×256 RGBA；1 初受擊、2 最大後仰、3 回正（y=240、無裁切） |
| 2026-12-09 | `soldier_archer` | `idle`（4 格） | `public/assets/battle/soldier_archer/idle.png` | 1024×256 RGBA；直立呼吸 181/181/187/181 px（差 6 px ≤ 6 px），y=240、雙腳中心 x=128，左弓右箭 |
| 2026-12-09 | `soldier_archer` | `walk`（6 格） | `public/assets/battle/soldier_archer/walk.png` | 1536×256 RGBA；完整行軍循環（第 1 與第 6 格姿勢區分），高 180–184 px、y=240、雙腳中心 x=128 |
| 2026-12-09 | `soldier_archer` | `attack`（6 格） | `public/assets/battle/soldier_archer/attack.png` | 1536×256 RGBA；遠程時序：1–2 舉弓拉弦、3 放箭命中瞬間含翠綠風壓光效、4 弦震後坐、5–6 收弓回待機（左弓右拉不換手） |
| 2026-12-09 | `soldier_archer` | `hit`（3 格） | `public/assets/battle/soldier_archer/hit.png` | 768×256 RGBA；1 吃痛退縮、2 最大後仰、3 回正（y=240、無裁切） |
| 2026-12-09 | `enemy_melee` | `idle`（4 格） | `public/assets/battle/enemy_melee/idle.png` | 1024×256 RGBA；直立呼吸 179/183/184/178 px（差 6 px ≤ 6 px），y=240、雙腳中心 x=128，左盾右斧 |
| 2026-12-09 | `enemy_melee` | `walk`（6 格） | `public/assets/battle/enemy_melee/walk.png` | 1536×256 RGBA；完整行軍步伐（第 1 與第 6 格跨步區分），高 180–184 px、y=240、雙腳中心 x=128 |
| 2026-12-09 | `enemy_melee` | `attack`（6 格） | `public/assets/battle/enemy_melee/attack.png` | 1536×256 RGBA；1 後拉、2 高舉過頂、3 前衝下揮、4 命中重劈含赤紅烈焰刀光弧、5 收勢、6 回待機（左盾右斧全程不換手） |
| 2026-12-09 | `enemy_melee` | `hit`（3 格） | `public/assets/battle/enemy_melee/hit.png` | 768×256 RGBA；1 閉眼吃痛、2 最大後仰抬腳、3 回正睜眼（y=240、無裁切） |
| 2026-12-10 | `enemy_ranged` | `idle`（4 格） | `public/assets/battle/enemy_ranged/idle.png` | 1024×256 RGBA；直立呼吸 179/182/184/179 px（差 5 px ≤ 6 px），y=240、雙腳中心 x=128.0–128.5，雙手平舉重弩面向右 |
| 2026-12-10 | `enemy_ranged` | `walk`（6 格） | `public/assets/battle/enemy_ranged/walk.png` | 1536×256 RGBA；完整行軍步伐循環（第 1 與第 6 格姿勢區分），高 177–183 px、y=240、x=128.0–128.5 |
| 2026-12-10 | `enemy_ranged` | `attack`（6 格） | `public/assets/battle/enemy_ranged/attack.png` | 1536×256 RGBA；1 舉弩瞄準、2 蓄能、3 放箭命中含洋紅閃光爆點、4 後座力、5 垂弩裝填、6 回待機，高 179–181 px、y=240、無裁切 |
| 2026-12-10 | `enemy_ranged` | `hit`（3 格） | `public/assets/battle/enemy_ranged/hit.png` | 768×256 RGBA；1 閉眼受擊後仰、2 最大後仰抬前腳、3 回正睜眼（高 181–186 px、y=240、無裁切） |
| 2026-12-11 | `hero_frost` | `idle`（4 格） | `public/assets/battle/hero_frost/idle.png` | 1024×256 RGBA；直立呼吸 184/186/186/184 px（差 2 px ≤ 6 px），y=240、中心 x=128.0，右手冰晶巨劍、左手張開銀甲護手 |
| 2026-12-11 | `hero_frost` | `walk`（6 格） | `public/assets/battle/hero_frost/walk.png` | 1536×256 RGBA；左右腳交錯行軍步伐循環（第 1 與第 6 格姿勢區分），高 181–192 px、y=240、x=128.0 |
| 2026-12-11 | `hero_frost` | `attack`（6 格） | `public/assets/battle/hero_frost/attack.png` | 1536×256 RGBA；1 後拉、2 高舉過頂（top_y=4 無裁切）、3 前衝下劈、4 命中冰藍新月斬擊弧光、5 收勢、6 回待機（高 185 px），y=240、右手持劍不換手 |
| 2026-12-11 | `hero_frost` | `hit`（3 格） | `public/assets/battle/hero_frost/hit.png` | 768×256 RGBA；1 閉眼受擊後仰、2 最大後仰抬前腳、3 回正睜眼（高 180–188 px、y=240、無裁切） |
| 2026-12-11 | `hero_valkyrie` | `idle`（4 格） | `public/assets/battle/hero_valkyrie/idle.png` | 1024×256 RGBA；直立呼吸 199/200/201/199 px（差 2 px ≤ 6 px），y=240、雙腳中心 x=127.5–128.5，左盾右槍 |
| 2026-12-11 | `hero_valkyrie` | `walk`（6 格） | `public/assets/battle/hero_valkyrie/walk.png` | 1536×256 RGBA；完整行軍步伐循環，高 199–201 px、y=240、x=127.5–128.0，左盾右槍 |
| 2026-12-11 | `hero_valkyrie` | `attack`（6 格） | `public/assets/battle/hero_valkyrie/attack.png` | 1536×256 RGBA；1–2 蓄力、3 前衝、4 命中長槍突刺含金粉斬擊弧光、5–6 收招回正，高 190–200 px、y=240，左盾右槍不換手 |
| 2026-12-11 | `hero_valkyrie` | `hit`（3 格） | `public/assets/battle/hero_valkyrie/hit.png` | 768×256 RGBA；1 閉眼受擊舉盾後仰、2 最大後仰抬前腳、3 回正睜眼（高 192–200 px、y=240、無裁切） |
| 2026-12-12 | `hero_valkyrie` | `walk`（6 格，重做） | `public/assets/battle/hero_valkyrie/walk.png` | Claude 派 AGY Gemini Neon 重做（REVISE #7606434955）：1536×256 RGBA；外框高 198 px（idle 199–201），y=240、x=127.5–129；第 1、4 格前後腳相反跨步，第 3 格抬腳跨出，長槍斜持低放 |
| 2026-12-13 | `hero_valkyrie` | `walk`（6 格，第三輪） | `public/assets/battle/hero_valkyrie/walk.png` | 第二輪獨立驗收 FAIL（第 1 格正面 A 字站姿、視角跳動、第 2／6 格相同）後 Claude 再派 AGY Gemini Neon 重畫：1536×256 RGBA；6 格統一 3/4 側面、高 200 px、y=240、x=127–128；contact→passing→up 雙腿交錯，第 1、4 格前後腳相反；AGY・Opus 5.5 獨立驗收 PASS |
| 2026-12-13 | `hero_mage` | `idle`（4 格） | `public/assets/battle/hero_mage/idle.png` | Claude 派 AGY Gemini Neon：1024×256 RGBA；直立呼吸高 199/200/201/199 px，y=240、x=127.5，法杖輕晃 |
| 2026-12-13 | `hero_mage` | `walk`（6 格） | `public/assets/battle/hero_mage/walk.png` | 1536×256 RGBA；高 198–203 px、y=240、x=127–128.5。第 1、2、3、5、6 格由 Neon 產出；第 4 格（前後腳與第 1 格相反）因 Neon 生圖配額 429，改在 Colab L4 用 Qwen-Image-Edit-2509（Apache 2.0）以第 4 格原圖改腿、rembg isnet-anime 去背、縮放對齊（使用者 2026-12-13 選定） |
| 2026-12-13 | `hero_mage` | `attack`（6 格，遠程） | `public/assets/battle/hero_mage/attack.png` | 1536×256 RGBA；1–2 舉杖蓄力、第 3 格放出火球（命中瞬間，橘紅爆閃）、4 後坐、5–6 收回待機；y=240，法杖不換手 |
| 2026-12-13 | `hero_mage` | `hit`（3 格） | `public/assets/battle/hero_mage/hit.png` | 768×256 RGBA；1 閉眼吃痛後仰、2 最大後仰、3 回正，高 196–200 px、y=240 |
