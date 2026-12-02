---
description: Authorize automatic Git commit, push, and GitHub Release after completing verified milestones in this project.
---

# GitHub 自動提交與發布規範

使用者已授權在本專案完成每個可驗證的功能疊代或版本里程碑後：
1. 先完成 `.agents/rules/playtest-before-release.md` 規定的實機瀏覽器試玩驗證並修復所有問題；確認同步更新 `package.json` 版本號與 `src/data/changelog.ts` 的 `APP_VERSION` 及 `CHANGELOG`，並確保 `npm.cmd run build` 編譯通過。
2. 在沙盒內自動執行 `git add .`、`git commit` 與帶完整說明的標籤 `git tag -a vX.Y.Z -m "..."`。
3. 推送時**固定只使用** `git push origin main --tags`（不含版本號與引號，確保指令字串完全一致、永遠命中 Always Allow 白名單）。
4. GitHub Actions（`.github/workflows/release.yml`）會在收到 `v*` 標籤時自動建立 GitHub Release，不需本地執行 `gh release create`。
5. 推送至 `main` 後，`.github/workflows/deploy-pages.yml` 會自動建置並部署最新版至 `https://chenweihanfool.github.io/mercenary-legion-2d/`。
