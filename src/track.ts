import { practice, save } from "./db";
import { attempt as guarded, h, message, toast } from "./dom";
import { type Line, type Person, scriptPlayer } from "./episode";
import { closest, compareLetters, grade, isNumber } from "./grade";
import { mountKeyboard } from "./keyboard";
import { describe } from "./labels";
import { bandProfile } from "./level";
import { firstError, letters, loadAudio, sentence } from "./practice";
import { errorType } from "./schedule";
import { type Attempt, type ErrorRecord, type Item, type KeyboardMode, taipeiDay } from "./session";
import type { Backup } from "./backup";
import { clock, finish, frame } from "./skills";

// One recording with several gaps, played once: practice in keeping up
export interface Track {
  id: string; number: number; part: number; title: string; scene: string;
  cast: Person[]; audio: string; items: (Item & { lines: Line[] })[];
}

export const TRACK_MINUTES = 5;
const POS = ["單數名", "複數名", "數字", "人地名", "動詞/形容"] as const;

const firstsOf = (t: Track, attempts: Attempt[]) =>
  t.items.map(i => attempts.find(a => a.itemId === i.id && a.kind === "new" && a.listenNo === 1));

export function trackScore(t: Track, attempts: Attempt[]): { correct: number; at: string } | null {
  const firsts = firstsOf(t, attempts);
  return firsts.every(a => a !== undefined)
    ? { correct: firsts.filter(a => a!.result === "correct").length, at: firsts[0]!.createdAt } : null;
}

// Two or more gaps in a row without the word: the listener fell behind there.
// A wrong spelling shows that the word was heard, so it does not count.
export function lostAt(results: Attempt["result"][]): [number, number] | null {
  let best: [number, number] | null = null, from = -1;
  [...results, "correct" as const].forEach((r, n) => {
    const missed = r === "blank" || r === "misheard";
    if (missed && from < 0) from = n;
    if (missed || from < 0) return;
    if (n - from >= 2 && (!best || n - from > best[1] - best[0] + 1)) best = [from, n - 1];
    from = -1;
  });
  return best;
}

export interface TrackPlan { next: Track | null; rested: boolean; list: HTMLElement }

// `next` is today's recording; the list below keeps the rest within reach
export function planTracks(tracks: Track[], attempts: Attempt[], today: string, open: (t: Track) => void): TrackPlan {
  const scores = tracks.map(t => trackScore(t, attempts));
  const next = tracks.find((_, n) => !scores[n]) ?? null;
  const rested = scores.some(s => s && taipeiDay(s.at) === today);
  const state = (t: Track, n: number) => scores[n] ? `第一次對 ${scores[n].correct}/${t.items.length}` : t === next ? rested ? "下次做這段" : "今天做這段" : "還沒做";
  return { next, rested, list: h("section", { id: "tracks", class: "block" },
    h("h2", {}, "連續聽"),
    h("p", {}, `一段錄音填 ${tracks[0].items.length} 格，只播一次，一段比一段快。`),
    h("details", {}, h("summary", {}, `看全部 ${tracks.length} 段`),
      h("ul", { class: "past" }, ...tracks.map((t, n) => h("li", {}, h("button", { type: "button", onclick: () => open(t) },
        h("small", {}, `第 ${t.number} 段，${state(t, n)}`), h("span", { lang: "en" }, t.title))))))) };
}

export function trackScreen({ track, data, keyboard, done }: { track: Track; data: Backup; keyboard: KeyboardMode; done: () => void }): HTMLElement {
  const { items } = track;
  const again = trackScore(track, practice(data.attempt)) !== null;
  let audio: HTMLAudioElement | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let closed = false, ended = false, active = 0;
  let stopScript = () => {};
  const leave = () => { closed = true; clearInterval(timer); audio?.pause(); stopScript(); done(); };
  const { root, body } = frame(`連續聽，第 ${track.number} 段`, leave);

  const boxes = items.map((item, n) => {
    const box = h("input", {
      class: "fill", type: "text", lang: "en", "aria-label": `第 ${n + 1} 格`, autocomplete: "off", autocorrect: "off",
      autocapitalize: "none", spellcheck: "false", inputmode: keyboard === "builtin" ? "none" : "text", enterkeyhint: "next", disabled: true,
    });
    box.addEventListener("focus", () => { active = n; box.scrollIntoView({ block: "center" }); });
    box.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); go(n + 1); } });
    box.addEventListener("input", () => { disarm(); });
    return box;
  });
  const tags: (string | null)[] = items.map(() => null);
  const posButtons = items.map((_, n) => {
    const btn = h("button", {
      class: "pos-tag", type: "button", "data-gap": n, lang: "zh-Hant",
      onclick: () => {
        if (state !== "load" && state !== "ready") return;
        const cur = tags[n];
        const next = cur === null ? POS[0] : POS[POS.indexOf(cur as typeof POS[number]) + 1] ?? null;
        tags[n] = next;
        btn.textContent = next ?? "猜詞性";
        btn.classList.toggle("picked", next !== null);
      },
    }, "猜詞性");
    return btn;
  });
  const go = (n: number) => boxes[n % boxes.length].focus();
  const notes = h("ol", { class: "gaps notes-list", lang: "en" }, ...items.map((item, n) => {
    const [before, after] = item.prompt.split("____");
    return h("li", {}, h("b", {}, `${n + 1} `), posButtons[n], ...sentence(before, boxes[n], after));
  }));

  const note = h("p", { id: "note", role: "status" }, "先看題目，點「猜詞性」預判每格要填單複數、數字還是人地名。");
  const main = h("button", { id: "main", class: "primary", type: "button", disabled: true }, "音檔載入中");
  const keys = h("div", { id: "keyboard", hidden: true });
  mountKeyboard(keys, () => boxes[active], () => go(active + 1));
  let armed = false;
  const disarm = () => { if (armed) { armed = false; main.textContent = "交卷"; } };

  let state: "load" | "ready" | "play" | "check" = "load";
  const prepare = async () => {
    state = "load";
    main.disabled = true;
    main.textContent = "音檔載入中";
    try {
      audio = await loadAudio(track.audio);
    } catch (err) {
      main.disabled = false;
      main.textContent = "重新載入音檔";
      toast(`載入失敗：${message(err)}`);
      return;
    }
    if (closed) return;
    audio.addEventListener("ended", check);
    state = "ready";
    main.disabled = false;
    main.textContent = "開始播放，只有一次";
    let left = bandProfile().trackPreview;
    timer = setInterval(() => {
      left -= 1;
      main.textContent = left > 0 ? `開始播放，只有一次（還可以看 ${left} 秒）` : "開始播放，只有一次";
      if (left <= 0) clearInterval(timer);
    }, 1000);
  };

  const listen = async () => {
    clearInterval(timer);
    main.disabled = true;
    for (const b of boxes) b.disabled = false;
    posButtons.forEach((btn, n) => {
      btn.disabled = true;
      if (tags[n] === null) btn.hidden = true;
      else btn.classList.add("set");
    });
    keys.hidden = keyboard !== "builtin";
    go(0);
    try {
      await audio!.play();
    } catch (err) {
      main.disabled = false; // never started, so it does not count as the single play
      toast(`播放失敗：${message(err)}`);
      return;
    }
    state = "play";
    note.textContent = "漏掉一格就跳過，馬上聽下一格。";
    const show = () => { main.textContent = `播放中，剩 ${clock(Math.max(0, Math.ceil(audio!.duration - audio!.currentTime)))}`; };
    show();
    audio!.addEventListener("timeupdate", () => { if (state === "play") show(); });
  };

  function check(): void {
    if (ended || closed) return;
    ended = true;
    state = "check";
    note.textContent = "交卷前檢查拼字：有沒有漏掉 s？該不該有兩個一樣的字母？";
    main.disabled = false;
    main.textContent = "交卷";
  }

  main.addEventListener("click", guarded("存檔", async () => {
    if (state === "load") return prepare();
    if (state === "ready") return listen();
    if (state !== "check") return;
    const blank = boxes.filter(b => !b.value.trim()).length;
    if (blank > 0 && !armed) {
      armed = true;
      main.textContent = `還有 ${blank} 格空白，再按一次就交卷`;
      return;
    }
    main.disabled = true;
    try {
      await hand();
    } catch (err) {
      main.disabled = false;
      throw err;
    }
  }));

  async function hand(): Promise<void> {
    const now = new Date().toISOString();
    const errors: ErrorRecord[] = [];
    const rows = items.map((item, n): Attempt => {
      const input = boxes[n].value, result = grade(input, item);
      const known = data.error.find(e => e.itemId === item.id);
      const row: Attempt = {
        id: crypto.randomUUID(), milestone: "m1", kind: again ? "extra" : "new", itemId: item.id, errorId: known?.id ?? null, form: "dictation",
        listenNo: 1, input, result, confidence: null, knewWord: result !== "correct" && isNumber(item) ? true : null,
        firstKeyMs: null, typingMs: null, backspaces: 0, maxInsert: 0, keyboard, createdAt: now,
      };
      const type = errorType(result, null);
      if (!again && type && !known) {
        const error = firstError(row, item, type);
        row.errorId = error.id;
        errors.push(error);
      }
      return row;
    });
    await save({ attempt: rows, error: errors });
    data.attempt.push(...rows);
    data.error = [...data.error, ...errors];
    result(rows, errors.length);
  }

  function result(rows: Attempt[], filed: number): void {
    root.classList.remove("docked");
    const correct = rows.filter(r => r.result === "correct").length;
    const spelt = rows.filter(r => r.result === "spelling" || r.result === "inflection").length;
    const baited = rows.filter(r => r.result === "distractor").length;
    const lost = lostAt(rows.map(r => r.result));
    const player = scriptPlayer(track.audio, items.flatMap(i => i.lines), track.cast, "看著字，從頭再聽一次");
    stopScript = player.stop;
    const speeds = [0.8, 1, 1.2].map(r => h("button", { type: "button", "data-rate": r, "aria-pressed": String(r === 1), onclick: () => {
      player.rate(r);
      for (const b of speeds) b.setAttribute("aria-pressed", String(b.dataset.rate === String(r)));
    } }, r === 1 ? "原速" : r < 1 ? "慢一點" : "快一點"));
    body.replaceChildren(
      h("h1", { id: "score" }, `${items.length} 格，答對 ${correct} 格`),
      ...[
        lost && h("p", { id: "lost" }, `第 ${lost[0] + 1} 到 ${lost[1] + 1} 格連續沒聽到，可能是在那裡跟丟的。下次漏掉就先放掉，眼睛移到下一格。`),
        baited > 0 && h("p", { id: "baited" }, `有 ${baited} 格寫到先講又改口的誘餌，注意聽 but / actually / sorry 後面的話。`),
        spelt > 0 && h("p", { id: "spelt" }, `有 ${spelt} 格聽對了，只是沒寫對。`),
        filed > 0 && h("p", {}, `錯的 ${filed} 格從明天開始複習。`),
      ].filter((p): p is HTMLParagraphElement => p instanceof Node),
      h("ol", { class: "answers" }, ...rows.map((r, n) => {
        const item = items[n], ok = r.result === "correct", right = closest(r.input, item.accepted);
        const near = r.result === "spelling" || r.result === "inflection" || r.result === "confusable";
        const diff = compareLetters(r.input.trim(), right);
        const [before, after] = item.prompt.split("____");
        return h("li", { class: ok ? "ok" : "no" },
          h("p", { lang: "en" }, `${n + 1}. ${before}`, h("span", { class: "gap" }, right), after),
          h("p", {}, h("b", {}, r.result === "blank" ? "沒有作答" : describe(r))),
          !ok && r.input.trim() !== "" && h("dl", { class: "compare", lang: "en" },
            h("dt", { lang: "zh-Hant" }, "你寫的"), h("dd", { class: "typed" }, ...letters(diff.typed, near)),
            h("dt", { lang: "zh-Hant" }, "正確"), h("dd", { class: "right" }, ...letters(diff.right, near))));
      })),
      h("h2", {}, "再聽一次，找出漏掉的地方"),
      h("p", {}, "點任何一句，就從那句開始播。聽懂以後，試試「快一點」。"),
      h("div", { class: "three" }, ...speeds),
      h("div", { class: "player" }, player.play), player.list,
      finish(leave));
    window.scrollTo(0, 0);
  }

  root.classList.add("docked", "track");
  const reading = h("div", { class: "reading" }, h("h1", { lang: "en" }, track.title), h("p", {}, track.scene), notes);
  // Fade the last line while more gaps are still below it
  const fade = () => reading.classList.toggle("more", reading.scrollHeight - reading.clientHeight - reading.scrollTop > 4);
  reading.addEventListener("scroll", fade, { passive: true });
  new ResizeObserver(fade).observe(reading);
  body.append(reading, h("div", { class: "dock" }, note, main, keys));
  void prepare();
  return root;
}
