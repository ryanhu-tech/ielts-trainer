import { expect, test } from "vitest";
import { KeyLog } from "../../src/keylog";

const typed = (steps: [string, number][]) => {
  const log = new KeyLog();
  for (const [text, at] of steps) log.record(text, at);
  return log;
};

test("counts deletions and time relative to the end of the audio", () => {
  const log = typed([["a", 1500], ["ac", 1700], ["a", 1900], ["ab", 2200]]);
  expect(log.deletions).toBe(1);
  expect(log.maxInsert).toBe(1);
  expect(log.firstKeyMs(1000)).toBe(500);
  expect(log.firstKeyMs(2000)).toBe(-500);
  expect(log.typingMs()).toBe(700);
});

test("flags a word inserted by the suggestion bar", () => {
  expect(typed([["a", 0], ["ac", 1], ["accommodation ", 2]]).maxInsert).toBe(12);
});

test("reports null when nothing was typed", () => {
  const log = new KeyLog();
  expect(log.firstKeyMs(0)).toBeNull();
  expect(log.typingMs()).toBeNull();
});
