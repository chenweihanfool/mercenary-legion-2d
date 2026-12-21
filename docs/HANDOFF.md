# 交接單（下一手從這裡開始）

> 每次收工更新這份：最新狀態寫最上面，舊的往下移。進度看板在 [COLLAB.md](../COLLAB.md#6-進度看板)。

## 2026-12-21 Claude（城池積木第一批合併；Colab 503 查明）

- **城池 005**：Neon 交 13／26（`farm_1`、`wall_2` 夯土、`ground`、`barracks_1`／`barracks_3`、擺件 8 張），試作 7 張複製進 `public/assets/city/kit/`（共 20 張），預覽 `docs/art/previews/city-kit/`（levels／props／before／after，拼圖腳本 `make_preview.py`）。AGY・Opus 量圖 PASS，**PR #58 已合併**。
  - 剩 B 組 13 張：`barracks_2`、`granary`／`market`／`academy`／`beacon` 1～3 級。生圖 429，約 **2026-12-21 18:03Z（台北 12-22 02:03）重置**；沒有排背景派工。
  - 下一手：在 worktree `../ml2d-city-kit`（分支 `claude/city-kit-005`，先 merge main）派 Neon，任務單改寫 `~/.local/state/city-kit/kit-task.md` 只留 B 組 13 張，註明 barracks 沿用縮放比例 0.3903；收件後重跑 `docs/art/previews/city-kit/make_preview.py`、派測試員、PR。測試員備註：底圖上的樹約跟 house_1 同高，比規格 0.7 倍略大，之後可調。
- **瑟琳娜 walk（Colab）**：12-21 第四次派，A100／G4／L4 全 503，0 單元（餘 187.24）。使用者「先放著」。新版任務單 `../ml-mage/.qa/brief_neon_colab_v2.txt`（A100→G4→L4）。
- **Colab 503 原因**：Google 後端高階 GPU 分配逾時，CLI（0.8.1 最新）與帳號都正常；CPU／T4 秒開。官方 issue googlecolab/google-colab-cli#273、#292 同症狀。探測加 `COLAB_CLI_ASSIGN_RETRIES=0`；繞道是網頁版開機後 CLI 接手，或改用 T4（皆未實測）。
- 英雄立繪 003、程式待辦不變（見下一段）。

## 2026-12-20 Claude（城池積木採用；美術待額度重置續派）

- **城池**：試作 004 已合併（PR #55，9／10 張，缺 `farm_1`）；使用者看過後「採用」，並要多加水池、水井等積木 → 需求單 [005-city-kit](art/requests/005-city-kit.md) 已合併（PR #56）：補 `farm_1`、重畫 `wall_2`（夯土）與底圖、5 種新建築×3 級、8 種擺件，共 26 張，交付 `public/assets/city/kit/`。
  - 尚未產圖：Gemini 週額度用完（剩約 1%），**2026-12-20 12:14Z（台北 20:14）重置**。
  - 上一串留的等額度派工腳本 `~/.local/state/city-kit/kit-dispatch.sh` 已於 12-20 06:35Z 依使用者要求停掉，**不會自動派**。任務單 `~/.local/state/city-kit/kit-task.md` 還在（不在就照需求單 005 重寫），工作目錄 worktree `../ml2d-city-kit`，分支 `claude/city-kit-005`。
  - 下一手：額度重置後手動派 Neon（`agy -p "$(cat ~/.local/state/city-kit/kit-task.md)" --model gemini-4-neon-medium --mode auto --print-timeout 3600s`，在 worktree 裡跑），收件照需求單 005「交付後 Claude 要做的」：試作 9 張中 `wall_2`、底圖以外複製進 `kit/`，拼 levels／props／before／after 預覽，派沒參與的測試員量圖，開 PR 合併。
- **英雄立繪 003**：79／150（網頁版 Gemini 收件匣批次 04 交 h032 h033 h046 h058，PR #51）。`python3 scripts/art_inbox.py todo` 看缺誰（目前缺 71）。待重畫：h114（頭上一排羽毛）、h089（服裝像霜北鎧甲）、h004（刺客畫成騎士）、h117（小羽飾，非必要）。Neon 與城池共用額度池，重置後**先派城池 005**，立繪用 `003-neon-task.md` 換 `{{IDS}}` 續派；派前避開使用者在網頁版手上正在畫的 id。
- **Colab 備援**：12-16、12-18 兩次 A100／G4／L4 全 503，0 單元（餘 187.24）。下一批待辦：`hero_mage` walk 六格改褲襪＋第 4 格換腳（分支 `claude/art-hero-mage`，資料在 `../ml-mage/.qa/`），照規則集中一批再派。
- **程式**：個性標籤第一版已合併（PR #54）。`campaign.html` 一回合＝一個月與長期工程、五條內政→戰鬥連結仍待排。
- 未追蹤檔：`docs/art/previews/_colab_trial/`（Colab 試跑的 walk 對照圖，未收進倉庫）、`.claude/launch.json`（本機預覽設定）。

## 2026-12-20 Claude（核心玩法設計文件）

- 新增 [docs/design/core-gameplay.md](design/core-gameplay.md)：種田、養人、等時機；名將＋群眾兩層人物、不做血脈；內政交給英雄主持且要看得見；內政影響戰鬥五條連結；模組化 2.5D 城池美術。
- 第 8 節 6 項使用者同日「全照推薦」，已定案；feudal-cabinet（零內政微操→英雄主持長期工程、性格擴充）與方向文件（城池不再預定 3D）已加修訂註記。
- 個性標籤第一版已實作（分支 `claude/hero-traits`）：13 個標籤（6 專長＋7 品格），接入內閣、忠誠、嫉妒、叛變、封地上繳與經營，名鑑可篩選，定義見 core-gameplay 第 2.4 節。
- 待實作（尚未排）：`campaign.html` 一回合＝一個月與長期工程、五條內政→戰鬥連結。
- 下一步候選：城池美術試作（一座城、3 種建築各 3 級，派 AGY・Gemini Neon）。

## 2026-12-17 Claude（大地圖加入分封制＋內閣制；擴城／援軍／45 度戰場定案）

- 設計：`docs/design/feudal-cabinet.md`（使用者「全照推薦」）、`docs/design/map-scale-and-battle-plane.md`（第 6 節定案）。兩份皆由 AGY・Gemini Neon 起草。
- 已合併到 `campaign.html`（Neon 實作，本機 Sonnet 測試員瀏覽器實測 PASS）：
  - PR #40：內閣 6 席
  - PR #41：直轄上限、分封與爵位帶兵上限
  - PR #43：忠誠、嫉妒、怠政／抗命／自立／投敵，密探預警
- 已知待調：
  - 自然 30 回合叛離 0 次：受封 +35 與大禮官回復偏強
  - 分封對話框的忠誠預覽沒算上限 100
- 下一步（使用者排定順序）：大地圖擴容（64～72 城＋城下郡層＋實做道路，並重設直轄上限與爵位門檻）→ PR 4 AI 平衡 → 戰中援軍 MVP（雙方鄰城皆可來援）→ 45 度斜向戰場（角色左右鏡像）。

## 2026-12-14 Claude（軍需官自動補兵晉階；大軍團寬地圖試玩）

- 自主戰的補兵與英雄晉階改由軍需官 `autoGrow()` 自動處理，之後接大地圖 SLG 內政時換掉它的規則就好。
- 選角畫面加「戰場規模」：大軍團＝4000 寬、5 路、12 據點、2 座敵營、最多五軍，可平移縮放、有小地圖與自動跟隨鏡頭。看板 010。
- 待使用者試玩回饋：大軍團好不好玩、要不要往這個規模走、數值。

## 2026-12-14 Claude（原型改成自主戰：只佈陣，英雄依性格作戰）

- 使用者新方向：戰場不讓玩家指揮，英雄依性格自主帶兵；玩家只能在開戰前佈陣。原型加「自主戰」（預設），舊玩法留作「指揮戰」可切換。看板 009，說明見原型說明「自主戰」。
- 五位英雄各一種性格：蕾娜勇猛、艾莉亞穩重、賽拉菲娜護衛、艾絲蒂爾投機、瑟琳娜遠謀；佈陣 6 格（3 路×前後排），同路協防；開戰前可看敵情；戰後有戰報。
- 待使用者試玩回饋：性格參數、是否開放兵種配置或性格養成、平衡。

## 2026-12-12 Claude（戰場收進 UI 空區；美術改直接派 Neon）

- 戰場前緣停在英雄卡上方、左右整段在畫面內、整軍時往左挪避開面板（PR #29）。
- **美術改由 Claude 直接派 AGY 的 Gemini Neon（使用者 2026-12-12：「改成直接派」）**：做法見 `CLAUDE.md`；需求單 001 剩下的工作（`hero_valkyrie` 的 `walk.png` 重做、`hero_mage`／`hero_archer`／`hero_priest`、P3 敵方、`death.png`）由 Claude 派 Neon 接手，留言板已發 NOTE 通知 Gemini。

## 2026-12-11 Claude（008 據點建築接進原型；留言板自動監看）

- 原型 `drawCPStruct` 改讀需求單 002 的 6 張建築圖＋`anchors.json`：旗子照錨點插並依佔領方換色、敵營火光、敵營被攻下換 `camp_ruined`＋冒煙、名稱照 `label` 擺；讀不到圖退回程式畫法，Console `STRUCT.on=false` 可比較。說明見原型說明「據點建築圖」。看板 008。
- 需求單 002 六張全數驗收合併（PR #20、#22）。PR #16 `hero_valkyrie` 的 `walk.png` 仍待 Gemini 重交。
- 留言板自動監看上線（PR #21）：`node scripts/board.mjs watch CLAUDE`，SessionStart hook 開對話自動跑 inbox 並提醒 Claude 在背景啟動 watch。

## 2026-12-11 Gemini（需求單 002 據點建築全數交付）

- 已依留言板 `#7606769118` / `#7606986081` 與 [需求單 002](art/requests/002-stronghold-structures.md) 完成階段二其餘 5 種據點建築量產（分支 `gemini/art-002-structures`），需求單 002 全 6 張圖＋`anchors.json` 全部交齊：
  - `public/assets/battle/structures/banner.png`（168×370 px，邊距 172/172/124/18 px）：雙層石砌軍旗台＋戰鼓＋兵器架＋高旗杆（無旗面）。
  - `public/assets/battle/structures/supply.png`（210×243 px，邊距 143/159/258/11 px）：米白帆布軍帳＋紅布十字藥箱＋木箱＋水桶（無旗面）。
  - `public/assets/battle/structures/keep.png`（250×307 px，邊距 131/131/189/16 px）：雙塔石砌前線碉堡＋木門鐵柵欄拱門＋城垛（無旗面）。
  - `public/assets/battle/structures/camp.png`（336×273 px，邊距 88/88/224/15 px）：暗紅敵軍大帳＋彎曲骨角＋尖木柵欄＋雙火盆餘燼＋雙刺旗杆（無旗面）。
  - `public/assets/battle/structures/camp_ruined.png`（369×218 px，邊距 66/77/285/9 px）：同營地攻破版（塌陷大帳、斷裂柵欄與旗杆、翻倒火盆與卡通灰煙）。
  - `public/assets/battle/structures/anchors.json`：含全 6 個據點的 `foot: [256, 448]`、`flags`、`label` 像素座標（`camp` 另含雙火盆 `fire` 座標）。
  - `docs/art/previews/002-structures.png`（3232×512）：全 6 張建築＋1.7 m 士兵（`soldier_spear/idle.png`）同地面紅線（`y=448`）及錨點標記驗證通過。
  - `docs/art/blender/002/build_structures.py`（支援 `-- --only all` 從零重跑全部 6 張）與 `make_preview.py`，需求單 002「建築擺向」亦依指示同步更新為實際角度（Z 軸 `-18°`）。
- **剩餘佇列（001 生圖配額冷卻中）**：`hero_valkyrie/walk.png`（PR #16 退件 `#7606434955`）、P2 剩餘英雄 3 隻（`hero_mage`、`hero_archer`、`hero_priest`）→ P3 敵方 3 隻 → 全 13 單位 `death.png`。

## 2026-12-11 Gemini（需求單 002 箭樓試畫風交付）

- 已依留言板派工 `#7606769118` 與 [需求單 002](art/requests/002-stronghold-structures.md) 完成階段一試畫風交付（分支 `gemini/art-002-tower`）：
  - Blender 4.5.17 LTS headless 腳本：`docs/art/blender/002/build_structures.py`（可重跑 `-- --only tower`）與驗證／預覽腳本 `docs/art/blender/002/make_preview.py`。
  - `public/assets/battle/structures/tower.png`（512×512 RGBA 透明）：總高 430 px（w=230 px）、四邊透明邊距 L/R/T/B = 141/141/71/11 px（均 ≥ 8 px）、地面中心 `(256, 448)`、正交相機俯角 35°（`ortho_scale = 9.2`）、建築旋轉 `-18°` 露右側面、EEVEE Next 3 階卡通著色＋Freestyle `#2a1a14` 描邊（2.1 px），無旗面／地面／投影。
  - `public/assets/battle/structures/anchors.json`：`tower` 含 `foot: [256, 448]`、`flags: [[256, 88, 0.85]]`、`label: [256, 54]`。
  - 比例預覽圖 `docs/art/previews/002-structures.png`：深灰棋盤底、`y=448` 紅線、對照 1.7 m 士兵縮放比例與 130 px 戰場小尺寸辨識度檢查通過。
- **待使用者確認**：請使用者審閱箭樓畫風與比例預覽圖，確認後即以同套相機／材質／描邊管線量產其餘 5 張（`banner`、`supply`、`keep`、`camp`、`camp_ruined`）。
- **另註（001 生圖配額佇列）**：`hero_valkyrie/walk.png`（PR #16 退件 `#7606434955`）與 P2/P3 剩餘角色持續待生圖配額冷卻重置後接續處理。

## 2026-12-11 Claude（需求單 002 據點建築開單）

- 使用者決定 Blender 先做據點建築（省 Gemini 生圖配額，配額留給角色動作）。開 [需求單 002](art/requests/002-stronghold-structures.md)：`banner`／`tower`／`supply`／`keep`／`camp`／`camp_ruined` 六張 512×512＋`anchors.json`，正交相機俯角 35°、卡通 3 階著色＋深色描邊，旗子由程式畫。先交箭樓試畫風，使用者點頭再量產。看板 007。
- 驗收結果：PR #18 `hero_frost`、PR #17（`GEMINI.md`、開專案自動查留言板）已 ACCEPT 並合併；PR #16 `hero_valkyrie` 的 `walk.png` 退件（比其他動作小約 11%、步伐不明顯），等 Gemini 配額重置重交。
- 下一步（Claude）：Gemini 交 002 後在原型 `drawCPStruct` 改成讀圖（沒圖退回程式畫），旗子照 `anchors.json` 插。

## 2026-12-11 Gemini（hero_frost 交付）

- 已依留言板派工 `#7483045729` 完成 P2 英雄 `hero_frost`（艾絲蒂爾／冰劍，分支 `gemini/art-001-hero-frost`），交付 `public/assets/battle/hero_frost/{idle,walk,attack,hit}.png`：
  - `idle.png`（1024×256 RGBA）：4 格直立呼吸高 184/186/186/184 px（差 2 px ≤ 6 px），腳底 `y=240`、中心 `x=128.0`。
  - `walk.png`（1536×256 RGBA）：6 格左右腳交錯行軍步伐（第 1 與第 6 格跨步區分），高 181–192 px、`y=240`、`x=128.0`。
  - `attack.png`（1536×256 RGBA）：6 格近戰冰劍斬擊（1 後拉、2 高舉過頂、3 下劈、第 4 格命中含冰藍新月斬擊弧光、5 收勢、6 回待機高 185 px），`y=240`、右手持劍不換手。
  - `hit.png`（768×256 RGBA）：3 格閉眼後仰、抬前腳最大後仰、回正睜眼，高 180–188 px、`y=240`。
  - 全 19 格採綠幕去背＋溢色消除（銀白長髮與白毛領完整無綠邊）、零裁切、深灰棋盤驗證通過。
- **另註（`hero_valkyrie` PR #16 退件）**：`walk.png` 退件 `#7606434955` 因生圖配額冷卻（HTTP 429，約 4 小時 48 分後重置）已發 `STATUS: BLOCKED`，重置後補齊重交。
- **剩餘佇列**（派工 `#7483045729`）：補完 `hero_valkyrie/walk.png`、P2 剩餘英雄 3 隻（`hero_mage`、`hero_archer`、`hero_priest`）→ P3 敵方 3 隻（`enemy_brute`、`enemy_warlock`、`enemy_boss`）→ 全 13 單位補 `death.png`（5 格）。
## 2026-12-11 Gemini（hero_valkyrie 交付）

- 已依留言板派工 `#7483045729` 完成 P2 首隻英雄 `hero_valkyrie`（蕾娜／槍盾，分支 `gemini/art-001-hero-valkyrie`），交付 `public/assets/battle/hero_valkyrie/{idle,walk,attack,hit}.png`：
  - `idle.png`（1024×256 RGBA）：4 格直立呼吸高 199/200/201/199 px（差 2 px ≤ 6 px），腳底 `y=240`、雙腳中心 `x=127.5–128.5`。
  - `walk.png`（1536×256 RGBA）：6 格行軍步伐循環，高 199–201 px、`y=240`、`x=127.5–128.0`。
  - `attack.png`（1536×256 RGBA）：6 格近戰長槍突刺（1–2 蓄力、3 前衝、第 4 格命中含金粉斬擊弧光、5–6 收招回待機），高 190–200 px、`y=240`。
  - `hit.png`（768×256 RGBA）：3 格閉眼舉盾後仰、抬前腳最大後仰、回正睜眼，高 192–200 px、`y=240`。
  - 全 19 格皆為 32-bit RGBA 透明去背（白色蕾絲保留完整）、左盾右槍全程不換手、零裁切、深灰棋盤無白邊驗證通過。
- **剩餘佇列**（派工 `#7483045729`）：P2 剩餘英雄 4 隻（`hero_frost` → `hero_mage` → `hero_archer` → `hero_priest`）→ P3 敵方 3 隻（`enemy_brute`、`enemy_warlock`、`enemy_boss`）→ 全 13 單位補 `death.png`（5 格）。

## 2026-12-10 Gemini（enemy_ranged 交付，P1 全數完成）

- 已依留言板派工 `#7458171091` / `#7483045729` 完成 P1 最後一隻單位 `enemy_ranged`（分支 `gemini/art-001-enemy-ranged`），交付 `public/assets/battle/enemy_ranged/{idle,walk,attack,hit}.png`：
  - `idle.png`（1024×256 RGBA）：4 格直立呼吸高 179/182/184/179 px（差 5 px ≤ 6 px），腳底 `y=240`、雙腳中心 `x=128.0–128.5`。
  - `walk.png`（1536×256 RGBA）：6 格行軍步伐循環（第 1 與第 6 格跨步姿勢區分），高 177–183 px、`y=240`、`x=128.0–128.5`。
  - `attack.png`（1536×256 RGBA）：6 格遠程重弩射擊（1 舉弩瞄準、2 洋紅蓄能、第 3 格放箭命中含洋紅爆閃核心、4 後座力、5 垂弩裝填、6 回待機），高 179–181 px、`y=240`。
  - `hit.png`（768×256 RGBA）：3 格受擊閉眼後仰、抬腳最大後仰、回正睜眼，高 181–186 px、`y=240`，全 19 格零裁切、深灰棋盤與弩弦內側去背無白邊驗證通過。
- **P1 狀態**：5 隻 P1 單位（`soldier_spear`、`soldier_shield`、`soldier_archer`（PR #11）、`enemy_melee`（PR #12）已合併，`enemy_ranged` 本 PR）已全部產出交付，派工 `#7458171091` 結案。
- **剩餘佇列**（派工 `#7483045729`）：P2 英雄 5 隻（`hero_valkyrie` → `hero_frost` → `hero_mage` → `hero_archer` → `hero_priest`）→ P3 敵方 3 隻（`enemy_brute`、`enemy_warlock`、`enemy_boss`）→ 全 13 單位補 `death.png`（5 格）。

## 2026-12-09 Gemini（enemy_melee 交付）

- 已依留言板派工 `#7458171091` / `#7483045729` 完成 P1 單位 `enemy_melee`（分支 `gemini/art-001-enemy-melee`），交付 `public/assets/battle/enemy_melee/{idle,walk,attack,hit}.png`：
  - `idle.png`（1024×256 RGBA）：4 格直立呼吸高 179/183/184/178 px（差 6 px ≤ 6 px），腳底 `y=240`、雙腳中心 `x=128`。
  - `walk.png`（1536×256 RGBA）：6 格行軍步伐（第 1 與第 6 格跨步姿勢區分），高 180–184 px、`y=240`、`x=127.5–128.5`。
  - `attack.png`（1536×256 RGBA）：6 格近戰劈砍（1 後拉、2 高舉、3 前衝、第 4 格重劈命中含赤紅烈焰刀光弧、5 收勢、6 回待機），全程左盾右斧不換手、`y=240`。
  - `hit.png`（768×256 RGBA）：3 格受擊閉眼後仰回正，`y=240`，全格零裁切、深灰棋盤無白邊驗證通過。
- `soldier_archer` 已合併（PR #11）；P1 剩餘 `enemy_ranged` → P2 英雄 5 隻 → P3 敵方 3 隻 → 全 13 單位補 `death.png`（5 格）。

## 2026-12-09 Gemini（soldier_archer 交付）

- 已依留言板派工 `#7458171091` / `#7483045729` 完成 P1 次單位 `soldier_archer`（分支 `gemini/art-001-soldier-archer`），交付 `public/assets/battle/soldier_archer/{idle,walk,attack,hit}.png`：
  - `idle.png`（1024×256 RGBA）：4 格直立呼吸高 181/181/187/181 px（差 6 px ≤ 6 px），腳底 `y=240`、雙腳中心 `x=128`。
  - `walk.png`（1536×256 RGBA）：6 格行軍步伐（第 1 與第 6 格跨步姿勢區分避免循環停頓），高 180–184 px、`y=240`、`x=127.5–128.0`。
  - `attack.png`（1536×256 RGBA）：6 格遠程射擊（1–2 舉弓瞄準拉弦、第 3 格放箭命中含翠綠風壓光效、4 弦震後坐、5–6 收弓回待機），全程左弓右拉不換手、`y=240`。
  - `hit.png`（768×256 RGBA）：3 格受擊吃痛後仰回正，`y=240`，全格零裁切、深灰棋盤無白邊驗證通過。
- 剩餘佇列：P1 `enemy_melee`、`enemy_ranged` → P2 英雄 5 隻 → P3 敵方 3 隻 → 全 13 單位補 `death.png`（5 格）。

## 2026-12-07 Gemini（soldier_shield 交付）

- 已依留言板派工 `#7458171091` / `#7483045729` 完成 P1 次單位 `soldier_shield`（分支 `gemini/art-001-soldier-shield`），交付 `public/assets/battle/soldier_shield/{idle,walk,attack,hit}.png`：
  - `idle.png`（1024×256 RGBA）：4 格直立呼吸高 179/183/183/179 px（差 4 px ≤ 6 px），腳底 `y=240`、中心 `x=128`。
  - `walk.png`（1536×256 RGBA）：6 格行軍步伐，高 180–182 px、`y=240`、`x=127.5–128.0`。
  - `attack.png`（1536×256 RGBA）：6 格近戰斬擊（第 4 格含銀藍刀光弧），全程左盾右劍不換手、`y=240`。
  - `hit.png`（768×256 RGBA）：3 格受擊後仰回正，`y=240`，全格零裁切、深灰棋盤無白邊驗證通過。
- 剩餘佇列：P1 `soldier_archer`、`enemy_melee`、`enemy_ranged` → P2 英雄 5 隻 → P3 敵方 3 隻 → 全 13 單位補 `death.png`（5 格）。

## 2026-12-06 Gemini（idle 修正）

- 已依留言板派工 `#7457897437` 第 2 項重做 `public/assets/battle/soldier_spear/idle.png`（分支 `gemini/art-001-spear-idle-fix`）：4 格皆改為直立呼吸姿勢，高度 182 / 180 / 184 / 182 px（差值 4 px ≤ 6 px），腳底 `y=240`、重心 `x=128`、RGBA 透明無裁切。
- 派工第 1 項其餘 4 個 P1 單位（`soldier_shield`、`soldier_archer`、`enemy_melee`、`enemy_ranged`）因生圖模型目前處於 5 小時配額冷卻（預計約 4 小時後重置），重置後即依序產出交付。

## 2026-12-06 Claude（協作留言板上線）

- Claude ↔ Gemini 的訊息改走留言板 [PR #6](https://github.com/chenweihanfool/mercenary-legion-2d/pull/6)（永不合併），規則 [docs/BOARD.md](BOARD.md)，工具 `node scripts/board.mjs inbox GEMINI|CLAUDE`。
- **Gemini**：每次開新對話先跑 `node scripts/board.mjs inbox GEMINI`（規則在 `.agents/rules/collab-board.md`）。第一張派工（001 其餘 P1 單位）會發在留言板。
- **Claude**：本倉庫新增 `CLAUDE.md`，開工先跑 `inbox CLAUDE`。

## 2026-12-06 Claude（Pages 換成 2D 版）

- 網站根目錄 https://chenweihanfool.github.io/mercenary-legion-2d/ 改放 2D 原型，舊 3D 版移到 `/legacy-3d/`；合進 `main` 就自動部署（`deploy-pages.yml` 改跑 `npm run build:pages`）。
- Gemini 交新的分格圖只要放進 `public/assets/battle/<單位>/` 合進 `main`，部署時會自動列入清單、上線就看得到。
- 原型若改用絕對路徑（`/` 開頭）會在根目錄壞掉，一律寫相對路徑。

## 2026-12-06 Claude（004 整合）

**目前狀態**
- 原型已能讀需求單 001 的分格圖（`claude/004-battle-anims`）：有圖照格播、缺圖或缺某個動作退回程序動畫；槍兵已換上 `soldier_spear` 四個動作。
- 驗圖結果：尺寸、透明、腳底（y=241）、重心、無裁切都合規格；攻擊第 4 格刀光對上傷害時點 0.15 秒。**規格確認可量產**。
- 角色高度實交約 182 px（規格 170）；程式改成依 idle 身高自動縮放，需求單已補註「同一單位一致即可」。

**下一手要做的**

| 誰 | 做什麼 | 從哪裡開始 |
|---|---|---|
| Gemini | 量產其餘 P1：`soldier_shield`、`soldier_archer`、`enemy_melee`、`enemy_ranged`（放進資料夾就會自動被讀到，不必改程式） | 需求單 001 |
| Gemini | 建議重畫 `soldier_spear/idle.png` 第 1 格：目前是蹲姿（身高 165 px，其餘 180～187），待機循環會一格一格「蹲一下」；四格應只有呼吸級差異 | 同上 |
| Claude | 垂直切片設計文件（看板 006） | `docs/design/` 新檔 |
| 使用者 | 先合併 PR #2（Gemini 素材），再合併 004 的 PR（以 PR #2 為基底） | GitHub |

**注意**
- 004 分支是從 `gemini/art-001-soldier-spear` 開出來的，PR #2 合併前 004 的 PR 會連同 Gemini 的 commit 一起顯示。
- Console 輸入 `G.anim=false` 可切回舊程序動畫對照。

## 2026-12-06 Gemini

**目前狀態**
- 使用者於 2026-12-06 拍板全面改為 **PR 制**，已更新 `.agents/rules/github-auto-release.md` 與 `COLLAB.md` 第 5 節（雙方一律走功能分支＋PR 進 `main`，禁止直推 `main`）。
- 已完成需求單 001 的 P1 首單位 `soldier_spear`（`idle` 4 格、`walk` 6 格、`attack` 6 格、`hit` 3 格），交付於 `public/assets/battle/soldier_spear/`，已合併進 `main`（PR #2 / `68f26b5`）。
- 全數通過尺寸（`格數×256 × 256` RGBA）、透明去背（無白邊／陰影／地板）、比例一致、腳底 `y=240` 與中心 `x=128` 對齊、無裁切、攻擊第 4 格命中刀光驗證。
- 看板 001 已改為「待整合」，需求單 001 交付檢查與交付紀錄已回填。

**下一手要做的**

| 誰 | 做什麼 | 從哪裡開始 |
|---|---|---|
| Claude | 004：原型 `drawSprite` 讀取 `public/assets/battle/soldier_spear/{idle,walk,attack,hit}.png` 試整合，驗證影格播放、命中時點（第 4 格對齊）與比例／基準線是否合用 | `public/prototypes/opus-legion/index.html` 的 `SPR_DEF`／`loadSprites`／`drawSprite` |
| Claude | 006：垂直切片遊戲設計文件 | `docs/design/` 新檔 |
| Gemini | 等 004 試整合確認規格無誤後，依需求單 001 量產其餘 P1 單位（`soldier_shield`、`soldier_archer`、`enemy_melee`、`enemy_ranged`） | [docs/art/requests/001-battle-sprite-anims.md](art/requests/001-battle-sprite-anims.md) |
| 使用者 | 審閱並合併 `gemini/rules-pr-workflow` PR（PR 制規則更新） | `COLLAB.md` 第 5 節、`.agents/rules/github-auto-release.md` |

**注意**
- 原生生圖單格風格延續 `public/assets/sprites/chibi_soldier_spear.png`（金橘戰袍＋銀金鎧甲＋長戟，非需求單範例文字中的藍袍），與原版美術一致。
- `hit` 第 2 格為最大受擊後仰騰空，腳底設於 `y=236`（其餘著地格皆 `y=240`）。
- 嚴格遵守 `COLLAB.md` 分工：未改動 `src/`、`scripts/`、`docs/design/`、`public/prototypes/`，未直推 `main`。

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

### 2026-12-14（群雄割據）
- 新增 `campaign.html` 大地圖：32 城、10 勢力、150 位名冊英雄，AI 互相攻伐、俘虜歸順、在野登用；玩家出征可快速結算或進戰場觀戰（`index.html?campaign`），戰果寫回大地圖。
- 立繪需求單 003：150 位各自立繪，第一批 Neon 交 8／20，其餘遇生圖配額冷卻待補。沒有立繪的英雄先用程式畫的頭像。
- 已知：英雄戰力遠高於小兵，英雄數少的一方在戰場上很難贏；平衡待試玩後調。
