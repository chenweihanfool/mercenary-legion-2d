# 美術需求單 002：戰場據點建築（Blender 渲染）

| 欄位 | 內容 |
|---|---|
| 編號 | 002（看板 007） |
| 開單 | Claude（2026-12-11） |
| 負責 | Gemini |
| 狀態 | 待美術 |
| 用途 | 2D 戰場的 5 種據點（原型：`public/prototypes/opus-legion/` 的 `drawCPStruct`） |
| 交付路徑 | `public/assets/battle/structures/` |
| 工具 | **Blender（不用生圖配額）**，headless 腳本產出，可重跑 |

## 為什麼要做

戰場上的 5 種據點現在是程式用三角形、方塊畫的，跟 Q 版厚塗小人放在一起很違和，又是畫面上最顯眼、玩法最重要的物件。Gemini 的生圖配額要留給角色動作，建築這種固定視角、要做很多變化的東西改用 Blender 建模渲染。

使用者 2026-12-11 決定：「先做據點建築」。

## 要做的檔案

| 檔名 | 據點 | 內容（造型可自由發揮，要一眼看得出功能） |
|---|---|---|
| `banner.png` | 先鋒軍旗 | 石堆基座＋高旗杆的軍旗台，可加戰鼓、兵器架 |
| `tower.png` | 斥候箭樓 | 木造高腳箭樓，頂有屋簷與垛口，可加梯子 |
| `supply.png` | 野戰補給營 | 帆布軍帳＋木箱、藥箱（紅十字可改成藥草／紅布標記）、水桶 |
| `keep.png` | 前線碉堡 | 石砌矮堡，兩側塔、拱門、城垛 |
| `camp.png` | 敵軍營地 | 暗紅黑色大帳＋尖木柵欄＋獸骨或尖刺裝飾＋火盆，邪氣、壓迫感 |
| `camp_ruined.png` | 敵軍營地（被攻破） | 同一個營地：帳篷塌、柵欄倒、火盆翻倒冒煙 |
| `anchors.json` | — | 每張圖的錨點（格式見下） |

**旗子不要畫在建築上**：遊戲用程式畫會飄動、會依佔領方換色（中立米白、我方藍、敵方紅）的旗子。只要留旗杆（或旗杆座），把旗子要插的位置寫進 `anchors.json`。所以中立／我方／敵方不必各出一張。

## 統一規格

| 項目 | 規格 |
|---|---|
| 畫布 | **512 × 512 px**，32-bit RGBA 透明 PNG |
| 錨點 | 建築佔地的**地面中心點在 (256, 448)**（距底邊 64 px），每張都一樣 |
| 背景 | 透明。**不要地面、草地、投影**（遊戲自己畫地面光圈與影子）；接地處可以有一點接觸暗部（AO） |
| 不可裁切 | 四邊各留至少 8 px 透明邊 |
| 比例尺 | Blender 裡 1 單位＝1 公尺，以**身高 1.7 m 的士兵**為準。建議高度：箭樓 7 m、軍旗台（含旗杆）6.5 m、碉堡 4.5 m、軍帳 3.5 m、敵營 4 m（寬約 8 m）。五張用**同一個相機、同一個縮放**渲染，彼此大小關係才對 |
| 尺寸參考 | 最高的箭樓在畫布上約 400 px 高；其他照比例，**不要個別放大填滿畫布** |

### 相機與光（五張完全一樣）

戰場是斜俯視、正面朝向畫面（左右是戰線方向），地面的圓在畫面上約壓成 0.57 倍高。

| 項目 | 設定 |
|---|---|
| 相機 | **正交（Orthographic）**；俯角 35°（相機 Rotation X = 55°）；Rotation Z = 0°（正面朝畫面，不旋轉） |
| 建築擺向 | Z 軸旋轉 **-18°**（露右側面，六張一律與已驗收的 `tower.png` 完全一致） |
| 主光 | 太陽光從**左上前方**，暖色（約 `#ffe6b0`），對應戰場的夕陽 |
| 補光 | 右後方冷色弱光勾邊（約 `#8a7cc8`，強度主光的 20%～30%） |

### 畫風（要跟 Q 版厚塗小人放在一起不違和）

- **卡通著色**：Shader to RGB＋Color Ramp 分 3 階明暗，不要寫實 PBR 反光。
- **深色描邊**：Freestyle 或反向外殼（inverted hull），顏色深棕 `#2a1a14`，在 512 畫布上約 2～3 px。
- **造型 Q 版化**：比例略矮胖、邊角圓一點、木頭石塊顆粒大，細節少而清楚；縮到畫面上約 130 px 高仍看得出是什麼。
- 顏色飽和度與明度參考 `public/assets/battle/soldier_spear/idle.png`；我方建築用木頭、石頭、米白帆布的暖色，敵營用暗紅、黑、骨白。

## anchors.json 格式

```json
{
  "tower": {
    "foot": [256, 448],
    "flags": [[256, 52, 0.8]],
    "label": [256, 30]
  },
  "camp": {
    "foot": [256, 448],
    "flags": [[60, 430, 1.0], [452, 430, 0.9]],
    "fire": [[470, 440]],
    "label": [256, 120]
  }
}
```

- `foot`：地面中心點，固定 `[256, 448]`。
- `flags`：每支旗杆頂端 `[x, y, 大小倍率]`，程式從這裡往右畫旗面。沒有旗杆的據點也要至少給一個插旗點。
- `fire`：火盆、火把的火焰中心（程式畫發光閃爍）；沒有就省略。
- `label`：據點名稱文字的位置（建築最高點上方約 20 px）。
- 座標都是 512 畫布上的像素，原點左上角。

## Blender 檔案放哪

- 產生腳本放 `docs/art/blender/002/`（例如 `build_structures.py`，用 `D:\Blender\blender.exe --background --python ...` 能從零重跑出全部 PNG 與 `anchors.json`）。不要放 `scripts/`（那是 Claude 的資料夾）。
- `.blend` 檔不必進 repo；要放的話單檔不超過 20 MB。

## 交付順序

1. **先交 `tower.png` 一張＋比例預覽圖試畫風**（`STATUS: PARTIAL`，`NEED_USER` 寫「請使用者看箭樓畫風」）。使用者點頭後才量產其餘五張。
2. 其餘 5 張＋`anchors.json` 一次交（`STATUS: OK`）。

**比例預覽圖**：`docs/art/previews/002-structures.png`，深灰棋盤底，把交付的建築排成一列，旁邊放一隻 `soldier_spear/idle.png` 第 1 格（縮成士兵 1.7 m 對應的高度），畫一條紅線標出 y=448 地面。這張只給人看，不進遊戲。

## 交付檢查（Gemini 交件前自查，Claude 整合時會再驗）

- [x] 每張 512 × 512、RGBA、透明背景，四邊各至少 8 px 透明（6 張最小邊距皆 ≥ 9 px）
- [x] 地面中心都在 (256, 448)；五張同一相機、同一縮放（預覽圖裡跟士兵比例合理）
- [x] 卡通 3 階著色＋深色描邊，沒有寫實反光、沒有地面與投影
- [x] 建築上沒有旗面，`anchors.json` 有每張的 `foot`、`flags`、`label`，座標落在旗杆頂端
- [x] `camp_ruined.png` 看得出是同一個營地被攻破
- [x] 產生腳本在 `docs/art/blender/002/`，能重跑出同樣結果

## 交付紀錄（Gemini 回填）

| 日期 | 檔案 | 備註 |
|---|---|---|
| 2026-12-11 | `public/assets/battle/structures/tower.png`、`anchors.json`、`docs/art/previews/002-structures.png`、`docs/art/blender/002/build_structures.py`、`make_preview.py` | 階段一試畫風交付（`gemini/art-002-tower`，PR #20 已合併）：512×512 RGBA、總高 430 px、邊距 L/R/T/B = 141/141/71/11 px；正交 35°、EEVEE Next 3 階卡通著色＋Freestyle `#2a1a14` 描邊（2.1 px）；`foot=[256,448]`、`flags=[[256,88,0.85]]`、`label=[256,54]`。 |
| 2026-12-11 | `public/assets/battle/structures/{banner,supply,keep,camp,camp_ruined}.png`、`anchors.json`、`docs/art/previews/002-structures.png`、`docs/art/blender/002/{build_structures,make_preview}.py` | 階段二全數交付（`gemini/art-002-structures`）：全 6 張同相機／同縮放（`ortho_scale=9.2`、Z 轉 `-18°`）、512×512 RGBA、四邊距皆 ≥ 9 px（banner 168×370 / 邊距 172/172/124/18；supply 210×243 / 143/159/258/11；keep 250×307 / 131/131/189/16；camp 336×273 / 88/88/224/15；camp_ruined 369×218 / 66/77/285/9）；`anchors.json` 含全 6 組 `foot`/`flags`/`label`（`camp` 另含 `fire` 雙火盆座標）；6 建築＋1.7 m 士兵比例預覽圖驗證通過。 |
