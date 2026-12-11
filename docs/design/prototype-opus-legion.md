# 原型說明：2D 戰場（Opus 版）

位置：`public/prototypes/opus-legion/index.html`（單檔，無建置步驟）。
本機試玩：在 repo 根目錄跑 `npx serve public` 或 `python -m http.server --directory public`，開 `/prototypes/opus-legion/`。合併進 `main` 後自動部署：**網站根目錄 https://chenweihanfool.github.io/mercenary-legion-2d/ 就是這個原型**（`/prototypes/opus-legion/` 也還能開），舊 3D 版移到 `/legacy-3d/`。做法見 `scripts/build-pages.mjs`（`npm run build:pages`，部署 workflow 用的就是它）：原型複製成根目錄 `index.html` 並加 `<base href="prototypes/opus-legion/">`，所以原型裡的路徑一律寫相對路徑。

## 素材來源

| 檔案 | 來源 |
|---|---|
| `art/*.jpg` | `public/assets/heroes/hero_*.jpg` 縮圖 |
| `units/valkyrie, mage, archer, enemy_boss.png` | `public/assets/sheets/sheet_chibi_*.png` ×0.75（8 格 192） |
| `units/soldier_*.png, enemy_melee/ranged.png` | 同上 ×0.5（8 格 128） |
| `units/priest.png, frost.png` | `public/assets/rigs/rig_chibi_*.png` ×0.75（身體／後腳／前腳 3 格） |

裂斧鬼、咒術師沒有原版圖，用影卒、冥弓換色頂替（需求單 001 的 P3）。

### 分格動畫（需求單 001）

- 讀 `public/assets/battle/<單位>/{idle,walk,attack,hit}.png`（原型用相對路徑 `../../assets/battle/`）。先讀 `idle.png`，讀到才讀其餘動作；尺寸不符規格會在 Console 警告並略過。
- 有圖的狀態照格播，沒圖的狀態退回程序動畫：攻擊 6 格（近戰第 4 格對齊傷害時點 `HIT_T_MELEE=0.15` 秒，遠程第 3 格對齊放箭 `HIT_T_PROJ=0.17` 秒）、受擊 3 格（0.22 秒）、走路 6 格（跟移動距離同步，約 36 px 一個步伐）、待機 4 格（6 fps）。陣亡先用受擊第 2 格旋轉倒下，等 `death.png`。
- 大小：載入時量 idle 圖的角色高度與腳底，縮放成跟舊圖同樣身高、腳底貼地；所以各單位實際畫的高度差幾 px 不影響，但同一單位各動作要一致。
- 資料夾對照在 `ANIM_DIRS`；裂斧鬼、咒術師先找 `enemy_brute`／`enemy_warlock`，沒有就借影卒、冥弓的分格圖套換色。
- Console 輸入 `G.anim=false` 可切回舊程序動畫比較。
- 部署版會有建置時產生的 `assets/battle/index.json`（有哪些單位、哪些動作），原型只讀清單上的圖，不會對沒交圖的單位一直 404；本機開發沒有清單就逐一試讀。
- 目前到位：`soldier_spear`（2026-12-06）。

### 據點建築圖（需求單 002）

- 讀 `public/assets/battle/structures/anchors.json` 與 `banner／tower／supply／keep／camp／camp_ruined.png`（512 畫布、地面中心 (256,448)），畫布 1 px ＝ `STRUCT_K`（.19）× `US(y)` 螢幕 px。讀不到或尺寸不符就退回程式畫的據點。
- 旗子照 `anchors.json` 的 `flags` 插、依佔領方換色（中立米白／我方藍／敵方紅）；敵營 `fire` 點畫火光閃爍；敵營被我方攻下（`owner!=='e'`）換 `camp_ruined` 並加冒煙；據點名稱照 `label` 擺。
- Console 輸入 `STRUCT.on=false` 可切回程式畫法比較。

## 玩法

- 選 3 位英雄，各帶一軍（盾／槍／弓），Q／W／E 選軍、點據點或地面下令，右鍵取消；1／2／3 放奧義。
- **據點 5 座**：前線 3 座（先鋒軍旗 攻+15%、斥候箭樓 自動射擊、野戰補給營 治療、前線碉堡 防+12%，四選三）、中線 1 座（第 1 波之後開場即敵佔有守軍）、最深處**敵軍營地**。
- **敵軍營地**：敵佔時每約 16 秒來一批增援（批數隨關卡增加），攻下即斷增援並多 30 軍資；營地未破且還有增援時不算過關。
- 敵軍分三路方陣搶前線據點，占了會改打下一個。
- 固守在 80 秒內守著目標；開戰 200 秒後所有行軍目標解除；150 秒後敵軍逐漸狂暴（避免僵局）。

## 表現

- 斜俯視投影：`FW=1600, FD=800`，`sAt(y)=.74+.26*y/FD`，模擬座標與畫面座標分開（`SX/SY/US`）。
- 小人：原版精靈＋程序動畫（下半身剪刀步、蓄力／出手／收招、受擊後仰、閃白）；英雄與魔將命中有 0.04～0.065 秒頓幀。右上「小人」按鈕可切回程式繪製版比較。
- 方陣：4 列縱深（列距 46、行距 25），由前到後 英雄／盾／槍／遠程英雄／弓；每軍一名旗手扛「壹貳參」軍旗。
- 奧義演出三種輪換（斜帶、三格分鏡、放射光）；右上可切 完整／精簡／關閉。

## 數值（目前版本）

- 兵種（每次招募 ×2）：盾衛 150hp/6.5atk、槍兵 95/10.5、弓手 58/7.5。敵：影卒 80/7.5、冥弓 53/7、咒術師 65/11、裂斧鬼 470/32、魔將 4600/66（第 1 關 ×0.8 血、×0.85 攻）。
- 敵軍成長：血 `1+.6*(關-1)+.08*(波-1)`、攻 `1+.3*(關-1)`。英雄晉階 ×1.12。奧義對一般兵傷害 ×0.6。
- 平衡模擬（瀏覽器內無畫面批次跑，每組 6 場）：自動放奧義多半打到第 2～5 關；不放奧義第 1～2 關落敗；無僵局。284 單位時每幀模擬＋渲染約 6 ms。

## 已知問題

- 程序動畫仍不夠自然 → 需求單 001 分格圖陸續替換中（目前只有槍兵）。
- 鏡頭縱深壓縮，方陣偏直條。
- 單檔原型，程式碼沒有模組化；移植到正式專案時照方向文件的 `src/sim` ＋ `src/render2d` 拆。
