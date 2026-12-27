import { expect, test } from "@playwright/test";
import { episodes, fill, openApp } from "./helpers.js";

// Phones and headphones swallow the first moment of sound, so no words may be there
test("speech starts only after the output had time to wake up", async ({ page }) => {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { window.last = this; return play.call(this); };
  });
  await openApp(page);
  await page.unroute("**/audio/*.mp3"); // the real recordings
  await page.locator("#open-episode").click();
  await page.locator("#begin").click();
  await page.locator("#play").click();
  await expect(page.locator("#play")).toHaveText("注意聽，馬上開始");
  await expect(page.locator("#play")).toHaveText("播放中", { timeout: 15_000 });
  const onset = await page.evaluate(async () => {
    const raw = await (await fetch(window.last.src)).arrayBuffer();
    const clip = await new OfflineAudioContext(1, 1, 24000).decodeAudioData(raw);
    return clip.getChannelData(0).findIndex(x => Math.abs(x) > 0.02) / clip.sampleRate;
  });
  expect(onset).toBeGreaterThan(1.5);
  expect(onset).toBeLessThan(2.2);

  // Finish the episode quickly, then tap a line in the full script
  for (const [n, item] of episodes[0].items.entries()) {
    if (n > 0) await page.locator("#play").click();
    await expect(page.locator("#play")).toHaveText("播放中", { timeout: 15_000 });
    await expect(async () => { // WebKit on Linux sometimes drops a jump
      await page.evaluate(() => { if (!window.last.ended) window.last.currentTime = window.last.duration - 0.2; });
      await expect(page.locator("#send-blank")).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
    await fill(page, item.accepted[0]);
    await page.locator("#send-3").click();
    await page.locator("#next").click();
  }
  await expect(page.locator("#play-all")).toHaveText("從頭聽完整集");
  const start = episodes[0].items[2].lines[0].start, line = episodes[0].items.slice(0, 2).flatMap(i => i.lines).length;
  const time = () => page.evaluate(() => window.last.currentTime);
  await page.locator("#script button").nth(line).click();
  expect(await time(), "the lead comes first").toBeLessThan(1.4);
  await expect(page.locator("#script li").nth(line)).toHaveClass(/now/);
  expect(await time()).toBeGreaterThan(start + 1.3);
  // A pause and "continue" go back to the same place
  await page.locator("#play-all").click();
  await expect(page.locator("#play-all")).toHaveText("繼續");
  const stopped = await time();
  await page.locator("#play-all").click();
  await expect.poll(time).toBeLessThan(1.5);
  await expect.poll(time).toBeGreaterThan(stopped - 0.1);
});
