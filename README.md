# 雅思聽寫

給 Android 手機使用的雅思聽寫練習網頁，可加到主畫面並離線使用。目前是 M0：真機測試頁。

線上版：https://ryanhu-tech.github.io/ielts-trainer/

這是公開 repo。作答紀錄只存在使用者的瀏覽器，匯出的備份檔（`ielts-backup-*`）不要放進來。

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

WSL 缺少瀏覽器的系統函式庫又不想用 sudo 時，可用 conda-forge 裝在獨立環境，再設定 `LD_LIBRARY_PATH` 執行 `npm run e2e`。

## 題目與音檔

題目在 `public/items.json`，全部是原創句子，不收錄官方或出版社的題目。

音檔由 [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)（Apache-2.0）在 CPU 上產生：

```bash
conda create -n ielts-tts -c conda-forge --override-channels python=3.12 ffmpeg
conda run -n ielts-tts pip install kokoro-onnx soundfile

# 模型放在 ~/.cache/ielts-tts
B=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
curl -fL --create-dirs -o ~/.cache/ielts-tts/kokoro-v1.0.onnx $B/kokoro-v1.0.onnx
curl -fL -o ~/.cache/ielts-tts/voices-v1.0.bin $B/voices-v1.0.bin

conda run -n ielts-tts python tools/make_audio.py          # 全部
conda run -n ielts-tts python tools/make_audio.py m0-001   # 指定題目
```

## 注意

- `github.io` 上同一帳號的專案共用同一個網站來源。快取名稱都要以 `ielts-trainer-` 開頭，清除時也只清自己的。
- 改了 `src/db.ts` 的資料結構就要提高版本號並寫升級步驟，手機上的舊紀錄不能遺失。
