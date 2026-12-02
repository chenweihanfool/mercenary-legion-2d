---
description: Authorize and require automatic Git commit, push, and GitHub Pages/Release deployment immediately after every verified task.
---

# GitHub 自動提交與發布規範（SOP）

使用者已授權並要求：**每次完成一個任務並通過實機驗證後，無需再回頭詢問確認，直接自動完成提交與推送部署至 GitHub Pages**：

1. **前置實機驗證與版號同步**：
   - 先完成 `.agents/rules/playtest-before-release.md` 規定的 `npm.cmd run build` 與無頭 Chrome（`scripts/playtest.mjs`）實機試玩驗證，並修復所有問題。
   - 同步更新 `package.json` 版本號、`src/data/changelog.ts` 的 `APP_VERSION` 與 `CHANGELOG`，以及 `scripts/playtest.mjs` 預設版本號，確保 `npm.cmd run build` 編譯通過。
2. **自動提交與打版**：
   - 在沙盒內自動執行 `git add .`、`git commit -m "..."` 與帶完整說明的標籤 `git tag -a vX.Y.Z -m "..."`。
3. **固定指令自動推送部署**：
   - 推送時**固定只使用** `git push origin main --tags`（不含版本號與引號，確保指令字串完全一致、永遠命中 Always Allow 白名單）。
4. **自動化流程觸發**：
   - 推送至 `main` 後，`.github/workflows/deploy-pages.yml` 會自動建置並部署最新版至 `https://chenweihanfool.github.io/mercenary-legion-2d/`。
   - 收到 `v*` 標籤時，`.github/workflows/release.yml` 會自動建立對應 GitHub Release，不需本地執行 `gh release create`。
