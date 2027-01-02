import { h, message, toast } from "./dom";
import type { Fix } from "./gemini";
import { finish, frame } from "./skills";
import type { TaskRow } from "./tasks";

// Recycles the learner's own AI-flagged speaking and writing fixes into quick 5-second drills.
export interface SpotItem {
  id: string;
  source: "speak" | "write";
  said: string;
  better: string;
  why: string;
  kind: "gap" | "pick";
  prompt?: string;
  answer?: string;
}

const MAX_SESSION = 8;

const tokens = (s: string) => s.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
const normWord = (s: string) => s.toLowerCase().replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, "");

function hashCode(s: string): number {
  let hVal = 0;
  for (let i = 0; i < s.length; i++) hVal = ((hVal << 5) - hVal + s.charCodeAt(i)) | 0;
  return Math.abs(hVal);
}

function toSpot(fix: Fix, source: "speak" | "write", id: string): SpotItem {
  const a = tokens(fix.said), b = tokens(fix.better);
  let pre = 0;
  while (pre < a.length && pre < b.length && normWord(a[pre]) === normWord(b[pre])) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && normWord(a[a.length - 1 - suf]) === normWord(b[b.length - 1 - suf])) suf++;
  const diff = b.slice(pre, b.length - suf);
  if (pre > 0 && suf > 0 && diff.length >= 1 && diff.length <= 2) {
    const clean = diff.join(" ").replace(/[.,;:!?]+$/, "");
    const tail = b.slice(b.length - suf).join(" ");
    if (clean.length > 0) {
      return { id, source, ...fix, kind: "gap", prompt: `${b.slice(0, pre).join(" ")} ____ ${tail}`, answer: clean };
    }
  }
  return { id, source, ...fix, kind: "pick" };
}

export function extractSpotItems(tasks: TaskRow[]): SpotItem[] {
  const out: SpotItem[] = [];
  const seen = new Set<string>();
  const ordered = [...tasks].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const t of ordered) {
    const entries: [Fix[], "speak" | "write"] = t.fixes?.length
      ? [t.fixes, "speak"]
      : t.review?.fixes?.length
        ? [t.review.fixes, "write"]
        : [[], "write"];
    for (const [n, f] of entries[0].entries()) {
      const key = f.said.trim().toLowerCase();
      if (!key || seen.has(key) || key === f.better.trim().toLowerCase()) continue;
      seen.add(key);
      out.push(toSpot(f, entries[1], `${t.id}-${n}`));
    }
  }
  return out;
}

export function spotCard(count: number, open: () => void): HTMLElement {
  return h("section", { id: "spot-card", class: "block" },
    h("h2", {}, "我的改錯閃卡"),
    h("p", {}, `把你以前說錯／寫錯的句子變成 5 秒快答，專治重複犯的盲點。`),
    h("button", { id: "open-spot", type: "button", onclick: open }, `開始改錯閃卡（${count} 題）`));
}

export function spotScreen({ items, save, done }: { items: SpotItem[]; save: (row: TaskRow) => Promise<void>; done: () => void }): HTMLElement {
  const queue = items.slice(0, MAX_SESSION);
  const from = performance.now();
  let index = 0;
  let correct = 0;
  const { root, body } = frame("我的改錯閃卡", done);

  function show(): void {
    if (index >= queue.length) return void summary();
    const item = queue[index];
    const fromLabel = item.source === "speak" ? "口說紀錄" : "寫作紀錄";
    const head = [
      h("p", { class: "tag" }, `第 ${index + 1} / ${queue.length} 題 · 來自${fromLabel}`),
      h("h1", {}, item.kind === "gap" ? "補上更自然的表達" : "哪一句更自然？"),
    ];

    const reveal = (ok: boolean, picked?: string) => {
      if (ok) correct++;
      const next = h("button", { id: "next", class: "primary", type: "button", onclick: () => { index++; show(); } },
        index + 1 < queue.length ? "下一題" : "看結果");
      body.replaceChildren(
        ...head,
        h("p", { id: "verdict", class: ok ? "right ask" : "wrong ask" }, ok ? "答對了！" : "差一點"),
        h("div", { class: "fixes" }, h("li", {},
          picked ? h("p", {}, h("small", {}, "你答的"), h("span", { lang: "en" }, picked)) : null,
          h("p", {}, h("small", {}, "原本"), h("span", { lang: "en" }, item.said)),
          h("p", { class: "better" }, h("small", {}, "更自然"), h("b", { lang: "en" }, item.better)),
          h("p", {}, item.why))),
        next);
    };

    if (item.kind === "gap" && item.prompt && item.answer) {
      const box = h("input", {
        id: "spot-input", class: "fill", type: "text", lang: "en", "aria-label": "填空答案",
        autocomplete: "off", autocapitalize: "none", autocorrect: "off", spellcheck: "false",
      });
      const [before, after] = item.prompt.split("____");
      const send = h("button", { id: "spot-send", class: "primary", type: "button", onclick: () => {
        const typed = box.value.trim();
        reveal(typed.toLowerCase() === item.answer!.toLowerCase(), typed || "空白");
      } }, "核對");
      box.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); send.click(); } });
      body.replaceChildren(...head,
        h("p", { class: "sentence", lang: "en" }, before, box, after),
        h("p", { class: "tag" }, `你之前說／寫過：「${item.said}」`),
        send);
      box.focus();
    } else {
      const flipped = hashCode(item.said) % 2 === 1;
      const options = flipped ? [item.better, item.said] : [item.said, item.better];
      body.replaceChildren(...head,
        h("div", { class: "four" }, ...options.map((text, n) => h("button", {
          type: "button", class: "spot-opt", lang: "en", "data-ok": String(text === item.better),
          onclick: () => reveal(text === item.better, text),
        }, `${n === 0 ? "A" : "B"}. ${text}`))));
    }
  }

  async function summary(): Promise<void> {
    const row: TaskRow = {
      id: crypto.randomUUID(), milestone: "task", itemId: "spot", skill: "write",
      input: queue.map(q => q.said).join(" | "),
      seconds: Math.round((performance.now() - from) / 1000),
      correct, total: queue.length, createdAt: new Date().toISOString(),
    };
    try { await save(row); } catch (err) { toast(`存檔失敗：${message(err)}`); }
    body.replaceChildren(
      h("h1", { id: "score" }, `${queue.length} 題，答對 ${correct} 題`),
      h("p", {}, "每次 AI 批改後，這裡都會自動收進新卡。"),
      finish(done));
  }

  show();
  return root;
}
