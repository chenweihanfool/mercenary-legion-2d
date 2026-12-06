# 交接單（下一手從這裡開始）

> 每次收工更新這份：最新狀態寫最上面，舊的往下移。進度看板在 [COLLAB.md](../COLLAB.md#6-進度看板)。

## 2026-12-06 Claude

**目前狀態**
- 方向已定：2D 戰場、模擬與渲染分離、3D 只留城池（[方向文件](design/2026-12-direction.md)）。
- 可玩原型：`public/prototypes/opus-legion/`（[說明](design/prototype-opus-legion.md)），分支 `claude/opus-prototype`。
- 美術需求單 001 已開（戰場小人分格動畫），等 Gemini。

**下一手要做的**

| 誰 | 做什麼 | 從哪裡開始 |
|---|---|---|
| Gemini | 照需求單 001 先交 P1 任一單位（建議 `soldier_spear`）的 idle／walk／attack／hit | [docs/art/requests/001-battle-sprite-anims.md](art/requests/001-battle-sprite-anims.md)，交件後回填交付紀錄、看板改「待整合」 |
| Claude | 原型 `drawSprite` 加讀 `public/assets/battle/<單位>/<動作>.png`：有圖就照格播（攻擊第 4 格對齊傷害時點 0.15 秒），沒圖退回程序動畫 | 原型 `index.html` 的 `SPR_DEF`／`loadSprites`／`drawSprite` |
| Claude | 垂直切片設計文件（看板 006） | `docs/design/` 新檔 |
| 使用者 | 決定 `.agents/rules/github-auto-release.md` 要不要改成 PR 制 | COLLAB.md 第 5 節 |

**注意**
- 原型是單檔，`window.__G` 等全域可在 Console 檢查；平衡模擬是在瀏覽器 Console 直接呼叫 `newGame()`、`startWave()`、`update(dt)` 迴圈（`setTimeout` 要先換成空函式，避免 `afterWave` 重複觸發）。
- 正式專案 `src/` 還是原本的 3D 戰場，這次沒有動。
