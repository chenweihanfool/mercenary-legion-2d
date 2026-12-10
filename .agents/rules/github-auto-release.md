---
description: Require PR-based branch workflow into main (no direct pushes to main) in alignment with COLLAB.md; release tagging and Pages deployment occur after user approval and merge.
---

# GitHub PR 協作與發布規範（SOP）

依使用者於 2026-12-06 定案之 **PR 制**（與 `COLLAB.md` 第 3 節一致），**禁止直接推送或打版至 `main`**，所有改動一律透過功能分支開 PR 進 `main`：

1. **前置驗證與資料夾邊界**：
   - 嚴格遵守 `COLLAB.md` 資料夾歸屬：Gemini 僅修改 `public/assets/`、`docs/art/`、需求單交付紀錄、進度看板與 `docs/HANDOFF.md`，不改動 `src/`、`scripts/`、`docs/design/`、`public/prototypes/`。
   - 美術交付需完成需求單「交付檢查清單」（尺寸、RGBA 透明去背、基準線與比例疊圖驗證）；若日後涉及正式程式發版改動，須先通過 `.agents/rules/playtest-before-release.md` 規定之 `npm.cmd run build` 與無頭 Chrome 試玩驗證，並同步版本號。
2. **分支提交與開立 PR**：
   - 從最新 `main` 建立功能分支：Claude 使用 `claude/<主題>`、Gemini 使用 `gemini/<主題>`。
   - 在功能分支提交變更後推送至遠端：`git push -u origin <分支名>`，並以 `gh pr create --base main --head <分支名>` 開立 PR 交由使用者驗收（Gemini 的美術 PR 經 Claude 在留言板 `ACCEPT` 後由 Claude 合併，見 `docs/BOARD.md` 第 5 節）。
3. **合併與自動部署／發版**：
   - 經使用者同意／合併進 `main` 後，`.github/workflows/deploy-pages.yml` 會自動建置並部署最新版至 `https://chenweihanfool.github.io/mercenary-legion-2d/`。
   - 打版標籤 `v*`（觸發 `.github/workflows/release.yml` 建立 GitHub Release）僅於使用者指示發版時在 `main` 執行，不需本地執行 `gh release create`。
