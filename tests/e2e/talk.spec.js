import { expect, test } from "@playwright/test";
import { openApp, rows, shots } from "./helpers.js";

test.use({ serviceWorkers: "block", viewport: { width: 374, height: 715 } });
const shot = (page, name) => page.screenshot({ path: `${shots}/talk-${name}.png` });
const fits = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(374);
const KEY = "test-key-that-is-not-real-0000";
// A microphone that hums all the time, in both engines
test.beforeEach(({ page }) => page.addInitScript(() => {
  const getUserMedia = async () => {
    const ctx = new AudioContext(), out = ctx.createMediaStreamDestination(), hum = new OscillatorNode(ctx, { frequency: 220 });
    hum.connect(new GainNode(ctx, { gain: 0.3 })).connect(out);
    hum.start();
    return out.stream;
  };
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
}));
const answer = async page => {
  await expect(page.locator("#status")).toHaveText("正在聽你說", { timeout: 15_000 });
  await page.waitForTimeout(700);
  await page.locator("#answered").click();
};

test("trial: six recorded questions, no key and no Google", async ({ page }) => {
  const outside = [];
  page.on("request", r => { if (/google/.test(r.url())) outside.push(r.url()); });
  await openApp(page);
  await expect(page.locator("#talk .face img.base")).toBeVisible();
  expect(await page.locator("#talk .face img.base").evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await fits(page);
  await page.locator("#talk").scrollIntoViewIfNeeded();
  await shot(page, "0-home");
  await page.locator("#open-talk").click();
  await fits(page);
  await shot(page, "1-start");
  await expect(page.locator(".face")).toHaveAttribute("data-look", "elf");
  for (const look of ["cat", "human", "elf", "cat"]) {
    await page.locator("#other-look").click();
    await expect(page.locator(".face")).toHaveAttribute("data-look", look);
    await shot(page, `1-${look}`);
  }
  await page.locator("#trial").click();
  await page.locator("#captions").click();
  await expect(page.locator("#caption")).toContainText("What do you like most about the area");
  await expect(page.locator("#status")).toHaveText("正在聽你說", { timeout: 15_000 });
  await fits(page);
  await shot(page, "2-listening");
  await page.locator("#replay").click();
  await answer(page);
  await expect(page.locator("#caption")).toContainText("Which room");
  for (let n = 1; n < 6; n++) await answer(page);
  await expect(page.locator("#score")).toContainText("回答了 6 題", { timeout: 15_000 });
  await expect(page.locator("#short")).toContainText("有 6 題說不到 5 秒");
  await expect(page.locator("#advice")).toHaveCount(0);
  await page.locator("#mine summary").click();
  await expect(page.locator("#mine audio")).toHaveCount(6);
  await fits(page);
  await shot(page, "3-trial-result");
  const [row] = await rows(page, "attempt");
  expect(row).toMatchObject({ milestone: "task", itemId: "talk-home", skill: "speak", recorded: true });
  await page.locator("#finish").click();
  await expect(page.locator("#rested")).toHaveCount(0); // an extra, not the day's part
  await expect(page.locator("#week")).toContainText("這週練了 1 天");
  expect(outside).toEqual([]);
});

test("connecting: explains a bad key and keeps a good one on this phone only", async ({ page }) => {
  let status = 400;
  await page.route("https://generativelanguage.googleapis.com/**", r => {
    expect(r.request().url()).not.toContain(KEY);
    expect(r.request().headers()["x-goog-api-key"]).toBe(KEY);
    return r.fulfill({ status, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, json: status === 200 ? { name: "models/gemini-live-1" } : { error: { message: "API key not valid. Please pass a valid API key." } } });
  });
  await openApp(page);
  await page.locator("#open-talk").click();
  await page.locator("#connect").click();
  await fits(page);
  await page.screenshot({ path: `${shots}/talk-4-connect.png`, fullPage: true });
  await page.locator("#key").fill("short");
  await page.locator("#save-key").click();
  await expect(page.locator("#toast")).toContainText("不像金鑰");
  await page.locator("#key").fill(` ${KEY}\n`);
  await page.locator("#save-key").click();
  await expect(page.locator("#toast")).toContainText("金鑰不能用");
  status = 200;
  await page.locator("#save-key").click();
  await expect(page.locator("#begin")).toBeVisible();
  await shot(page, "5-ready");
  await page.locator("#other-topic").click();
  await expect(page.locator("h1")).toHaveText("今天聊：吃飯和做菜");
  await page.locator("summary").click();
  await page.locator("#forget").click();
  await expect(page.locator("#connect")).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(KEY);
});

// A stand-in for Google that follows the published message format
async function pretend(page, { closing = 3, drop = 0 } = {}) {
  const log = [];
  const tone = Buffer.alloc(24000); // half a second at 24 kHz
  for (let n = 0; n < 12000; n++) tone.writeInt16LE(Math.round(9000 * Math.sin(n / 12) * Math.abs(Math.sin(n / 1500))), n * 2);
  await page.addInitScript(key => localStorage.setItem("ielts-trainer-gemini-key", key), KEY);
  await page.routeWebSocket(/generativelanguage\.googleapis\.com/, ws => {
    log.push(["url", ws.url()]);
    let turn = 0;
    const reply = message => ws.send(Buffer.from(JSON.stringify(message))); // Google sends binary frames
    const speak = () => {
      turn++;
      const text = turn > closing ? ["Thank you. That is the end ", "of the speaking test."] : [`I see. Question `, `number ${turn}?`];
      for (const t of text) {
        reply({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: tone.toString("base64") } }] } } });
        reply({ serverContent: { outputTranscription: { text: t } } });
      }
      reply({ serverContent: { turnComplete: true } });
    };
    ws.onMessage(raw => {
      const m = JSON.parse(raw);
      const kind = m.setup ? "setup" : m.clientContent ? "begin" : Object.keys(m.realtimeInput)[0];
      if (log.at(-1)?.[0] !== kind) log.push([kind, m]);
      if (kind === "setup") reply({ setupComplete: {} });
      if (kind === "begin") speak();
      if (kind === "activityEnd") {
        if (drop === turn) return ws.close({ code: 1011, reason: "You exceeded your current quota" });
        speak();
        reply({ serverContent: { inputTranscription: { text: `answer ${turn - 1}` } } }); // arrives late, as Google warns
      }
    });
  });
  return log;
}

test("Gemini: talks, waits its turn, and leaves two things to change", async ({ page }) => {
  const log = await pretend(page);
  const fixes = [{ said: "I very like my city.", better: "I really like my city.", why: "very 不能直接放在動詞前面，改用 really。" }, { said: "Because is cheap.", better: "That's because it's cheap.", why: "少了主詞，聽的人不知道你在說什麼便宜。" }];
  let calls = 0, sent;
  await page.route("https://generativelanguage.googleapis.com/**", r => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
    calls++;
    sent = r.request().postDataJSON();
    const headers = { "access-control-allow-origin": "*" };
    if (calls === 1) return r.fulfill({ status: 503, headers, json: { error: { message: "The model is overloaded." } } });
    return r.fulfill({ headers, json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ good: "你有說出原因。", fixes }) }] } }] } });
  });
  await openApp(page);
  await page.locator("#open-talk").click();
  await page.locator("#begin").click();
  await page.locator("#captions").click();
  await expect(page.locator(".face")).toHaveAttribute("data-mood", "talk");
  await page.waitForTimeout(250);
  await shot(page, "6-speaking");
  for (let n = 0; n < 3; n++) await answer(page);
  await expect(page.locator("#score")).toContainText("回答了 3 題", { timeout: 15_000 });
  await expect(page.locator("#advice")).toContainText("太忙");
  await page.locator("#retry-advice").click();
  await expect(page.locator(".fixes li")).toHaveCount(2);
  await fits(page);
  await page.screenshot({ path: `${shots}/talk-7-advice.png`, fullPage: true });

  expect(log.map(l => l[0])).toEqual(["url", "setup", "begin", ...Array(3).fill(["activityStart", "audio", "activityEnd"]).flat()]);
  expect(log.find(l => l[0] === "audio")[1].realtimeInput.audio.mimeType).toBe("audio/pcm;rate=16000");
  const [ask, clip] = sent.contents[0].parts;
  expect(ask.text).toContain("1. I see. Question number 1?");
  expect(Buffer.from(clip.inlineData.data, "base64").subarray(0, 4).toString()).toBe("RIFF");
  const [row] = await rows(page, "attempt");
  expect(row.fixes).toEqual(fixes);
  expect(row.input).toContain("Q: I see. Question number 2?\nA: answer 2");
  expect(JSON.stringify(row)).not.toContain(KEY);
  await page.locator("#finish").click();
  await page.locator("#open-talk").click();
  await expect(page.locator("#remind")).toContainText("I really like my city.");
  await expect(page.locator("h1")).toHaveText("今天聊：吃飯和做菜");
  await shot(page, "8-remind");
});

test("Gemini: a lost connection keeps the answers so far", async ({ page }) => {
  await pretend(page, { drop: 2 });
  await page.route("https://generativelanguage.googleapis.com/**", r => r.abort());
  await openApp(page);
  await page.locator("#open-talk").click();
  await page.locator("#begin").click();
  await answer(page);
  await answer(page);
  await expect(page.locator("#toast")).toContainText("免費次數用完了");
  await expect(page.locator("#score")).toContainText("回答了 2 題");
  await expect(page.locator("#advice")).toContainText("連不到 Google");
});
