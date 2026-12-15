# 003 立繪：派 AGY Neon 用內建生圖工具的任務單

主對話派工時把 `---` 以下當成 agy 的提示（`--model gemini-4-neon-medium --mode auto --print-timeout 3600s`，不開沙箱），把「本次清單」換成要畫的 id。可與 Colab 那一路（`003-colab-task.md`）同時跑，兩路的 id 不重疊；預覽拼圖由主對話事後統一重做，這一路不做。

---

你是美術生產者，用你**內建的生圖工具**畫英雄立繪（不要用 Colab）。工作目錄是一個 git worktree，**不要執行任何 git 指令**。用繁體中文回報。

## 本次清單
{{IDS}}

另一路 Colab 正在同一個資料夾畫別的 id：**只寫入本次清單的檔案**，不要碰其他 `public/assets/heroes/roster/*.jpg`，也不要動 `docs/art/previews/`。

## 任務
1. 先讀規格 `docs/art/requests/003-hero-portraits.md` 全文。每位的外觀描述在 `docs/art/requests/003-batch-NN.json`（用 id 找 prompt 與 file）。
2. 畫風參考：已交的 `public/assets/heroes/roster/*.jpg` 與 `public/assets/heroes/hero_*.jpg`（半寫實動漫厚塗、腰部以上 3/4 立繪、主題背景與光粒子）。照 prompt 的服裝主題、髮色髮型、眼睛顏色、武器、背景；同勢力的人臉、姿勢、構圖要明顯不同。不要文字、浮水印、邊框、裸露。
3. 用 python3（PIL）轉成 **640×960 JPG、品質 85、≤200KB**（比例不是 2:3 就置中裁切，臉留在上方 1/4～1/3），存到 json 的 `file` 路徑。
4. 逐張自查：尺寸、大小、髮色眼色武器、手指武器有無崩壞、有沒有兩張太像；不合格就重畫。
5. 生圖遇到配額冷卻（429/503）就等一下重試；等不到就交出已完成的，回報哪些 id 沒畫。

## 回報
完成的 id、每張尺寸與 KB、重畫紀錄、沒完成的 id 與原因。
