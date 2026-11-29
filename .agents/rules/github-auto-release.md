---
description: Authorize automatic Git commit, push, and GitHub Release after completing verified milestones in this project.
---

# GitHub 自動提交與發布規範

使用者已授權在本專案完成每個可驗證的功能疊代或版本里程碑後：
1. 確認 `npm.cmd run build` 編譯通過。
2. 自動執行 `git add`、`git commit` 與語義化版本標籤（`git tag -a vX.Y.Z`）。
3. 自動執行 `git push origin main vX.Y.Z` 與 `gh release create` 發布 GitHub Release，不需每次額外詢問是否推送。
