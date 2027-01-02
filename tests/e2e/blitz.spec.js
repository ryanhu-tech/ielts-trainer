import { expect, test } from "@playwright/test";
import { openApp, rows, shots } from "./helpers.js";

test.use({ serviceWorkers: "block", viewport: { width: 374, height: 715 } });
const fits = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(374);

function silence() {
  const n = 1200, b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  return b;
}

test("blitz: postcode and alphanumeric drill grades and saves cleanly", async ({ page }) => {
  await page.route("**/audio/blitz/*.mp3", r => r.fulfill({ contentType: "audio/wav", body: silence() }));
  await openApp(page);
  await page.locator("#tab-library").click();
  await expect(page.locator("#open-blitz")).toBeVisible();
  await page.locator("#open-blitz").click();
  await expect(page.locator("#play")).toBeEnabled({ timeout: 15_000 });
  await fits(page);
  await page.screenshot({ path: `${shots}/blitz-1-ask.png`, fullPage: true });
  await page.locator("#play").click();
  await page.locator("#answer").fill("SW14 8QJ");
  await page.locator("#send").click();
  await expect(page.locator("#verdict")).toBeVisible();
  await expect(page.locator("#right")).toBeVisible();
  for (let n = 1; n < 10; n++) {
    await page.locator("#next").click();
    await expect(page.locator("#play")).toBeEnabled({ timeout: 15_000 });
    await page.locator("#play").click();
    await page.locator("#answer").fill("ZZ00");
    await page.locator("#send").click();
  }
  await page.locator("#next").click();
  await expect(page.locator("#score")).toContainText("10 題，答對");
  const tasks = (await rows(page, "attempt")).filter(r => r.itemId === "blitz");
  expect(tasks).toHaveLength(1);
  expect(tasks[0]).toMatchObject({ milestone: "task", skill: "listen", total: 10 });
  await page.locator("#finish").click();
  await expect(page.locator("#open-blitz")).toBeVisible();
});
