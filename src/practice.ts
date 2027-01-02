import type { Backup } from "./backup";
import { save } from "./db";
import { attempt as guarded, h, message, monthDay, toast } from "./dom";
import { closest, compareLetters, grade, isNumber, type Letter } from "./grade";
import { dialogue, type Person } from "./episode";
import { mountKeyboard } from "./keyboard";
import { KeyLog } from "./keylog";
import { describe } from "./labels";
import { adaptiveRate, bandProfile } from "./level";
import { addDays, type Confidence, type ErrorType, errorType, HESITANT_BACKSPACES, nextError, outcome, SLOW_FIRST_KEY_MS } from "./schedule";
import { type Attempt, type ErrorRecord, type Item, type KeyboardMode, type Question, scored, taipeiDay, withRetry } from "./session";
import { LEAD, toWav, withLead } from "./sound";

const CLIP_RATE = 24000; // what tools/make_audio.py writes
const ENABLED = ["dictation" as const];

interface Options { queue: Question[]; data: Backup; keyboard: KeyboardMode; done: () => void; cast: Person[]; story?: { number: number; end: () => void } }

export const loadAudio = async (url: string): Promise<HTMLAudioElement> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`音檔 HTTP ${res.status}`);
  // One file for the lead and the clip, because an iPhone allows only one play() per tap.
  // A blob also avoids Range requests, which the offline cache cannot serve.
  const clip = await new OfflineAudioContext(1, 1, CLIP_RATE).decodeAudioData(await res.arrayBuffer());
  const wav = toWav(withLead(clip.getChannelData(0), clip.sampleRate), clip.sampleRate);
  return new Audio(URL.createObjectURL(new Blob([wav], { type: "audio/wav" })));
};

// A first mistake comes back tomorrow
export const firstError = (row: Attempt, item: Item, type: ErrorType): ErrorRecord => ({
  id: crypto.randomUUID(), itemId: item.id, type, wrong: row.input, right: closest(row.input, item.accepted),
  passed: [], step: -1, due: addDays(taipeiDay(row.createdAt), 1), nextForm: "dictation", repaired: false,
  highConfidence: row.confidence === 3, createdAt: row.createdAt, updatedAt: row.createdAt,
});

function hint(item: Item): string {
  if (!isNumber(item)) return item.maxWords === 1 ? "填 1 個英文單字。" : `最多填 ${item.maxWords} 個英文單字。`;
  return /[a-z]/i.test(item.accepted[0]) ? "填日期，例如 5 May。" : "填數字，例如 48。";
}

// Keep "£" and the comma on the same line as the gap
export function sentence(before: string, gap: HTMLElement, after: string): Node[] {
  const head = before.match(/\S*$/)![0], tail = after.match(/^\S*/)![0];
  return [
    document.createTextNode(before.slice(0, before.length - head.length)),
    h("span", { class: "nowrap" }, head, gap, tail),
    document.createTextNode(after.slice(tail.length)),
  ];
}

// Marking single letters only helps when the two words are alike
export const letters = (row: Letter[], mark: boolean) => row.map(l => l.ok || !mark ? l.ch : h("mark", {}, l.ch === " " ? "\u00a0" : l.ch));

export function practiceScreen({ queue: initial, data, keyboard, done, cast, story }: Options): HTMLElement {
  let queue = initial;
  let index = 0;
  let audio: HTMLAudioElement | null = null;
  let fastStreak = 0;
  let missStreak = 0;
  const profile = bandProfile();
  const results: { attempt: Attempt; right: string }[] = [];
  const root = h("div", { class: "practice" });

  const leave = () => {
    audio?.pause();
    done();
  };

  function show(): void {
    if (index >= queue.length) return story ? story.end() : summary();
    const q = queue[index];
    const total = queue.length;
    const body = h("div", { class: "question" });
    root.replaceChildren(
      h("header", {},
        h("button", { id: "leave", class: "quiet", type: "button", onclick: leave }, "離開"),
        h("progress", { max: total, value: index, "aria-label": "進度" }),
        h("span", { id: "position" }, `${index + 1} / ${total}`)),
      body);
    ask(q, body);
    window.scrollTo(0, 0);
  }

  function ask(q: Question, body: HTMLElement): void {
    const { item } = q;
    const [before, after] = item.prompt.split("____");
    const rate = story ? 1 : adaptiveRate(profile.dictationRate, fastStreak, missStreak);
    const baseTag = q.kind === "retry" ? "剛才答錯的，再試一次" : q.kind === "review" ? "複習" : q.kind === "extra" ? "重練，不計分" : story ? `第 ${story.number} 集，第 ${item.id.split("-")[1]} 段` : `聽力 Part ${item.part}`;
    const tag = rate !== 1 ? `${baseTag} · ${rate.toFixed(2)}x` : baseTag;
    const input = h("input", {
      id: "answer", type: "text", lang: "en", "aria-label": "答案", autocomplete: "off", autocorrect: "off",
      autocapitalize: "none", spellcheck: "false", inputmode: keyboard === "builtin" ? "none" : "text", disabled: true,
    });
    const play = h("button", { id: "play", class: "primary", type: "button", disabled: true }, "音檔載入中");
    const note = h("p", { id: "note", role: "status" }, hint(item));
    const submit = h("div", { id: "submit", class: "submit" });
    const keys = h("div", { id: "keyboard", hidden: keyboard !== "builtin" });
    mountKeyboard(keys, () => input);

    let listenNo: 1 | 2 = 1;
    let played = false;
    let log = new KeyLog();
    let endedAt: number | null = null;
    let first: Attempt | null = null;
    let error: ErrorRecord | null = null;

    const reading = h("div", { class: "reading" },
      h("p", { class: "tag" }, tag),
      h("p", { class: "sentence", lang: "en" }, ...sentence(before, input, after)));
    // Fade the last line while part of a long question is still below it
    const fade = () => reading.classList.toggle("more", reading.scrollHeight - reading.clientHeight - reading.scrollTop > 4);
    reading.addEventListener("scroll", fade, { passive: true });
    // Safari does not scroll a focused field into view here, so do it by hand
    const showGap = () => {
      if (played) {
        const area = reading.getBoundingClientRect(), box = input.getBoundingClientRect();
        const spare = Math.max(0, Math.min(40, (area.height - box.height) / 2));
        if (box.bottom > area.bottom - spare) reading.scrollTop += Math.ceil(box.bottom - area.bottom + spare);
        else if (box.top < area.top) reading.scrollTop -= Math.ceil(area.top - box.top + spare);
      }
      fade();
    };
    new ResizeObserver(showGap).observe(reading);
    body.replaceChildren(reading,
      // Play and submit share one slot, so the keyboard never moves
      h("div", { class: "dock" }, note, h("div", { class: "slot" }, play, submit), keys));
    root.classList.toggle("docked", keyboard === "builtin");

    const drawSubmit = () => {
      if (endedAt === null) return submit.replaceChildren();
      const send = (label: string, confidence: Confidence | null, id: string) =>
        h("button", { id, type: "button", onclick: guarded("存檔", () => answer(confidence)) }, label);
      if (!input.value.trim()) submit.replaceChildren(send("沒聽出來，交白卷", listenNo === 1 ? 1 : null, "send-blank"));
      else if (listenNo === 2) submit.replaceChildren(send("再交一次", null, "send-again"));
      else submit.replaceChildren(h("p", {}, "交卷。你有多確定？"),
        h("div", { class: "three" }, send("用猜的", 1, "send-1"), send("不確定", 2, "send-2"), send("確定", 3, "send-3")));
    };
    input.addEventListener("input", () => { log.record(input.value, performance.now()); drawSubmit(); showGap(); });

    const ready = () => {
      play.hidden = false;
      play.disabled = false;
      play.textContent = listenNo === 1 ? "播放，只有一次" : "再聽一次";
    };
    play.addEventListener("click", () => void (async () => {
      if (!audio) return prepare();
      play.disabled = true;
      input.disabled = false;
      input.focus();
      played = true;
      showGap();
      try {
        audio.preservesPitch = true;
        audio.playbackRate = rate;
        audio.currentTime = 0;
        await audio.play();
        play.textContent = "注意聽，馬上開始";
      } catch (err) {
        ready(); // never started, so it does not count as the single play
        toast(`播放失敗：${message(err)}`);
      }
    })());

    const prepare = async () => {
      play.disabled = true;
      play.textContent = "音檔載入中";
      if (audio) URL.revokeObjectURL(audio.src);
      audio = null;
      try {
        audio = await loadAudio(item.audio);
      } catch (err) {
        play.disabled = false;
        play.textContent = "重新載入音檔";
        toast(`載入失敗：${message(err)}`);
        return;
      }
      audio.addEventListener("timeupdate", () => { if (play.disabled && audio && audio.currentTime >= LEAD) play.textContent = "播放中"; });
      audio.addEventListener("ended", () => {
        if (endedAt !== null || !play.isConnected) return;
        endedAt = performance.now();
        play.hidden = true;
        drawSubmit();
      });
      ready();
    };
    void prepare();

    const answer = async (confidence: Confidence | null): Promise<void> => {
      if (endedAt === null) return;
      const typed = input.value;
      const result = grade(typed, item);
      const now = new Date();
      const today = taipeiDay(now);
      const existing = data.error.find(e => e.itemId === item.id) ?? null;
      const row: Attempt = {
        id: crypto.randomUUID(), milestone: "m1", kind: q.kind, itemId: item.id, errorId: existing?.id ?? null,
        form: "dictation", listenNo, input: typed, result, confidence,
        // "Did you know this word?" makes no sense for a number or a date
        knewWord: result !== "correct" && isNumber(item) ? true : null,
        firstKeyMs: log.firstKeyMs(endedAt), typingMs: log.typingMs(), backspaces: log.deletions,
        maxInsert: log.maxInsert, keyboard, createdAt: now.toISOString(),
      };
      // Only a scheduled first answer moves the review date
      let changed: ErrorRecord | null = null;
      if (scored(row)) {
        const type = errorType(result, null);
        if (q.kind === "review" && existing && existing.due <= today) {
          changed = { ...nextError(existing, "dictation", outcome(result === "correct", confidence ?? 2, { firstKeyMs: row.firstKeyMs, backspaces: row.backspaces }), today, ENABLED), updatedAt: row.createdAt };
          if (result !== "correct") changed = { ...changed, wrong: typed, highConfidence: confidence === 3 };
        } else if (type && !existing) {
          changed = firstError(row, item, type);
          row.errorId = changed.id;
        }
      }
      submit.querySelectorAll("button").forEach(b => { b.disabled = true; });
      try {
        await save({ attempt: [row], error: changed ? [changed] : [] });
      } catch (err) {
        drawSubmit();
        throw err;
      }
      data.attempt.push(row);
      if (changed) {
        data.error = [...data.error.filter(e => e.id !== changed.id), changed];
        error = changed;
      }
      if (listenNo === 1) {
        first = row;
        results.push({ attempt: row, right: closest(typed, item.accepted) });
        if (result === "correct") {
          missStreak = 0;
          if ((row.firstKeyMs ?? 0) <= 2500 && row.backspaces === 0) fastStreak += 1;
        } else {
          fastStreak = 0;
          missStreak += 1;
        }
        // A story moves on; its missed words come back tomorrow
        if (result !== "correct" && !story) queue = withRetry(queue, index);
        const allowSecond = story ? true : profile.allowSecondListen || q.kind !== "new";
        if (result !== "correct" && q.kind !== "retry" && allowSecond) {
          listenNo = 2;
          endedAt = null;
          log = new KeyLog(input.value.length);
          note.textContent = result === "over_limit" ? `超過字數。${hint(item)}再聽一次。` : `還不對，再聽一次。${hint(item)}`;
          note.className = "wrong";
          submit.replaceChildren();
          input.disabled = true;
          return ready();
        }
      }
      reveal(q, body, first!, row, error);
    };
  }

  function reveal(q: Question, body: HTMLElement, first: Attempt, last: Attempt, error: ErrorRecord | null): void {
    const { item } = q;
    // The first answer is scored; the screen compares the one just given
    const right = closest(last.input, item.accepted);
    const ok = first.result === "correct", fixed = !ok && last.result === "correct";
    const [before, after] = item.prompt.split("____");
    const next = h("button", { id: "next", class: "primary", type: "button", onclick: () => { audio?.pause(); index += 1; show(); } },
      index + 1 < queue.length ? (story ? "下一段" : "下一題") : story ? "聽完整集" : "看結果");
    let focusStop: (() => void) | null = null;
    const clearFocus = () => {
      if (audio && focusStop) audio.removeEventListener("timeupdate", focusStop);
      focusStop = null;
    };
    const replay = h("button", { id: "replay", type: "button", onclick: guarded("播放", async () => {
      if (!audio) return;
      clearFocus();
      audio.playbackRate = 1;
      audio.currentTime = 0;
      await audio.play();
    }) }, item.lines ? "再聽一次這段" : "再聽一次這句");
    const replayFocus = item.focus ? h("button", { id: "replay-focus", type: "button", onclick: guarded("播放", async () => {
      if (!audio || !item.focus) return;
      clearFocus();
      const [from, to] = item.focus;
      audio.preservesPitch = true;
      audio.playbackRate = 0.75;
      audio.currentTime = LEAD + from;
      const onTick = () => {
        if (audio && audio.currentTime >= LEAD + to) {
          audio.pause();
          clearFocus();
        }
      };
      focusStop = onTick;
      audio.addEventListener("timeupdate", onTick);
      await audio.play();
    }) }, "只聽關鍵 2 秒（0.75x）") : null;
    const verdict = h("h1", { id: "verdict", class: ok || fixed ? "right" : "wrong" });
    const due = h("p", { id: "due" });
    const slowRight = ok && q.kind === "review" && first.confidence !== 1 && ((first.firstKeyMs ?? 0) > SLOW_FIRST_KEY_MS || first.backspaces >= HESITANT_BACKSPACES);
    const refresh = () => {
      verdict.textContent = fixed ? "第二次答對了" : describe({ ...last, knewWord: first.knewWord });
      due.textContent = error?.repaired ? "這個錯修好了。" : slowRight ? `答對了，但想了比較久，先提早再練到反射打出。${error ? ` 下次複習：${monthDay(error.due)}。` : ""}` : error && scored(first) ? `下次複習：${monthDay(error.due)}。` : "";
    };
    refresh();

    const parts: (Node | null)[] = [verdict];
    if (last.result !== "correct" && last.input.trim()) {
      const near = last.result === "spelling" || last.result === "inflection" || last.result === "confusable";
      const diff = compareLetters(last.input.trim(), right);
      parts.push(h("dl", { class: "compare", lang: "en" },
        h("dt", { lang: "zh-Hant" }, "你寫的"), h("dd", { id: "typed", class: "typed" }, ...letters(diff.typed, near)),
        h("dt", { lang: "zh-Hant" }, "正確"), h("dd", { id: "right", class: "right" }, ...letters(diff.right, near))));
      if (last.result === "distractor") parts.push(h("p", { class: "tag" }, "你寫的是前面先提到的干擾項，注意聽後面的更正或轉折。"));
    }
    const shown = item.transcript.slice(before.length, item.transcript.length - after.length);
    parts.push(h("p", { id: "transcript", class: "sentence", lang: "en" }, ...sentence(before, h("span", { class: "gap" }, shown), after)));
    const meaning = h("div", { id: "meaning" },
      item.zh ? h("p", { id: "zh" }, item.zh) : null,
      item.wordZh ? h("p", { id: "word-zh" }, h("b", { lang: "en" }, shown), ` ${item.wordZh}`) : null);
    if (meaning.childElementCount > 0) parts.push(meaning);

    if (ok || !scored(first) || isNumber(item) || first.result === "distractor") {
      parts.push(due, next, replay, replayFocus);
    } else {
      next.disabled = true;
      meaning.hidden = true; // seeing it first would answer the question below
      const know = (value: boolean, id: string, label: string) => {
        const b = h("button", { id, type: "button", "aria-pressed": "false", onclick: guarded("存檔", async () => {
          first.knewWord = value;
          const type = errorType(first.result, value);
          // Reviews keep the type the error was first filed under
          const refiled = error && q.kind === "new" && type ? { ...error, type, updatedAt: new Date().toISOString() } : null;
          await save({ attempt: [first], error: refiled ? [refiled] : [] });
          if (refiled) {
            error = refiled;
            data.error = [...data.error.filter(e => e.id !== refiled.id), refiled];
          }
          for (const other of [yes, no]) other.setAttribute("aria-pressed", String(other === b));
          refresh();
          meaning.hidden = false;
          next.disabled = false;
        }) }, label);
        return b;
      };
      const yes = know(true, "knew", "原本就懂"), no = know(false, "unknown", "原本不懂");
      parts.push(
        h("p", { class: "ask" }, "看到這個字，你原本就懂意思嗎？"),
        h("div", { class: "two" }, yes, no), due, next, replay, replayFocus);
    }
    // Below the buttons, so a long conversation never pushes them off the screen
    if (item.lines) parts.push(h("section", { id: "heard" }, h("h2", {}, "剛才這段對話"), dialogue(item.lines, cast)));
    root.classList.remove("docked");
    body.replaceChildren(...parts.filter((p): p is Node => p !== null));
    window.scrollTo(0, 0);
  }

  function summary(): void {
    const firsts = results.filter(r => scored(r.attempt));
    const list = firsts.length > 0 ? firsts : results.filter(r => r.attempt.kind === "extra");
    const missed = list.filter(r => r.attempt.result !== "correct");
    root.replaceChildren(h("div", { class: "question" },
      h("h1", { id: "score" }, `${list.length} 題，第一次就答對 ${list.length - missed.length} 題`),
      missed.length > 0 && h("ul", { class: "missed" }, ...missed.map(({ attempt: a, right }) =>
        h("li", {}, h("b", { lang: "en" }, right), h("span", {}, describe(a))))),
      missed.length > 0 && firsts.length > 0 && h("p", {}, "這些錯從明天開始複習。"),
      h("button", { id: "finish", class: "primary", type: "button", onclick: leave }, "回首頁")));
    window.scrollTo(0, 0);
  }

  show();
  return root;
}
