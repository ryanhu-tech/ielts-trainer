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

const flat = e => e.read.groups.flatMap(g => g.questions.map(q => ({ ...q, kind: g.kind })));
async function answer(page, list, wrong = {}) {
  const lists = page.locator(".group .answers > li"), gaps = page.locator(".fill");
  let row = 0, gap = 0;
  for (const [n, q] of list.entries()) {
    const value = wrong[n] ?? q.answer;
    if (q.kind === "gap") { await gaps.nth(gap++).fill(value); continue; }
    const li = lists.nth(row++);
    if (q.kind === "match") await li.locator("select").selectOption(value);
    else await li.locator(`[data-answer="${value}"]`).click();
  }
}

test("reading: text and questions, draft, blanks, reasons, and the proof in the text", async ({ page }) => {
  await seed(page, heard(ep, ago(0)));
  await shot(page, "0-home");
  await page.locator("#tab-library").click();
  await page.locator("#reading button").first().click();
  await fits(page);
  await shot(page, "1-read");
  await expect(page.locator("#clock")).toHaveText(/^(20:00|19:5\d)$/);
  await page.locator("#pane-text").evaluate(p => { p.scrollTop = 900; });
  await page.locator("#to-ask").click();
  await expect(page.locator("#pane-text")).not.toBeVisible();
  await answer(page, flat(ep), { 0: "TRUE", 9: "nail" });
  await page.locator(".fill").last().fill("");
  await expect(page.locator("#to-ask")).toContainText("12/13");
  await fits(page);
  await shot(page, "1-read-questions");
  await page.locator("#to-text").click();
  expect(await page.locator("#pane-text").evaluate(p => p.scrollTop)).toBe(900);

  // Leaving half-way keeps the answers
  await page.locator("#leave").click();
  await expect(page.locator("#reading li").first()).toContainText("做到一半");
  await page.reload();
  await page.locator("#tab-library").click();
  await page.locator("#reading button").first().click();
  await page.locator("#to-ask").click();
  await expect(page.locator("#to-ask")).toContainText("12/13");
  await expect(page.locator(".fill").first()).toHaveValue("felt");

  await page.locator("#send").click();
  await expect(page.locator("#send")).toContainText("還有 1 題空白");
  await page.locator("#send").click();
  await expect(page.locator("#score")).toHaveText("13 題答對 10 題");
  await expect(page.locator("#q-1")).toContainText("正確是 NOT GIVEN");
  await expect(page.locator("#q-10")).toContainText("你的答案：nail");
  await expect(page.locator("#q-13")).toContainText("你的答案：空白");
  await expect(page.locator(".passage mark")).toHaveCount(flat(ep).filter(q => q.evidence).length);
  await page.locator("#q-4 button").click();
  await expect(page.locator("#proof-4")).toBeInViewport();
  await page.locator("#proof-4").click();
  await expect(page.locator("#q-4")).toBeInViewport();
  await fits(page);
  await shot(page, "2-read-result");
  await page.locator("#leave").click(); // must not bring the old draft back
  await expect(page.locator("#reading li").first()).toContainText("答對 10/13");
  await page.locator("#tab-home").click();
  await expect(page.locator("#rested")).toHaveText("今天這一關做完了，下次：開口說，約 5 分鐘。");
  expect((await rows(page, "attempt")).find(r => r.milestone === "task")).toMatchObject({ itemId: "ep1-read", correct: 10, total: 13 });
});

test("one short part a day: the passage takes two sittings", async ({ page }) => {
  await seed(page, heard(ep, ago(1)));
  await expect(page.locator("#open-episode")).toHaveText("讀長文，前半，約 10 分鐘");
  await shot(page, "0-share");
  await page.locator("#open-episode").click();
  await expect(page.locator("#clock")).toHaveText(/^(10:00|9:5\d)$/);
  await page.locator("#to-ask").click();
  await expect(page.locator(".group h2")).toHaveText("Questions 1–7");
  await answer(page, flat(ep).slice(0, 7));
  await page.locator("#send").click();
  await expect(page.locator("#score")).toHaveText("7 題答對 7 題");
  await expect(page.locator("#proof-8")).toHaveCount(0); // the other half stays a surprise
  await page.locator("#finish").click();
  await expect(page.locator("#rested")).toHaveText("今天這一關做完了，下次：讀長文，後半，約 10 分鐘。");
  await expect(page.locator("#stage-read")).toContainText("剩 10 分");
  await fits(page);
  await shot(page, "0-rested");

  await page.locator("#open-episode").click();
  await page.locator("#to-ask").click();
  await expect(page.locator(".group h2")).toHaveText("Questions 8–13");
  await answer(page, flat(ep).slice(7), { 0: "wool" });
  await page.locator("#send").click();
  await expect(page.locator("#q-8")).toContainText("你的答案：wool");
  await page.locator("#finish").click();
  await expect(page.locator("#stage-read")).toContainText("完成");
  await page.locator("#tab-library").click();
  await expect(page.locator("#reading li").first()).toContainText("答對 12/13");
  expect((await rows(page, "attempt")).filter(r => r.milestone === "task").map(r => r.itemId).sort()).toEqual(["ep1-read-1", "ep1-read-2"]);
});

test("reading: all passages are open from the start and add up", async ({ page }) => {
  await openApp(page);
  // A result from the old short passage must not count towards the new total
  await put(page, "attempt", [{ id: "old", milestone: "task", itemId: "ep1-read", skill: "read", input: "T,F,NG,F,NG", seconds: 60, correct: 5, total: 5, createdAt: ago(1) }]);
  await page.reload();
  await page.locator("#tab-library").click();
  await expect(page.locator("#reading li").first()).toContainText("13 題");
  for (const [n, e] of episodes.entries()) {
    await page.locator("#reading button").nth(n).click();
    await shot(page, `1-read-${e.id}-text`);
    await page.locator("#to-ask").click();
    await fits(page);
    await shot(page, `1-read-${e.id}-a`);
    await answer(page, flat(e));
    await page.locator("#pane-ask").evaluate(p => { p.scrollTop = p.scrollHeight; });
    await fits(page);
    await shot(page, `1-read-${e.id}-b`);
    await page.locator("#send").click();
    const total = flat(e).length;
    await expect(page.locator("#score")).toHaveText(`${total} 題答對 ${total} 題`);
    await fits(page);
    await page.locator("#finish").click();
  }
  const all = episodes.flatMap(flat).length;
  await expect(page.locator("#reading-total")).toHaveText(`${episodes.length} 篇合計，${all} 題答對 ${all} 題。`);
});

test("reading on a computer: text and questions side by side", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 760 });
  await openApp(page);
  await page.locator("#tab-library").click();
  await page.locator("#reading button").nth(2).click();
  await expect(page.locator("#to-ask")).not.toBeVisible();
  await expect(page.locator("#pane-text h1")).toBeInViewport();
  await expect(page.locator("#pane-ask h2").first()).toBeInViewport();
  await shot(page, "1-read-wide");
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

  await page.locator("#tab-library").click();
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
  await page.locator("#tab-library").click();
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
