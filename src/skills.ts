import { countWords, slips } from "./checks";
import { attempt as guarded, h, message, toast } from "./dom";
import type { Episode } from "./episode";
import { type Fluency, fluency } from "./pauses";
import { loadAudio } from "./practice";
import { type Answer, newTask, type TaskRow } from "./tasks";

interface Options { ep: Episode; past: TaskRow[]; save: (row: TaskRow) => Promise<void>; done: () => void }

const LABEL: Record<Answer, string> = { T: "True", F: "False", NG: "Not Given" };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const spoken = (s: number) => s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${s % 60} 秒`;

function frame(title: string, leave: () => void): { root: HTMLElement; body: HTMLElement; draw: (...parts: (Node | null)[]) => void } {
  const body = h("div", { class: "question" });
  const root = h("div", { class: "practice" },
    h("header", {}, h("button", { id: "leave", class: "quiet", type: "button", onclick: leave }, "離開"), h("span", { class: "tag" }, title)), body);
  return { root, body, draw: (...parts) => { body.replaceChildren(...parts.filter((p): p is Node => p !== null)); window.scrollTo(0, 0); } };
}

const finish = (done: () => void) => h("button", { id: "finish", class: "primary", type: "button", onclick: done }, "回首頁");

export async function copy(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
  toast("已複製，去聊天視窗貼上就好。");
}

// --- Reading -------------------------------------------------------------

// Mark the sentences that decide an answer, each with its question number
function marked(paragraph: string, questions: Episode["read"]["questions"]): (Node | string)[] {
  const spots = questions.flatMap((q, n) => {
    const at = q.evidence ? paragraph.indexOf(q.evidence) : -1;
    return at < 0 ? [] : [{ at, text: q.evidence!, n: n + 1 }];
  }).sort((a, b) => a.at - b.at);
  const out: (Node | string)[] = [];
  let from = 0;
  for (const s of spots) {
    if (s.at < from) continue;
    out.push(paragraph.slice(from, s.at), h("mark", { id: `proof-${s.n}` }, h("b", {}, `${s.n} `), s.text));
    from = s.at + s.text.length;
  }
  return [...out, paragraph.slice(from)];
}

export function readScreen({ ep, save, done }: Options): HTMLElement {
  const { title, paragraphs, questions } = ep.read;
  const { root, draw } = frame(`第 ${ep.number} 集，讀`, done);
  const chosen: (Answer | null)[] = questions.map(() => null);
  const from = performance.now();

  const send = h("button", { id: "send", class: "primary", type: "button", disabled: true, onclick: guarded("存檔", async () => {
    send.disabled = true;
    const correct = questions.filter((q, n) => q.answer === chosen[n]).length;
    try {
      await save(newTask(ep, "read", { input: chosen.join(), seconds: Math.round((performance.now() - from) / 1000), correct, total: questions.length }));
    } catch (err) {
      send.disabled = false;
      throw err;
    }
    result(correct);
  }) }, `還有 ${questions.length} 題沒選`);

  const ask = questions.map((q, n) => {
    const buttons = (["T", "F", "NG"] as Answer[]).map(a => h("button", { type: "button", "data-answer": a, "aria-pressed": "false", onclick: () => {
      chosen[n] = a;
      for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.answer === a));
      const left = chosen.filter(c => c === null).length;
      send.disabled = left > 0;
      send.textContent = left > 0 ? `還有 ${left} 題沒選` : "交卷";
    } }, LABEL[a]));
    return h("li", {}, h("p", { lang: "en" }, `${n + 1}. ${q.statement}`), h("div", { class: "three" }, ...buttons));
  });

  const result = (correct: number) => draw(
    h("h1", { id: "score" }, `${questions.length} 題答對 ${correct} 題`),
    h("ol", { class: "answers" }, ...questions.map((q, n) => {
      const ok = q.answer === chosen[n];
      return h("li", { class: ok ? "ok" : "no" },
        h("p", { lang: "en" }, `${n + 1}. ${q.statement}`),
        h("p", {}, h("b", {}, ok ? `${LABEL[q.answer]}，答對了` : `正確是 ${LABEL[q.answer]}，你選 ${LABEL[chosen[n]!]}`)),
        h("p", {}, q.why),
        q.evidence !== null && h("button", { type: "button", onclick: () => document.getElementById(`proof-${n + 1}`)?.scrollIntoView({ block: "center", behavior: "smooth" }) }, "看原文這一句"));
    })),
    finish(done),
    h("article", { class: "passage", lang: "en" }, h("h2", {}, title), ...paragraphs.map(p => h("p", {}, ...marked(p, questions)))));

  draw(
    h("article", { class: "passage", lang: "en" }, h("h1", {}, title), ...paragraphs.map(p => h("p", {}, p))),
    h("div", { class: "notice" },
      h("p", {}, h("b", {}, "True"), "：原文說的一樣。"),
      h("p", {}, h("b", {}, "False"), "：原文說的相反。"),
      h("p", {}, h("b", {}, "Not Given"), "：原文沒提，不要用常識猜。")),
    h("ol", { class: "answers" }, ...ask), send);
  return root;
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
  const task = () => h("div", { class: "notice", lang: "en" }, h("p", {}, h("b", {}, topic)), h("p", {}, instruction));

  function edit(): void {
    const from = performance.now();
    const count = h("p", { id: "count", role: "status" });
    const box = h("textarea", { id: "essay", rows: 11, lang: "en", "aria-label": "你的文章", autocapitalize: "sentences" });
    box.value = text;
    const send = h("button", { id: "send", class: "primary", type: "button", onclick: guarded("存檔", async () => {
      send.disabled = true;
      try {
        await save(newTask(ep, "write", { input: text, seconds: Math.round((performance.now() - from) / 1000) }));
      } catch (err) {
        send.disabled = false;
        throw err;
      }
      localStorage.removeItem(DRAFT);
      result();
    }) }, "寫好了");
    const update = () => {
      const n = countWords(text);
      count.textContent = n >= min ? `${n} 字，夠了` : `${n} 字，目標 ${min} 字`;
      send.disabled = n < ENOUGH;
    };
    box.addEventListener("input", () => { text = box.value; localStorage.setItem(DRAFT, text); update(); });
    update();
    draw(h("h1", {}, `寫一段 ${min} 字`), task(),
      h("details", {}, h("summary", {}, "不知道怎麼開始"), h("ol", { class: "points" }, ...tips.map(t => h("li", {}, t)))),
      box, count, send, h("p", {}, `草稿會自動保存，隨時可以離開。滿 ${ENOUGH} 字就能交。用電腦打字更接近考試。`));
  }

  function result(): void {
    const found = slips(text), n = countWords(text);
    draw(h("h1", { id: "score" }, `寫了 ${n} 字`),
      found.length > 0 ? h("h2", {}, `先改這 ${found.length} 個小地方`) : h("p", {}, "沒抓到大小寫、標點這類小錯。"),
      found.length > 0 ? h("ul", { id: "slips", class: "missed" }, ...found.map(s => h("li", {}, h("b", { lang: "en" }, s.found), h("span", {}, s.fix)))) : null,
      h("p", {}, "這裡只能抓固定規則的錯，看不出文法和內容好不好。複製下面的文字，貼給 Duet 或其他 AI 批改。"),
      h("button", { id: "copy", class: "primary", type: "button", onclick: guarded("複製", () => copy(review(ep, text))) }, "複製，拿去批改"),
      h("button", { id: "edit", type: "button", onclick: edit }, "改一改再交一次"),
      h("details", { id: "sample" }, h("summary", {}, "看示範"), h("p", { class: "passage", lang: "en" }, sample)),
      finish(done));
  }

  edit();
  return root;
}
