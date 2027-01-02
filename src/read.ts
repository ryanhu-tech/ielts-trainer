import { attempt as guarded, h, toast } from "./dom";
import type { Episode } from "./episode";
import { bandProfile } from "./level";
import { clock, finish, frame, type Options, spoken } from "./skills";
import { halves, isRight, newTask, questionsOf, type Reading, readingGapGrade, readingScore, type ReadingGroup, type ReadingQuestion, type TaskRow } from "./tasks";

interface Draft { given: string[]; spent: number }

function loadDraft(key: string, size: number): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(key) ?? "null") as Draft | null;
    return d?.given.length === size ? d : null;
  } catch {
    return null; // unreadable draft: start again
  }
}

const letter = (n: number) => String.fromCharCode(65 + n);

export interface MarkedSpan { kind: "text" | "mark"; text: string; n?: number }

// Non-overlapping slice builder so overlapping evidence sentences never duplicate paragraph text
export function markedRanges(paragraph: string, spots: { at: number; len: number; n: number }[]): MarkedSpan[] {
  const sorted = [...spots].sort((a, b) => a.at - b.at);
  const out: MarkedSpan[] = [];
  let from = 0;
  for (const s of sorted) {
    const end = s.at + s.len;
    const start = Math.max(from, s.at);
    if (start >= end) continue;
    if (start > from) out.push({ kind: "text", text: paragraph.slice(from, start) });
    out.push({ kind: "mark", text: paragraph.slice(start, end), n: s.n });
    from = end;
  }
  if (from < paragraph.length) out.push({ kind: "text", text: paragraph.slice(from) });
  return out;
}

// Mark the words that decide an answer, each with its question number
function marked(paragraph: string, questions: ReadingQuestion[], first: number): (Node | string)[] {
  const spots = questions.flatMap((q, n) => {
    const at = q.evidence ? paragraph.indexOf(q.evidence) : -1;
    return at < 0 ? [] : [{ at, len: q.evidence!.length, n: first + n }];
  });
  return markedRanges(paragraph, spots).map(s => {
    if (s.kind === "text") return s.text;
    const back = () => document.getElementById(`q-${s.n}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    return h("mark", { id: `proof-${s.n}`, onclick: back }, h("b", {}, `${s.n} `), s.text);
  });
}

const article = (read: Reading, inside: (p: string) => (Node | string)[]) =>
  h("article", { class: "passage", lang: "en" }, h("h1", {}, read.title),
    ...read.paragraphs.map((p, n) => h("p", {}, read.letters && h("b", { class: "letter" }, letter(n)), ...inside(p))));

const splitSentences = (p: string): string[] => p.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [p];

// `half` is 1 or 2 for one sitting; without it, the whole passage against the clock
export function readScreen({ ep, save, done, half }: Options & { half?: 1 | 2 }): HTMLElement {
  const read = ep.read, groups = half ? halves(read)[half - 1] : read.groups;
  const questions = groups.flatMap(g => g.questions);
  const first = read.first + questionsOf(read).indexOf(questions[0]);
  const profile = bandProfile();
  const minutes = half ? profile.readHalfMin : profile.readWholeMin, limit = minutes * 60;
  const itemId = `${ep.id}-read${half ? `-${half}` : ""}`, draft = `ielts-trainer-${itemId}`;
  const saved = loadDraft(draft, questions.length);
  const given = saved?.given ?? questions.map(() => "");
  let spent = saved?.spent ?? 0;
  let armed = false, handedIn = false, cur = 0, evidenceMode = false;
  const leave = () => { clearInterval(timer); keep(); done(); };
  const { root, body, draw } = frame(`閱讀第 ${ep.number} 篇${half ? `，${half === 1 ? "前" : "後"}半` : ""}`, leave);

  const keep = () => { if (!handedIn && (spent > 0 || given.some(Boolean))) localStorage.setItem(draft, JSON.stringify({ given, spent })); };
  const time = h("span", { id: "clock", role: "timer" });
  const showTime = () => {
    const left = limit - Math.floor(spent);
    time.textContent = left >= 0 ? clock(left) : `超過 ${clock(-left)}`;
    time.classList.toggle("late", left < 0);
  };
  let last = performance.now();
  const timer = setInterval(() => {
    if (!root.isConnected) return clearInterval(timer);
    const now = performance.now();
    // A phone put away in the middle must not use up the time
    if (!document.hidden) spent += Math.min(2, (now - last) / 1000);
    last = now;
    showTime();
    if (Math.floor(spent) % 5 === 0) keep();
  }, 1000);
  showTime();

  const send = h("button", { id: "send", class: "primary", type: "button", onclick: guarded("存檔", async () => {
    const blank = given.filter(g => !g.trim()).length;
    if (blank > 0 && !armed) {
      armed = true;
      send.textContent = `還有 ${blank} 題空白，再按一次就交卷`;
      return;
    }
    send.disabled = true;
    const flat = groups.flatMap(g => g.questions.map(q => ({ g, q })));
    const byKind: Record<string, [number, number]> = {};
    let correct = 0;
    flat.forEach(({ g, q }, n) => {
      const ok = isRight(g, q, given[n]);
      if (ok) correct += 1;
      const prev = byKind[g.kind] ?? [0, 0];
      byKind[g.kind] = [prev[0] + (ok ? 1 : 0), prev[1] + 1];
    });
    try {
      await save({ ...newTask(ep, "read", { input: given.map(g => g.trim()).join(" | "), seconds: Math.round(spent), correct, total: questions.length, byKind }), itemId });
    } catch (err) {
      send.disabled = false;
      throw err;
    }
    handedIn = true;
    clearInterval(timer);
    localStorage.removeItem(draft);
    result(correct);
  }) });

  const left = h("span", {});
  const change = (n: number, value: string) => { given[n] = value; cur = n; refreshMini(); keep(); refresh(); };
  const refresh = () => {
    armed = false;
    send.textContent = "交卷";
    left.textContent = ` ${given.filter(g => g.trim()).length}/${questions.length}`;
  };
  refresh();

  const hasHighlight = () => textPane.querySelector(".sent.hl") !== null;

  // One row of buttons where only one can be on
  const buttons = (n: number, values: string[], labels: string[], kind: string, checkEvidence = false) => {
    const list = values.map((v, i) => h("button", { type: "button", "data-answer": v, "aria-pressed": String(given[n] === v), onclick: () => {
      if (checkEvidence && evidenceMode && v !== "NOT GIVEN" && !hasHighlight()) {
        toast("先回短文點一句證據再選（NOT GIVEN 不用點）");
        return;
      }
      for (const b of list) b.setAttribute("aria-pressed", String(b === list[i]));
      change(n, v);
    } }, labels[i]));
    return h("div", { class: kind }, ...list);
  };
  const blank = (n: number) => {
    const box = h("input", { class: "fill", type: "text", "data-n": n, "aria-label": `第 ${first + n} 題`, autocomplete: "off", autocapitalize: "none", autocorrect: "off", spellcheck: "false" });
    box.value = given[n];
    box.addEventListener("input", () => change(n, box.value));
    box.addEventListener("focus", () => { cur = n; refreshMini(); });
    return h("span", { class: "nowrap" }, h("b", {}, `${first + n} `), box);
  };

  let evidenceToggleAdded = false;
  function groupView(g: ReadingGroup): HTMLElement {
    const start = questions.indexOf(g.questions[0]);
    const showEvidenceBtn = half !== undefined && g.kind === "pick" && !evidenceToggleAdded;
    if (showEvidenceBtn) evidenceToggleAdded = true;
    const evBtn = showEvidenceBtn ? h("button", {
      id: "evidence-mode",
      type: "button",
      "aria-pressed": "false",
      lang: "zh-Hant",
      onclick: () => {
        evidenceMode = !evidenceMode;
        evBtn!.setAttribute("aria-pressed", String(evidenceMode));
      },
    }, "先點證據句再選 T/F") : null;

    const ask = (q: ReadingQuestion, n: number): (Node | false)[] => {
      const label = h("p", {}, h("b", {}, `${first + n} `), q.text);
      if (g.kind === "pick") return [label, buttons(n, g.scale!, g.scale!, "three", true)];
      if (g.kind === "choice") return [label, buttons(n, q.options!.map((_, i) => letter(i)), q.options!.map((o, i) => `${letter(i)}. ${o}`), "four")];
      const pick = h("select", { "aria-label": `第 ${first + n} 題` }, h("option", { value: "" }, "選一個"),
        ...g.options!.map(option => h("option", { value: option[0], selected: given[n] === option[0] }, named(option))));
      pick.addEventListener("change", () => change(n, pick.value));
      return [label, pick];
    };
    const pieces = (q: ReadingQuestion, n: number): (Node | string)[] => {
      const [before, after] = q.text.split("___");
      return [before, blank(n), after];
    };
    const list = g.kind !== "gap" ? h("ol", { class: "answers" }, ...g.questions.map((q, i) => h("li", { id: `ask-${first + start + i}` }, ...ask(q, start + i))))
      : g.flow ? h("p", { class: "gaps" }, ...g.questions.flatMap((q, i) => [...pieces(q, start + i), " "]))
        : h("ul", { class: "gaps" }, ...g.questions.flatMap((q, i) => [
          q.head ? h("li", { class: "head" }, h("b", {}, q.head)) : null, h("li", { id: `ask-${first + start + i}` }, ...pieces(q, start + i))]));
    return h("section", { class: "group", lang: "en" },
      h("h2", {}, `Questions ${first + start}–${first + start + g.questions.length - 1}`), h("p", {}, g.lead),
      evBtn,
      g.kind === "pick" && h("details", { lang: "zh-Hant" }, h("summary", {}, "三個選項怎麼分"),
        h("p", {}, `${g.scale![0]}：和原文意思相同。`), h("p", {}, `${g.scale![1]}：和原文意思相反。`), h("p", {}, "NOT GIVEN：原文沒說，不要用常識猜。")),
      g.title && !g.options?.every(isParagraph) ? h("h3", {}, g.title) : null,
      g.options && !g.options.every(isParagraph) ? h("ul", { class: "choices" }, ...g.options.map(([key, text]) => h("li", {}, h("b", {}, key), text))) : null,
      list);
  }

  // Sticky mini-prompt bar for mobile so learners can check the current question without losing scroll
  const miniText = h("span", { id: "mini-text", lang: "en" });
  const refreshMini = () => {
    const q = questions[cur];
    miniText.textContent = `${first + cur}. ${q.text.replace("___", "____")}`;
  };
  refreshMini();
  const miniBar = h("div", { id: "mini-q", class: "mini-q" },
    miniText,
    h("button", { id: "mini-prev", type: "button", "aria-label": "上一題", onclick: () => { cur = (cur - 1 + questions.length) % questions.length; refreshMini(); } }, "‹"),
    h("button", { id: "mini-next", type: "button", "aria-label": "下一題", onclick: () => { cur = (cur + 1) % questions.length; refreshMini(); } }, "›"),
    h("button", { id: "mini-go", type: "button", onclick: () => {
      switchPane("to-ask");
      document.getElementById(`ask-${first + cur}`)?.scrollIntoView({ block: "center" });
    } }, "作答"));

  // Tap sentences to highlight them in soft yellow (CD-IELTS style)
  const highlightable = (p: string): Node[] => splitSentences(p).map(s => {
    const span = h("span", { class: "sent", tabindex: "0", role: "button" }, s);
    const toggle = () => span.classList.toggle("hl");
    span.addEventListener("click", toggle);
    span.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
    return span;
  });

  // On a phone the text and the questions swap places; both keep their scroll position
  const textPane = h("div", { id: "pane-text", class: "pane" }, miniBar, article(read, highlightable));
  const askPane = h("div", { id: "pane-ask", class: "pane off" }, ...groups.map(groupView), send);
  const switchPane = (id: string) => {
    for (const [b, pane] of [[toText, textPane], [toAsk, askPane]] as const) {
      b.setAttribute("aria-pressed", String(b.id === id));
      pane.classList.toggle("off", b.id !== id);
    }
  };
  const tab = (id: string, on: boolean, ...label: (Node | string)[]) => h("button", { id, type: "button", "aria-pressed": String(on), onclick: () => switchPane(id) }, ...label);
  const toText = tab("to-text", true, "短文"), toAsk = tab("to-ask", false, "題目", left);

  const shown = (g: ReadingGroup, value: string) => {
    if (!value.trim()) return "空白";
    const option = g.options?.find(([key]) => key === value);
    return option ? named(option) : value;
  };
  const result = (correct: number) => {
    root.classList.remove("exam");
    time.remove();
    draw(
      h("h1", { id: "score" }, `${questions.length} 題答對 ${correct} 題`),
      h("p", {}, `用了 ${spoken(Math.round(spent))}${spent > limit ? `，目標是 ${minutes} 分鐘` : ""}。${half === 1 ? "同一篇的後半留到下一次。" : ""}`),
      h("ol", { class: "answers" }, ...groups.flatMap(g => g.questions.map(q => {
        const n = questions.indexOf(q), ok = isRight(g, q, given[n]), no = first + n;
        const nearSpell = !ok && g.kind === "gap" && readingGapGrade(g, q, given[n]) === "spelling";
        const right = g.kind === "choice" ? `${q.answer}. ${q.options![q.answer.charCodeAt(0) - 65]}` : shown(g, q.answer);
        return h("li", { id: `q-${no}`, class: ok ? "ok" : "no" },
          h("p", { lang: "en" }, `${no}. ${q.text.replace("___", "_____")}`),
          h("p", {}, h("b", {}, ok ? `${right}，答對了` : `正確是 ${right}`)),
          !ok && h("p", {}, `你的答案：${shown(g, given[n])}${nearSpell ? "（拼字差一點）" : ""}`),
          h("p", {}, q.why),
          q.evidence !== null && h("button", { type: "button", onclick: () => document.getElementById(`proof-${no}`)?.scrollIntoView({ block: "center", behavior: "smooth" }) }, "看原文這一句"));
      }))),
      finish(done),
      h("p", {}, "黃色是答案的依據，點一下就回到那一題的解說。"),
      article(read, p => marked(p, questions, first)));
  };

  root.classList.add("exam");
  root.querySelector("header")!.append(time);
  body.append(h("div", { class: "swap" }, toText, toAsk), h("div", { class: "panes" }, textPane, askPane));
  return root;
}

// "Paragraph A" already says its letter, so it is not listed or lettered again
const isParagraph = ([key, text]: [string, string]) => text === `Paragraph ${key}`;
const named = (option: [string, string]) => isParagraph(option) ? option[1] : option.join(". ");

const LEVEL = ["較簡單", "中等", "較難"]; // passages come in sets of three

// All passages are always open: they do not give the story away
export function readingList(episodes: Episode[], tasks: TaskRow[], open: (ep: Episode) => void): HTMLElement {
  const wholeMin = bandProfile().readWholeMin;
  const scores = episodes.map(ep => readingScore(ep, tasks));
  const state = (ep: Episode, n: number) => {
    const size = questionsOf(ep.read).length, score = scores[n];
    return loadDraft(`ielts-trainer-${ep.id}-read`, size) ? "做到一半" : score ? `答對 ${score.correct}/${score.total}` : `${size} 題`;
  };
  return h("section", { class: "block" }, h("h2", {}, "閱讀整篇計時"),
    h("p", { id: "reading-total" }, scores.every(s => s !== null) ? `${episodes.length} 篇合計，${scores.reduce((sum, s) => sum + s.total, 0)} 題答對 ${scores.reduce((sum, s) => sum + s.correct, 0)} 題。`
      : `不算每天的份，有 ${wholeMin} 分鐘空檔再做一篇。`),
    h("ul", { id: "reading", class: "past" }, ...episodes.map((ep, n) => h("li", {},
      h("button", { type: "button", onclick: () => open(ep) },
        h("small", {}, `${LEVEL[n % LEVEL.length]}，${state(ep, n)}`),
        h("span", { lang: "en" }, ep.read.title))))));
}
