import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { instructions, isClosing, readAdvice, setupMessage, why } from "../../src/gemini";
import { endOfTurn, fromPcm, join, LEAD, resampler, toBase64, toPcm, toWav, withLead } from "../../src/sound";
import { nextTopic, type Talks, trialLines } from "../../src/talk";
import { lips } from "../../src/face";
import { didShare, talkRows, type TaskRow } from "../../src/tasks";

const talks = JSON.parse(readFileSync("public/talks.json", "utf8")) as Talks;
const talked = (topic: string, createdAt: string): TaskRow =>
  ({ id: topic + createdAt, milestone: "task", itemId: `talk-${topic}`, skill: "speak", input: "", seconds: 60, createdAt });

describe("sound", () => {
  it("puts an unnoticeable lead before a clip and keeps the clip whole", () => {
    const out = withLead(Float32Array.from([0.5, -0.5]), 1000);
    expect(out.length).toBe(LEAD * 1000 + 2);
    expect(Math.max(...out.slice(0, -2).map(Math.abs))).toBeLessThan(0.001);
    expect([...out.slice(-2)]).toEqual([0.5, -0.5]);
  });

  it.each([48000, 44100, 24000, 16000])("turns %i Hz into 16 kHz without losing time between blocks", rate => {
    const shrink = resampler(rate);
    let n = 0;
    for (let at = 0; at + 2048 <= rate * 3; at += 2048) n += shrink(new Float32Array(2048).fill(0.5)).length;
    const seconds = Math.floor(rate * 3 / 2048) * 2048 / rate;
    expect(Math.abs(n - seconds * 16000)).toBeLessThanOrEqual(2);
  });
  it("keeps a low tone and refuses rates that are too low", () => {
    const wave = Float32Array.from({ length: 48000 }, (_, n) => Math.sin(2 * Math.PI * 300 * n / 48000));
    const out = resampler(48000)(wave);
    expect(Math.max(...out)).toBeGreaterThan(0.95);
    expect(() => resampler(8000)).toThrow();
  });
  it("survives the trip to 16-bit text and back, and clips what is too loud", () => {
    const back = fromPcm(toBase64(toPcm(Float32Array.of(0, 0.5, -0.5, 2, -2))));
    [0, 0.5, -0.5, 1, -1].forEach((x, n) => expect(back[n]).toBeCloseTo(x, 3));
  });
  it("writes a WAV header that matches the samples", () => {
    const wav = toWav(join([new Float32Array(100), new Float32Array(60)])), view = new DataView(wav.buffer);
    expect(wav.length).toBe(44 + 320);
    expect([view.getUint32(4, true), view.getUint32(24, true), view.getUint32(40, true)]).toEqual([356, 16000, 320]);
  });
});

describe("end of a turn", () => {
  const feed = (levels: [number, number][]) => { // [level, seconds]
    const watch = endOfTurn();
    let last = { spoke: false, quiet: 0, over: false };
    for (const [level, seconds] of levels) for (let t = 0; t < seconds - 1e-9; t += 0.1) last = watch(level, 0.1);
    return last;
  };
  it("waits through a long pause to think", () => expect(feed([[0.1, 2], [0.002, 3.5]]).over).toBe(false));
  it("ends after four quiet seconds", () => expect(feed([[0.1, 2], [0.002, 4.1]]).over).toBe(true));
  it("starts counting again when speech goes on", () => expect(feed([[0.1, 2], [0.002, 3], [0.1, 1], [0.002, 3]]).over).toBe(false));
  it("never ends for somebody who has not started", () => expect(feed([[0.002, 30]])).toMatchObject({ spoke: false, over: false }));
  it("does not take a click for speech", () => expect(feed([[0.2, 0.1], [0.002, 10]]).over).toBe(false));
});

describe("Gemini", () => {
  it("asks for a voice, manual turns and both transcripts", () => {
    const { setup } = setupMessage(talks.topics[0]);
    expect(setup.realtimeInputConfig.automaticActivityDetection.disabled).toBe(true);
    expect(setup.generationConfig.responseModalities).toEqual(["AUDIO"]);
    expect(setup).toHaveProperty("inputAudioTranscription");
    expect(setup).toHaveProperty("outputAudioTranscription");
  });
  it("gives every question, and knows the closing line it asked for", () => {
    for (const t of talks.topics) for (const q of [...t.part1, ...t.part3]) expect(instructions(t)).toContain(q);
    expect(isClosing(instructions(talks.topics[0]))).toBe(true);
    expect(isClosing("What will you do at the end of the week?")).toBe(false);
  });
  const reply = (value: unknown) => ({ candidates: [{ content: { parts: [{ text: "hm", thought: true }, { text: JSON.stringify(value) }] } }] });
  const fix = { said: "He go", better: "He goes", why: "少了 s" };
  it("reads advice and keeps two points at most", () => {
    expect(readAdvice(reply({ good: "好", fixes: [fix, fix, fix] }))).toEqual({ good: "好", fixes: [fix, fix] });
  });
  it.each([null, {}, reply({ fixes: [] }), reply({ fixes: [{ said: "x" }] }), reply({ fixes: "no" })])("refuses a broken reply", bad => {
    expect(() => readAdvice(bad)).toThrow("看不懂");
  });
  it("explains errors in plain words", () => {
    expect(why("API key not valid. Please pass a valid API key.")).toContain("金鑰不能用");
    expect(why("You exceeded your current quota")).toContain("免費次數");
    expect(why("")).toBe("連線中斷了。");
    expect(why("Something else")).toContain("Something else");
  });
});

describe("topics", () => {
  it("has eight topics with four and two questions, and one recording per trial line", () => {
    expect(talks.topics).toHaveLength(8);
    for (const t of talks.topics) expect([t.part1.length, t.part3.length]).toEqual([4, 2]);
    expect(new Set(talks.topics.map(t => t.id)).size).toBe(8);
    expect(trialLines(talks)).toHaveLength(talks.trial.audio.length);
  });
  it("offers unused topics first, then the one used longest ago", () => {
    const { topics } = talks;
    expect(nextTopic(topics, [])).toBe(0);
    expect(nextTopic(topics, [talked(topics[0].id, "2026-12-26T01:00:00Z")])).toBe(1);
    const all = topics.map((t, n) => talked(t.id, `2026-12-${10 + (n + 5) % 8}T01:00:00Z`));
    expect(nextTopic(topics, all)).toBe(3);
  });
  it("does not take the place of the day's part", () => {
    const row = talked("home", new Date().toISOString());
    expect(didShare([], [], [row], new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" }))).toBe(false);
    expect(talkRows([row, { ...row, itemId: "ep1-speak" }])).toEqual([row]);
  });
});

it("draws a mouth that opens downwards and spreads", () => {
  const lowest = (d: string) => Math.max(...d.match(/160 ([\d.]+)/g)!.map(s => Number(s.split(" ")[1])));
  expect(lowest(lips(1, 0))).toBeGreaterThan(lowest(lips(0, 0)) + 15);
  expect(parseFloat(lips(0, 1).slice(1))).toBeLessThan(parseFloat(lips(0, -1).slice(1)));
});
