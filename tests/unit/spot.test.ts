import { expect, test } from "vitest";
import { countWords, slips } from "../../src/checks";
import { extractSpotItems } from "../../src/spot";
import { TASK1 } from "../../src/task1";
import type { TaskRow } from "../../src/tasks";

test("extracts gap and pick spot drills from speaking and writing fixes with dedup", () => {
  const tasks: TaskRow[] = [
    {
      id: "s1", milestone: "task", itemId: "talk-home", skill: "speak", input: "", seconds: 30, createdAt: "2027-01-02T02:00:00Z",
      fixes: [
        { said: "I very like my city.", better: "I really like my city.", why: "very 不能修飾動詞" },
        { said: "Because is cheap.", better: "That is because it is cheap.", why: "缺少主詞" },
      ],
    },
    {
      id: "w1", milestone: "task", itemId: "ep1-write", skill: "write", input: "", seconds: 60, createdAt: "2027-01-02T01:00:00Z",
      review: {
        scores: { answer: 5, order: 5, words: 5, grammar: 5 }, good: "ok", idea: "add detail", small: [],
        fixes: [{ said: "I very like my city.", better: "I really like my city.", why: "dup" }],
      },
    },
  ];
  const got = extractSpotItems(tasks);
  expect(got).toHaveLength(2);
  expect(got[0]).toMatchObject({ kind: "gap", prompt: "I ____ like my city.", answer: "really" });
  expect(got[1].kind).toBe("pick");
});

test("all six Academic Task 1 prompts have clean visuals and slip-free samples", () => {
  expect(TASK1).toHaveLength(6);
  for (const t of TASK1) {
    expect(t.min, t.id).toBeGreaterThanOrEqual(80);
    expect(t.visual.includes("<svg") || t.visual.includes("<table"), t.id).toBe(true);
    expect(countWords(t.sample), t.id).toBeGreaterThanOrEqual(t.min);
    expect(slips(t.sample), t.id).toEqual([]);
  }
});
