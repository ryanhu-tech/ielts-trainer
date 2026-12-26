import { fromPcm, HEAR_RATE, toBase64, toPcm } from "./sound";

// Talks to Google straight from the phone. The key belongs to whoever uses this
// phone: it stays in localStorage, is never part of a backup and never in this repo.
const KEY = "ielts-trainer-gemini-key";
const HOST = "generativelanguage.googleapis.com";
const TALKER = "gemini-live-1", TEACHER = "gemini-3.8-flash";

export const savedKey = () => localStorage.getItem(KEY);
export const forgetKey = () => localStorage.removeItem(KEY);

export interface Topic { id: string; name: string; part1: string[]; part3: string[] }

// What the examiner's side needs from whoever is speaking: Gemini, or the recorded trial
export interface Partner {
  hear(samples: Float32Array): void;       // 16 kHz, only while it is the learner's turn
  open(): void;                            // the learner's turn starts
  answered(): void;                        // and ends
  close(): void;
}
export interface Events {
  sound(samples: Float32Array<ArrayBuffer>, rate: number): void;
  said(text: string): void;                // examiner's words, in pieces
  heard(text: string): void;               // learner's words, in pieces
  turn(over: boolean): void;               // the examiner has finished; over = the test has ended
  lost(why: string): void;
}

export function why(text: string): string {
  if (/api key|unauthenticated|401/i.test(text)) return "金鑰不能用。檢查有沒有複製完整；剛申請的金鑰要等一分鐘。";
  if (/quota|exhausted|rate limit|429/i.test(text)) return "免費次數用完了，或是說得太密集。等一分鐘再試；還是不行就明天再練。";
  if (/location|region/i.test(text)) return "Google 說這個地區不能用。";
  if (/unavailable|overloaded|503/i.test(text)) return "Google 那邊太忙，等一下再試。";
  return text ? `Google 回覆：${text}` : "連線中斷了。";
}

async function request(path: string, key: string, body?: unknown): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`https://${HOST}/v1beta/${path}`, {
      method: body ? "POST" : "GET", headers: { "x-goog-api-key": key, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(90_000),
    });
  } catch {
    throw new Error("連不到 Google，檢查一下網路。");
  }
  const reply = await res.json().catch(() => null) as { error?: { message?: string } } | null;
  if (!res.ok) throw new Error(why(`${res.status} ${reply?.error?.message ?? ""}`));
  return reply;
}

export async function useKey(text: string): Promise<void> {
  const key = text.replace(/\s/g, "");
  if (!/^[\x21-\x7e]{20,}$/.test(key)) throw new Error("這不像金鑰，請重新複製一次。");
  await request(`models/${TALKER}`, key);
  localStorage.setItem(KEY, key);
}

const CLOSING = "Thank you. That is the end of the speaking test.";
export const isClosing = (text: string) => /end of the (speaking )?test/i.test(text);

export const instructions = (topic: Topic): string => `You are Nora, a calm and friendly British examiner. You are giving a short IELTS-style speaking practice to an adult learner whose first language is Mandarin.

How to speak:
- Speak only English, clearly, a little slower than normal conversation.
- Every turn is short: at most one brief reaction and one question.

What to do, in this order:
1. Greet the candidate in one short sentence, say your name, and ask question 1.
2. After each answer, react to what the candidate actually said in one short sentence of at most ten words, then ask the next question.
3. Before question 5, say that you will now talk about something more general.
4. After the answer to the last question, say exactly: "${CLOSING}" Then stop.

Questions:
${[...topic.part1, ...topic.part3].map((q, n) => `${n + 1}. ${q}`).join("\n")}

Rules:
- Ask one question at a time, in this order, and keep the wording.
- If an answer is only a few words long, ask "Why is that?" or a similar short question once, then go on. Do this at most twice in the whole test.
- If the candidate asks you to repeat or explain, do it in simpler words and wait again.
- If you hear nothing, or cannot understand, say so and repeat the question.
- Do not correct mistakes, do not teach, and do not comment on the candidate's English.
- Never invent something the candidate did not say.`;

export const setupMessage = (topic: Topic) => ({
  setup: {
    model: `models/${TALKER}`,
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } }, languageCode: "en-GB" },
    },
    systemInstruction: { parts: [{ text: instructions(topic) }] },
    // The page decides when a turn ends, so a pause to think is never cut off
    realtimeInputConfig: { automaticActivityDetection: { disabled: true } },
    inputAudioTranscription: {},
    outputAudioTranscription: {},
  },
});

interface ServerMessage {
  setupComplete?: object;
  goAway?: object;
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] };
    outputTranscription?: { text?: string };
    inputTranscription?: { text?: string };
    turnComplete?: boolean;
  };
}

export function gemini(topic: Topic, key: string, events: Events): Partner {
  const socket = new WebSocket(`wss://${HOST}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(key)}`);
  let closed = false, words = "", spoke = false;
  const send = (message: unknown) => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); };
  const end = () => { closed = true; clearTimeout(waiting); socket.close(1000); };
  const lose = (reason: string) => { if (!closed) { end(); events.lost(reason); } };
  let waiting = setTimeout(() => lose("Google 太久沒有回應。"), 20_000);
  const expect = () => { clearTimeout(waiting); waiting = setTimeout(() => lose("Google 太久沒有回應。"), 20_000); };

  const read = (message: ServerMessage) => {
    if (message.setupComplete) {
      send({ clientContent: { turns: [{ role: "user", parts: [{ text: "The candidate has sat down. Please begin." }] }], turnComplete: true } });
      return expect();
    }
    const content = message.serverContent;
    if (!content) return;
    if (content.inputTranscription?.text) events.heard(content.inputTranscription.text);
    for (const { inlineData } of content.modelTurn?.parts ?? []) {
      if (!inlineData?.data) continue;
      expect();
      spoke = true;
      events.sound(fromPcm(inlineData.data), Number(inlineData.mimeType?.match(/rate=(\d+)/)?.[1] ?? 24000));
    }
    if (content.outputTranscription?.text) { words += content.outputTranscription.text; events.said(content.outputTranscription.text); }
    // A turn without sound is not the examiner's answer; keep waiting for that
    if (content.turnComplete && spoke) {
      const over = isClosing(words);
      words = ""; spoke = false;
      clearTimeout(waiting);
      events.turn(over);
    }
  };

  // Messages arrive as binary frames; reading them one after another keeps the order
  let queue = Promise.resolve();
  socket.addEventListener("open", () => send(setupMessage(topic)));
  socket.addEventListener("message", event => {
    queue = queue.then(async () => {
      const text = typeof event.data === "string" ? event.data : await (event.data as Blob).text();
      if (!closed) read(JSON.parse(text) as ServerMessage);
    }).catch((err: unknown) => lose(err instanceof Error ? err.message : String(err)));
  });
  socket.addEventListener("close", event => lose(why(event.reason)));

  return {
    open: () => send({ realtimeInput: { activityStart: {} } }),
    hear: samples => send({ realtimeInput: { audio: { data: toBase64(toPcm(samples)), mimeType: `audio/pcm;rate=${HEAR_RATE}` } } }),
    answered: () => { send({ realtimeInput: { activityEnd: {} } }); expect(); },
    close: end,
  };
}

export interface Fix { said: string; better: string; why: string }
export interface Advice { good: string; fixes: Fix[] }

const text = { type: "string" };
const SHAPE = {
  type: "object", required: ["good", "fixes"],
  properties: {
    good: text,
    fixes: { type: "array", minItems: 1, maxItems: 2, items: { type: "object", required: ["said", "better", "why"], properties: { said: text, better: text, why: text } } },
  },
};

export function readAdvice(reply: unknown): Advice {
  const parts = (reply as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] } | null)?.candidates?.[0]?.content?.parts ?? [];
  let got: Partial<Advice> | null = null;
  try { got = JSON.parse(parts.filter(p => !p.thought).map(p => p.text ?? "").join("")) as Partial<Advice>; } catch { /* handled below */ }
  const fixes = (Array.isArray(got?.fixes) ? got.fixes : []).filter(f => [f?.said, f?.better, f?.why].every(x => typeof x === "string" && x.trim() !== "")).slice(0, 2);
  if (fixes.length === 0) throw new Error("Gemini 的回覆看不懂，再試一次。");
  return { good: typeof got?.good === "string" ? got.good : "", fixes };
}

// It listens to the recording itself: a transcript often hides the very mistakes to fix
export async function advise(key: string, questions: string[], wav: Uint8Array): Promise<Advice> {
  const prompt = `The recording holds one learner's answers in an IELTS-style speaking practice, joined in order. The examiner's voice is not in it. The questions were:
${questions.map((q, n) => `${n + 1}. ${q}`).join("\n")}

Choose the two changes that would raise this learner's speaking score the most. Look at whether answers are developed, how clearly ideas are linked, vocabulary, grammar and pronunciation. Prefer something that happens often over a single slip.
For each change:
- "said": copy the learner's own words from the recording, one sentence at most, mistakes included. Never write words that are not in the recording.
- "better": the same idea in English this learner could really say next time.
- "why": one or two short sentences in Traditional Chinese as used in Taiwan, in plain words, no grammar jargon.
"good": one short sentence in Traditional Chinese naming one specific thing that went well.
Do not give a band score.`;
  return readAdvice(await request(`models/${TEACHER}:generateContent`, key, {
    contents: [{ role: "user", parts: [{ text: prompt }, { inlineData: { mimeType: "audio/wav", data: toBase64(wav) } }] }],
    generationConfig: { responseMimeType: "application/json", responseJsonSchema: SHAPE },
  }));
}
