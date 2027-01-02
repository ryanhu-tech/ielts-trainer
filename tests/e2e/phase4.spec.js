import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { episodes, openApp, put, shots } from "./helpers.js";

test.use({ serviceWorkers: "block", viewport: { width: 374, height: 715 } });
const [ep] = episodes;
const fits = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(374);
const heard = at => ep.items.map(i => ({ id: `h-${i.id}`, milestone: "m1", kind: "new", itemId: i.id, listenNo: 1, input: "x", result: "correct", createdAt: at }));

test("target band dial changes reading exam timer length", async ({ page }) => {
  await openApp(page);
  await page.locator("#tab-records").click();
  await page.locator('#band-dial [data-band="8.0"]').click();
  await expect(page.locator('#band-dial [data-band="8.0"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator("#tab-library").click();
  await page.locator("#reading button").first().click();
  await expect(page.locator("#clock")).toHaveText(/^(18:00|17:5\d)$/);
  await page.locator("#leave").click();
  await page.locator("#tab-records").click();
  await page.locator('#band-dial [data-band="7.0"]').click();
  await page.locator("#tab-library").click();
  await page.locator("#reading button").first().click();
  await expect(page.locator("#clock")).toHaveText(/^(20:00|19:5\d)$/);
});

test("mobile reading mini-prompt bar, tap-to-highlight, and evidence-first mode", async ({ page }) => {
  await openApp(page);
  await put(page, "attempt", heard(new Date().toISOString()));
  await page.reload();
  await page.locator("#open-episode").click();
  await expect(page.locator("#mini-q")).toBeVisible();
  await expect(page.locator("#mini-text")).toContainText("1.");
  await page.locator("#mini-next").click();
  await expect(page.locator("#mini-text")).toContainText("2.");
  await page.locator("#mini-go").click();
  await page.locator("#evidence-mode").click();
  await expect(page.locator("#evidence-mode")).toHaveAttribute("aria-pressed", "true");
  await page.locator(".answers li").first().locator('[data-answer="TRUE"]').click();
  await expect(page.locator("#toast")).toContainText("先回短文點一句證據");
  await expect(page.locator(".answers li").first().locator('[data-answer="TRUE"]')).toHaveAttribute("aria-pressed", "false");
  await page.locator("#to-text").click();
  await page.locator(".sent").first().click();
  await expect(page.locator(".sent").first()).toHaveClass(/hl/);
  await fits(page);
  await page.screenshot({ path: `${shots}/read-4-mobile-ux.png` });
  await page.locator("#to-ask").click();
  await page.locator(".answers li").first().locator('[data-answer="TRUE"]').click();
  await expect(page.locator(".answers li").first().locator('[data-answer="TRUE"]')).toHaveAttribute("aria-pressed", "true");
});

test("diagnostic 4-skill radar and daily anime report card PNG export", async ({ page }) => {
  const at = new Date().toISOString();
  await openApp(page);
  await put(page, "attempt", [
    { id: "a1", milestone: "m1", kind: "new", itemId: "m1-001", listenNo: 1, input: "315", result: "correct", confidence: 3, knewWord: null, firstKeyMs: 500, typingMs: 300, backspaces: 0, maxInsert: 1, keyboard: "builtin", createdAt: at },
    { id: "a2", milestone: "m1", kind: "new", itemId: "m1-003", listenNo: 1, input: "x", result: "misheard", confidence: 2, knewWord: true, firstKeyMs: 800, typingMs: 300, backspaces: 0, maxInsert: 1, keyboard: "builtin", createdAt: at },
    { id: "r1", milestone: "task", itemId: "ep1-read", skill: "read", input: "", seconds: 600, correct: 10, total: 13, byKind: { pick: [5, 7], gap: [5, 6] }, createdAt: at },
    { id: "s1", milestone: "task", itemId: "talk-home", skill: "speak", input: "", seconds: 45, talkSeconds: 45, pauses: 2, createdAt: at, fixes: [{ said: "I very like", better: "I really like", why: "x" }] },
    { id: "w1", milestone: "task", itemId: "ep1-write", skill: "write", input: "Sample essay text for radar chart testing with enough words to display cleanly.", seconds: 120, createdAt: at, review: { scores: { answer: 6, order: 5.5, words: 5.5, grammar: 5 }, good: "clear", idea: "add example", fixes: [], small: [] } },
  ]);
  await put(page, "error", [
    { id: "e1", itemId: "m1-011", type: "spelling", wrong: "accomodation", right: "accommodation", passed: ["dictation"], step: 1, due: "2027-01-10", nextForm: "dictation", repaired: false, highConfidence: false, createdAt: at, updatedAt: at },
  ]);
  await page.reload();
  await page.locator("#tab-records").click();
  await expect(page.locator("#radar")).toContainText("en-GB");
  await expect(page.locator("#radar")).toContainText("是非判斷");
  await expect(page.locator("#radar")).toContainText("平均停頓 2.0 次");
  await expect(page.locator("#radar")).toContainText("有沒有回答題目");
  await expect(page.locator("#errors")).toContainText("穩固中 ·");
  await fits(page);
  await page.screenshot({ path: `${shots}/records-4-radar.png`, fullPage: true });

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#share-card").click();
  const file = await downloadPromise;
  expect(file.suggestedFilename()).toMatch(/^ielts-card-\d{4}-\d\d-\d\d\.png$/);
  const bytes = readFileSync(await file.path());
  expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
});
