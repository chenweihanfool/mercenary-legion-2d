# 003 立繪：派 AGY Neon 用 Colab 補畫的任務單

主對話派工時把 `---` 以下當成 agy 的提示（`--model gemini-4-neon-medium --mode auto --print-timeout 5400s`，不開沙箱），並把「本次清單」換成要畫的 id。開機上限 65 分鐘（扣掉開機與載入模型約 20 分鐘，L4 一次約畫 8～9 張），所以一次派 9 張。

---

你是美術生產者，這次要用 Google Colab 的 GPU 畫圖（`colab` 指令已登入，可直接用），**不用你內建的生圖工具**。工作目錄是一個 git worktree，**不要執行任何 git 指令**。用繁體中文回報。

**跑指令的規則（不照做會被無人值守權限擋下、整次沒產出）**：`colab` 指令一次只跑一個，每次呼叫都以 `colab` 開頭（例如 `colab sessions`、`colab usage`、`colab new --gpu A100 -s portraits`、`colab exec -s portraits --timeout 600 -- …`）。不要用 `;`、`&&`、`|` 把它跟別的指令串在一起，也不要在前面加 `export`、`which`、`cd` 或 `PATH=`。`colab` 已在 PATH（`/home/chenweihan/.local/bin/colab`），不必查位置或版本。

## 本次清單
{{IDS}}

## 任務
- 每位的外觀描述在 `docs/art/requests/003-batch-NN.json`（id、file、prompt；用 id 在各批次檔裡找）；規格在 `docs/art/requests/003-hero-portraits.md`，先讀全文。
- 畫風要跟已交的立繪一致：`public/assets/heroes/roster/*.jpg`，以及 `public/assets/heroes/hero_*.jpg`（半寫實動漫厚塗、腰部以上 3/4 立繪、主題背景與光粒子）。
- 已交的圖不要動。

## Colab 做法（照順序，不必回來問）
1. 開機順序 A100 → G4 → L4：先 `colab new --gpu A100 -s portraits`；回 503（排不到，約 3 分鐘才失敗）就改 `--gpu G4`，再 503 就改 `--gpu L4`。session 名稱一律 `portraits`。
   - **三種都 503 時**：等 10 分鐘（`sleep 600`）再從 A100 重新試一輪，最多 3 輪。3 輪都排不到就回報，不要再試。
2. 模型：Qwen-Image-Edit-2509（diffusers `QwenImageEditPlusPipeline`，Apache 2.0、免登入）。各機型固定配法：
   - A100（40GB）：QuantStack GGUF **Q8_0** 的 transformer ＋ `enable_model_cpu_offload()`。
   - G4（96GB）：完整 bf16 `from_pretrained(...).to('cuda')`，不 offload。
   - L4（24GB）：QuantStack GGUF **Q6_K** ＋ `enable_model_cpu_offload()`。
   - **禁用** `enable_sequential_cpu_offload` 與 `enable_group_offload`（之前用它 20 分鐘出不了圖）。
3. 畫法：把一張已交的立繪當「畫風參考圖」輸入（挑同勢力或主題接近的；沒有就用 `hero_*.jpg`），英文提示寫清楚「same painting style, lighting and framing as the reference, but a completely different character」＋把 json 的中文描述翻成英文（服裝主題、髮色髮型、眼睛顏色、武器、背景）＋「waist-up 3/4 view, female, no text, no watermark, no border」。輸出約 832×1248（2:3）。
   - 如果 Edit 模型一直只把參考圖的人物改一點點（臉、髮型、姿勢太像參考圖），改用同系列文生圖 **Qwen-Image**（Apache 2.0，GGUF 同樣照機型選量化）純靠提示畫，提示裡把畫風寫詳細。
4. 長指令一律 `colab exec --timeout 600`。圖畫好就下載回本機。
5. **時限**：機器開機後 **55 分鐘起不再送新圖**，把已出的圖下載、`colab stop` 收尾（主對話在開機 65 分鐘時會強制關機，來不及下載的圖就白畫了）。
6. **停損**：模型載入後 10 分鐘內第一張圖沒出來，就 `colab stop -s portraits` 並回報原因。**單次預算上限 6 運算單元**（開始前、過程中用 `colab usage` 看），快到就停，交出已完成的。
7. 做完（或停損）**一定** `colab stop -s portraits`，再跑 `colab sessions` 確認沒有機器開著，並回報 `colab usage` 餘額。

## 交付
1. 用 python3（PIL）轉成 **640×960 JPG、品質 85、≤200KB**（比例不是 2:3 就置中裁切，臉留在上方 1/4～1/3），存到 json 的 `file` 路徑。
2. 本次清單涉及的每個批次都重做預覽拼圖 `docs/art/previews/003-batch-NN.jpg`：該批 20 位全部，5 欄網格，每張下方標 id 與名字；沒畫成的格子標「待補畫」。
3. 逐張自查：尺寸、大小、髮色眼色武器是否符合、手指武器有無崩壞、有沒有跟參考圖或彼此太像、無文字浮水印裸露；不合格就重畫（在預算內）。

## 回報
完成的 id、每張尺寸與 KB、用了哪台機器與哪個模型／量化、每張大約花多久、用 Edit 還是文生圖、重畫紀錄、沒完成的 id 與原因、最後 `colab sessions` 與 `colab usage` 的輸出。
