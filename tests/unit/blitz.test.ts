import { expect, test } from "vitest";
import { confusableHits, generateBlitz, gradeCode, normCode } from "../../src/blitz";

test("generates deterministic progressive blitz items with double-letter tokens", () => {
  const list = generateBlitz(10, 42);
  expect(list).toHaveLength(10);
  expect(list[0].rate).toBeLessThan(list[5].rate);
  expect(list[5].rate).toBeLessThan(list[9].rate);
  for (const item of list) {
    expect(item.tokens.length).toBeGreaterThanOrEqual(4);
    expect(normCode(item.code).length).toBeGreaterThanOrEqual(5);
  }
  expect(list[2].label).toBe("會員編號");
});

test("grades alphanumeric codes ignoring case, spaces and hyphens", () => {
  expect(gradeCode("sw14-8qj", "SW14 8QJ")).toBe(true);
  expect(gradeCode("  SW148QJ ", "SW14 8QJ")).toBe(true);
  expect(gradeCode("SW14 8QG", "SW14 8QJ")).toBe(false);
});

test("flags notoriously confusable IELTS letter pairs", () => {
  expect(confusableHits([{ typed: "SW14 8QG", right: "SW14 8QJ" }])).toContain("G / J");
  expect(confusableHits([{ typed: "PV48", right: "BV48" }])).toContain("B / P / V");
  expect(confusableHits([{ typed: "AN12", right: "AM12" }])).toContain("M / N");
  expect(confusableHits([{ typed: "SW14 8QJ", right: "SW14 8QJ" }])).toEqual([]);
});
