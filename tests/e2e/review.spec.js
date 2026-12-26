import { expect, test } from "@playwright/test";
import { episodes, openApp, put, rows, shots } from "./helpers.js";

test.use({ serviceWorkers: "block", viewport: { width: 374, height: 715 } });
const KEY = "test-key-that-is-not-real-0000";
const [ep] = episodes;
const fits = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(374);
const shot = (page, name) => page.screenshot({ path: `${shots}/review-${name}.png`, fullPage: true });
const text = `In my opinion, cheap housing is better. Students doesn't have much money and they need buy food. ${"It is important for they to save money for books. ".repeat(6)}`.trim();
const review = {
  scores: { answer: 5.5, order: 5.5, words: 5, grammar: 4.5 }, good: "第一句就說出立場，很清楚。",
  idea: "理由只說到省錢，還沒有例子。你認識的人裡，誰因為住得遠而省下錢？省了多少？",
  fixes: [
    { said: "Students doesn't have much money and they need buy food.", better: "Students do not have much money, and they need to buy food.", why: "主詞是很多人，用 do not；need 後面要加 to。" },
    { said: "This sentence is not in the text.", better: "Made up.", why: "編出來的。" }],
  small: [{ said: "for they to save", better: "for them to save" }],
};
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
const answerWith = async (page, replies) => {
  const sent = [];
  await page.route("https://generativelanguage.googleapis.com/**", r => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ headers: cors });
    if (r.request().method() === "GET") return r.fulfill({ headers: cors, json: { name: "models/gemini-live-1" } });
    sent.push(r.request().postDataJSON());
    const next = replies.shift();
    return next ? r.fulfill({ headers: cors, json: { candidates: [{ content: { parts: [{ text: JSON.stringify(next) }] } }] } })
      : r.fulfill({ status: 429, headers: cors, json: { error: { message: "You exceeded your current quota" } } });
  });
  return sent;
};
const toWriting = async page => {
  await openApp(page);
  const at = new Date().toISOString();
  await put(page, "attempt", ep.items.map(i => ({ id: `a-${i.id}`, milestone: "m1", itemId: i.id, kind: "new", listenNo: 1, input: "x", result: "correct", confidence: "sure", errorType: null, createdAt: at })));
  await page.reload();
  await page.locator("#stage-write").click();
};

test("review: connect from the writing page, get marked, revise and compare", async ({ page }) => {
  const sent = await answerWith(page, [null, review, { ...review, scores: { answer: 6, order: 6, words: 5.5, grammar: 6 }, fixes: [], small: [] }]);
  await toWriting(page);
  await page.locator("#essay").fill(text);
  await page.locator("#send").click();
  await fits(page);
  await shot(page, "1-no-key");
  await page.locator("#connect").click();
  await page.locator("#back").click();
  await expect(page.locator("#score")).toBeVisible();
  await page.locator("#connect").click();
  await page.locator("#key").fill(KEY);
  await page.locator("#save-key").click();
  await expect(page.locator("#mark")).toBeVisible();
  expect(sent).toHaveLength(0); // nothing leaves the phone before the tap
  await shot(page, "2-ready");
  await page.locator("#mark").click();
  await expect(page.locator("#review")).toContainText("免費次數用完了");
  await page.locator("#retry-review").click();
  await expect(page.locator("#band")).toHaveText("約 5.0 分");
  await expect(page.locator("#idea")).toContainText("還沒有例子");
  await expect(page.locator(".fixes li")).toHaveCount(1); // the made-up quotation is gone
  await expect(page.locator(".better")).toBeHidden();
  await page.locator(".fixes summary").click();
  await expect(page.locator(".better")).toBeVisible();
  await expect(page.locator("#small li")).toHaveCount(1);
  await fits(page);
  await shot(page, "3-review");
  expect(sent[1].contents[0].parts[0].text).toContain(text);
  expect(sent[1].contents[0].parts[0].text).toContain(ep.write.topic);

  await page.locator("#edit").click();
  await expect(page.locator("#last-review")).toContainText("上一版約 5.0 分");
  await expect(page.locator("#last-review")).not.toContainText("do not have much money");
  await fits(page);
  await shot(page, "4-revise");
  await page.locator("#essay").fill(`${text} For example, my friend saved a lot.`);
  await page.locator("#send").click();
  await page.locator("#mark").click();
  await expect(page.locator("#band")).toHaveText("約 6.0 分");
  await expect(page.locator("#change")).toHaveText("上一版約 5.0 分。");
  await expect(page.locator(".fixes")).toHaveCount(0);

  const essays = (await rows(page, "attempt")).filter(r => r.skill === "write");
  expect(essays).toHaveLength(2);
  expect(essays.every(r => r.review)).toBe(true);
  expect(JSON.stringify(essays)).not.toContain(KEY);
  await page.locator("#finish").click();
  await page.locator("#tab-records").click();
  await expect(page.locator(".records")).toContainText("約 6.0 分");
});

test("review: leaving while waiting still keeps the marks", async ({ page }) => {
  await page.addInitScript(key => localStorage.setItem("ielts-trainer-gemini-key", key), KEY);
  let go;
  const gate = new Promise(resolve => { go = resolve; });
  await page.route("https://generativelanguage.googleapis.com/**", async r => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ headers: cors });
    await gate;
    return r.fulfill({ headers: cors, json: { candidates: [{ content: { parts: [{ text: JSON.stringify(review) }] } }] } });
  });
  await toWriting(page);
  await page.locator("#essay").fill(text);
  await page.locator("#send").click();
  await page.locator("#mark").click();
  await expect(page.locator("#review")).toContainText("正在看");
  await page.locator("#finish").click();
  go();
  await expect.poll(async () => (await rows(page, "attempt")).find(r => r.skill === "write")?.review?.scores.words).toBe(5);
});
