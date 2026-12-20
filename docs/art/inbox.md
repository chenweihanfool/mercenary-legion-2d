# 美術收件匣：用網頁版 Gemini 補畫立繪

使用者 2026-12-20：網頁版 Gemini（gemini.google.com）有一整池額度沒在用，而且跟 AGY 分開算。所以需求單 003 的英雄立繪改成也能由**使用者在網頁版生圖**，生好的圖由腳本收進遊戲。這樣就不必一直等 Neon 內建生圖的 429 冷卻和 Colab 的 503。

工具：`scripts/art_inbox.py`（只用 Python 3＋Pillow）。收件匣是 repo 根目錄的 `art-inbox/`，不進 git，可以用 `--inbox <資料夾>` 換位置，例如直接指到下載資料夾。

## 步驟

1. **產生提示詞**：`python3 scripts/art_inbox.py todo 5`
   列出還沒畫的前 5 位英雄，每位附一段可以直接貼的提示詞，也會寫到 `art-inbox/prompts.md`。只要某幾批就加 `--batch 03 04`。
2. **在網頁版 Gemini 生圖**：每 3～5 位開一次新對話。新對話的第一位先上傳一兩張畫風參考圖（`public/assets/heroes/hero_valkyrie.jpg`、`hero_samurai.jpg`、`hero_dancer.jpg`），貼「新對話版」提示詞；同一串的後面幾位貼「接著畫版」。**不要拿同勢力已交的立繪當參考**，Gemini 會照抄臉和衣服。不滿意就在同一串請它重畫或修改。
   - 提示詞會依名冊的職業、性格、能力值和個人配色，替每位英雄固定挑出服裝款式、配色、臉型、年齡感、表情、姿勢（2026-12-20 使用者覺得立繪太像，改成這樣）。只看某一位就跑 `python3 scripts/art_inbox.py prompt h105`（加 `--next` 是接著畫版）。
3. **下載放進收件匣**：檔名裡要有英雄 id（例如 `h105.png`、`h105_v2.png` 都行）。
   懶得改檔名的話，照生圖順序下載，收的時候用 `--assign h105,h106,…`，腳本會照檔案修改時間由舊到新一一對應。
4. **收進遊戲**：先試跑 `python3 scripts/art_inbox.py ingest --dry-run`，沒問題就拿掉 `--dry-run` 再跑一次。腳本會：
   - 先切掉底部 4%，去掉角落可能有的浮水印（`--bottom-trim 0` 表示不切）；
   - 裁成 2:3（太寬就左右置中裁，太高就偏上裁、保住臉），縮成 640×960，存成 JPG，品質從 85 往下降到 ≤200KB 為止；
   - 存到批次清單寫的 `public/assets/heroes/roster/<id>.jpg`，原檔移到 `art-inbox/done/`；
   - 重做受影響批次的預覽拼圖 `docs/art/previews/003-batch-NN.jpg`（只要單獨重做就跑 `preview 04`）。
   有任何一張出問題時（檔名對不到 id、id 不在清單、重複、已經有圖）**整批都不處理**，先列出原因。要覆蓋已經有的圖就加 `--force`。
5. **交給 Claude 驗收**：跟 Claude 說「收件匣收好了」或「003 收了 h105–h110」。Claude 照需求單 003 的「交付檢查」看圖、回填交付紀錄、開 PR。

## 注意

- 網頁版生的圖都帶有看不見的 SynthID 浮水印，拿不掉，也不影響遊戲。看得見的角標浮水印由 `--bottom-trim` 切掉，切完還看得到就加大比例，或請 Gemini 重畫。
- 原圖寬度不到 640 時腳本會提示「有放大」，這種圖最好請 Gemini 重出大一點的。
- Google 條款寫明它不主張擁有生成的內容，但沒有另外為 Gemini 生圖發布商用授權書，圖也不保證只有你有。正式發行前要再確認一次。
