# 真 3D 骨骼模型擴充指南（`.glb` 放入即可自動接管）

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

### 動畫名稱自動匹配關鍵字
匯出 `.glb` 時只要動畫軌名稱包含以下任意英文關鍵字即可自動對應：
- `idle` / `stand` / `breath`
- `walk` / `run` / `jog` / `march` / `gallop`
- `attack` / `slash` / `thrust` / `shoot` / `swing` / `hit`
- `skill` / `cast` / `ult` / `jump`
- `death` / `die` / `fall`
