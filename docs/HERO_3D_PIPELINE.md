# Mygame 3D 女英雄標準生產工序（Hero 3D Pipeline SOP）

本文件以首位實戰完成之女英雄「蕾娜（`hero_valkyrie`）」為基準模板，固化整套從 **2D 韓系立繪 → Meshy AI 生 3D → Blender 自動減面壓縮 → 鍛造金屬 PBR 武器掛載 → 共用職業動作包（`animPacks`）→ Three.js 戰場熱插拔** 的標準作業程序。

日後只要開新對話並指定「打造下一位 3D 女英雄：`<heroId>`」，Agent 即可直接依本文件按表操課，單隻模型體積可壓在 **350 KB 左右**、武器金屬質感一致且免重複製作任何動畫。

---

## 零、環境與目錄規範

- **Blender 主程式**：`D:\Blender\blender.exe`（Blender 4.5.17 LTS；於 Agent 工具執行需帶 `BypassSandbox: true`）
- **原始未優化來源檔（不進打包）**：`raw_assets/models/`（已列入 `.gitignore`）
- **遊戲正式載入目錄**：`public/assets/models/`
  - 英雄主模型：`public/assets/models/hero_<id>.glb`
  - 獨立武器掛件：`public/assets/models/weapons/<hero>_<weapon>.glb`
  - 5 套職業共用動作包：`public/assets/models/anims/pack_*.glb`
  - 登錄清單：`public/assets/models/manifest.json`
- **離線解碼器**：`public/draco/`（`draco_decoder.js`、`draco_decoder.wasm`、`draco_wasm_wrapper.js`）
- **專案自動化腳本**：
  - [scripts/optimize_hero_glb.py](../../scripts/optimize_hero_glb.py)：減面、貼圖縮放轉 WebP、PBR 基線修補、Draco 壓縮單檔輸出
  - [scripts/build_weapons.py](../../scripts/build_weapons.py)：生成鍛造金屬 PBR 武器與盾牌
  - [scripts/build_anim_packs.py](../../scripts/build_anim_packs.py)：產生 5 套職業共用動作包（`Idle / Run / Attack / Skill / Death`）
  - [scripts/verify_valkyrie_render.py](../../scripts/verify_valkyrie_render.py)：Blender Cycles 雙視角實機驗證腳本（1:1 模擬 Three.js 內在 XYZ 歐拉角）

---

## 一、全工序 6 步驟（單一英雄標準流程）

### Step 1：從韓系立繪生成「空手對稱 T-Pose 基準圖」
1. 讀取目標英雄立繪：`public/assets/heroes/<portrait>.jpg`。
2. 以圖像生成工具生成**全身正面基準圖**（存至對話 `scratch/` 或暫存參考圖），務必遵守 4 項鐵律：
   - **空手無大型武器**：不要拿長槍、大劍、法杖或盾牌（武器統一在 Step 4 用 Blender 硬表面製作並掛載，避免 AI 武器扭曲黏手）。
   - **標準水平 T-Pose**：雙臂平舉水平伸直、掌心朝下、雙腳自然微開對稱站立。
   - **收斂過度不對稱飄帶**：避免單側超長披風／馬尾干擾自動綁骨偵測。
   - **純白／單色乾淨背景**、全身完整從頭冠到高跟鞋底皆無裁切。

### Step 2：Meshy AI 生 3D 與自動綁骨（只下載 1 份基礎 `.glb`）
> **額度原則**：因為專案已有 5 套共用 `animPacks`，**每位新英雄只需要下載 1 份綁好 24 根標準人形骨的 `.glb` 即可**（不需要像早期蕾娜那樣重複下載 walk/run 兩份模型）。

1. 呼叫 Meshy `image_to_3d`（向使用者確認 credit 消耗後執行）：
   - `ai_model: "meshy-6"`（或當時最新標準模型）、`topology: "triangle"` / `"quad"`、`target_polycount: 15000`、`pose_mode: "t-pose"`、`enable_pbr: true`。
2. 呼叫 Meshy `rig_model`（自動人形綁骨，產出標準 24 骨：`Hips`, `Spine02`, `Spine01`, `Spine`, `neck`, `Head`, `LeftShoulder..LeftHand`, `RightShoulder..RightHand`, `LeftUpLeg..RightToeBase`）。
3. 下載 `rigged_character_glb_url` 存為 `raw_assets/models/hero_<id>_raw.glb`。

### Step 3：Blender 減面壓圖與 PBR 修正（10 MB → ~340 KB）
執行統一優化腳本：

```powershell
D:\Blender\blender.exe --background --python scripts\optimize_hero_glb.py -- `
  --input raw_assets\models\hero_<id>_raw.glb `
  --output public\assets\models\hero_<id>.glb `
  --target-tris 5500 `
  --tex-size 1024 `
  --webp-quality 82 `
  --roughness 0.55 `
  --metallic 0.08
```

**驗收標準**：
- 輸出檔 `public/assets/models/hero_<id>.glb` 體積建議 **< 600 KB**（蕾娜實測 `338.1 KB`）。
- Python 解析 glTF Header 確認：`extensionsUsed` 含 `KHR_draco_mesh_compression` 與 `EXT_texture_webp`、`skins[0].joints` 為 `24` 根、所有頂點皆保留權重。

### Step 4：用 Blender 打造 CG 對應鍛造金屬武器掛件（消除塑膠感 4 鐵律）
參考立繪 `public/assets/heroes/<portrait>.jpg` 造型，在 [scripts/build_weapons.py](../../scripts/build_weapons.py) 新增對應武器建置函式，匯出至 `public/assets/models/weapons/<hero>_<weapon>.glb`。

**消除武器「塑膠感」的 4 條必須規格**：
1. **Box 投影 UV ＋ 程序化拉絲金屬法線／粗糙度貼圖**：呼叫 `create_brushed_metal_maps(256)` 與 `finalize_and_export(...)`，將 `BrushedMetalNormal` 與 `BrushedMetalRoughness` 打包成 WebP，打破均勻反光。
2. **銳邊拆法線（`EDGE_SPLIT` 38°）**：不要對刀刃／金框／寶石做全平滑著色；`finalize_and_export` 會在匯出前自動套用 `38°` 銳邊拆分，讓刃緣、雕紋金框與寶石切面反射出銳利高光。
3. **避開 0.4～0.6 塑膠半金屬區間**：
   - 冷鋼刀刃／槍頭：`metallic: 0.96`，搭配 `BrushedMetalRoughness`（~`0.16–0.24`）
   - 鍛鋼槍桿／護手：`metallic: 0.92`，搭配 `BrushedMetalRoughness`（~`0.20–0.28`）
   - 磨光古金雕飾：`metallic: 0.96`
   - 電鍍金屬烤漆（如盾面／鎧板）：`metallic: 0.80–0.85`（**勿用 `0.45`**）
   - 晶體寶石：`metallic: 0.05`、`roughness: 0.06`、搭適度 `Emission Strength`；絲綢流蘇／布料則 `metallic: 0.0`、`roughness: 0.72` 且不接金屬法線。
4. **HDRI 反射強度補強**：[ThreeGltfRegistry.ts](../../src/engine/ThreeGltfRegistry.ts) 的 `tuneAttachmentMaterial()` 會自動將 `metalness >= 0.5` 的掛件材質設定 `envMapIntensity >= 1.85`，確保戰場天空環境貼圖高光與士兵鎧甲一致。

### Step 5：配對共用職業動作包 ＋ 計算並視覺驗證骨骼掛點
1. **選用既有 `animPack`**（位於 `public/assets/models/anims/`，每包皆含 `Idle / Run / Attack / Skill / Death` 五態且只錄製旋轉＋`Hips` 位移；[ThreeGltfRegistry.ts](../../src/engine/ThreeGltfRegistry.ts) 載入時會自動依來源／目標靜止骨骼姿勢進行 `retargetClip` 權重重定向並丟棄 `.scale` 與非 `Hips` 位移軌道，確保標準直立 T-Pose 英雄與共用動作包完全相容）：
   - `spear_shield`（槍盾先鋒）
   - `blade_melee`（大劍／武士刀）
   - `dual_blade`（雙刀／雙匕首）
   - `caster`（法杖／權杖／舞扇飛輪）
   - `ranged`（長弓／重砲）
   *(若現有 5 包姿勢不合新職業，可擴充 `scripts/build_anim_packs.py` 新增第 6 包，依樣維持僅鍵入旋轉以支援跨英雄復用。)*

2. **換算 Three.js 內在歐拉角（重要防踩坑！）**：
   - Blender 的 `Euler(rot, 'XYZ')` 為外在順序（`Rz @ Ry @ Rx`），而 Three.js 預設 `rotation.set(rx, ry, rz)` 為內在 `XYZ`（`Rx @ Ry @ Rz`）。
   - 在 Blender 算出目標局部旋轉矩陣 `R_local` 後，**必須使用 `R_local.to_euler('ZYX')`** 填入 `manifest.json` 的 `rotation: [rx, ry, rz]`！
   - 若掛件在目標姿勢中貫穿手掌或手臂，沿武器面法線方向外推 `position`（公尺單位，`ThreeGltfRegistry` 會自動補償 `Armature` 的 `0.01` 縮放）。

3. **強制 Blender Cycles 雙視角實機渲染驗收**：
   - 透過模擬 Three.js `Rx @ Ry @ Rz` 矩陣的預覽腳本（參考 [scripts/verify_valkyrie_render.py](../../scripts/verify_valkyrie_render.py)）渲染 **`Run` 側面/正面** 與 **`Idle` 正面** 兩張圖到暫存 `scratch/`，並用 `read_file` 親眼檢查：
     - 武器與盾牌正反面朝向正確（盾徽朝外、刃尖朝向正確）。
     - `Run` 與 `Idle` 皆無手指／手臂穿模。
     - 金屬稜線高光與配色忠於原畫 CG。

### Step 6：登錄 `manifest.json`、建置與戰場實測
1. 在 [public/assets/models/manifest.json](../../public/assets/models/manifest.json) 的 `models` 登錄 `hero_<id>`（含 `"url"`、`"animPack"`、`"attachments"`、`"height"`、`"rotationOffsetY": 1.5708`）。
2. 執行正式建置檢查：`npm.cmd run build`（確認 `tsc -b && vite build` exit code `0`，且資產正確進入 `dist/assets/models/`）。
3. 啟動或重整開發伺服器（`Ctrl + Shift + R` 清快取）進入戰場確認 3D 模型、動作切換、受擊閃白與金屬反光正常。

---

## 二、全 10 位女英雄 3D 化追蹤表

| 槽位 ID | 角色名稱與稱號 | 原畫立繪 | 對應 `animPack` | CG 武器掛件規劃（`attachments`） | 狀態 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `hero_valkyrie` | 蕾娜・緋紅槍盾女武神 | `hero_valkyrie.jpg` | `spear_shield` | `valkyrie_spear.glb` (`RightHand`) + `valkyrie_shield.glb` (`LeftForeArm`) | ✅ **已完成**（`338.1 KB`＋武器共 `60.3 KB`） |
| `hero_samurai` | 千鶴・緋櫻居合劍姬 | `hero_samurai.jpg` | `blade_melee` | `samurai_katana.glb` (`RightHand`) ＋ `samurai_saya.glb` (`Hips`) | ✅ **已完成**（`492.0 KB`＋武器共 `54.2 KB`） |
| `hero_frost` | 艾絲蒂爾・極北冰霜女將軍 | `hero_frost.jpg` | `blade_melee` | `frost_greatsword.glb` (`RightHand`) | ✅ **已完成**（`461.6 KB`＋武器 `28.1 KB`） |
| `hero_assassin` | 影璃・暗月雙刃刺客 | `hero_assassin.jpg` | `dual_blade` | `assassin_dagger.glb` (`RightHand` + `LeftHand`) | ✅ **已完成**（`492.4 KB`＋武器 `26.8 KB`） |
| `hero_mage` | 瑟琳娜・烈焰大魔導士 | `hero_mage.jpg` | `caster` | `mage_staff.glb` (`RightHand`) | ✅ **已完成**（`430.6 KB`＋武器 `29.9 KB`） |
| `hero_priest` | 賽拉菲娜・天界聖光大祭司 | `hero_priest.jpg` | `caster` | `priest_staff.glb` (`RightHand`) | ✅ **已完成**（`448.4 KB`＋武器 `29.7 KB`） |
| `hero_dancer` | 霓裳・紅蓮飛輪舞姬 | `hero_dancer.jpg` | `caster` | `dancer_chakram.glb` (`RightHand` + `LeftHand`) | ✅ **已完成**（`422.9 KB`＋武器 `29.5 KB`） |
| `hero_archer` | 艾莉亞・疾風翡翠遊俠 | `hero_archer.jpg` | `ranged` | `archer_bow.glb` (`LeftHand`) | ✅ **已完成**（`434.1 KB`＋武器 `28.5 KB`） |
| `hero_gunner` | 維多利亞・黑鐵魔導炮姬 | `hero_gunner.jpg` | `ranged` | `gunner_cannon.glb` (`RightHand`) | ✅ **已完成**（`364.1 KB`＋武器 `33.5 KB`） |
| `hero_knight` | 芙蕾雅・銀翼皇家女騎將 | `hero_cavalry.jpg` | `spear_shield`（步戰先導；騎馬需額外坐騎） | `knight_lance.glb` (`RightHand`) + `knight_shield.glb` (`LeftForeArm`) | ✅ **已完成**（`508.6 KB`＋武器共 `60.1 KB`） |

### Phase 2：5 種我方 3D 小兵進度追蹤表

| `slot_id` | 兵種 | 來源參考 | `animPack` | 武器掛載部位（`build_weapons.py`） | 狀態 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `soldier_shield` | 鐵衛盾兵 | `chibi_soldier_shield.png` | `spear_shield` | `soldier_shortsword.glb` (`RightHand`) + `soldier_kite_shield.glb` (`LeftForeArm`) | ✅ **已完成**（`222.0 KB`＋武器共 `51.9 KB`） |
| `soldier_spear` | 帝國長槍兵 | `chibi_soldier_spear.png` | `spear_shield` | `soldier_halberd.glb` (`RightHand`) | ✅ **已完成**（`224.1 KB`＋武器 `24.9 KB`） |
| `soldier_sword` | 猩紅重劍士 | `chibi_soldier_sword.svg`（Meshy T-Pose 基準圖） | `blade_melee` | `soldier_greatsword.glb` (`RightHand`) | ✅ **已完成**（`216.7 KB`＋武器 `25.8 KB`） |
| `soldier_cavalry` | 鐵騎突擊隊 | `chibi_soldier_cavalry.png`（Meshy T-Pose 基準圖） | `spear_shield`（步戰先導） | `soldier_lance.glb` (`RightHand`) + `soldier_kite_shield.glb` (`LeftForeArm`) | ✅ **已完成**（`276.0 KB`＋武器共 `51.9 KB`） |
| `soldier_archer` | 翡翠長弓手 | `chibi_soldier_archer.png`（Meshy T-Pose 基準圖） | `ranged` | `soldier_longbow.glb` (`LeftHand`) | ✅ **已完成**（`191.7 KB`＋武器 `24.8 KB`） |

---

## 三、開新對話打造下一位英雄的啟動提示詞範本

開新對話時直接貼上這句即可（會自動觸發 `.agents/skills/hero-3d-pipeline/SKILL.md`）：

> 請依照 `docs/HERO_3D_PIPELINE.md` 的標準工序，幫我打造下一位 3D 女英雄 **`<角色名稱，例如：千鶴 hero_samurai>`**（包含生 T-Pose 基準圖、Meshy 生模綁骨、Blender 減面壓縮、鍛造金屬武器掛件、套用共用 `animPack` 與視覺驗證）。
