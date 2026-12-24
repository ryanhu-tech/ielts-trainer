import { expect, test } from "@playwright/test";
import { episodes, openApp, put, rows, shots } from "./helpers.js";

test.use({ serviceWorkers: "block", viewport: { width: 374, height: 715 } });

const [ep] = episodes;
const DAY = 86_400_000;
const ago = days => new Date(Date.now() - days * DAY).toISOString();
const heard = (e, at) => e.items.map(i => ({ id: `h-${i.id}`, milestone: "m1", kind: "new", itemId: i.id, listenNo: 1, input: "x", result: "correct", createdAt: at }));
const tasks = (e, at) => ["read", "speak", "write"].map(skill => ({ id: `t-${e.id}-${skill}`, milestone: "task", itemId: `${e.id}-${skill}`, skill, input: "", seconds: 60, createdAt: at }));
const shot = (page, name) => page.screenshot({ path: `${shots}/skill-${name}.png`, fullPage: true });
const fits = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(374);
const seed = async (page, list) => { await openApp(page); await put(page, "attempt", list); await page.reload(); await expect(page.locator("#nav")).toBeVisible(); };

test("reading: answers, reasons, and the proof in the text", async ({ page }) => {
  await seed(page, heard(ep, ago(0)));
  await shot(page, "0-home");
  await page.locator("#open-episode").click();
  await fits(page);
  await shot(page, "1-read");
  const lists = page.locator(".answers li");
  for (const [n, q] of ep.read.questions.entries()) {
    await expect(page.locator("#send")).toBeDisabled();
    // Miss the third one: "Not Given" answered as True
    await lists.nth(n).locator(`[data-answer="${n === 2 ? "T" : q.answer}"]`).click();
  }
  await page.locator("#send").click();
  await expect(page.locator("#score")).toHaveText("5 題答對 4 題");
  await expect(lists.nth(2)).toContainText("正確是 Not Given，你選 True");
  await expect(page.locator(".passage mark")).toHaveCount(ep.read.questions.filter(q => q.evidence).length);
  await lists.nth(3).locator("button").click();
  await expect(page.locator("#proof-4")).toBeInViewport();
  await fits(page);
  await shot(page, "2-read-result");
  await page.locator("#finish").click();
  await expect(page.locator("#open-episode")).toHaveText("接著開口說");
  expect((await rows(page, "attempt")).find(r => r.milestone === "task")).toMatchObject({ itemId: "ep1-read", correct: 4, total: 5 });
});

test("speaking: prepare, record, listen back, and try again", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "needs Chromium's pretend microphone");
  await page.clock.install();
  await seed(page, heard(ep, ago(0)));
  await page.locator("#stage-speak").click();
  await page.locator("#prepare").click();
  await expect(page.locator("#clock")).toHaveText("1:00");
  await page.locator("#notes").fill("small hotel, silence");
  await fits(page);
  await shot(page, "3-prepare");
  await page.clock.fastForward(61_000);
  await expect(page.locator("#clock")).toHaveText("時間到，開始說吧");

  await page.locator("#record").click();
  await expect(page.locator(".notes")).toHaveText("small hotel, silence");
  await shot(page, "4-record");
  await page.waitForTimeout(2500);
  await page.locator("#stop").click(); // far too short
  await expect(page.locator("#score")).toContainText("只說了");
  expect((await rows(page, "attempt")).filter(r => r.milestone === "task")).toHaveLength(0);

  await page.locator("#again").click();
  await expect(page.locator("#notes")).toHaveValue("small hotel, silence");
  await page.locator("#record").click();
  await expect(page.locator("#stop")).toBeVisible();
  await page.waitForTimeout(3500); // real sound for the pause check
  await page.clock.fastForward(75_000);
  await page.locator("#stop").click();
  await expect(page.locator("#score")).toContainText("說了 1 分");
  await expect(page.locator("#pauses")).toBeVisible();
  expect(await page.locator("#mine").evaluate(a => new Promise(done => { a.onloadeddata = () => done(true); a.onerror = () => done(false); a.load(); }))).toBe(true);
  await page.locator("#sample summary").click();
  await fits(page);
  await shot(page, "5-speak-result");
  await page.locator("#finish").click();
  await expect(page.locator("#stage-speak")).toContainText("完成");
  const [row] = (await rows(page, "attempt")).filter(r => r.milestone === "task");
  expect(row).toMatchObject({ itemId: "ep1-speak", recorded: true });
  expect(row.talkSeconds).toBeGreaterThan(1);
});

test("speaking without a microphone stops by itself after two minutes", async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("denied", "NotAllowedError")); });
  await seed(page, heard(ep, ago(0)));
  await page.locator("#stage-speak").click();
  await page.locator("#prepare").click();
  await page.locator("#record").click();
  await expect(page.locator("#toast")).toContainText("不能使用麥克風");
  await page.locator("#no-mic").click();
  await expect(page.locator("#clock")).toHaveText("2:00");
  await page.clock.fastForward(121_000);
  await expect(page.locator("#score")).toHaveText(/說了 2 分/);
  expect((await rows(page, "attempt")).find(r => r.milestone === "task")).toMatchObject({ recorded: false });
});

test("writing: draft survives, slips are listed, second version, text for the marker", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: async t => { window.copied = t; } } }); });
  await seed(page, heard(ep, ago(0)));
  await page.locator("#stage-write").click();
  await page.locator("#essay").fill("too short");
  await expect(page.locator("#send")).toBeDisabled();
  const text = `In my opinion i think cheap housing is better. ${"Students need money for food and books. ".repeat(8)}It gives many informations.`;
  await page.locator("#essay").fill(text);
  await expect(page.locator("#count")).toContainText("目標 80 字");
  await page.reload();
  await page.locator("#stage-write").click();
  await expect(page.locator("#essay")).toHaveValue(text);
  await fits(page);
  await shot(page, "6-write");
  await page.locator("#send").click();
  await expect(page.locator("#slips li")).toHaveCount(2);
  await page.locator("#copy").click();
  await expect(page.locator("#toast")).toContainText("已複製");
  const copied = await page.evaluate(() => window.copied);
  expect(copied).toContain(ep.write.topic);
  expect(copied).toContain(text);
  await shot(page, "7-write-result");
  await page.locator("#edit").click();
  await page.locator("#essay").fill(text.replace(" i ", " I ").replace("informations", "information"));
  await page.locator("#send").click();
  await expect(page.locator("#slips")).toHaveCount(0);
  await page.locator("#finish").click();
  await page.locator("#tab-records").click();
  await expect(page.locator("#skills")).toContainText("2 篇");
});

test("next episode: locked, own and wrong codes refused, a partner's message opens it", async ({ page }) => {
  await page.addInitScript(() => { navigator.share = async d => { window.shared = d.text; }; });
  await seed(page, [...heard(ep, ago(0)), ...tasks(ep, ago(0))]);
  await expect(page.locator("#opens")).toHaveText(/^下一集 \d+ 月 \d+ 日開$/);
  await expect(page.locator("#episode")).toHaveCount(0);
  await fits(page);
  await shot(page, "8-locked");
  await page.locator("#share-code").click();
  const mine = await page.evaluate(() => window.shared);
  expect(mine).toMatch(/QH1-[A-Z2-9]{4}/);
  const use = async text => { await page.locator("#code").fill(text); await page.locator("#use-code").click(); };
  await use("hello");
  await expect(page.locator("#toast")).toContainText("找不到代碼");
  await use(mine);
  await expect(page.locator("#toast")).toContainText("你自己的代碼");
  const other = mine.replace(/QH1-..../, mine.includes("QH1-ABCD") ? "QH1-EFGH" : "QH1-ABCD");
  await use(other);
  await expect(page.locator("#episode h2")).toHaveText(episodes[1].title);
  await page.reload();
  await expect(page.locator("#episode h2")).toHaveText(episodes[1].title);

  await page.locator("#past button").click();
  await expect(page.locator("#episode h2")).toHaveText(ep.title);
  await page.locator("#stage-listen").click();
  await expect(page.locator("#play-all")).toBeVisible();
});

test("the next episode opens by itself two days later; the last one says so", async ({ page }) => {
  await seed(page, [...heard(ep, ago(3)), ...tasks(ep, ago(3))]);
  await expect(page.locator("#episode h2")).toHaveText(episodes[1].title);
  await put(page, "attempt", episodes.slice(1).flatMap(e => [...heard(e, ago(3)), ...tasks(e, ago(3))]));
  await page.reload();
  await expect(page.locator("#lock")).toContainText("下一集還在製作");
  await expect(page.locator("#past li")).toHaveCount(episodes.length);
});

test("weekly goal and rescued words", async ({ page }) => {
  await page.clock.setSystemTime(new Date("2026-12-31T04:00:00Z")); // a Thursday
  const at = d => `2026-12-${d}T04:00:00Z`;
  await openApp(page);
  await expect(page.locator("#week")).toHaveText("這週練了 0 天，再 4 天達標");
  await put(page, "attempt", [...heard(ep, at(28)).slice(0, 1), { ...tasks(ep, at(29))[0] }, { ...tasks(ep, at(30))[1] }, { ...tasks(ep, at(31))[2] }]);
  const error = { id: "e1", itemId: "m1-011", type: "spelling", passed: ["dictation"], step: 1, due: "2027-01-05", nextForm: "dictation", repaired: false, wrong: "accomodation", right: "accommodation", highConfidence: false, createdAt: at(28), updatedAt: at(30) };
  await put(page, "error", [error, { ...error, id: "e2", itemId: "m1-012", passed: [], wrong: "wensday", right: "Wednesday" }]);
  await page.reload();
  await expect(page.locator("#week")).toHaveText("這週練了 4 天，達標了");
  await page.locator("#tab-records").click();
  await expect(page.locator("#rescued li")).toHaveCount(1);
  await expect(page.locator("#rescued")).toContainText("accomodation");
  await fits(page);
  await shot(page, "9-records");
});
