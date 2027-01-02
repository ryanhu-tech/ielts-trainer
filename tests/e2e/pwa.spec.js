import { expect, test } from "@playwright/test";
import { openApp, shots } from "./helpers.js";

test.use({ serviceWorkers: "block", viewport: { width: 360, height: 740 } });

test("native beforeinstallprompt accepted marks install button as installed", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    window.__promptCalls = 0;
    const evt = new Event("beforeinstallprompt", { cancelable: true });
    evt.prompt = async () => { window.__promptCalls += 1; };
    evt.userChoice = Promise.resolve({ outcome: "accepted" });
    window.dispatchEvent(evt);
  });
  await page.locator("#install-app").click();
  await expect(page.locator("#install-app")).toBeDisabled();
  await expect(page.locator("#install-app")).toHaveText("已安裝為 App");
  expect(await page.evaluate(() => window.__promptCalls)).toBe(1);
});

test("fallback install guide toggles steps for Android, desktop, and iOS", async ({ page }) => {
  await openApp(page);
  await expect(page.locator("#install-help")).toBeHidden();
  await page.locator("#install-app").click();
  await expect(page.locator("#install-help")).toBeVisible();
  await expect(page.locator("#install-help")).toContainText("安裝到 Android 手機");
  await page.locator("#install-app").click();
  await expect(page.locator("#install-help")).toBeHidden();

  const deskCtx = await page.context().browser().newContext({
    viewport: { width: 1280, height: 800 },
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36",
    serviceWorkers: "block",
  });
  const deskPage = await deskCtx.newPage();
  await openApp(deskPage);
  await deskPage.locator("#install-app").click();
  await expect(deskPage.locator("#install-help")).toBeVisible();
  await expect(deskPage.locator("#install-help")).toContainText("安裝到電腦桌面");
  await deskCtx.close();

  await page.addInitScript(() => { navigator.standalone = false; });
  await openApp(page);
  await page.locator("#install-app").click();
  await expect(page.locator("#install-help")).toBeVisible();
  await expect(page.locator("#install-help")).toContainText("加入主畫面");
});

test("standalone display mode disables install button while keeping share enabled", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = window.matchMedia.bind(window);
    window.matchMedia = query => query === "(display-mode: standalone)"
      ? { matches: true, media: query, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }
      : orig(query);
  });
  await openApp(page);
  await expect(page.locator("#install-app")).toBeDisabled();
  await expect(page.locator("#install-app")).toHaveText("已安裝為 App");
  await expect(page.locator("#share-app")).toBeEnabled();
});

test("share button uses Web Share API when available and copies link otherwise", async ({ page }) => {
  await page.addInitScript(() => {
    window.__sharedPayload = null;
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async data => { window.__sharedPayload = data; },
    });
  });
  await openApp(page);
  await page.locator("#share-app").click();
  const payload = await page.evaluate(() => window.__sharedPayload);
  expect(payload.title).toBe("雅思練習");
  expect(payload.text).toContain("雅思");
  expect(payload.url).toMatch(/^http/);

  const ctx = await page.context().browser().newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: "block" });
  const copyPage = await ctx.newPage();
  await copyPage.addInitScript(() => {
    window.__copied = "";
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async text => { window.__copied = text; } },
    });
  });
  await openApp(copyPage);
  await copyPage.locator("#share-app").click();
  await expect(copyPage.locator("#toast")).toContainText("已複製網站連結");
  expect(await copyPage.evaluate(() => window.__copied)).toBe(new URL("./", copyPage.url()).href);
  await ctx.close();
});

test("install and share buttons fit cleanly at 360x740 on home and diagnostics", async ({ page }) => {
  await openApp(page);
  await expect(page.locator("#install-app")).toBeVisible();
  await expect(page.locator("#share-app")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.locator(".pwa-actions").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/pwa-actions-home.png` });

  await page.locator("#install-app").click();
  await expect(page.locator("#install-help")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.locator(".pwa-actions").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/pwa-actions-help.png` });

  await page.locator("#tab-records").click();
  await expect(page.locator("#install-app")).toBeVisible();
  await expect(page.locator("#share-app")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
