import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";

export const items = JSON.parse(readFileSync("public/items.json", "utf8"));
export const episodes = JSON.parse(readFileSync("public/episodes.json", "utf8"));
export const tracks = JSON.parse(readFileSync("public/tracks.json", "utf8"));
export const shots = "test-results/shots";

// 0.15 s of silence, so tests do not wait for real speech
function silence() {
  const n = 1200, b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  return b;
}

export async function openApp(page) {
  await page.route("**/audio/*.mp3", r => r.fulfill({ contentType: "audio/wav", body: silence() }));
  await page.goto("./");
  await expect(page.locator("#nav")).toBeVisible();
}

export const listen = async page => {
  await page.locator("#play").click();
  await expect(page.locator("#submit button").first()).toBeVisible({ timeout: 15_000 });
};
export const fill = (page, text) => page.locator("#answer").fill(text);
export const right = page => page.locator("#next").click();
export const rows = (page, store) => page.evaluate(name => new Promise((resolve, reject) => {
  const req = indexedDB.open("ielts-trainer");
  req.onerror = () => reject(req.error);
  req.onsuccess = () => {
    const get = req.result.transaction(name).objectStore(name).getAll();
    get.onsuccess = () => { req.result.close(); resolve(get.result); };
  };
}), store);
export const put = (page, store, list) => page.evaluate(([name, values]) => new Promise((resolve, reject) => {
  const req = indexedDB.open("ielts-trainer");
  req.onsuccess = () => {
    const tx = req.result.transaction(name, "readwrite");
    for (const v of values) tx.objectStore(name).put(v);
    tx.oncomplete = () => { req.result.close(); resolve(); };
    tx.onerror = () => reject(tx.error);
  };
}), [store, list]);
