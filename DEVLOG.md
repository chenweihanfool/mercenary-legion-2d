# 女神傭兵團・開發日誌 (DEVLOG)

記錄《女神傭兵團》（`mercenary-legion-2d`）從零開始到 **PixiJS v8 WebGPU 千人會戰** 的開發歷程。

- **長期願景**：傭兵接委託起家 → 招兵買馬與系統覺醒 → 官爵分封（官位越高帶兵上限越多、20+ 英雄獨立個性 AI）→ 三國志式 SLG 攻城掠地、分封城主太守、500 vs 500 統一大陸。
- **技術棧**：HTML (React + TypeScript) ＋ PixiJS v8（WebGPU 優先／WebGL2 自動降級）＋ `SpatialGrid` $O(N)$ 模擬引擎。

## 標準紀錄格式範本
```markdown
### [版本號] 標題
- **日期**：YYYY-MM-DD HH:MM
- **做了什麼**：...
- **卡在哪**：...
- **下一步**：...
- **commit**：`hash`
```

---

## 📅 開發歷程紀錄

### [v0.1.0] 核心循環 MVP 雛形
- **日期**：2026-11-29 13:46
- **做了什麼**：建立 React + TypeScript + Vite + HTML5 Canvas 架構；產出 3 位韓系 2.5D 厚塗女英雄立繪（蕾娜、瑟琳娜、艾莉亞），完成基礎 5 關委託、酒館招募、兵營與 `localStorage` 存檔。
- **卡在哪**：初始兵力規模較小，戰場上單位只有純幾何色塊／單張靜態圖，缺乏軍團臨場感。
- **下一步**：製作統一風格的 Q 版戰鬥小人，擴編為多小隊 60 vs 60 軍團戰與寬幅戰場。
- **commit**：`b8528a6`

### [v0.2.0 ~ v0.2.1] 9 套 Q 版戰鬥小人 ＋ 60 vs 60 三小隊與一鍵編隊
- **日期**：2026-11-29 14:13 ~ 14:20
- **做了什麼**：產出並去背全 9 套韓系 2.5D Q 版小人（3 女英雄、3 我方士兵、3 敵軍）；升級為 3 小隊 × 20 人（最高 12 英雄 + 48 士兵 = 60 vs 60）、1800px 寬戰場、自動前線鏡頭、頂部雷達與兵營一鍵派駐英雄功能。
- **卡在哪**：靜態小人直接移動缺乏動態打擊感，且兵營指派英雄的操作需要更直覺的空位點擊。
- **下一步**：補齊一鍵編隊快捷列，並為戰鬥小人加入動畫幀與粒子特效。
- **commit**：`21a5572`, `b59e840`

### [v0.3.0 ~ v0.3.4] 粒子打擊感 ＋ 60fps 三段式 2D 骨骼奔跑動畫 ＋ CI 自動發布
- **日期**：2026-11-29 14:27 ~ 14:54
- **做了什麼**：實作揚塵、火花與攻擊殘影特效；將 9 套 Q 版小人拆分為「上半身＋前腳＋後腳」三段式 2D 骨骼（768×256），由程式即時驅動 D 型正向抬腳跨步與四拍節奏，並設定 GitHub Actions 推送 `v*` 標籤自動發布 Release。
- **卡在哪**：初期直接做彈跳縮放顯得生硬，拆骨骼後又遇到後腳抬腳方向反了（`liftY` 被樞軸抵銷）以及前後靴子朝向不一致的問題。
- **下一步**：修正 `liftY` 套用方式與靴子方向，並開始加入爽劇系統特性與領地建設系統。
- **commit**：`bac0b45`, `d6b357f`, `ff304e9`, `d1d6a6b`, `d31a87b`, `0f363f4`

### [v0.4.0 ~ v0.4.1] 系統覺醒 3 選 1 金手指 ＋ 領地建設 ＋ 雙腳正向修正
- **日期**：2026-11-29 15:06 ~ 15:17
- **做了什麼**：新增開局【女神領主系統】3 選 1 金手指天賦與系統播報條、建材／魔晶資源與 4 大領地建築、據點征服永久稅收、首頁版本號與更新歷程視窗，並鏡像修正全 9 套骨骼左右靴子統一朝右奔跑。
- **卡在哪**：後腳原本沿用朝左素材導致奔跑時鞋尖方向怪異，需重新鏡像切件並整理法師長袍與士兵靴子殘影。
- **下一步**：重構戰場為 2.5D 斜俯視戰術沙盤，擴充 5 大兵種物理演出與新英雄。
- **commit**：`a63af2a`, `5a0327b`

### [v0.5.0 ~ v0.5.1] 2.5D 斜俯視戰術沙盤 ＋ 5 兵種物理 ＋ 芙蕾雅登場 ＋ 動態立繪
- **日期**：2026-11-29 16:47
- **做了什麼**：重構為 1800×1040 2.5D 斜俯視戰場與真實垂直高度軸（`z` 軸擊飛）；實作戰前拖曳佈陣／據點目標／作戰方針、5 大兵種物理演出（盾反箭矢、騎兵衝鋒、長槍破甲、重劍暴擊、弓手齊射）、Web Audio 音效、士氣與 MVP 統計、2.5D 偽 Live2D 動態立繪（`LivePortrait`）及第 4 位騎兵女將「芙蕾雅」，並將引擎拆分為 `BattleEngine` / `BattleRenderer` / `BattleAudio` / `BattleTypes`。
- **卡在哪**：單檔 `BattleEngine.ts` 過於龐大需模組拆檔；當時生圖尚未補齊，騎兵女將「芙蕾雅」與重裝騎兵先以純程式 SVG 佔位圖頂替。
- **下一步**：補做角色屬性詳情頁，之後進一步擴充女英雄陣容與敵方收服機制。
- **commit**：`ad2d670`

### [v0.5.2] 角色屬性詳情頁（雷達圖／技能／檔案語錄）
- **日期**：2026-11-29 17:01
- **做了什麼**：實作 [HeroDetailModal.tsx](src/components/HeroDetailModal.tsx) 與 [heroLore.ts](src/data/heroLore.ts)，整合動態立繪、戰力與升級預覽條、六角資質雷達圖（S～D 評級）、加成來源清單、技能與檔案語錄，支援 `←`/`→`/`Esc` 與直接訓練派駐。
- **卡在哪**：本機 Chrome 未開啟遠端偵錯（`DevToolsActivePort` 缺失）導致無法自動截圖驗證；另外被動天賦目前先作為介面檔案呈現，尚未全數實裝進戰鬥引擎。
- **下一步**：生成第 5～7 位新女英雄美術並補齊騎兵正式立繪，實作敵方女將魅力收服事件。
- **commit**：`7f9964d`

### [v0.6.0] 7 位女神集結 ＋ 敵方女將魅力收服 ＋ 芙蕾雅厚塗升級
- **日期**：2026-11-29 21:29
- **做了什麼**：生成並去背第 5～7 位韓系厚塗女英雄與 3 段骨骼小人——聖光大祭司「賽拉菲娜」（補師治療 AI）、暗月雙刃「影璃」（切後排高爆刺客 AI）、極北冰霜女將軍「艾絲蒂爾」（全場冰凍控場）；同時將「芙蕾雅」SVG 升級為韓系厚塗立繪與騎乘白馬去背 PNG，並新增第 6 關【霜翼要塞】與【系統魅力收服】入隊事件。
- **卡在哪**：Python 自動切腳部骨骼時初始裁切框連到披風與裙擺碎角，改用連通分量演算法精準隔離最底部的右向靴子後解決。
- **下一步**：評估 HTML 架構長期擴展至 500 vs 500 千人戰與三國志式 SLG 的可行性，決定是否升級渲染底座。
- **commit**：`77e6d8a`

### [v0.7.0] PixiJS v8 WebGPU 引擎重構 ＋ SpatialGrid ＋ 500 vs 500 千人壓測底座
- **日期**：2026-11-29 21:49
- **做了什麼**：確立「React 做 UI/SLG ＋ PixiJS v8 做 GPU 戰場」路線；安裝 `pixi.js` v8.23.0 並實作 [PixiBattleRenderer.ts](src/engine/PixiBattleRenderer.ts)（WebGPU 優先、自動降級 WebGL2、GPU 物件池、`tint` 閃白與 FPS 監控）；新增 [SpatialGrid.ts](src/engine/SpatialGrid.ts) 將碰撞／索敵／投射物降至 $O(N)$；新增第 7 關【500 vs 500 千人軍團大決戰】壓測模式並重寫長期 `ROADMAP.md`。
- **卡在哪**：原本 HTML5 2D Canvas 的 `ctx.filter` 與 $O(N^2)$ 碰撞迴圈在大規模軍團下效能無法負荷，必須整層抽換為 GPU 批次渲染與空間網格，並同步修正 `autoDensity` 造成的 canvas 尺寸覆蓋問題。
- **下一步**：啟動本地伺服器進行 500 vs 500 實機試玩，針對千人畫面手感與戰術深度進行調校。
- **commit**：`0344b7f`

### [v0.7.1] 千人防震與比例重調 ＋ 騎兵正式動畫 ＋ 隨機據點 ／ 佯攻包圍 ／ 被包圍 Debuff
- **日期**：2026-11-29 22:22
- **做了什麼**：實機試玩後一次修正 7 大問題——大場面震屏／頓幀節流；千人場縮小士兵（`34px`）並放大英雄（`84~94px`）加雙層脈動光環與自適應名牌；生成重裝騎兵去背 PNG 並實作四拍躍起奔馳動畫；每場隨機分布 4～5 處據點（支援「重骰據點」）與「路線節點指令筆刷」（主攻／佯攻誘敵／側翼包圍／固守）；實作【被包圍】Debuff（雙向夾擊降防降攻增傷減速）與獨立 [CombatFormula.ts](src/engine/CombatFormula.ts) 傷害公式（下修我方攻擊）。
- **卡在哪**：試玩時發現千人場小兵暴擊不斷震屏導致畫面劇烈抖動、重裝騎兵仍為靜態 SVG 佔位、全場小兵擠滿導致英雄難辨識、固定 3 據點路線單調且我方傷害過高還沒包圍就結束戰鬥。
- **下一步**：修正試玩截圖反映的「操作面板位於畫布下方導致需來回上下捲動」問題，並討論英雄連續動作幀與額度消耗方案。
- **commit**：`ead8ed3`

### [v0.7.2] 戰場單屏零捲動左右同屏佈局
- **日期**：2026-11-29 22:34
- **做了什麼**：進入戰鬥時隱藏大廳頂欄與播報條，將頁面鎖定為 `100vh` 零捲動；在 [BattleView.tsx](src/components/BattleView.tsx) 與 [index.css](src/index.css) 改為「左側自適應 `1080:600` 戰場畫布 ＋ 右側 `340px` 同屏戰術側欄」，開戰後原位切換小隊狀態與英雄奧義條，並修正「重骰據點」按鈕點擊穿透與座標換算。
- **卡在哪**：原本戰場下方接續龐大佈陣區與觀戰卡片，導致玩家佈陣與觀戰必須反覆上下捲動畫面，且提示條 `pointer-events: none` 讓內嵌按鈕點不到。
- **下一步**：以女武神「蕾娜」實測 1 張「2×2 四格關鍵姿勢精靈表」，驗證低額度消耗下的連續動作效果。
- **commit**：`99aca46`

### [v0.7.x 實測] 蕾娜 2×2 動作精靈表生圖實測（額度觸頂）
- **日期**：2026-11-29 22:38
- **做了什麼**：擬定「1 張生圖產出 2×2 動作表（待機／衝刺／突刺／奧義）＋ Python 自動切格對齊」方案並嘗試為蕾娜發起第 1 張測試生成。
- **卡在哪**：當日稍早已完成 9 張韓系 2.5D 新圖（賽拉菲娜、影璃、艾絲蒂爾、芙蕾雅、重裝騎兵），再次呼叫生圖模型時觸發 `HTTP 429 RESOURCE_EXHAUSTED`（配額約 3 小時 44 分鐘後重置），未產生檔案。
- **下一步**：等待生圖額度重置後補測蕾娜 2×2 動作表，或先以 0 生圖額度推進 **v0.8.0（官爵分封帶兵上限 ＋ 英雄獨立個性 AI ＋ SLG 大陸地圖初版）**。
- **commit**：無（未更動程式碼）

### [v0.8.0] 3 位異域風格新女將 ＋ 2×2 關鍵影格動作管線 ＋ 寫實慢節奏戰場與 2.5D 建築營寨
- **日期**：2026-11-30 20:30
- **做了什麼**：
  1. 新增 3 位不同文化風格女英雄（共 10 位）：東方戰國劍姬「千鶴」、絲路敦煌舞姬「霓裳」、維多利亞蒸氣炮姬「維多利亞」，補齊立繪、Q 版小人、資質/語錄與 `LivePortrait` 專屬氛圍粒子。
  2. 完成 [scripts/slice_keyframe_sheet.py](scripts/slice_keyframe_sheet.py)（邊緣泛白洪水去背、動態空白中線切割、腳底基準線統一對齊），產出並實裝蕾娜、千鶴、霓裳、維多利亞 4 套 `1024×256` 四態關鍵影格動作表（`idle`/`run`/`attack`/`skill`），搭配 `PixiBattleRenderer` 蓄力擠壓與雙層奧義殘影。
  3. 戰鬥寫實與單機節奏打磨：下調基準步調（`0.56`）與全域傷害係數、啟用兵種剋制、實裝千鶴心眼彈反／蕾娜不屈誓約／艾莉亞鷹眼／瑟琳娜魔力沸騰被動；新增 `BattleView` 空白鍵暫停、`0.25x~2x` 調速、手動/自動奧義、3 種戰場臨場號令（突擊／固守／齊射）與持久戰痕（遺落盾劍、血跡、冰晶紋、馬蹄印、360 支插地箭矢與彈道拖尾）。
  4. 場景與營寨美術升級：新增 [TerrainArtRenderer.ts](src/engine/TerrainArtRenderer.ts) 與 [CampArtRenderer.ts](src/engine/CampArtRenderer.ts)，繪製手繪質感三種主題戰場（溪流木橋、古道石碑、熔岩裂谷、樹林與草叢）、5 大 2.5D 建築營寨（含新增「野戰鍛爐」暴擊破甲加成）與天候光影氛圍層。
- **卡在哪**：生成「維多利亞」關鍵影格第 3 輪精修時觸及單日生圖配額上限（HTTP 429），改以完整無裁切之 v2 版切圖上線。
- **下一步**：實戰試玩驗證各新英雄數值與寫實節奏，後續推進官爵分封制度與 SLG 大陸地圖。
- **commit**：`81b3eb8`

### [v0.9.0] 戰場真 3D 化（Three.js PBR 地形／360° 關節小人與 10 位 3D 女英雄／3D 建築營寨）
- **日期**：2026-11-30 21:00
- **做了什麼**：
  1. 安裝 `three` 與 `@types/three`，實作 [ThreeTerrainBuilder.ts](src/engine/ThreeTerrainBuilder.ts)（高低起伏地形網格、河道／熔岩裂隙、3 座 3D 木石橋樑、實例化 3D 樹林／石柱／山崖）。
  2. 實作 [ThreeCampBuilder.ts](src/engine/ThreeCampBuilder.ts)，將 5 大功能性營寨改為真 3D 建築群、3D 頂點波浪軍旗與動態點光源。
  3. 實作 [ThreeUnitSystem.ts](src/engine/ThreeUnitSystem.ts) 與 [ThreeBattleRenderer.ts](src/engine/ThreeBattleRenderer.ts)，以 GPU `InstancedMesh` 驅動全兵種 5.5 頭身 3D 無縫關節小人與四足戰馬，為全 10 位女英雄與首領建置專屬 3D 造型與 360° 動作，並實作 `2048×2048` 太陽光影、透視射線佈陣與「俯視沙盤 / 貼地寫實」視角切換（保留 2.5D 韓系立繪作大招切入）。
- **卡在哪**：無。
- **下一步**：實戰測試 3D 視角流暢度與千人會戰張力，後續接入官爵分封與 SLG 大陸地圖。
- **commit**：`9f9583a`

### [v0.9.5] HD-2D 黃金混合升級（PBR 金屬木石貼圖＋HDRI 反射＋韓系厚塗女英雄回歸 3D 戰場）
- **日期**：2026-11-30 21:22
- **做了什麼**：
  1. 新增 [ThreePbrTextures.ts](src/engine/ThreePbrTextures.ts)：程序化產製鋼甲鎖子甲、盾牌徽記、織布、砌石磚塊、木板與軍帳帆布之 Albedo＋Bump 法線貼圖，並實作 `PMREMGenerator` 主題 HDRI 天空反射貼圖。
  2. 將 PBR 貼圖套用至 3D 橋樑、石柱、營寨建築與千人實例化士兵鎧甲／盾牌／武器，使金屬甲冑與盾面呈現真實環境反光。
  3. 於 [ThreeUnitSystem.ts](src/engine/ThreeUnitSystem.ts) 與 [ThreeBattleRenderer.ts](src/engine/ThreeBattleRenderer.ts) 實作 HD-2D 混合方案：全 10 位女英雄與敵方首領使用韓系 2.5D 厚塗原畫（含 4 態關鍵影格與雙層 3D 殘影），支援圓柱對齊鏡頭、雙面真實輪廓陰影投射、3D 火光／陽光受光與零斷腳切件。
- **卡在哪**：無。
- **下一步**：實戰試玩確認 HD-2D 女英雄與 PBR 士兵的視覺融合度。
- **commit**：`65a3ebb`

### [v0.10.0] 暗黑寫實光影管線（Post-Processing＋濕潤地形薄霧）＆ .glb 真 3D 骨骼熱插拔
- **日期**：2026-11-30 21:40
- **做了什麼**：
  1. 升級 [ThreeBattleRenderer.ts](src/engine/ThreeBattleRenderer.ts) 與 [BattleView.tsx](src/components/BattleView.tsx)：建置 `EffectComposer` + `UnrealBloomPass` + `OutputPass` + 自研 `DiabloGradeShader`（冷陰影／暖高光分色、電影暗角、膠片微噪點），加入前線交鋒 (`clashLight`) 與奧義法術 (`fxLight`) 動態點光源，並提供頂部「暗黑寫實 / 經典明亮」即時切換。
  2. 升級 [ThreePbrTextures.ts](src/engine/ThreePbrTextures.ts)、[ThreeTerrainBuilder.ts](src/engine/ThreeTerrainBuilder.ts) 與 [ThreeCampBuilder.ts](src/engine/ThreeCampBuilder.ts)：新增地面積水與濕土粗糙度貼圖 (`roughnessMap`)、16–24 層緩慢流動山谷薄霧 (`mistGroup`)、低調深色高對比暗黑 HDRI 與強化火盆／鍛爐點光源。
  3. 新增 [ThreeGltfRegistry.ts](src/engine/ThreeGltfRegistry.ts)、[public/assets/models/manifest.json](public/assets/models/manifest.json) 與 [public/assets/models/README.md](public/assets/models/README.md)，並整合至 [ThreeUnitSystem.ts](src/engine/ThreeUnitSystem.ts)：支援免改程式碼熱插拔 `.glb` 骨骼 3D 模型（`GLTFLoader` + `SkeletonUtils` + 自動身高縮放與動作模糊配對），同時調高鋼甲反光與 HD-2D 立牌暗影自發光邊緣補償，確保 500v500 維持 GPU Instancing 高幀率。
- **卡在哪**：無。
- **下一步**：實戰試玩驗證暗黑模式與亮暗切換張力；可選以 Tripo3D／Mixamo 產出 1～2 位主力英雄 `.glb` 測試熱插拔管線，後續推進官爵分封與 SLG 大陸地圖。
- **commit**：`84d60c7`

### [v0.10.5] 恢復清亮 MSAA 3D 光影＆「蕾娜」Meshy 真 3D 骨骼模型實戰登場
- **日期**：2026-11-30 22:32
- **做了什麼**：
  1. 依試玩回饋調整 [ThreeBattleRenderer.ts](src/engine/ThreeBattleRenderer.ts) 與 [BattleView.tsx](src/components/BattleView.tsx)：移除暗黑後製調色濾鏡／壓暗山谷霧／氣氛切換鈕，回歸原生 WebGL MSAA 直出與清晰明亮的 `applyThemeLighting()`（`HD-2D 3D`）。
  2. 透過 Meshy AI 產出首位真 3D 女英雄「蕾娜（`hero_valkyrie`）」：以 [hero_valkyrie.jpg](public/assets/heroes/hero_valkyrie.jpg) 產出全身正面 T-Pose 基準圖，再透過 `image_to_3d`（`meshy-t2.5` + `meshy-n1`，`15000` 面、`t-pose`）與 `rig_model` 自動綁定人形骨架並下載 [hero_valkyrie_walk.glb](public/assets/models/hero_valkyrie_walk.glb) 與 [hero_valkyrie_run.glb](public/assets/models/hero_valkyrie_run.glb)。
  3. 升級 [ThreeGltfRegistry.ts](src/engine/ThreeGltfRegistry.ts)、[ThreeUnitSystem.ts](src/engine/ThreeUnitSystem.ts) 與 [manifest.json](public/assets/models/manifest.json)：實作 `runUrl` 並聯預載、缺失 Idle/Attack/Skill/Death 軌跡之緩動與程式動作回饋、英雄光環及 `envMapIntensity` 亮度補強，使蕾娜進戰場直接以真 3D 骨骼模型作戰。
- **卡在哪**：Meshy `rig_model` 自動偵測骨架時因模型飄帶／高馬尾左右不對稱而略有微歪；若於實戰近景視角觀察仍覺得明顯，之後可將原未綁骨模型匯入 Mixamo 手動點 6 關節重綁免費修正。
- **下一步**：進遊戲測試蕾娜真 3D 模型於「貼地寫實 / 俯視沙盤」視角中的體感與動作流暢度，決定是否維持 Meshy 綁骨或用 Mixamo 重綁，後續依此流程擴展其他女英雄與士兵。
- **commit**：待推送 `v0.10.5`

### [v0.14.0] 戰場物理重量感重構、據點佔領防閃爍修正 ＆ Three.js GLSL 爆破冰凍特效升級
- **日期**：2026-12-03 22:15
- **做了什麼**：
  1. 徹底診斷並修復英雄佔領據點原地閃爍前後震盪：在 [BattleEngine.ts](src/engine/BattleEngine.ts) 實作據點外圍站位槽位（`getControlPointSlot`，避開中心建築幾何並穩定分佈在佔領半徑內）、駐點滯後鎖定（`isParkedAtPoint`）、接戰滯後緩衝（`engageLatchTimer`）、短距離步伐夾限與建築防穿模推離。
  2. 預設速度改為 `1x` 並全面重建戰場節奏與物理重量感：調整 `BASE_BATTLE_PACE = 0.38`，新增單位品質（`mass`）、水平加減速度慣性（`moveVx`/`moveVy`）、轉向角速度限制、騎兵轉彎側傾與前傾動量（[ThreeUnitSystem.ts](src/engine/ThreeUnitSystem.ts)）、質量加權碰撞分離／擊飛阻力，以及 [ThreeGltfRegistry.ts](src/engine/ThreeGltfRegistry.ts) 步頻與地面實際移速動態同步。
  3. 新增 [ThreeSpellVfx.ts](src/engine/ThreeSpellVfx.ts) 並升級 [ThreeBattleRenderer.ts](src/engine/ThreeBattleRenderer.ts)：自研 GLSL 3D 噪聲熔岩火球爆破（高對比高溫核心→火焰渦流→冷卻黑煙）、半透明衝擊波穹頂、地面熱浪衝擊環、Voronoi 碎裂永凍冰場 Shader、三棱冰晶柱 Fresnel 折射材質、敵軍結凍冰封狀態（`freezeTimer`＋冰晶囚籠＋碎冰飛濺），並將粒子球升級為面向鏡頭柔霧雲團／放射狀焦痕貼圖。
- **卡在哪**：初版 GLSL 爆破火球在戰術遠景下對比偏柔和，且白熾衝擊柱與硬邊圓環搶奪視線；補入片段著色器高頻 3D FBM 渦流對比並將 `ringPool`／`pillarCorePool` 全面改為 Shader 漸層發光環後解決。
- **下一步**：實機長期遊玩觀察 `1x` 節奏與後續 SLG 大陸地圖推進。
- **commit**：`v0.14.0`

---

## 📝 日記筆記摘要

- **架構決策**：HTML/React 負責 RPG／SLG 複雜介面＋ Three.js 真 3D 負責千人戰場（保留 2.5D 韓系立繪做角色養成與奧義切入），徹底解決 2D 紙片感與斷腳骨骼問題。
- **生圖省流策略**：小兵維持單張 3 段骨骼（34px 看不出多幀差異），所有動作精靈表（每人僅需 1 張 2×2）集中投資在主角女英雄群上。
