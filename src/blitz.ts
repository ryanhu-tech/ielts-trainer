import { h, message, toast } from "./dom";
import { compareLetters } from "./grade";
import { mountKeyboard } from "./keyboard";
import { letters } from "./practice";
import type { KeyboardMode } from "./session";
import { finish, frame } from "./skills";
import { LEAD, toWav, withLead } from "./sound";
import type { TaskRow } from "./tasks";

// Rapid-fire UK postcode, booking code, and double-letter reference drill.
// Uses 38 compact cached clips in public/audio/blitz/ assembled offline into one WAV blob.
export interface BlitzItem { label: string; code: string; tokens: string[]; rate: number }

const RATE = 24000;
const BLITZ_COUNT = 10;
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // real postcodes avoid rarely used letters; full set below for booking codes
const ALL_ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DIGITS = "0123456789";

const CONFUSABLE_GROUPS: [string, string][] = [
  ["GJ", "G / J"],
  ["BPV", "B / P / V"],
  ["MN", "M / N"],
  ["AEI", "A / E / I"],
  ["CS", "C / S"],
  ["0O", "0 / O"],
];

export const normCode = (s: string): string => s.replace(/[\s-]/g, "").toUpperCase();
export const gradeCode = (input: string, target: string): boolean => normCode(input) === normCode(target);

export function confusableHits(pairs: { typed: string; right: string }[]): string[] {
  const hits = new Set<string>();
  for (const { typed, right } of pairs) {
    const a = normCode(typed), b = normCode(right);
    if (!a || a === b) continue;
    const diff = compareLetters(a, b);
    const tWrong = diff.typed.filter(l => !l.ok).map(l => l.ch);
    const rWrong = diff.right.filter(l => !l.ok).map(l => l.ch);
    for (const [chars, label] of CONFUSABLE_GROUPS) {
      if (tWrong.some(c => chars.includes(c)) && rWrong.some(c => chars.includes(c))) hits.add(label);
    }
  }
  return [...hits];
}

function makeRng(seed?: number): () => number {
  if (seed === undefined) return Math.random;
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function tokenizeCode(code: string, rand: () => number, useOh: boolean): string[] {
  const tokens: string[] = [];
  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    if (ch === " " || ch === "-") { tokens.push(" "); i++; continue; }
    const next = code[i + 1];
    const tok = (c: string) => c === "0" && useOh ? "oh" : c.toLowerCase();
    if (next && next === ch && rand() < 0.75) {
      tokens.push("double", tok(ch));
      i += 2;
    } else {
      tokens.push(tok(ch));
      i++;
    }
  }
  return tokens;
}

export function generateBlitz(count = BLITZ_COUNT, seed?: number): BlitzItem[] {
  const rand = makeRng(seed);
  const pick = (s: string) => s[Math.floor(rand() * s.length)];
  const out: BlitzItem[] = [];
  for (let n = 0; n < count; n++) {
    const rate = n < 3 ? 0.95 : n < 6 ? 1.05 : n < 8 ? 1.15 : 1.2;
    const mode = n % 3;
    let label: string, code: string;
    if (mode === 0) {
      // UK postcode shape, e.g. SW14 8QJ or M1 4BT
      const area = rand() < 0.65 ? `${pick(ALPHA)}${pick(ALPHA)}` : pick(ALPHA);
      const district = rand() < 0.55 ? `${pick(DIGITS)}${pick(DIGITS)}` : pick(DIGITS);
      code = `${area}${district} ${pick(DIGITS)}${pick(ALPHA)}${pick(ALPHA)}`;
      label = "英國郵遞區號";
    } else if (mode === 1) {
      // Booking reference mixing notoriously confusable letters and digits
      code = `${pick("GJMNBPVC")}${pick("AEI")}${pick(DIGITS)}${pick(DIGITS)}${pick(ALL_ALPHA)}${pick(DIGITS)}${pick("GJMNBPVC")}`;
      label = "訂位代碼";
    } else {
      // Double-letter / zero membership code, e.g. LL48 0GP
      const dup = pick("LMNRSTBEGP");
      code = `${dup}${dup}${pick(DIGITS)}${pick(DIGITS)} ${rand() < 0.5 ? "0" : pick(DIGITS)}${pick(ALL_ALPHA)}${pick(ALL_ALPHA)}`;
      label = "會員編號";
    }
    out.push({ label, code, tokens: tokenizeCode(code, rand, mode !== 1), rate });
  }
  return out;
}

export function blitzCard(open: () => void): HTMLElement {
  return h("section", { id: "blitz-card", class: "block" },
    h("h2", {}, "英式郵遞區號／代碼閃電機"),
    h("p", {}, "10 題隨機拼讀（郵遞區號、訂位碼、雙字母），越後越快，專治 G/J、B/P/V、M/N 聽錯。"),
    h("button", { id: "open-blitz", type: "button", onclick: open }, "開始 2 分鐘閃電測驗"));
}

async function assembleClip(tokens: string[], cache: Map<string, Float32Array>): Promise<HTMLAudioElement> {
  const ctx = new OfflineAudioContext(1, 1, RATE);
  const parts: Float32Array[] = [];
  const gapShort = new Float32Array(Math.round(0.09 * RATE));
  const gapBreak = new Float32Array(Math.round(0.22 * RATE));
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === " ") { parts.push(gapBreak); continue; }
    let data = cache.get(tok);
    if (!data) {
      const res = await fetch(`audio/blitz/${tok}.mp3`);
      if (!res.ok) throw new Error(`代碼音檔 HTTP ${res.status} (${tok})`);
      const decoded = await ctx.decodeAudioData(await res.arrayBuffer());
      data = new Float32Array(decoded.getChannelData(0));
      cache.set(tok, data);
    }
    parts.push(data);
    if (i + 1 < tokens.length && tokens[i + 1] !== " ") parts.push(gapShort);
  }
  const total = parts.reduce((n, p) => n + p.length, 0);
  const joined = new Float32Array(total);
  let at = 0;
  for (const p of parts) { joined.set(p, at); at += p.length; }
  const wav = toWav(withLead(joined, RATE), RATE);
  return new Audio(URL.createObjectURL(new Blob([wav], { type: "audio/wav" })));
}

export function blitzScreen({ keyboard, save, done }: { keyboard: KeyboardMode; save: (row: TaskRow) => Promise<void>; done: () => void }): HTMLElement {
  const queue = generateBlitz();
  const cache = new Map<string, Float32Array>();
  const pairs: { label: string; typed: string; right: string; ok: boolean }[] = [];
  const from = performance.now();
  let index = 0;
  let audio: HTMLAudioElement | null = null;
  let closed = false;

  const leave = () => { closed = true; audio?.pause(); done(); };
  const { root, body } = frame("代碼閃電機", leave);

  function show(): void {
    if (index >= queue.length) return void summary();
    const item = queue[index];
    const input = h("input", {
      id: "answer", type: "text", lang: "en", "aria-label": "代碼答案", autocomplete: "off", autocorrect: "off",
      autocapitalize: "characters", spellcheck: "false", inputmode: keyboard === "builtin" ? "none" : "text", disabled: true,
    });
    const play = h("button", { id: "play", class: "primary", type: "button" }, "音檔載入中");
    play.disabled = true;
    const send = h("button", { id: "send", class: "primary", type: "button", hidden: true }, "交卷");
    const note = h("p", { id: "note", role: "status" }, `第 ${index + 1} / ${queue.length} 題 · ${item.label}（${item.rate.toFixed(2)}x）`);
    const keys = h("div", { id: "keyboard", hidden: keyboard !== "builtin" });
    mountKeyboard(keys, () => input);

    let played = false;
    const prepare = async () => {
      try {
        audio = await assembleClip(item.tokens, cache);
        audio.preservesPitch = true;
        audio.playbackRate = item.rate;
      } catch (err) {
        note.textContent = `載入失敗：${message(err)}`;
        return;
      }
      if (closed) return;
      play.disabled = false;
      play.textContent = "開始播放（只有一次）";
      audio.addEventListener("ended", () => {
        if (!closed) {
          play.hidden = true;
          note.textContent = "輸入你聽到的英數代碼，空白可省。";
        }
      });
    };

    play.addEventListener("click", async () => {
      if (!audio || played) return;
      played = true;
      play.disabled = true;
      play.textContent = "注意聽，馬上開始";
      input.disabled = false;
      send.hidden = false;
      try {
        await audio.play();
        setTimeout(() => { if (!closed && play.textContent === "注意聽，馬上開始") play.textContent = "播放中"; }, LEAD * 1000);
        input.focus();
      } catch (err) {
        played = false;
        play.disabled = false;
        play.textContent = "開始播放（只有一次）";
        toast(`播放失敗：${message(err)}`);
      }
    });

    const submit = () => {
      audio?.pause();
      const typed = input.value.trim();
      const ok = gradeCode(typed, item.code);
      pairs.push({ label: item.label, typed, right: item.code, ok });
      reveal(item, typed, ok);
    };
    send.addEventListener("click", submit);
    input.addEventListener("keydown", e => { if (e.key === "Enter" && played) { e.preventDefault(); submit(); } });

    root.classList.add("docked");
    const reading = h("div", { class: "reading" },
      h("h1", {}, item.label),
      h("p", { class: "sentence blitz-box" }, input),
      note);
    const dock = h("div", { class: "dock" }, play, send, keys);
    body.replaceChildren(reading, dock);
    void prepare();
  }

  function reveal(item: BlitzItem, typed: string, ok: boolean): void {
    root.classList.remove("docked");
    const diff = compareLetters(normCode(typed), normCode(item.code));
    const next = h("button", { id: "next", class: "primary", type: "button", onclick: () => { audio?.pause(); index += 1; show(); } },
      index + 1 < queue.length ? "下一題" : "看結果");
    const replay = h("button", { id: "replay", type: "button", onclick: async () => {
      if (!audio) return;
      audio.currentTime = 0;
      audio.playbackRate = item.rate;
      await audio.play().catch(err => toast(`播放失敗：${message(err)}`));
    } }, "再聽一次");
    body.replaceChildren(
      h("h1", { id: "verdict", class: ok ? "right" : "wrong" }, ok ? "答對了" : "差一點"),
      h("dl", { class: "compare", lang: "en" },
        h("dt", { lang: "zh-Hant" }, "你寫的"), h("dd", { id: "typed", class: "typed" }, ...(typed ? letters(diff.typed, true) : ["空白"])),
        h("dt", { lang: "zh-Hant" }, "正確"), h("dd", { id: "right", class: "right" }, h("b", {}, item.code))),
      next, replay);
  }

  async function summary(): Promise<void> {
    root.classList.remove("docked");
    const correct = pairs.filter(p => p.ok).length;
    const confused = confusableHits(pairs);
    const row: TaskRow = {
      id: crypto.randomUUID(), milestone: "task", itemId: "blitz", skill: "listen",
      input: pairs.map(p => `${p.right}:${p.typed}`).join(" | "),
      seconds: Math.round((performance.now() - from) / 1000),
      correct, total: pairs.length, createdAt: new Date().toISOString(),
    };
    try { await save(row); } catch (err) { toast(`存檔失敗：${message(err)}`); }
    body.replaceChildren(
      h("h1", { id: "score" }, `${pairs.length} 題，答對 ${correct} 題`),
      confused.length > 0 ? h("p", { id: "confused", class: "wrong" }, `容易混淆的字母組：${confused.join("、")}。`) : h("p", {}, "沒有踩到常見字母混淆組。"),
      h("ul", { class: "missed" }, ...pairs.map(p => h("li", {}, h("b", { lang: "en" }, p.right), h("span", {}, p.ok ? "對" : `你寫 ${p.typed || "空白"}`)))),
      finish(leave));
  }

  show();
  return root;
}
