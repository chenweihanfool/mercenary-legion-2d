# 真 3D 骨骼模型擴充指南（`.glb` 放入即可自動接管）

> **完整單人開發標準作業程序（SOP）**請見：[HERO_3D_PIPELINE.md](../../../docs/HERO_3D_PIPELINE.md)（包含 T-Pose 生圖、Meshy 綁骨、Blender 減面壓圖、鍛造金屬武器掛件、5 套共用職業動作包與歐拉角驗收流程）。

本專案已於 [ThreeGltfRegistry.ts](../../../src/engine/ThreeGltfRegistry.ts) 內建 `GLTFLoader` + `SkeletonUtils` 真 3D 骨骼模型載入與動作狀態機。

## 如何使用（3 步驟）

1. **準備帶動畫的 `.glb` 模型**（推薦免費管道）：
   - **AI 生 3D**：將 `public/assets/heroes/` 的韓系立繪上傳至 **Tripo3D / Meshy / Rodin**，匯出 `.glb`。
   - **自動綁骨與動作**：上傳至 **Mixamo** 綁定骨架並套用 `Idle`、`Run`/`Walk`、`Slash`/`Attack`、`Cast`/`Jump`、`Death` 等動畫，於 Blender 合併多段動畫軌並匯出單一 `.glb`。
2. **將 `.glb` 放進本目錄**（例如 `public/assets/models/hero_valkyrie.glb` 或 `soldier_shield.glb`）。
3. **在 `manifest.json` 登錄對應槽位**：

```json
{
  "models": {
    "hero_valkyrie": { "url": "/assets/models/hero_valkyrie.glb", "height": 34 },
    "hero_samurai": { "url": "/assets/models/hero_samurai.glb", "height": 33 },
    "soldier_shield": { "url": "/assets/models/soldier_shield.glb", "height": 22 },
    "enemy_shield": { "url": "/assets/models/enemy_shield.glb", "height": 22 },
    "enemy_boss": { "url": "/assets/models/enemy_boss.glb", "height": 44 }
  }
}
```

### 支援的槽位名稱
- **我方女英雄**：`hero_valkyrie`, `hero_mage`, `hero_archer`, `hero_knight`, `hero_priest`, `hero_assassin`, `hero_frost`, `hero_samurai`, `hero_dancer`, `hero_gunner`
- **我方士兵**（一般戰場自動接管；500v500 千人戰自動切回 GPU `InstancedMesh` 保幀）：`soldier_shield`, `soldier_spear`, `soldier_sword`, `soldier_cavalry`, `soldier_archer`
- **敵方單位**：`enemy_boss`, `enemy_shield`, `enemy_spear`, `enemy_sword`, `enemy_cavalry`, `enemy_archer`

### 支援壓縮與共用職業動作包（Blender 4.5 管線）
- 本專案的 `ThreeGltfRegistry` 已內建離線 `DRACOLoader`（`/draco/`）、`MeshoptDecoder` 與 `EXT_texture_webp` 支援，可直接讀取 Draco + WebP 壓縮的單檔 `.glb`。
- 原始未壓縮來源檔請放於專案根目錄 `raw_assets/models/`（已列入 `.gitignore`），並使用 Blender 4.5 執行以下腳本合併動作、減面與壓縮輸出至本目錄：

```powershell
D:\Blender\blender.exe --background --python scripts\optimize_hero_glb.py -- `
  --input raw_assets\models\hero_valkyrie_walk.glb `
  --anim Running=raw_assets\models\hero_valkyrie_run.glb `
  --output public\assets\models\hero_valkyrie.glb
```

- `manifest.json` 亦支援共用動作包 `animPacks`（無 Mesh 的純動作 `.glb`，含 `Idle` / `Run` / `Attack` / `Skill` / `Death` 五態）與骨骼武器掛載 `attachments`：
  - **5 套職業共用動作包**（由 `scripts/build_anim_packs.py` 產生，對應 24 骨標準人形骨架）：
    - `spear_shield`（槍盾先鋒：蕾娜、騎將）
    - `blade_melee`（劍士／武士／重劍：千鶴、艾絲蒂爾）
    - `dual_blade`（雙刃刺客：影璃）
    - `caster`（法師／祭司／舞姬：瑟琳娜、賽拉菲娜、霓裳）
    - `ranged`（弓手／炮姬：艾莉亞、維多利亞）
  - **骨骼武器掛載 `attachments`**：將 `scripts/build_weapons.py` 產出的武器 `.glb` 指定 `bone`（如 `RightHand`、`LeftForeArm`）及公尺尺度 `position` / `rotation` / `scale`，`ThreeGltfRegistry` 會自動補償 `Armature` 縮放並掛載於對應骨骼上。
  - 重新產生武器與 5 套職業動作包：

```powershell
D:\Blender\blender.exe --background --python scripts\build_weapons.py
D:\Blender\blender.exe --background --python scripts\build_anim_packs.py
```

### 動畫名稱自動匹配關鍵字
匯出 `.glb` 時只要動畫軌名稱包含以下任意英文關鍵字即可自動對應：
- `idle` / `stand` / `breath`
- `walk` / `run` / `jog` / `march` / `gallop`
- `attack` / `slash` / `thrust` / `shoot` / `swing` / `hit`
- `skill` / `cast` / `ult` / `jump`
- `death` / `die` / `fall`
