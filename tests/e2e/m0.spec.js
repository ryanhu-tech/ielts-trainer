import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, devices, expect, test } from "@playwright/test";

const play = page => page.locator("#play");

async function answerWithBuiltin(page, word) {
  await page.getByLabel("B 網頁鍵盤").check();
  await play(page).click();
  for (const c of word) await page.locator(`#keyboard [data-key="${c}"]`).tap();
  await expect(page.locator("#submit")).toBeEnabled({ timeout: 10_000 });
  await page.locator("#submit").click();
  await page.getByRole("button", { name: "沒有", exact: true }).click();
  await expect(page.locator("#message")).toContainText("已存檔");
}

test("audio plays once per round", async ({ page }) => {
  await page.goto("./");
  await expect(play(page)).toHaveText("播放（只有一次）");
  await play(page).click();
  await expect(play(page)).toHaveText("播放中");
  await expect(play(page)).toBeDisabled();
  await expect(play(page)).toHaveText("已播放", { timeout: 10_000 });
  await expect(play(page)).toBeDisabled();
});

test("built-in keyboard edits at the caret and hides the system keyboard", async ({ page }) => {
  await page.goto("./");
  await page.getByLabel("B 網頁鍵盤").check();
  await expect(page.locator("#answer")).toHaveAttribute("inputmode", "none");
  await play(page).click();
  for (const c of ["c", "a", "r", "back", "t"]) await page.locator(`#keyboard [data-key="${c}"]`).tap();
  await expect(page.locator("#answer")).toHaveValue("cat");
  await page.locator("#answer").evaluate(el => el.setSelectionRange(0, 0));
  await page.locator('#keyboard [data-key="s"]').tap();
  await expect(page.locator("#answer")).toHaveValue("scat");
});

test("system keyboard mode turns off correction", async ({ page }) => {
  await page.goto("./");
  const input = page.locator("#answer");
  for (const [name, value] of [["autocomplete", "off"], ["autocorrect", "off"], ["spellcheck", "false"], ["autocapitalize", "none"], ["inputmode", "text"]])
    await expect(input).toHaveAttribute(name, value);
  await expect(page.locator("#keyboard")).toBeHidden();
});

test("records survive a reload and are complete in the backup", async ({ page }) => {
  await page.goto("./");
  await answerWithBuiltin(page, "accommodation");
  await page.reload();
  await expect(page.locator("#count")).toHaveText("1");
  await expect(page.locator("#records")).toContainText("accommodation，沒有建議字");
  const pending = page.waitForEvent("download");
  await page.locator("#export").click();
  const file = await pending;
  expect(file.suggestedFilename()).toMatch(/^ielts-backup-\d{4}-\d\d-\d\d\.json$/);
  const { attempt } = JSON.parse(readFileSync(await file.path(), "utf8"));
  expect(attempt).toHaveLength(1);
  expect(attempt[0]).toMatchObject({ itemId: "m0-001", input: "accommodation", keyboard: "builtin", suggestionsSeen: false, maxInsert: 1, backspaces: 0 });
  expect(attempt[0].typingMs).toBeGreaterThan(0);
  expect(typeof attempt[0].firstKeyMs).toBe("number");
});

test("opens and plays offline after the browser is closed", async ({ baseURL }) => {
  const dir = mkdtempSync(join(tmpdir(), "ielts-e2e-"));
  const launch = () => chromium.launchPersistentContext(dir, { ...devices["Pixel 7"], baseURL });
  try {
    let context = await launch();
    let page = await context.newPage();
    await page.goto("./");
    await expect(page.locator("#s-offline")).toHaveText("是");
    await answerWithBuiltin(page, "home");
    await context.close();

    context = await launch();
    await context.setOffline(true);
    page = await context.newPage();
    await page.goto("./");
    await expect(page.locator("#count")).toHaveText("1");
    await play(page).click();
    await expect(play(page)).toHaveText("已播放", { timeout: 10_000 });
    await context.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("fits a narrow phone without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("./");
  await page.getByLabel("B 網頁鍵盤").check();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.screenshot({ path: "test-results/phone.png", fullPage: true });
});
