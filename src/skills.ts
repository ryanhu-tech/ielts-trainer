import { countWords, slips } from "./checks";
import { connectParts } from "./connect";
import { attempt as guarded, h, message, toast } from "./dom";
import type { Episode } from "./episode";
import { band, CRITERIA, type Criterion, mark, type Review, savedKey } from "./gemini";
import { type Fluency, fluency } from "./pauses";
import { loadAudio } from "./practice";
import { newTask, type TaskRow } from "./tasks";

export interface Options { ep: Episode; past: TaskRow[]; save: (row: TaskRow) => Promise<void>; done: () => void }

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const spoken = (s: number) => s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${s % 60} 秒`;

export function frame(title: string, leave: () => void): { root: HTMLElement; body: HTMLElement; draw: (...parts: (Node | null | false | "")[]) => void } {
  const body = h("div", { class: "question" });
  const root = h("div", { class: "practice" },
    h("header", {}, h("button", { id: "leave", class: "quiet", type: "button", onclick: leave }, "離開"), h("span", { class: "tag" }, title)), body);
  return { root, body, draw: (...parts) => { body.replaceChildren(...parts.filter((p): p is Node => p instanceof Node)); window.scrollTo(0, 0); } };
}

export const finish = (done: () => void) => h("button", { id: "finish", class: "primary", type: "button", onclick: done }, "回首頁");

export async function copy(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
  toast("已複製，去聊天視窗貼上就好。");
}

// --- Speaking ------------------------------------------------------------

const PREPARE = 60, LIMIT = 120, SHORTEST = 30; // seconds; the first two follow the real test

export function speakScreen({ ep, past, save, done }: Options): HTMLElement {
  const { topic, points, phrases, sample, audio } = ep.speak;
  let timer: ReturnType<typeof setInterval> | undefined;
  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let awake: WakeLockSentinel | null = null;
  let playing: HTMLAudioElement | null = null;
  let closed = false;
  let notes = "";
  let before = [...past].reverse().find(p => p.recorded) ?? null;

  const release = () => {
    clearInterval(timer);
    playing?.pause();
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stream?.getTracks().forEach(t => t.stop());
    void awake?.release().catch(() => { /* already released */ });
    stream = null; recorder = null; awake = null;
  };
  const leave = () => { closed = true; release(); done(); };
  const { root, draw } = frame(`第 ${ep.number} 集，說`, leave);

  const card = () => h("div", { class: "notice", lang: "en" }, h("p", {}, h("b", {}, topic)), h("p", {}, "You should say:"),
    h("ul", { class: "points" }, ...points.map(p => h("li", {}, p))));

  const run = (box: HTMLElement, seconds: number, end: () => void): () => number => {
    const from = performance.now();
    const past = () => (performance.now() - from) / 1000;
    const tick = () => {
      box.textContent = clock(Math.max(0, Math.ceil(seconds - past())));
      if (past() >= seconds) { clearInterval(timer); end(); }
    };
    clearInterval(timer);
    timer = setInterval(tick, 250);
    tick();
    return past;
  };

  function ready(): void {
    draw(h("h1", {}, "看題目，說 1 到 2 分鐘"), card(),
      h("p", {}, "和考試一樣，先準備 1 分鐘。說錯不用停，繼續說下去。"),
      h("button", { id: "prepare", class: "primary", type: "button", onclick: prepare }, "開始準備"),
      h("details", {}, h("summary", {}, "可以用的句型"), h("ul", { class: "points", lang: "en" }, ...phrases.map(p => h("li", {}, p)))));
  }

  function prepare(): void {
    const left = h("p", { id: "clock", class: "clock" });
    const box = h("textarea", { id: "notes", rows: 4, lang: "en", placeholder: "記幾個關鍵字，不要寫整句" });
    box.value = notes;
    box.addEventListener("input", () => { notes = box.value; });
    draw(left, card(), box,
      h("button", { id: "record", class: "primary", type: "button", onclick: () => void record() }, "開始錄音"),
      h("button", { id: "no-mic", type: "button", onclick: () => talk(null) }, "不錄音，只計時"));
    run(left, PREPARE, () => { left.textContent = "時間到，開始說吧"; });
  }

  async function record(): Promise<void> {
    try {
      const got = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (closed) return got.getTracks().forEach(t => t.stop());
      stream = got;
      talk(new MediaRecorder(got));
    } catch (err) {
      toast(`不能使用麥克風：${message(err)}。可以選「不錄音，只計時」。`);
    }
  }

  function talk(rec: MediaRecorder | null): void {
    recorder = rec;
    const left = h("p", { id: "clock", class: "clock live" });
    const chunks: Blob[] = [];
    let ended = false;
    const end = () => {
      if (ended || closed) return;
      ended = true;
      const seconds = Math.round(past());
      const type = rec?.mimeType ?? "";
      if (!rec) { release(); return void result(seconds, null); }
      rec.addEventListener("stop", () => { release(); if (!closed) void result(seconds, new Blob(chunks, { type })); }, { once: true });
      rec.stop();
    };
    rec?.addEventListener("dataavailable", e => chunks.push(e.data));
    draw(left, h("p", {}, rec ? "錄音中" : "計時中"), card(), notes.trim() ? h("p", { class: "notes", lang: "en" }, notes) : null,
      h("button", { id: "stop", class: "primary", type: "button", onclick: end }, "說完了"));
    rec?.start();
    void navigator.wakeLock?.request("screen").then(lock => { if (ended || closed) void lock.release(); else awake = lock; }).catch(() => { /* optional */ });
    const past = run(left, LIMIT, end);
  }

  async function result(seconds: number, blob: Blob | null): Promise<void> {
    let sound: Fluency | null = null;
    if (blob) {
      try {
        // 16 kHz is plenty for finding pauses and keeps two minutes small
        const decoded = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await blob.arrayBuffer());
        sound = fluency(decoded.getChannelData(0), decoded.sampleRate);
      } catch (err) {
        toast(`這段錄音無法分析：${message(err)}`);
      }
      if (closed) return;
    }
    const silent = sound !== null && sound.talkSeconds === 0;
    const enough = seconds >= SHORTEST && !silent;
    if (enough) {
      try {
        await save(newTask(ep, "speak", { input: "", seconds, recorded: blob !== null, ...sound }));
      } catch (err) {
        toast(`存檔失敗：${message(err)}`);
      }
    }
    const parts: (Node | null)[] = [
      h("h1", { id: "score" }, silent ? "錄音裡沒有聲音" : enough ? `說了 ${spoken(seconds)}` : `只說了 ${seconds} 秒`),
      silent ? h("p", {}, "檢查麥克風有沒有被遮住，再錄一次。") : !enough ? h("p", {}, `至少說 ${SHORTEST} 秒才算完成。想不到內容，就照題目的四個提示一個一個說。`) : null];
    if (enough && sound) {
      parts.push(h("p", { id: "pauses" }, sound.pauses === 0 ? "中間沒有超過 1 秒的停頓。" : `中間停頓超過 1 秒有 ${sound.pauses} 次，最長 ${sound.longest} 秒。`));
      if (before?.pauses !== undefined) parts.push(h("p", {}, `上一次說了 ${spoken(before.seconds)}，停頓 ${before.pauses} 次。`));
      before = { ...newTask(ep, "speak", { input: "", seconds }), ...sound };
    }
    if (enough && seconds < 60) parts.push(h("p", {}, "考試要說 1 到 2 分鐘，下次多加一個例子。"));
    if (blob && !silent) {
      const url = URL.createObjectURL(blob);
      const file = new File([blob], `ielts-${ep.id}-speak.${blob.type.includes("mp4") ? "m4a" : "webm"}`, { type: blob.type });
      parts.push(h("h2", {}, "聽自己說的"), h("audio", { id: "mine", controls: true, src: url }),
        h("p", {}, "錄音不會存檔，離開這頁就沒了。"),
        h("button", { id: "keep", type: "button", onclick: guarded("分享", async () => {
          if (navigator.canShare?.({ files: [file] })) {
            await navigator.share({ files: [file] }).catch((err: unknown) => { if (!(err instanceof DOMException && err.name === "AbortError")) throw err; });
          } else h("a", { href: url, download: file.name }).click();
        }) }, "分享或下載錄音"));
    }
    if (enough) parts.push(
      h("h2", {}, "對照一下"),
      h("fieldset", { class: "self" }, ...["四個提示都說到了", "有舉一個具體的例子", "沒有中途改用中文"].map(t => h("label", {}, h("input", { type: "checkbox" }), t))),
      h("details", { id: "sample" }, h("summary", {}, "看示範，聽別人怎麼說"),
        h("button", { id: "play-sample", type: "button", onclick: guarded("播放", async () => {
          if (playing && !playing.paused) return playing.pause();
          playing ??= await loadAudio(audio);
          if (!closed) await playing.play();
        }) }, "播放或暫停示範"),
        h("p", { class: "passage", lang: "en" }, sample)));
    parts.push(h("button", { id: "again", type: "button", onclick: () => { playing?.pause(); prepare(); } }, enough ? "再說一次" : "再試一次"), finish(leave));
    draw(...parts);
  }

  ready();
  return root;
}

// --- Writing -------------------------------------------------------------

const ENOUGH = 50; // words needed to hand in; the goal itself is ep.write.min

const review = (ep: Episode, text: string) => `請當我的雅思寫作老師，批改下面這段文字。
1. 只挑最影響分數的兩個問題，說明原因，並示範怎麼改那一句。
2. 其他文法和拼字錯誤各用一行列出。
3. 不要幫我重寫整段，我要自己改。
4. 不要給精確分數。

題目：${ep.write.topic} ${ep.write.instruction}

我寫的（${countWords(text)} 字）：
${text}`;

export function writeScreen({ ep, past, save, done }: Options): HTMLElement {
  const { topic, instruction, min, tips, sample } = ep.write;
  const { root, draw } = frame(`第 ${ep.number} 集，寫`, done);
  const DRAFT = `ielts-trainer-draft-${ep.id}`;
  let text = localStorage.getItem(DRAFT) ?? past.at(-1)?.input ?? "";
  // The latest version that was marked; what to compare the next one with
  let marked = [...past].reverse().find(p => p.review)?.review ?? null;
  const task = () => h("div", { class: "notice", lang: "en" }, h("p", {}, h("b", {}, topic)), h("p", {}, instruction));

  function edit(): void {
    const from = performance.now();
    const count = h("p", { id: "count", role: "status" });
    const box = h("textarea", { id: "essay", rows: 11, lang: "en", "aria-label": "你的文章", autocapitalize: "sentences" });
    box.value = text;
    const send = h("button", { id: "send", class: "primary", type: "button", onclick: guarded("存檔", async () => {
      send.disabled = true;
      const row = newTask(ep, "write", { input: text, seconds: Math.round((performance.now() - from) / 1000) });
      try {
        await save(row);
      } catch (err) {
        send.disabled = false;
        throw err;
      }
      localStorage.removeItem(DRAFT);
      result(row);
    }) }, "寫好了");
    const update = () => {
      const n = countWords(text);
      count.textContent = n >= min ? `${n} 字，夠了` : `${n} 字，目標 ${min} 字`;
      send.disabled = n < ENOUGH;
    };
    box.addEventListener("input", () => { text = box.value; localStorage.setItem(DRAFT, text); update(); });
    update();
    draw(h("h1", {}, `寫一段 ${min} 字`), task(),
      marked && h("details", { id: "last-review", open: true }, h("summary", {}, `上一版約 ${band(marked.scores).toFixed(1)} 分，這次要改`),
        h("ul", { class: "points" }, h("li", {}, marked.idea), ...marked.fixes.map(f => h("li", {}, h("b", { lang: "en" }, f.said), h("br"), f.why)))),
      h("details", {}, h("summary", {}, "不知道怎麼開始"), h("ol", { class: "points" }, ...tips.map(t => h("li", {}, t)))),
      box, count, send, h("p", {}, `草稿會自動保存，隨時可以離開。滿 ${ENOUGH} 字就能交。用電腦打字更接近考試。`));
  }

  function result(row: TaskRow): void {
    const found = slips(row.input), n = countWords(row.input), key = savedKey(), before = marked;
    const report = h("section", { id: "review", class: "advice", role: "status" });
    const ask = async () => {
      report.replaceChildren(h("p", {}, "Gemini 正在看你的文章，請等一下。"));
      try {
        const got = await mark(key!, ep.write, row.input);
        row.review = marked = got;
        // Kept even when the learner has left this page while waiting
        try { await save(row); } catch (err) { toast(`存檔失敗：${message(err)}`); }
        report.replaceChildren(...reviewParts(got, before));
      } catch (err) {
        report.replaceChildren(h("p", {}, message(err)), h("button", { id: "retry-review", class: "primary", type: "button", onclick: () => void ask() }, "再試一次"));
      }
    };
    if (key) report.append(h("button", { id: "mark", class: "primary", type: "button", onclick: () => void ask() }, "請 Gemini 批改"),
      h("p", {}, "會給估計分數、最該改的兩句，和內容怎麼寫更好。文章會傳給 Google。"));
    draw(h("h1", { id: "score" }, `寫了 ${n} 字`),
      found.length > 0 ? h("h2", {}, `先改這 ${found.length} 個小地方`) : h("p", {}, "沒抓到大小寫、標點這類小錯。"),
      found.length > 0 ? h("ul", { id: "slips", class: "missed" }, ...found.map(s => h("li", {}, h("b", { lang: "en" }, s.found), h("span", {}, s.fix)))) : null,
      key ? report : h("div", { class: "notice" }, h("h2", {}, "想知道大概幾分嗎？"),
        h("p", {}, "上面只抓得到固定規則的小錯。接上 Gemini 後，這裡會直接給估計分數和修改建議。"),
        h("button", { id: "connect", class: "primary", type: "button", onclick: () => draw(...connectParts(() => result(row), () => result(row))) }, "接上 Gemini")),
      h("button", { id: "edit", type: "button", onclick: edit }, "改一改再交一次"),
      h("button", { id: "copy", type: "button", onclick: guarded("複製", () => copy(review(ep, row.input))) }, "複製，拿去別的地方批改"),
      h("details", { id: "sample" }, h("summary", {}, "看示範"), h("p", { class: "passage", lang: "en" }, sample)),
      finish(done));
  }

  edit();
  return root;
}

function reviewParts({ scores, good, idea, fixes, small }: Review, before: Review | null): (Node | string)[] {
  const now = band(scores), then = before && band(before.scores);
  return [
    h("p", { id: "band", class: "estimate" }, "約 ", h("b", {}, now.toFixed(1)), " 分"),
    ...(then === null ? [] : [h("p", { id: "change" }, then === now ? `和上一版一樣，都是約 ${now.toFixed(1)} 分。` : `上一版約 ${then.toFixed(1)} 分。`)]),
    h("dl", { class: "status" }, ...(Object.keys(CRITERIA) as Criterion[]).flatMap(c => [h("dt", {}, CRITERIA[c]), h("dd", {}, scores[c].toFixed(1))])),
    h("p", { class: "tag" }, "這是 AI 的估計，不是正式分數。只看一段文字，同一篇重批也可能差一些，拿來看哪一項最弱就好。"),
    ...(good ? [h("p", {}, h("b", {}, "做得好："), good)] : []),
    h("h2", {}, "內容怎麼寫更好"), h("p", { id: "idea" }, idea),
    ...(fixes.length === 0 ? [] : [h("h2", {}, fixes.length === 1 ? "最該改的一句" : "最該改的兩句"),
      h("ol", { class: "fixes" }, ...fixes.map(f => h("li", {},
        h("p", {}, h("small", {}, "你寫的"), h("span", { lang: "en" }, f.said)), h("p", {}, f.why),
        h("details", {}, h("summary", {}, "先自己改，再看改法"), h("p", { class: "better" }, h("b", { lang: "en" }, f.better))))))]),
    ...(small.length === 0 ? [] : [h("h2", {}, "其他小錯"),
      h("ul", { id: "small", class: "missed", lang: "en" }, ...small.map(f => h("li", {}, h("s", {}, f.said), h("b", {}, f.better))))]),
  ];
}
