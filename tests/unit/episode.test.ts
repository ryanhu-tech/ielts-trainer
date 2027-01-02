import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { type Episode, progress } from "../../src/episode";
import { grade } from "../../src/grade";
import { type Attempt, planToday } from "../../src/session";

const episodes: Episode[] = JSON.parse(readFileSync("public/episodes.json", "utf8"));
const single = JSON.parse(readFileSync("public/items.json", "utf8"));
const answered = (itemId: string, result: string) =>
  ({ itemId, result, kind: "new", listenNo: 1, createdAt: "2026-12-24T01:00:00Z" }) as Attempt;

test("each story question has one gap, and its answer is marked once in the dialogue", () => {
  for (const ep of episodes) for (const item of ep.items) {
    expect(item.prompt.split("____"), item.id).toHaveLength(2);
    const marked = item.lines.flatMap(l => [...l.text.matchAll(/\{(.+?)\}/g)].map(m => m[1]));
    expect(marked, item.id).toHaveLength(1);
    expect(grade(marked[0], item), item.id).toBe("correct");
    for (const wrong of item.distractors ?? []) expect(grade(wrong, item), wrong).toBe("distractor");
    for (const wrong of item.confusables) expect(grade(wrong, item), wrong).toBe("confusable");
    for (const l of item.lines) expect(ep.cast.map(c => c.id)).toContain(l.who);
  }
});

test("line times run forward through the full clip", () => {
  for (const ep of episodes) {
    const times = ep.items.flatMap(i => i.lines).flatMap(l => [l.start, l.end]);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  }
});

test("the daily list never asks story questions, and an episode resumes where it stopped", () => {
  const [ep] = episodes, items = [...ep.items, ...single];
  expect(planToday(items, [], [], "2026-12-24").unseen).toHaveLength(single.length);
  const done = [answered(ep.items[0].id, "correct"), answered(ep.items[1].id, "spelling")];
  const { left, correct } = progress(ep, done);
  expect(left.map(q => q.item.id)).toEqual(ep.items.slice(2).map(i => i.id));
  expect(correct).toBe(1);
});
