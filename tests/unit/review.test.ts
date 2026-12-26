import { describe, expect, it } from "vitest";
import { band, readReview } from "../../src/gemini";

const reply = (value: unknown) => ({ candidates: [{ content: { parts: [{ text: "hm", thought: true }, { text: JSON.stringify(value) }] } }] });
const essay = "In my opinion, cheap housing is better.\nStudents doesn’t have much money. He go by bus.";
const scores = { answer: 5.5, order: 6, words: 5, grammar: 4.5 };
const fix = { said: "Students doesn't have much money.", better: "Students do not have much money.", why: "主詞是很多人，用 do。" };
const good = { scores, good: "立場清楚。", idea: "例子可以更具體。", fixes: [fix], small: [{ said: "He go", better: "He goes" }] };

describe("writing review", () => {
  it("averages the four parts and rounds a quarter up", () => {
    expect(band(scores)).toBe(5.5);
    expect(band({ answer: 6, order: 6, words: 6, grammar: 5 })).toBe(6);
    expect(band({ answer: 6, order: 5.5, words: 5.5, grammar: 5.5 })).toBe(5.5);
  });
  it("reads a review, whatever the quotes and line breaks look like", () => {
    expect(readReview(reply(good), essay)).toEqual(good);
  });
  it("drops quotations that are not in the text, repeats and changes that change nothing", () => {
    const got = readReview(reply({ ...good,
      fixes: [{ ...fix, said: "I never wrote this." }, fix],
      small: [{ said: fix.said, better: "x" }, { said: "He go", better: "He go" }, { said: "She go", better: "She goes" }, null, { said: "by bus", better: "by coach" }],
    }), essay);
    expect(got.fixes).toEqual([fix]);
    expect(got.small).toEqual([{ said: "by bus", better: "by coach" }]);
  });
  it("accepts a text with nothing to fix", () => {
    expect(readReview(reply({ ...good, fixes: [], small: undefined }), essay)).toMatchObject({ fixes: [], small: [] });
  });
  it("brings scores to the nearest half", () => {
    expect(readReview(reply({ ...good, scores: { ...scores, words: 5.3 } }), essay).scores.words).toBe(5.5);
  });
  it.each([null, {}, reply({}), reply({ ...good, idea: "" }), reply({ ...good, scores: { ...scores, grammar: 55 } }), reply({ ...good, scores: { answer: 5 } })])("refuses a broken reply", bad => {
    expect(() => readReview(bad, essay)).toThrow("看不懂");
  });
});
