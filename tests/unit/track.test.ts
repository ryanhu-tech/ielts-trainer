import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { grade } from "../../src/grade";
import { type Attempt, planToday } from "../../src/session";
import { lostAt, type Track, trackScore } from "../../src/track";

const tracks: Track[] = JSON.parse(readFileSync("public/tracks.json", "utf8"));
const single = JSON.parse(readFileSync("public/items.json", "utf8"));
const row = (itemId: string, result: string, kind = "new") => ({ itemId, result, kind, listenNo: 1, createdAt: "2026-12-26T01:00:00Z" }) as Attempt;

test("every gap has one answer, said once in its part of the recording", () => {
  tracks.forEach((t, n) => {
    expect([t.id, t.number, t.items.length]).toEqual([`t${n + 1}`, n + 1, 6]);
    for (const item of t.items) {
      expect(item.prompt.split("____"), item.id).toHaveLength(2);
      const marked = item.lines.flatMap(l => [...l.text.matchAll(/\{(.+?)\}/g)].map(m => m[1]));
      expect(marked, item.id).toHaveLength(1);
      expect(grade(marked[0], item), item.id).toBe("correct");
      for (const wrong of item.forms) expect(grade(wrong, item), wrong).toBe("inflection");
      for (const wrong of item.distractors ?? []) expect(grade(wrong, item), wrong).toBe("distractor");
      for (const wrong of item.confusables) expect(grade(wrong, item), wrong).toBe("confusable");
      for (const l of item.lines) expect(t.cast.map(c => c.id)).toContain(l.who);
    }
    const times = t.items.flatMap(i => i.lines).flatMap(l => [l.start, l.end]);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });
});

test("each recording is spoken faster than the one before", () => {
  const pace = tracks.map(t => {
    const lines = t.items.flatMap(i => i.lines);
    return lines.reduce((n, l) => n + l.text.split(" ").length, 0) / lines.at(-1)!.end;
  });
  expect(pace).toEqual([...pace].sort((a, b) => a - b));
});

test("the place where the listener fell behind is the longest run of missed gaps", () => {
  expect(lostAt(["correct", "blank", "misheard", "correct", "blank", "correct"])).toEqual([1, 2]);
  expect(lostAt(["blank", "blank", "correct", "blank", "blank", "blank"])).toEqual([3, 5]);
  expect(lostAt(["correct", "blank", "spelling", "blank", "correct", "correct"])).toBeNull();
  expect(lostAt(["correct", "blank", "distractor", "blank", "correct", "correct"])).toBeNull();
});

test("a recording is scored once finished, and leaves the daily questions alone", () => {
  const [t] = tracks, rows = t.items.map((i, n) => row(i.id, n < 2 ? "correct" : "spelling"));
  expect(trackScore(t, rows.slice(1))).toBeNull();
  expect(trackScore(t, [...rows, ...t.items.map(i => row(i.id, "correct", "extra"))])?.correct).toBe(2);
  const plan = planToday([...single, ...t.items], rows, [], "2026-12-26");
  expect(plan.fresh).toHaveLength(5);
  expect(plan.unseen).toHaveLength(single.length);
});
