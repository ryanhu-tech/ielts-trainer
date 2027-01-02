import { expect, test } from "vitest";
import { cardQuote } from "../../src/card";
import { adaptiveRate, BANDS } from "../../src/level";

test("target band profiles scale listening rate, reading timers, and talk mode", () => {
  expect(BANDS["6.0"].dictationRate).toBeLessThan(BANDS["7.0"].dictationRate);
  expect(BANDS["7.0"].dictationRate).toBeLessThan(BANDS["8.0"].dictationRate);
  expect(BANDS["6.0"].readWholeMin).toBeGreaterThan(BANDS["7.0"].readWholeMin);
  expect(BANDS["7.0"].readWholeMin).toBeGreaterThan(BANDS["8.0"].readWholeMin);
  expect(BANDS["8.0"].allowSecondListen).toBe(false);
  expect(BANDS["8.0"].defaultTalkMode).toBe("exam7");
});

test("adaptiveRate speeds up on fast streaks, eases down on misses, and clamps safely", () => {
  expect(adaptiveRate(1.0, 0, 0)).toBe(1.0);
  expect(adaptiveRate(1.0, 5, 0)).toBe(1.06);
  expect(adaptiveRate(1.0, 10, 0)).toBe(1.1);
  expect(adaptiveRate(1.0, 0, 2)).toBe(0.95);
  expect(adaptiveRate(0.85, 0, 5)).toBe(0.85);
  expect(adaptiveRate(1.18, 12, 0)).toBe(1.2);
});

test("cardQuote gives warm non-pressuring encouragement", () => {
  expect(cardQuote(4, 4, 1)).toContain("達標");
  expect(cardQuote(2, 4, 3)).toContain("紮實");
  expect(cardQuote(1, 4, 1)).toContain("一點點");
  expect(cardQuote(0, 4, 0)).toContain("隨時");
});
