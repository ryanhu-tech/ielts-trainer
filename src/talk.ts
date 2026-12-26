import { message as reason, attempt as guarded, h, toast } from "./dom";
import { type Face, face, type Mood } from "./face";
import { type Advice, advise, type Events, type Fix, forgetKey, gemini, type Partner, savedKey, type Topic, useKey } from "./gemini";
import { type Fluency, fluency } from "./pauses";
import { finish, frame, spoken } from "./skills";
import { endOfTurn, HEAR_RATE, join, loudness, resampler, toWav } from "./sound";
import type { TaskRow } from "./tasks";

export interface Talks { topics: Topic[]; trial: { topic: string; opening: string; bridge: string; closing: string; audio: string[] } }
interface Options { talks: Talks; past: TaskRow[]; save: (row: TaskRow) => Promise<void>; done: () => void }

export const TALK_MINUTES = 5;
const LONGEST_ANSWER = 90, LONGEST_TALK = 8 * 60; // seconds
export const SHORT_ANSWER = 5;                    // seconds; a guess at "too short to score well"

// The topic used longest ago comes first; ones never used come before all others
export function nextTopic(topics: Topic[], past: TaskRow[]): number {
  const last = topics.map(t => past.filter(p => p.itemId === `talk-${t.id}`).map(p => p.createdAt).sort().at(-1) ?? "");
  return last.indexOf([...last].sort()[0]);
}

export function trialLines({ topics, trial }: Talks): string[] {
  const topic = topics.find(t => t.id === trial.topic)!;
  const [first, ...rest] = topic.part1, [general, ...last] = topic.part3;
  return [`${trial.opening} ${first}`, ...rest, `${trial.bridge} ${general}`, ...last, trial.closing];
}

// Recorded questions in a fixed order: works offline and without a key, but hears nothing
function recorded(talks: Talks, ctx: AudioContext, events: Events): Partner {
  const lines = trialLines(talks);
  let at = 0, closed = false;
  const ask = async () => {
    try {
      const res = await fetch(talks.trial.audio[at]);
      if (!res.ok) throw new Error(`音檔 HTTP ${res.status}`);
      const clip = await ctx.decodeAudioData(await res.arrayBuffer());
      if (closed) return;
      events.sound(new Float32Array(clip.getChannelData(0)), clip.sampleRate);
      events.said(lines[at]);
      events.turn(++at === lines.length);
    } catch (err) {
      if (!closed) events.lost(`載入失敗：${reason(err)}`);
    }
  };
  void ask();
  return { hear: () => {}, open: () => {}, answered: () => { setTimeout(() => { if (!closed) void ask(); }, 900); }, close: () => { closed = true; } };
}

interface Turn { question: string; answer: string; blocks: Float32Array[] }

export function talkCard(open: () => void): HTMLElement {
  const nora = face(null);
  return h("section", { class: "block" }, h("div", { id: "talk", class: "night card nora" }, nora.el,
    h("div", { class: "words" },
      h("h2", {}, "和 Nora 說英文"),
      h("p", {}, `她問，你回答，約 ${TALK_MINUTES} 分鐘。想多練再做。`),
      h("button", { id: "open-talk", class: "later", type: "button", onclick: open }, "去找 Nora"))));
}

export function talkScreen({ talks, past, save, done }: Options): HTMLElement {
  let stop = () => {};
  const leave = () => { stop(); done(); };
  const { root, draw } = frame("和 Nora 說英文", leave);
  let at = nextTopic(talks.topics, past);
  let before = [...past].reverse().find(p => p.fixes?.length)?.fixes ?? null;

  function start(): void {
    const key = savedKey(), topic = talks.topics[at];
    const nora = face(null);
    draw(h("div", { class: "night card hello" }, nora.el),
      h("h1", {}, key ? `今天聊：${topic.name}` : "先試玩一次"),
      h("p", {}, "她會問 6 個問題，前 4 題聊你自己，後 2 題問看法，和雅思口說 Part 1、Part 3 一樣。"),
      before && h("div", { id: "remind", class: "notice" }, h("h2", {}, "上次說好要改的"),
        h("ul", { class: "points", lang: "en" }, ...before.map(f => h("li", {}, f.better)))),
      key ? h("button", { id: "begin", class: "primary", type: "button", onclick: () => void begin(topic, key) }, "開始對話")
        : h("button", { id: "trial", class: "primary", type: "button", onclick: () => void begin(trialTopic(), null) }, "開始試玩，不用設定"),
      key && h("button", { id: "other-topic", type: "button", onclick: () => { at = (at + 1) % talks.topics.length; start(); } }, "換一個話題"),
      !key && h("p", {}, "試玩時她照順序問，聽不懂你說什麼。接上 Gemini 以後，她會聽懂並回應你，最後告訴你最該改的兩個地方。"),
      !key && h("button", { id: "connect", type: "button", onclick: connect }, "接上 Gemini"),
      h("p", {}, "先開聲音，找安靜的地方，戴耳機最好。"),
      key && h("details", {}, h("summary", {}, "設定"),
        h("button", { id: "trial", type: "button", onclick: () => void begin(trialTopic(), null) }, "不用 Gemini，練固定題目"),
        h("p", {}, "金鑰只存在這支手機。"),
        h("button", { id: "forget", type: "button", onclick: () => { forgetKey(); start(); toast("已從這支手機刪除金鑰。"); } }, "刪除金鑰")));
  }

  const trialTopic = () => talks.topics.find(t => t.id === talks.trial.topic)!;

  function connect(): void {
    const box = h("input", { id: "key", type: "text", lang: "en", autocomplete: "off", autocapitalize: "none", spellcheck: "false", placeholder: "在這裡貼上金鑰" });
    const send = h("button", { id: "save-key", class: "primary", type: "button", onclick: guarded("設定", async () => {
      send.disabled = true;
      send.textContent = "檢查中";
      try {
        await useKey(box.value);
      } finally {
        send.disabled = false;
        send.textContent = "檢查並儲存";
      }
      if (!root.isConnected) return;
      toast("接上了。");
      start();
    }) }, "檢查並儲存");
    draw(h("h1", {}, "接上 Gemini"),
      h("p", {}, "你需要一組自己的金鑰，它像密碼，讓這個網頁用你的帳號連 Gemini。做一次就好。"),
      h("ol", { class: "points" },
        h("li", {}, h("a", { id: "get-key", href: "https://aistudio.google.com/apikey", target: "_blank", rel: "noopener noreferrer" }, "打開 Google 的金鑰頁面"), "，用 Google 帳號登入。"),
        h("li", {}, "同意條款。如果已經有一組金鑰，直接複製；沒有就按 Create API key 建一組。"),
        h("li", {}, "回到這裡貼上。")),
      h("label", { class: "file" }, "金鑰", box), send,
      h("div", { class: "notice" }, h("h2", {}, "先知道這些"),
        h("ul", { class: "points" },
          h("li", {}, "你的聲音會直接傳給 Google。用免費額度時，Google 會拿內容改進產品，也可能有真人聽到，所以不要講姓名、地址這類私人資料。"),
          h("li", {}, "要滿 18 歲才能用。"),
          h("li", {}, "沒有設定付款就不會收費。免費額度有次數限制。"),
          h("li", {}, "金鑰只存在這支手機，不會放進備份。不要傳給別人。"))),
      h("button", { id: "back", type: "button", onclick: start }, "先不要"));
  }

  async function begin(topic: Topic, key: string | null): Promise<void> {
    // Both must start inside the tap, or an iPhone keeps them silent
    const ctx = new AudioContext();
    void ctx.resume();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      await ctx.audioWorklet.addModule("mic.js");
    } catch (err) {
      void ctx.close();
      return toast(`不能使用麥克風：${reason(err)}`);
    }
    if (!root.isConnected) { stream.getTracks().forEach(t => t.stop()); return void ctx.close(); }
    void ctx.resume();
    talk(topic, key, ctx, stream);
  }

  function talk(topic: Topic, key: string | null, ctx: AudioContext, stream: MediaStream): void {
    const turns: Turn[] = [];
    const voice = new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: 0.3 });
    voice.connect(ctx.destination);
    const nora: Face = face(voice);
    const status = h("p", { id: "status", role: "status" }, "正在連線");
    const caption = h("p", { id: "caption", lang: "en" });
    const bar = h("i"), meter = h("div", { class: "meter", "aria-hidden": "true" }, bar);
    let shown = false, closed = false, hearing = false, asking = false, playing = 0, until = 0, watch = endOfTurn(), warned = false, answerFrom = 0, spokeUp = false;
    let clips: AudioBuffer[] = [], sources: AudioBufferSourceNode[] = [];
    let awake: WakeLockSentinel | null = null;
    const from = performance.now();

    const answer = h("button", { id: "answered", class: "start", type: "button", disabled: true, onclick: () => answered(true) }, "說完了");
    const again = h("button", { id: "replay", class: "later", type: "button", disabled: true, onclick: () => void replay() }, "再聽一次");
    const words = h("button", { id: "captions", class: "later", type: "button", "aria-pressed": "false", onclick: () => {
      shown = !shown;
      words.setAttribute("aria-pressed", String(shown));
      draws();
    } }, "看字幕");
    const draws = () => { caption.textContent = shown ? turns.at(-1)?.question ?? "" : ""; };
    const now = (mood: Mood, text: string) => {
      nora.mood(mood);
      status.textContent = text;
      stage.classList.toggle("yours", mood === "listen");
      answer.disabled = again.disabled = mood !== "listen";
    };

    const play = (clip: AudioBuffer) => {
      const source = new AudioBufferSourceNode(ctx, { buffer: clip });
      source.connect(voice);
      until = Math.max(until, ctx.currentTime + 0.12);
      source.start(until);
      until += clip.duration;
      sources.push(source);
    };
    // Runs once everything queued has really been heard
    const afterPlaying = (then: () => void) => {
      const mine = ++playing;
      const check = () => {
        if (closed || mine !== playing) return;
        const left = until - ctx.currentTime;
        if (left <= 0) { sources = []; then(); } else setTimeout(check, Math.min(200, left * 1000 + 20));
      };
      check();
    };

    const events: Events = {
      sound: (samples, rate) => {
        if (closed || samples.length === 0) return;
        if (!asking) { asking = true; clips = []; turns.push({ question: "", answer: "", blocks: [] }); now("talk", "Nora 在說話"); }
        const clip = ctx.createBuffer(1, samples.length, rate);
        clip.copyToChannel(samples, 0);
        clips.push(clip);
        play(clip);
      },
      said: text => {
        if (closed) return;
        if (!asking) events.sound(new Float32Array(1), 24000); // words can arrive just before the sound
        turns.at(-1)!.question += text;
        draws();
      },
      // The learner's words can arrive after Nora has started to answer
      heard: text => { const turn = turns[answering]; if (turn && !closed) turn.answer += text; },
      turn: over => { asking = false; afterPlaying(() => over ? end() : listen()); },
      lost: why => { if (!closed) end(why); },
    };
    let answering = -1;

    const listen = () => {
      answering = turns.length - 1;
      watch = endOfTurn();
      warned = spokeUp = false;
      answerFrom = performance.now();
      partner.open();
      hearing = true;
      now("listen", "換你說");
    };
    function answered(tapped: boolean): void {
      if (!hearing || closed) return;
      if (tapped && !spokeUp && !warned) { warned = true; status.textContent = "沒聽到聲音，再說大聲一點"; return; }
      hearing = false;
      bar.style.width = "0";
      partner.answered();
      if (performance.now() - from > LONGEST_TALK * 1000) return end();
      now("think", "Nora 在想");
    }
    const replay = async () => {
      if (!hearing || clips.length === 0) return;
      hearing = false;
      now("talk", "再聽一次");
      clips.forEach(play);
      afterPlaying(() => { hearing = true; now("listen", "換你說"); });
    };

    const shrink = resampler(ctx.sampleRate);
    const mic = new AudioWorkletNode(ctx, "mic");
    mic.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      if (!hearing || closed) return;
      const block = shrink(data), level = loudness(block);
      turns[answering].blocks.push(block);
      partner.hear(block);
      bar.style.width = `${Math.min(100, Math.round(level * 700))}%`;
      const { spoke, quiet, over } = watch(level, block.length / HEAR_RATE);
      spokeUp = spoke;
      if (spoke) status.textContent = quiet > 1.5 ? "說完了嗎？還可以繼續說" : "正在聽你說";
      if (over || performance.now() - answerFrom > LONGEST_ANSWER * 1000) answered(false);
    };
    ctx.createMediaStreamSource(stream).connect(mic);
    // Browsers only run nodes that lead to an output; this one is silent
    mic.connect(new GainNode(ctx, { gain: 0 })).connect(ctx.destination);

    const wake = () => { if (!document.hidden && !closed) void ctx.resume(); };
    document.addEventListener("visibilitychange", wake);
    void navigator.wakeLock?.request("screen").then(lock => { if (closed) void lock.release(); else awake = lock; }).catch(() => { /* optional */ });

    const release = () => {
      closed = true;
      hearing = false;
      nora.stop();
      partner.close();
      sources.forEach(s => s.stop());
      stream.getTracks().forEach(t => t.stop());
      document.removeEventListener("visibilitychange", wake);
      void awake?.release().catch(() => { /* already released */ });
      void ctx.close();
      stop = () => {};
    };
    const end = (lost = "") => {
      if (closed) return;
      release();
      const said = turns.filter(t => t.blocks.length > 0);
      void result(topic, key, said, lost);
    };
    stop = release;

    const stage = h("div", { class: "stage night" },
      h("div", { class: "top" }, h("button", { id: "end", type: "button", onclick: () => end() }, "結束"), h("span", {}, topic.name)),
      nora.el, h("div", { class: "says" }, status, meter, caption),
      h("div", { class: "keys" }, answer, h("div", { class: "two" }, again, words),
        h("small", {}, "安靜 4 秒也算說完。", key ? "聽不懂可以說：" : "", key && h("span", { lang: "en" }, "Sorry, could you say that again?"))));
    now("rest", "正在連線");
    draw(stage);
    root.classList.add("talking");
    const partner = key ? gemini(topic, key, events) : recorded(talks, ctx, events);
  }

  async function result(topic: Topic, key: string | null, turns: Turn[], lost: string): Promise<void> {
    root.classList.remove("talking");
    const rows = turns.map(t => { const sound = join(t.blocks); return { ...t, sound, flow: fluency(sound, HEAR_RATE) }; }).filter(t => t.flow.talkSeconds > 0);
    if (rows.length === 0) {
      return draw(h("h1", { id: "score" }, lost ? "對話中斷了" : "這次沒有錄到回答"), h("p", { id: "why" }, lost || "檢查麥克風有沒有被遮住，再試一次。"),
        h("button", { id: "again", type: "button", onclick: start }, "再試一次"), finish(leave));
    }
    const total = (get: (f: Fluency) => number) => rows.reduce((n, r) => n + get(r.flow), 0);
    const seconds = total(f => f.talkSeconds), pauses = total(f => f.pauses);
    const row: TaskRow = {
      id: crypto.randomUUID(), milestone: "task", itemId: `talk-${topic.id}`, skill: "speak", createdAt: new Date().toISOString(),
      input: rows.map(r => `Q: ${r.question.trim()}\nA: ${r.answer.trim()}`).join("\n\n"),
      seconds, recorded: true, talkSeconds: seconds, pauses, longest: Math.max(...rows.map(r => r.flow.longest)),
    };
    const keep = async () => { try { await save(row); } catch (err) { toast(`存檔失敗：${reason(err)}`); } };
    await keep();

    const urls = rows.map(r => URL.createObjectURL(new Blob([toWav(r.sound)], { type: "audio/wav" })));
    const away = () => urls.forEach(u => URL.revokeObjectURL(u));
    stop = away;
    const short = rows.filter(r => r.flow.talkSeconds < SHORT_ANSWER).length;
    const advice = h("section", { id: "advice", class: "advice", role: "status" });
    const ask = async () => {
      advice.replaceChildren(h("h2", {}, "最該改的兩個地方"), h("p", {}, "正在重聽你的回答，請等一下。"));
      try {
        const got = await advise(key!, rows.map(r => r.question.trim()), toWav(join(rows.map(r => r.sound))));
        row.fixes = before = got.fixes;
        await keep();
        if (root.isConnected) advice.replaceChildren(...adviceParts(got));
      } catch (err) {
        advice.replaceChildren(h("h2", {}, "最該改的兩個地方"), h("p", {}, reason(err)),
          h("button", { id: "retry-advice", type: "button", onclick: () => void ask() }, "再試一次"));
      }
    };
    if (lost) toast(`${lost}前面的回答都還在。`);
    draw(h("h1", { id: "score" }, `回答了 ${rows.length} 題，共說 ${spoken(seconds)}`),
      h("p", { id: "pauses" }, pauses === 0 ? "中間沒有超過 1 秒的停頓。" : `中間停頓超過 1 秒有 ${pauses} 次。`),
      short > 0 ? h("p", { id: "short" }, `有 ${short} 題說不到 ${SHORT_ANSWER} 秒。先回答，再加一句原因或例子，例如 because 或 for example。`) : null,
      key ? advice : h("div", { class: "notice" }, h("h2", {}, "想讓她聽懂你嗎？"),
        h("p", {}, "試玩只會照順序問。接上 Gemini 後，她會回應你說的內容，並告訴你最該改的兩個地方。"),
        savedKey() ? null : h("button", { id: "connect", class: "primary", type: "button", onclick: () => { away(); connect(); } }, "接上 Gemini")),
      h("details", { id: "mine" }, h("summary", {}, "聽自己的回答"),
        h("ol", { class: "answers" }, ...rows.map((r, n) => h("li", {},
          h("p", { lang: "en" }, h("b", {}, r.question.trim())),
          r.answer.trim() ? h("p", { lang: "en" }, r.answer.trim()) : null,
          h("audio", { controls: true, preload: "metadata", src: urls[n] })))),
        h("p", {}, "錄音不會存檔，離開這頁就沒了。")),
      h("button", { id: "again", type: "button", onclick: () => { away(); at = nextTopic(talks.topics, [...past, row]); start(); } }, "再聊一次"), finish(leave));
    if (key) void ask();
  }

  start();
  return root;
}

const adviceParts = ({ good, fixes }: Advice): Node[] => [
  h("h2", {}, fixes.length === 1 ? "最該改的地方" : "最該改的兩個地方"),
  h("ol", { class: "fixes" }, ...fixes.map((f: Fix) => h("li", {},
    h("p", {}, h("small", {}, "你說的"), h("span", { lang: "en" }, f.said)),
    h("p", { class: "better" }, h("small", {}, "可以改成"), h("b", { lang: "en" }, f.better)),
    h("p", {}, f.why)))),
  ...(good ? [h("p", {}, h("b", {}, "做得好："), good)] : []),
  h("p", { class: "tag" }, "這是 AI 的判斷，可能會聽錯。先把兩句「可以改成」唸出來三次，下次開始前會再提醒你。"),
];
