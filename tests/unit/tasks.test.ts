import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { countWords, slips } from "../../src/checks";
import type { StoredRow } from "../../src/db";
import type { Episode } from "../../src/episode";
import { fluency } from "../../src/pauses";
import type { Attempt, ErrorRecord } from "../../src/session";
import { codeFor, finishedAt, lockAfter, newPlayerId, partnerRow, readCode, rescued, stages, taskRows } from "../../src/tasks";

const episodes: Episode[] = JSON.parse(readFileSync("public/episodes.json", "utf8"));
const [ep] = episodes;
const heard = (at: string) => ep.items.map(i => ({ itemId: i.id, result: "correct", kind: "new", listenNo: 1, createdAt: at }) as Attempt);
const task = (skill: string, at: string) => ({ id: skill + at, milestone: "task", itemId: `${ep.id}-${skill}`, skill, input: "", createdAt: at }) as StoredRow;
const all = ["read", "speak", "write"];

test("every episode has complete material for the four skills", () => {
  episodes.forEach((e, n) => {
    expect([e.id, e.number]).toEqual([`ep${n + 1}`, n + 1]);
    const text = e.read.paragraphs.join("\n");
    expect(new Set(e.read.questions.map(q => q.answer)), e.id).toEqual(new Set(["T", "F", "NG"]));
    for (const q of e.read.questions) {
      expect(q.evidence === null, q.statement).toBe(q.answer === "NG");
      if (q.evidence) expect(text.split(q.evidence), q.statement).toHaveLength(2);
    }
    expect(e.speak.points).toHaveLength(4);
    expect(countWords(e.speak.sample)).toBeGreaterThan(140);
    expect(countWords(e.write.sample)).toBeGreaterThanOrEqual(e.write.min);
    expect(slips(e.write.sample), e.id).toEqual([]);
  });
});

test("an episode is finished when all four parts are, at the time of the last one", () => {
  const rows = [task("read", "2026-12-26T01:00:00Z"), task("speak", "2026-12-27T01:00:00Z")];
  expect(stages(ep, heard("2026-12-25T01:00:00Z").slice(1), taskRows(rows)).listen).toBeNull();
  expect(finishedAt(ep, heard("2026-12-25T01:00:00Z"), taskRows(rows))).toBeNull();
  rows.push(task("write", "2026-12-28T01:00:00Z"), task("write", "2026-12-30T01:00:00Z"));
  expect(finishedAt(ep, heard("2026-12-25T01:00:00Z"), taskRows(rows))).toBe("2026-12-28T01:00:00Z");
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
