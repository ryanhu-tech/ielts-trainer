# IELTS Trainer 4-Phase Upgrade Checklist (2027-01-02)

## Phase 1: Japanese Anime Portraits, 5-Viseme Lip-Sync, VN Stage & 3-Tab Nav
- [x] Generate 3 Japanese anime master base busts (`elf`, `cat`, `human`) + 8 native expression edits (`blink`, `mouth-a`, `mouth-o`; `elf-mouth-a` grafted seamlessly from `human-mouth-a` due to HTTP 429 quota)
- [x] Build `tools/build_sprites.mjs` for chroma removal, despill, alignment, feathered local patch extraction, QA contact sheet
- [x] Visually inspect `scratch/chars-qa.png` (no box edges, halos, or drift)
- [x] Encode 12 compact WebP sprites into `public/chars/` (198.1 KB total)
- [x] Upgrade `src/looks.ts`, `src/face.ts` (`pickViseme`, 5-viseme audio-reactive lip-sync, 3-stage blink, emotes)
- [x] Upgrade `src/talk.ts` & `src/style.css` (VN bust cards & full-bleed frosted-glass dialogue stage)
- [x] Split navigation into 3 tabs (`今天 / 題庫 / 診斷`) across `index.html`, `src/home.ts`, `src/main.ts`, `src/style.css`
- [x] Update unit & E2E tests (`talk.test.ts`, `talk.spec.js`, `skills.spec.js`, `track.spec.js`, `m1.spec.js`)
- [x] Pass `typecheck`, `test` (120/120), `build` (12 `chars/*.webp` in `dist/sw.js`), and Playwright Chromium `e2e` (40/40)
- [x] Visually inspect updated Playwright screenshots (fixed `.nora` wrap and redundant `"Nora"` in speaking status)

## Phase 2: Listening Breakthrough & Acoustics
- [x] UK Postcode / Alphanumeric Blitz drill (`src/blitz.ts`, `tools/make_blitz_audio.py`, 38 British clips = 208.1 KB in `public/audio/blitz/`)
- [x] Track 30s active POS prediction tags (`.pos-tag` pills cycling 單數名/複數名/數字/人地名/動詞/形容; unpicked hidden during play)
- [x] `KeyLog` automaticity downgrade (`SLOW_FIRST_KEY_MS = 3500`, `HESITANT_BACKSPACES = 2` -> `shaky` + coaching note)
- [x] `distractor` grading cause (`src/grade.ts`, `src/schedule.ts`, `src/labels.ts`, `src/practice.ts`, `src/track.ts`, tagged in `episodes.json` & `tracks.json`)
- [x] Multi-accent tool `tools/make_accent_audio.py` ready for host `edge-tts` (`en-AU`/`en-NZ`/`en-IN` — `edge-tts` not installed in current conda env, no unprompted pip install)
- [x] `check_audio.py --write-focus` word timestamps (146/150 items written) & 2s 0.75x micro-shadowing (`#replay-focus`)
- [x] Mild room/PA acoustic DSP (`room_pa` in `tools/make_episode.py`, applied & Whisper-verified 12/12 `ok` on `t5` 165 WPM & `t6` 184 WPM; `speak.sample` speed raised to `0.94`)

## Phase 3: Output Loop, Speaking 4-3-2 & Writing Task 1
- [x] Unlock `schedule.ts` cross-modal target words (`listen -> write/speak` via `targetWordsFor` / `usedTargetWords` / `completeForm` in `src/tasks.ts`, wired in `skills.ts`, `talk.ts`, `main.ts`)
- [x] Speaking/writing fixes recycled to `spot` drills (`src/spot.ts`, wired into `題庫` tab when fixes exist)
- [x] Part 2 Gemini feedback (`#mark-speak`) & 4-3-2 fluency compression (`120s -> 90s -> 60s` with `#rounds-compare`)
- [x] Nora 7.0+ examiner pushback mode (`TalkMode = "friendly" | "exam7"`, `#talk-mode` toggle in `src/talk.ts`)
- [x] 6 inline-SVG/HTML Academic Task 1 (80w Overview) prompts (`src/task1.ts`, pure white charts, `mark` caps `answer <= 5.5` if Overview missing)
- [x] `checks.ts` 5 Mandarin-L1 slips (`although...but`, `because...so`, `very+verb`, `learn knowledge`, `open/close the light`)
- [x] `talk.ts` 1.2s inter-turn silence separator & `readAdvice` dedup/no-op drop
- [x] `pauses.ts` WPM & hesitation filler pause (`um/uh/er/you know`, excluding standalone `like`) tracking

## Phase 4: Adaptive Difficulty, Mobile Reading UX & Diagnostic Radar
- [x] Target Band Dial (`6.0 / 7.0 / 8.0` in `src/level.ts`, `#band-dial` in `src/records.ts`) + adaptive `playbackRate` (`adaptiveRate` in `src/practice.ts`)
- [x] Mobile Reading sticky mini-prompt bar (`#mini-q`), tap-to-highlight (`.sent.hl`), tap-evidence-first toggle (`#evidence-mode`)
- [x] Per-group reading `maxWords` (`readingGapGrade` in `src/tasks.ts`) & `read.ts` overlapping `evidence` fix (`markedRanges`)
- [x] `session.ts` `!e.repaired` filter in `planToday().due`
- [x] Diagnostic 4-skill radar page (`#radar` in `src/records.ts`, fixed rescued/open `"穩固中 ·"` distinction & speaking `talkSeconds ?? seconds` mixing)
- [x] Daily Anime Report Card canvas export (`src/card.ts`, `#share-card` & `#home-share-card` PNG export verified)
