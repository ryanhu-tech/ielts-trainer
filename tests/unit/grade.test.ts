import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { closest, compareLetters, grade, type Key } from "../../src/grade";
import { wordsToDigits } from "../../src/numbers";

const key = (accepted: string | string[], more: Partial<Key> = {}): Key =>
  ({ accepted: [accepted].flat(), forms: [], confusables: [], maxWords: 3, ...more });

test.each([
  ["35", "3.5", "misheard"], ["1030", "10.30", "misheard"], ["14", "1/4", "misheard"], ["10:30", "10.30", "misheard"],
  [".5", "5", "misheard"], [".5", "0.5", "correct"], ["½", "12", "misheard"], ["½", "1/2", "correct"],
  ["10–15", "1015", "misheard"], ["10–15", "10-15", "correct"],
  ["1,200", "1200", "correct"], ["$1,200", "$1200", "correct"], ["£20", "$20", "misheard"], ["£ 20", "£20", "correct"],
  ["35 %", "35%", "correct"], ["35", "35%", "misheard"], ["Library.", "library", "correct"], ["", "x", "blank"],
  ["  ", "x", "blank"], ["recieve", "receive", "spelling"], ["banana", "library", "misheard"], ["don’t", "don't", "correct"],
  ["center", "centre", "correct"], ["centers", "centres", "correct"], ["organized", "organised", "correct"],
  ["traveling", "travelling", "correct"], ["check", "cheque", "correct"], ["cheque", "check", "misheard"],
])("%s for %s is %s", (input, answer, result) => {
  expect(grade(input, key(answer))).toBe(result);
});

test("uses word forms, distractors, confusable words and the word limit", () => {
  expect(grade("books", key("book", { forms: ["books"] }))).toBe("inflection");
  expect(grade("improvers", key("beginners", { distractors: ["improvers"] }))).toBe("distractor");
  expect(grade("150", key(["85", "£85"], { distractors: ["150", "£150"] }))).toBe("distractor");
  expect(grade("£150", key(["85", "£85"], { distractors: ["150", "£150"] }))).toBe("distractor");
  expect(grade("farm", key("form", { confusables: ["farm"] }))).toBe("confusable");
  expect(grade("the big bus", key("bus", { maxWords: 2 }))).toBe("over_limit");
});

test("accepts a number however it is written", () => {
  const fee = key(["315", "£315"], { maxWords: 1, confusables: ["350"] });
  for (const a of ["315", "£315", "three hundred and fifteen", "Three hundred fifteen", "three-hundred and fifteen"]) expect(grade(a, fee), a).toBe("correct");
  for (const a of ["three hundred", "three hundred and fifty one", "3 15", "three fifteen"]) expect(grade(a, fee), a).toBe("misheard");
  expect(grade("three hundred and fifty", fee)).toBe("confusable");
  const date = key(["March 23rd", "23 March"], { maxWords: 2 });
  for (const a of ["23rd of March", "the twenty-third of March", "March twenty third", "23 march"]) expect(grade(a, date), a).toBe("correct");
  for (const a of ["March 22nd", "twenty-second of March", "March", "23 May"]) expect(grade(a, date), a).toBe("misheard");
});

test.each([["two thousand and five", "2005"], ["one thousand two hundred", "1200"], ["twenty one", "21"], ["thirty", "30"],
  ["fourteen", "14"], ["nine thirty", "9 30"], ["the thirtieth", "the 30"], ["salt and pepper", "salt and pepper"], ["hundred", "hundred"],
])("reads %s as %s", (text, digits) => expect(wordsToDigits(text)).toBe(digits));

test("compares letters", () => {
  const show = (row: { ch: string; ok: boolean }[]) => row.map(l => l.ok ? l.ch : `[${l.ch}]`).join("");
  const diff = compareLetters("acomodation", "accommodation");
  expect(show(diff.typed)).toBe("acomodation");
  expect(show(diff.right).replace(/[[\]]/g, "")).toBe("accommodation");
  expect(diff.right.filter(l => !l.ok).map(l => l.ch)).toEqual(["c", "m"]);
  expect(show(compareLetters("questionaire", "questionnaire").typed)).toBe("questionaire");
  expect(show(compareLetters("receipts", "receipt").typed)).toBe("receipt[s]");
});

test("shows the accepted answer the learner was aiming at", () => {
  expect(closest("23 march", ["March 23rd", "23 March"])).toBe("23 March");
  expect(closest("", ["March 23rd", "23/3"])).toBe("March 23rd");
});

test("every item grades its own answers correctly and fits its sentence", () => {
  const items = JSON.parse(readFileSync("public/items.json", "utf8"));
  expect(new Set(items.map((i: { id: string }) => i.id)).size).toBe(items.length);
  for (const item of items) {
    for (const a of item.accepted) expect(grade(a, item), `${item.id} ${a}`).toBe("correct");
    for (const f of item.forms) expect(grade(f, item), `${item.id} ${f}`).toBe("inflection");
    for (const c of item.confusables) expect(grade(c, item), `${item.id} ${c}`).toBe("confusable");
    const [before, after] = item.prompt.split("____");
    expect(item.transcript.startsWith(before) && item.transcript.endsWith(after), item.id).toBe(true);
    expect(grade(item.transcript.slice(before.length, item.transcript.length - after.length), item)).toBe("correct");
  }
});

test("a long number may be broken up anywhere, but its digits must match", () => {
  const phone = key("07700 900418");
  for (const x of ["07700900418", "0770 090 0418", "077 009 004 18"]) expect(grade(x, phone), x).toBe("correct");
  for (const x of ["07700 900481", "7700 900418", "07700 90041"]) expect(grade(x, phone), x).toBe("misheard");
  expect(grade("1 4", key("14"))).toBe("misheard");
});
