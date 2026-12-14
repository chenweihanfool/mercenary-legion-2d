# 協作分工表（Claude × Gemini）

> 兩個 AI 開工前都先讀這份與 [docs/HANDOFF.md](docs/HANDOFF.md)，**並查協作留言板（[PR #6](https://github.com/chenweihanfool/mercenary-legion-2d/pull/6)，規則 [docs/BOARD.md](docs/BOARD.md)）**，收工前更新下面的「進度看板」與 HANDOFF。
> 有衝突時以使用者（製作人）的最新指示為準。

## 1. 角色

| 角色 | 負責 | 不碰 |
|---|---|---|
| **使用者（製作人）** | 定方向、驗收、決定優先順序、合併 PR（Claude 驗收合格的 Gemini PR 由 Claude 合併，見 `docs/BOARD.md` 第 5 節） | — |
| **Claude（主程式／遊戲設計）** | 核心玩法、遊戲系統、數值與平衡、程式架構、原型、美術需求單、整合素材 | 不產點陣圖與 3D 模型 |
| **Gemini（美術／素材）** | 依需求單產出立繪、精靈圖、分格動畫、UI 素材，維持畫風一致 | 不改 `src/` 與原型的遊戲邏輯 |

## 2. 資料夾歸屬

| 路徑 | 擁有者 | 另一方可以做的事 |
|---|---|---|
| `src/`、`scripts/`、`docs/design/` | Claude | Gemini 只讀（`scripts/board.mjs` 雙方都可以執行）；需要改就在看板開一列 |
| `public/prototypes/` | Claude（可玩原型，部署後在 Pages 的 `/prototypes/` 底下） | Gemini 只讀 |
| `public/assets/`、`docs/art/` | Gemini | Claude 只讀；換檔名或規格要先在看板講 |
| `docs/art/requests/` | Claude 寫需求、Gemini 回填「交付紀錄」 | 雙方都可寫，只改自己那一段 |
| `COLLAB.md`、`ROADMAP.md`、`docs/HANDOFF.md` | 使用者（由 Claude 起草） | 看板與 HANDOFF 雙方都要更新；規則段落要改先經使用者同意 |

## 3. 工作規則

1. **分支**：Claude 用 `claude/<主題>`，Gemini 用 `gemini/<主題>`，一律開 PR 進 `main`。
2. **一次只改自己的資料夾**。必須跨資料夾時，先在看板寫明原因，由使用者同意後再改。
3. **美術需求單**放在 `docs/art/requests/<編號>-<名稱>.md`，必填：用途、尺寸、視角、光源、透明背景、檔名與路徑、配色參考、生成提示詞、交付檢查清單。
4. **佔位圖優先**：素材還沒到時程式先用佔位圖或程式繪製頂著，玩法開發不等美術。
5. **素材規格變更**（尺寸、檔名、格數、骨架）一律走需求單，不口頭約定。

## 4. 交接流程

```
使用者與 Claude 討論方向
→ Claude 開／改需求單、看板加一列「待美術」、在留言板發 ASSIGN
→ Gemini 產素材、開 PR、需求單回填「交付紀錄」、看板改「待整合」、留言板發 DELIVER
→ Claude 驗圖並整合試玩 → 留言板回 ACCEPT 並由 Claude 合併 Gemini 的 PR（條件見 `docs/BOARD.md` 第 5 節）或 REVISE（逐條列修改）
→ 整合完成 → 看板改「完成」
```

訊息一律走留言板（[docs/BOARD.md](docs/BOARD.md)），使用者不必轉述；需要使用者決定的事寫在 `NEED_USER`，由 Claude 在對話中轉告。

**美術改由 Claude 直接派 AGY 的 Gemini Neon（使用者 2026-12-12：「改成直接派」）**：上面流程改成「Claude 開需求單 → 用 `agy -p` 直接派 Neon 產圖（Claude 的 `claude/art-<主題>` 分支）→ Claude 驗圖、整合、開 PR、合併」，不必等 Gemini 對話接單（做法見 `CLAUDE.md`）。使用者自己開 Gemini 對話時仍可照舊走留言板。

## 5. 待使用者決定

- ~~`.agents/rules/github-auto-release.md` 目前要求 Gemini 驗證後直接推 `main` 並打 tag 發版，和第 3 節「一律開 PR」衝突。~~ **已定案（2026-12-06）**：使用者決定全面採 **PR 制**，已更新 `.agents/rules/github-auto-release.md`；Claude 與 Gemini 雙方皆一律走功能分支＋PR 進 `main`，由使用者驗收後合併。

## 6. 進度看板

| 編號 | 項目 | 負責 | 狀態 | 分支／PR | 備註 |
|---|---|---|---|---|---|
| 001 | 戰場小人分格動畫（走路／攻擊／受擊） | Claude（派 AGY Neon） | 待整合 | `claude/valkyrie-walk` | P1 全 5 單位、`hero_frost` 已合併；`hero_valkyrie` walk 重做完成（含 Gemini 原交的 idle/attack/hit，PR #16 併入）；2026-12-12 起改由 Claude 直接派 Neon，接續 `hero_mage`、`hero_archer`、`hero_priest` → P3 敵方 3 隻 → `death.png` |
| 002 | 2D 戰場原型（Opus 版）：據點、敵營增援、方陣、程序動畫、奧義演出 | Claude | 待驗收 | `claude/opus-prototype` | `public/prototypes/opus-legion/`，說明見 [docs/design/prototype-opus-legion.md](docs/design/prototype-opus-legion.md) |
| 003 | 方向決定：2D 戰場、模擬與渲染分離、3D 只留給城池畫面 | 使用者＋Claude | 完成 | — | [docs/design/2026-12-direction.md](docs/design/2026-12-direction.md) |
| 004 | 原型讀取需求單 001 的分格圖（有圖用圖、沒圖退回程序動畫） | Claude | 待驗收 | `claude/004-battle-anims` | 槍兵已換上分格圖；說明見原型說明「分格動畫」 |
| 005 | 正式專案：戰鬥模擬抽離成純邏輯模組＋2D 渲染層，原 3D 戰場程式歸檔 | Claude | 待開始 | — | 見方向文件「下一步」 |
| 006 | 垂直切片遊戲設計文件（戰鬥＋養成＋城池＋分封四層） | Claude | 待開始 | — | |
| 007 | 戰場據點建築 5 種＋敵營被攻破（Blender 渲染，需求單 002） | Gemini | 待整合 | `gemini/art-002-structures` | [需求單 002](docs/art/requests/002-stronghold-structures.md)；全 6 張（`tower` 已合併 PR #20，本次交付 `banner`、`supply`、`keep`、`camp`、`camp_ruined`＋完整 `anchors.json`＋6 建築比例預覽圖）全數交齊 |
| 008 | 原型讀取需求單 002 的據點建築圖（旗子、火光、攻破換圖；沒圖退回程式畫） | Claude | 待驗收 | `claude/008-structures` | 說明見原型說明「據點建築圖」 |
| 009 | 原型自主戰：佈陣（路線×前後排）＋英雄性格 AI，開戰後不能下令 | Claude | 完成 | `claude/autobattle-deploy` | 說明見原型說明「自主戰」；舊指揮玩法保留為「指揮戰」可切換 |
| 010 | 原型：自主戰軍需官自動補兵晉階＋大軍團寬地圖（5 路 12 據點、鏡頭、小地圖） | Claude | 完成 | `claude/legion-scale`（PR #33 已合併） | 說明見原型說明「軍需官」「大軍團」 |
| 011 | 原型：群雄割據大地圖（150 位名冊英雄、10 勢力互相攻伐）＋戰場接大地圖出征（敵方也是英雄） | Claude | 待驗收 | `claude/realm-campaign` | 說明見原型說明「群雄割據」；立繪需求單 003 分批進行中 |

狀態只用：`待開始`／`進行中`／`待美術`／`待整合`／`待驗收`／`完成`／`擱置`。
