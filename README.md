# 雅思練習

給手機使用的雅思練習網頁，可加到主畫面並離線使用。

- **每天一小份**：首頁一次只排一關，5 到 15 分鐘（自行估計）；一集分 5 天做完。
- **連續劇 6 集，每集四關**：聽（5 段填空）、讀（一篇長文分前後兩次）、說（準備 1 分鐘、說 2 分鐘）、寫（一段 80 字，接上 Gemini 可直接批改）。
- **閱讀測驗 6 篇，共 80 題**：約 4,800 字，三篇一組，由簡單到難，題型有是非、配對標題、段落配對、選擇、填空和配對句尾。平常分兩次做，各 10 分鐘；也可以整篇計時 20 分鐘。做到一半會保存。難度是自行估計，不換算級分。
- **連續聽 6 段**：一段錄音填 6 格，只播一次，逐段加快。答案多是容易拼錯的字；對完可以看字重聽，並調快慢。
- **和 Nora 說英文**：會動的人物（妖精、貓族、眼鏡老師三種外型，全是程式畫的 SVG，在 `src/looks.ts`）依口說 Part 1、Part 3 問 6 題，嘴型跟著聲音。試玩用預錄題目，不用設定；填入自己的 Gemini 金鑰後，她會聽懂並回應，結束時列兩個最該改的地方。
- **單句聽寫 150 題**：錯的會排進複習。
- 每集的口說只分析停頓。寫作不用金鑰時只抓固定規則的小錯；接上 Gemini 後給四項估計分數、內容建議、最該改的兩句和其他小錯，分數未和真人評分對照過。
- 四關都做完後，貼上同伴的代碼就能開下一集，沒有同伴則 2 天後自動開。

線上版：https://ryanhu-tech.github.io/ielts-trainer/

這是公開 repo。作答紀錄只存在使用者的瀏覽器，匯出的備份檔（`ielts-backup-*`）不要放進來。

## Gemini：對話與作文批改

- 手機直接連 Google（`src/gemini.ts`）：對話用 `gemini-live-1`，結束後用 `gemini-3.8-flash` 聽錄音給建議，作文也由它批改。引用的句子若不在原文裡會丟掉。沒有後端。
- 金鑰由使用者自己申請，只存在那支手機的 localStorage，不進備份，**也不能寫進這個公開 repo**。同一個 `github.io` 網域下的其他專案讀得到，所以那裡不要放別人的程式。
- 免費額度的內容會被 Google 用來改進產品，也可能有真人審閱；須年滿 18 歲。
- 換掉試玩題目後，重跑 `tools/make_talk.py`。

## 開發

```bash
npm install
npm run dev          # 本機開發，沒有離線功能
npm test             # 單元測試
npm run typecheck
npm run build        # 輸出到 dist/，並產生 sw.js
npm run e2e          # 先 build；需要 npx playwright install chromium-headless-shell
```

推到 `main` 會自動測試並部署到 GitHub Pages。

`ENGINE=webkit npm run e2e` 用 Safari 引擎模擬 iPhone 跑同一套測試；`BROWSER_PATH` 可指定瀏覽器執行檔。

iPhone 引擎在 WSL 需要一個啟動檔補上函式庫路徑，這台放在 `~/.cache/ielts-webkit/webkit.sh`。

用 `PULSE_SERVER=unix:/nonexistent` 跑，聲音就不經過 Windows；連續跑很久時，Windows 那邊的音效會讓測試不穩。

WSL 缺少瀏覽器的系統函式庫又不想用 sudo 時，可用 conda-forge 裝在獨立環境，再設定 `LD_LIBRARY_PATH` 執行 `npm run e2e`。

## 題目與音檔

題目在 `public/items.json`、`public/episodes.json`、`public/tracks.json` 和 `public/talks.json`，全部是原創句子，不收錄官方或出版社的題目。

出題時：

- `accepted` 第一個是標準答案，用英式拼法。常見的美式拼法由 `src/spelling.ts` 自動接受。
- 聽起來像但意思不同的字放 `confusables`，詞形變化放 `forms`。
- 中文寫在 `zh`（整句）和 `wordZh`（要填的字），答題後才顯示；答案是純數字時不寫 `wordZh`。
- 文字和念法不同時（金額、日期），念法寫在 `speech`。

音檔由 [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)（Apache-2.0）在 CPU 上產生：

```bash
conda create -n ielts-tts -c conda-forge --override-channels python=3.12 ffmpeg
conda run -n ielts-tts pip install kokoro-onnx soundfile faster-whisper

# 模型放在 ~/.cache/ielts-tts
B=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
curl -fL --create-dirs -o ~/.cache/ielts-tts/kokoro-v1.0.onnx $B/kokoro-v1.0.onnx
curl -fL -o ~/.cache/ielts-tts/voices-v1.0.bin $B/voices-v1.0.bin

conda run -n ielts-tts python tools/make_audio.py          # 全部
conda run -n ielts-tts python tools/make_audio.py m1-001   # 指定題目
conda run -n ielts-tts python tools/make_episode.py ep2 t1 # 指定集數（故事與口說示範）或連續聽的段落，音效也在這裡合成；不寫就全部重做
conda run -n ielts-tts python tools/check_audio.py         # 語音辨識回聽，答案字沒聽到會標 CHECK
```

## 注意

- `github.io` 上同一帳號的專案共用同一個網站來源。快取名稱都要以 `ielts-trainer-` 開頭，清除時也只清自己的。
- 改了 `src/db.ts` 的資料結構就要提高版本號並寫升級步驟，手機上的舊紀錄不能遺失。
