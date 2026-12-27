import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { isNumber } from "../../src/grade";
import type { Item } from "../../src/session";

const read = (file: string) => JSON.parse(readFileSync(`public/${file}.json`, "utf8"));
const inside = (file: string): Item[] => read(file).flatMap((s: { items: Item[] }) => s.items);
const HAN = /\p{Script=Han}/u;

test("translations are Chinese, and a word has one only beside its sentence", () => {
  for (const item of [...read("items"), ...inside("tracks"), ...inside("episodes")] as Item[]) {
    if (item.zh !== undefined) expect(item.zh, item.id).toMatch(HAN);
    if (item.wordZh === undefined) continue;
    expect(item.zh, item.id).toBeDefined();
    expect(item.wordZh, item.id).toMatch(HAN);
  }
});

test("single sentences are all translated, and so is each word that is not a number", () => {
  for (const item of read("items") as Item[]) {
    expect(item.zh, item.id).toBeDefined();
    if (!isNumber(item)) expect(item.wordZh, item.id).toBeDefined();
  }
});
