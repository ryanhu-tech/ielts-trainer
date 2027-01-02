import { expect, test } from "@playwright/test";
import { episodes, openApp, put, rows, shots } from "./helpers.js";

test.use({ serviceWorkers: "block", viewport: { width: 374, height: 715 } });
const KEY = "test-key-that-is-not-real-0000";
const [ep] = episodes;
const fits = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(374);
const heard = at => ep.items.map(i => ({ id: `h-${i.id}`, milestone: "m1", kind: "new", itemId: i.id, listenNo: 1, input: "x", result: "correct", createdAt: at }));

test("writing target words advance cross-modal repair state", async ({ page }) => {
  const at = new Date().toISOString();
  await openApp(page);
  await put(page, "attempt", heard(at));
  await put(page, "error", [{
    id: "err-acc", itemId: "m1-011", type: "spelling", wrong: "accomodation", right: "accommodation",
    passed: ["dictation"], step: 1, due: "2027-01-10", nextForm: "dictation", repaired: false, highConfidence: false, createdAt: at, updatedAt: at,
  }]);
  await page.reload();
  await page.locator("#stage-write").click();
  await expect(page.locator("#targets")).toContainText("accommodation");
  const text = `Living close to university saves time on daily travel. Good student accommodation near campus also helps students study together and join clubs easily every week without wasting money on long train rides. For example, my friend moved closer to her department last term and now spends two extra hours sleeping and preparing calmly for her morning lectures every day.`;
  await page.locator("#essay").fill(text);
  await page.locator("#send").click();
  await expect(page.locator("#targets-hit")).toContainText("accommodation");
  const errors = await rows(page, "error");
  expect(errors[0].passed).toContain("write");
});

test("spot drill recycles prior speaking fixes from Library", async ({ page }) => {
  const at = new Date().toISOString();
  await openApp(page);
  await put(page, "attempt", [{
    id: "t-talk", milestone: "task", itemId: "talk-home", skill: "speak", input: "", seconds: 30, createdAt: at,
    fixes: [{ said: "I very like my city.", better: "I really like my city.", why: "very 不能直接放在動詞前面，改用 really。" }],
  }]);
  await page.reload();
  await page.locator("#tab-library").click();
  await expect(page.locator("#open-spot")).toContainText("1 題");
  await page.locator("#open-spot").click();
  await fits(page);
  await page.screenshot({ path: `${shots}/spot-1-drill.png`, fullPage: true });
  await page.locator("#spot-input").fill("really");
  await page.locator("#spot-send").click();
  await expect(page.locator("#verdict")).toHaveText("答對了！");
  await page.locator("#next").click();
  await expect(page.locator("#score")).toHaveText("1 題，答對 1 題");
});

test("Part 2 speaking offers 4-3-2 90-second compression after round 1", async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("denied", "NotAllowedError")); });
  await openApp(page);
  await put(page, "attempt", heard(new Date().toISOString()));
  await page.reload();
  await page.locator("#stage-speak").click();
  await page.locator("#prepare").click();
  await page.locator("#no-mic").click();
  await page.clock.fastForward(121_000);
  await expect(page.locator("#compress")).toContainText("90 秒");
  await page.locator("#compress").click();
  await expect(page.locator("#clock")).toHaveText("1:30");
});

test("Nora talk mode toggle switches between friendly and exam7 when key is set", async ({ page }) => {
  await page.addInitScript(key => localStorage.setItem("ielts-trainer-gemini-key", key), KEY);
  await openApp(page);
  await page.locator("#open-talk").click();
  await expect(page.locator("#talk-mode")).toBeVisible();
  await page.locator('[data-mode="exam7"]').click();
  await expect(page.locator('[data-mode="exam7"]')).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => localStorage.getItem("ielts-trainer-talk-mode"))).toBe("exam7");
});

test("Academic Task 1 chart renders on mobile without overflow and checks slips", async ({ page }) => {
  await openApp(page);
  await page.locator("#tab-library").click();
  await expect(page.locator("#task1-list li")).toHaveCount(6);
  await page.locator("#task1-list button").first().click();
  await expect(page.locator(".t1-visual svg")).toBeVisible();
  await fits(page);
  await page.screenshot({ path: `${shots}/task1-1-chart.png`, fullPage: true });
  const text = `Overall, physical library visits fell steadily while e-book downloads rose sharply between 2015 and 2025. Although visits dropped but downloads reached nearly 68,000 per week. In 2015, library visits were much higher than downloads, around 55,000 compared with 9,000 weekly. By 2020, the two lines crossed at roughly 35,000, showing a clear shift toward digital reading habits among local residents.`;
  await page.locator("#essay").fill(text);
  await page.locator("#send").click();
  await expect(page.locator("#slips")).toContainText("although 和 but");
  const saved = (await rows(page, "attempt")).filter(r => r.itemId === "task1-line");
  expect(saved).toHaveLength(1);
});
