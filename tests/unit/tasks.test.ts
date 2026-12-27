import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { countWords, slips } from "../../src/checks";
import type { StoredRow } from "../../src/db";
import type { Episode } from "../../src/episode";
import { fluency } from "../../src/pauses";
import type { Attempt, ErrorRecord } from "../../src/session";
import { codeFor, didShare, finishedAt, halves, isRight, lockAfter, newPlayerId, nextPart, partnerRow, questionsOf, readCode, readingScore, rescued, stages, taskRows } from "../../src/tasks";

const episodes: Episode[] = JSON.parse(readFileSync("public/episodes.json", "utf8"));
const [ep] = episodes;
const heard = (at: string) => ep.items.map(i => ({ itemId: i.id, result: "correct", kind: "new", listenNo: 1, createdAt: at }) as Attempt);
const task = (skill: string, at: string) => ({ id: skill + at, milestone: "task", itemId: `${ep.id}-${skill}`, skill, input: "", createdAt: at }) as StoredRow;
const all = ["read", "speak", "write"];

test("every episode has complete material for the four skills", () => {
  episodes.forEach((e, n) => {
    expect([e.id, e.number]).toEqual([`ep${n + 1}`, n + 1]);
    expect(e.speak.points).toHaveLength(4);
    expect(countWords(e.speak.sample)).toBeGreaterThan(140);
    expect(countWords(e.write.sample)).toBeGreaterThanOrEqual(e.write.min);
    expect(slips(e.write.sample), e.id).toEqual([]);
  });
});

test("each set of three passages has the shape of a real reading test", () => {
  for (let n = 0; n + 3 <= episodes.length; n += 3) {
    const reads = episodes.slice(n, n + 3).map(e => e.read);
    const words = reads.reduce((sum, r) => sum + countWords(r.paragraphs.join(" ")), 0);
    expect(words).toBeGreaterThanOrEqual(2150);
    expect(words).toBeLessThanOrEqual(2750);
    expect(reads.map(r => questionsOf(r).length)).toEqual([13, 13, 14]);
    expect(reads.map(r => r.first)).toEqual([1, 14, 27]);
  }
});

test("every reading question can be answered from its passage", () => {
  for (const { id, read } of episodes) {
    const spots: [number, number][] = [];
    const text = read.paragraphs.join("\n");
    for (const g of read.groups) for (const q of g.questions) {
      const where = `${id}: ${q.text}`;
      const allowed = { pick: g.scale, choice: ["A", "B", "C", "D"], match: g.options?.map(o => o[0]), gap: undefined }[g.kind];
      if (allowed) expect(allowed, where).toContain(q.answer);
      if (g.kind === "choice") expect(q.options, where).toHaveLength(4);
      if (g.kind === "match") expect(g.questions.filter(x => x.answer === q.answer), where).toHaveLength(1);
      if (g.kind === "gap") {
        expect(q.text.split("___"), where).toHaveLength(2);
        expect(text.toLowerCase(), where).toMatch(new RegExp(`\\b${q.answer}\\b`));
      }
      expect(isRight(g, q, q.answer), where).toBe(true);
      expect(isRight(g, q, ""), where).toBe(false);
      expect(q.evidence === null, where).toBe(q.answer === "NOT GIVEN");
      if (!q.evidence) continue;
      expect(text.split(q.evidence), where).toHaveLength(2);
      spots.push([text.indexOf(q.evidence), text.indexOf(q.evidence) + q.evidence.length]);
    }
    spots.sort((a, b) => a[0] - b[0]);
    spots.slice(1).forEach(([from], n) => expect(from, `${id}: overlapping evidence`).toBeGreaterThanOrEqual(spots[n][1]));
    for (const g of read.groups) if (g.kind === "pick") expect(new Set(g.questions.map(q => q.answer))).toEqual(new Set(g.scale));
  }
});

test("a reading gap wants one word, spelt right", () => {
  const g = episodes[0].read.groups[1], nails = g.questions[2];
  expect(["nails", " Nails ", "NAILS"].every(x => isRight(g, nails, x))).toBe(true);
  expect(["nail", "nailes", "the nails", "stairs"].some(x => isRight(g, nails, x))).toBe(false);
});

test("an episode is finished when all four parts are, at the time of the last one", () => {
  const rows = [task("read", "2026-12-26T01:00:00Z"), task("speak", "2026-12-27T01:00:00Z")];
  expect(stages(ep, heard("2026-12-25T01:00:00Z").slice(1), taskRows(rows)).listen).toBeNull();
  expect(finishedAt(ep, heard("2026-12-25T01:00:00Z"), taskRows(rows))).toBeNull();
  rows.push(task("write", "2026-12-28T01:00:00Z"), task("write", "2026-12-30T01:00:00Z"));
  expect(finishedAt(ep, heard("2026-12-25T01:00:00Z"), taskRows(rows))).toBe("2026-12-28T01:00:00Z");
});

test("the plan is one part at a time, and a passage takes two", () => {
  const next = (...skills: string[]) => nextPart(ep, heard("2026-12-25T01:00:00Z"), taskRows(skills.map(s => task(s, "2026-12-26T01:00:00Z"))));
  expect(nextPart(ep, [], [])).toBe("listen");
  expect([next(), next("read-1"), next("read-1", "read-2"), next("read"), next("read", "speak"), next(...all)])
    .toEqual(["read-1", "read-2", "speak", "speak", "write", null]);
  for (const e of episodes) expect(halves(e.read).flat()).toEqual(e.read.groups);
  // 20:00 UTC is already the next day in Taipei
  const rows = taskRows([task("read-1", "2026-12-25T20:00:00Z")]);
  expect(didShare([ep], [], rows, "2026-12-26")).toBe(true);
  expect(didShare([ep], [], rows, "2026-12-25")).toBe(false);
  expect(didShare([ep], heard("2026-12-25T01:00:00Z"), [], "2026-12-25")).toBe(true);
  expect(didShare([ep], heard("2026-12-25T01:00:00Z").slice(1), [], "2026-12-25")).toBe(false);
});

test("a passage score comes from the latest full run or its two halves", () => {
  const row = (skill: string, at: string, correct: number, total: number) => ({ ...task(skill, at), correct, total }) as StoredRow;
  const score = (...rows: StoredRow[]) => readingScore(ep, taskRows(rows));
  expect(score(row("read", "1", 5, 5))).toBeNull(); // the old short text
  expect(score(row("read-1", "1", 6, 7))).toBeNull();
  const both = [row("read-1", "2", 6, 7), row("read-2", "3", 4, 6)];
  expect(score(...both)).toEqual({ correct: 10, total: 13 });
  expect(score(...both, row("read", "1", 13, 13))).toEqual({ correct: 10, total: 13 });
  expect(score(...both, row("read", "4", 13, 13))).toEqual({ correct: 13, total: 13 });
});

test("the next episode opens with a partner's code, or by itself after two days", () => {
  const attempts = heard("2026-12-25T01:00:00Z"), rows = all.map(s => task(s, "2026-12-25T02:00:00Z"));
  expect(lockAfter(undefined, [], [], "2026-12-25")).toEqual({ open: true });
  expect(lockAfter(ep, attempts, rows.slice(1), "2026-12-30")).toEqual({ open: false, opens: null });
  expect(lockAfter(ep, attempts, rows, "2026-12-26")).toEqual({ open: false, opens: "2026-12-27" });
  expect(lockAfter(ep, attempts, rows, "2026-12-27")).toEqual({ open: true });
  expect(lockAfter(ep, attempts, [...rows, partnerRow(1, "K7MP")], "2026-12-25")).toEqual({ open: true });
  expect(lockAfter(ep, attempts, [...rows, partnerRow(2, "K7MP")], "2026-12-25").open, "partner is ahead").toBe(true);
  expect(lockAfter({ ...ep, number: 2 }, attempts, [...rows, partnerRow(1, "K7MP")], "2026-12-25").open, "partner is behind").toBe(false);
  expect(lockAfter(ep, attempts, [partnerRow(1, "K7MP")], "2026-12-25").open).toBe(false);
});

test("a code is found inside a chat message", () => {
  const id = newPlayerId();
  expect(readCode(`做完了！\n${codeFor(12, id)}\nhttps://example.com/`)).toEqual({ episode: 12, player: id });
  expect(readCode("qh1-k7mp")).toEqual({ episode: 1, player: "K7MP" });
  for (const bad of ["", "hello", "QH-K7MP", "QH1-K7M", "QH1-K7MPX"]) expect(readCode(bad), bad).toBeNull();
});

test("a word counts as rescued only while its latest review was right", () => {
  const e = (id: string, passed: string[], updatedAt: string) => ({ id, passed, updatedAt }) as ErrorRecord;
  expect(rescued([e("a", ["dictation"], "1"), e("b", [], "2"), e("c", ["dictation"], "3")]).map(x => x.id)).toEqual(["c", "a"]);
});

test("pauses are measured from the sound", () => {
  const rate = 8000, noise = () => (Math.random() - 0.5) * 0.004;
  const clip = (parts: [number, boolean][]) => Float32Array.from(parts.flatMap(([s, on]) =>
    Array.from({ length: s * rate }, (_, i) => noise() + (on ? Math.sin(i * 0.2) * 0.2 : 0))));
  expect(fluency(clip([[1, false], [4, true], [2, false], [3, true], [0.5, false], [2, true], [2, false]]), rate))
    .toEqual({ talkSeconds: 12, pauses: 1, longest: 2 });
  expect(fluency(clip([[5, true]]), rate)).toEqual({ talkSeconds: 5, pauses: 0, longest: 0 });
  expect(fluency(clip([[5, false]]), rate)).toEqual({ talkSeconds: 0, pauses: 0, longest: 0 });
  expect(fluency(new Float32Array(0), rate)).toEqual({ talkSeconds: 0, pauses: 0, longest: 0 });
});

test("writing slips are found, and correct writing is left alone", () => {
  const fixes = (text: string) => slips(text).map(s => s.found);
  expect(fixes("In my opinion i think it is good.")).toEqual(["i"]);
  expect(fixes("This is the the point.")).toEqual(["the the"]);
  expect(fixes("It is good. but I left.")).toEqual([". but"]);
  expect(fixes("First,I left. It is a apple , too.")).toEqual(["First,I", "apple ,", "a apple"]);
  expect(fixes("I don't need many informations.")).toEqual(["don't", "informations"]);
  expect(fixes(`${"word ".repeat(36)}end.`.replace("word", "Word"))).toContain("Word word word word word ...");
  expect(fixes("I had had a useful, one-hour talk at a university in the U.S. Dr. Smith's advice was that that rule, e.g. rule 3.5, is a one-off. Is it? Yes!")).toEqual([]);
  expect(countWords("It's a well-known fact: 3 dogs.")).toBe(6);
});
