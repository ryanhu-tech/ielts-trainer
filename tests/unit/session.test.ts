import { expect, test } from "vitest";
import { merge, readBackup, toBackup } from "../../src/backup";
import { type Attempt, causeCounts, type ErrorRecord, type Item, planToday, taipeiDay, weekOf, withRetry } from "../../src/session";

const items = Array.from({ length: 10 }, (_, i) => ({ id: `i${i}` }) as Item);
const attempt = (itemId: string, more: Partial<Attempt> = {}): Attempt => ({
  id: `${itemId}-${Math.random()}`, milestone: "m1", kind: "new", itemId, errorId: null, form: "dictation", listenNo: 1, input: "x",
  result: "correct", confidence: 3, knewWord: null, firstKeyMs: 0, typingMs: 0, backspaces: 0, maxInsert: 1,
  keyboard: "builtin", createdAt: "2026-12-28T04:00:00.000Z", ...more,
});
const error = (itemId: string, more: Partial<ErrorRecord> = {}): ErrorRecord => ({
  id: `e-${itemId}`, itemId, type: "spelling", wrong: "x", right: "y", passed: [], step: 0, due: "2026-12-28",
  nextForm: "dictation", repaired: false, highConfidence: false, createdAt: "2026-12-27T04:00:00.000Z",
  updatedAt: "2026-12-27T04:00:00.000Z", ...more,
});

test("plans five new items a day and does not repeat them", () => {
  const first = planToday(items, [], [], "2026-12-28");
  expect(first.fresh.map(q => q.item.id)).toEqual(["i0", "i1", "i2", "i3", "i4"]);
  const done = first.fresh.map(q => attempt(q.item.id));
  expect(planToday(items, done.slice(0, 2), [], "2026-12-28").fresh.map(q => q.item.id)).toEqual(["i2", "i3", "i4"]);
  expect(planToday(items, done, [], "2026-12-28").fresh).toEqual([]);
  expect(planToday(items, done, [], "2026-12-29").fresh.map(q => q.item.id)).toEqual(["i5", "i6", "i7", "i8", "i9"]);
});

test("lists due reviews, confident mistakes first, at most twenty", () => {
  const errors = [error("i1"), error("i2", { due: "2026-12-29" }), error("i3", { highConfidence: true }), error("i4", { nextForm: null }), error("i5", { repaired: true }), error("gone")];
  expect(planToday(items, [], errors, "2026-12-28").due.map(q => q.item.id)).toEqual(["i3", "i1"]);
  const many = Array.from({ length: 30 }, (_, i) => ({ id: `i${i}` }) as Item);
  expect(planToday(many, [], many.map(i => error(i.id)), "2026-12-28").due).toHaveLength(20);
});

test("asks a missed item again three questions later, twice at most", () => {
  let queue = planToday(items, [], [], "2026-12-28").fresh;
  queue = withRetry(queue, 0);
  expect(queue.map(q => q.item.id)).toEqual(["i0", "i1", "i2", "i3", "i0", "i4"]);
  queue = withRetry(queue, 4);
  expect(queue.map(q => q.item.id)).toEqual(["i0", "i1", "i2", "i3", "i0", "i4", "i0"]);
  expect(withRetry(queue, 6)).toHaveLength(7);
});

test("counts causes from first answers only", () => {
  const rows = [attempt("a", { result: "spelling" }), attempt("b", { result: "spelling" }), attempt("c", { result: "misheard", knewWord: false }),
    attempt("a", { result: "spelling", listenNo: 2 }), attempt("a", { result: "spelling", kind: "retry" }), attempt("d")];
  expect(causeCounts(rows)).toEqual([["spelling", 2], ["vocab", 1]]);
});

test("uses Taipei days and weeks from Monday", () => {
  expect(taipeiDay("2026-12-27T17:00:00.000Z")).toBe("2026-12-28");
  expect(weekOf("2026-12-27")[0]).toBe("2026-12-21");
  expect(weekOf("2026-12-28")).toHaveLength(7);
  expect(weekOf("2026-12-28")[0]).toBe("2026-12-28");
});

test("restores a backup and keeps the newer error", () => {
  const data = { attempt: [attempt("i1")], error: [error("i1")] };
  const back = readBackup(toBackup(data, new Date()));
  expect(back).toEqual(data);
  expect(merge({ attempt: [], error: [] }, back)).toEqual(data);
  expect(merge(data, back)).toEqual({ attempt: [], error: [] });
  expect(merge({ ...data, error: [error("i1", { updatedAt: "2026-12-30T00:00:00.000Z" })] }, back).error).toEqual([]);
});

test("accepts an M0 backup and refuses other files", () => {
  const m0 = { id: "1", milestone: "m0", itemId: "m0-001", input: "a", createdAt: "2026-12-24T00:00:00.000Z" };
  expect(readBackup(JSON.stringify({ app: "ielts-trainer", version: 1, attempt: [m0] }))).toEqual({ attempt: [m0], error: [] });
  for (const bad of ["nope", "{}", '{"app":"ielts-trainer","version":9,"attempt":[]}', '{"app":"ielts-trainer","version":2,"attempt":[{}]}',
    JSON.stringify({ app: "ielts-trainer", version: 2, attempt: [], error: [{ ...error("a"), type: "constructor" }] })])
    expect(() => readBackup(bad)).toThrow();
});
