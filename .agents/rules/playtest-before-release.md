---
description: Require headless Chrome playtesting of changed features and immediate bug fixes before every commit, release, or completion report.
---

# 改版前實機試玩與除錯規範

每次完成本專案的程式邏輯、UI、3D 模型或美術資源改版後，**在執行任何 `git commit`、`git push`、發版或向使用者回報完成前**，必須先依序執行以下實機試玩驗證：

1. **生產建置**：執行 `npm.cmd run build`，確認 TypeScript 與 Vite 編譯零錯誤。
2. **啟動本機預覽伺服器**：以背景工作啟動 `npm.cmd run preview -- --port 4173 --strictPort`。
3. **無頭 Chrome 自動實機試玩（`scripts/playtest.mjs`）**：
   - 執行 `node scripts/playtest.mjs --url http://localhost:4173/ --out <scratch_dir>` 驅動本機 `chrome.exe` 開啟遊戲，涵蓋大廳與**本次改版所涉及的英雄、小兵、功能、UI 或關卡戰鬥流程**。
   - 確認 Console 零 JS／WebGL 嚴重錯誤，Network 零 404（包含 `manifest.json`、`.glb`、武器、貼圖、`draco/` 等靜態資源），且所有需要的新增 3D 模型確實載入。
   - 使用 `read_file` **實際目視檢視**試玩截圖（大廳、進入戰場、戰鬥互動），確認畫面正常、無黑畫面、無穿模、無卡死或跑版。
4. **有問題直接修**：若試玩發現任何錯誤、404、破圖或操作異常，**立即修復程式碼或資源並重新執行 `npm.cmd run build` 與 `scripts/playtest.mjs` 截圖驗證**，直到完全通過為止，方可關閉預覽伺服器並進行提交或發布。
