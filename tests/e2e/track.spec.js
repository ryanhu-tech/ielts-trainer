import { expect, test } from "@playwright/test";
import { openApp, put, rows, shots, tracks } from "./helpers.js";

test.use({ serviceWorkers: "block", viewport: { width: 374, height: 715 } });
const [t] = tracks;
const answers = t.items.map(i => i.accepted[0]);
const shot = (page, name) => page.screenshot({ path: `${shots}/track-${name}.png`, fullPage: true });
const fits = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(374);
const type = async (page, word) => { for (const c of word.toLowerCase()) await page.locator(`#keyboard [data-key="${c}"]`).dispatchEvent("pointerdown"); };

test("one recording, six gaps: keys, blanks, where the listener got lost, reviews", async ({ page }) => {
  await openApp(page);
  await fits(page);
  await shot(page, "0-home");
  await page.locator("#open-track").click();
  await expect(page.locator("#main")).toContainText("開始播放");
  await expect(page.locator(".fill").first()).toBeDisabled();
  await page.locator('.pos-tag[data-gap="0"]').click();
  await expect(page.locator('.pos-tag[data-gap="0"]')).toHaveText("單數名");
  await shot(page, "1-preview");
  await page.locator("#main").click();
  await expect(page.locator('.pos-tag[data-gap="0"]')).toBeVisible();
  await expect(page.locator('.pos-tag[data-gap="1"]')).toBeHidden();
  await expect(page.locator(".fill").first()).toBeFocused();
  await expect(page.locator("#main")).toHaveText("交卷");
  // Right, misspelt, then three lost in a row, then right
  await type(page, answers[0]);
  await page.locator('#keyboard [data-key="next"]').dispatchEvent("pointerdown");
  await type(page, "thurday");
  await page.locator(".fill").nth(5).click();
  await type(page, answers[5]);
  await expect(page.locator(".fill").nth(1)).toHaveValue("thurday");
  const spare = await page.locator(".fill").nth(5).evaluate(b => b.closest(".reading").getBoundingClientRect().bottom - b.getBoundingClientRect().bottom);
  expect(spare, "the gap being filled is clear of the faded edge").toBeGreaterThan(40);
  expect(await page.locator("#keyboard").evaluate(k => k.getBoundingClientRect().bottom)).toBeLessThanOrEqual(715);
  await fits(page);
  await shot(page, "2-check");
  await page.locator("#main").click();
  await expect(page.locator("#main")).toContainText("還有 3 格空白");
  await page.locator("#main").click();
  await expect(page.locator("#score")).toHaveText("6 格，答對 2 格");
  await expect(page.locator("#lost")).toContainText("第 3 到 5 格");
  await expect(page.locator("#spelt")).toContainText("有 1 格聽對了");
  await page.locator('[data-rate="1.2"]').click();
  await expect(page.locator('[data-rate="1.2"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#play-all")).toHaveText("看著字，從頭再聽一次");
  await fits(page);
  await shot(page, "3-result");
  await page.locator("#finish").click();

  await expect(page.locator("#open-track")).toHaveCount(0); // done for today
  await expect(page.getByRole("heading", { name: "今天 5 題" })).toBeVisible();
  const errors = await rows(page, "error");
  expect(errors.map(e => e.right).sort()).toEqual([answers[1], answers[2], answers[3], answers[4]].sort());

  // Doing it again is practice only
  await page.locator("#tab-library").click();
  await page.locator("#tracks summary").click();
  await expect(page.locator("#tracks li").nth(1)).toContainText("下次做這段");
  await page.locator("#tracks li button").first().click();
  await page.locator("#main").click();
  await expect(page.locator("#main")).toHaveText("交卷");
  await page.locator("#main").click();
  await page.locator("#main").click();
  await expect(page.locator("#score")).toHaveText("6 格，答對 0 格");
  await page.locator("#finish").click();
  await page.locator("#tracks summary").click();
  await expect(page.locator("#tracks li").first()).toContainText("第一次對 2/6");
  expect(await rows(page, "error")).toHaveLength(4);
});

test("a missed gap is reviewed by itself the next day", async ({ page }) => {
  await openApp(page);
  const item = t.items[3], at = new Date(Date.now() - 2 * 86_400_000).toISOString();
  await put(page, "error", [{ id: "e", itemId: item.id, type: "misheard", wrong: "", right: "towel", passed: [], step: -1, due: at.slice(0, 10), nextForm: "dictation", repaired: false, highConfidence: false, createdAt: at, updatedAt: at }]);
  await page.reload();
  await page.locator("#start").click();
  await page.locator("#play").click();
  await expect(page.locator("#send-blank")).toBeVisible();
  await page.locator("#answer").fill("towel");
  await page.locator("#send-3").click();
  await expect(page.locator("#verdict")).toHaveText("答對了");
  await expect(page.locator("#heard li")).toHaveCount(item.lines.length);
});
