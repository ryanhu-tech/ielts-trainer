import { expect, test } from "vitest";
import { errorType, type ErrorType, type Form, nextError, outcome, REQUIRED, type Review } from "../../src/schedule";

const ALL: Form[] = ["dictation", "spot", "speak", "write"];
const fresh = (type: ErrorType): Review => ({ type, passed: [], step: -1, due: "", nextForm: "dictation", repaired: false });
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

function repairedOn(type: ErrorType, enabled: Form[]): number {
  const start = "2026-12-28";
  let day = start, e = fresh(type);
  for (let i = 0; i < 12; i++) {
    e = nextError(e, e.nextForm!, "solid", day, enabled);
    if (e.repaired) return days(start, day);
    day = e.due;
  }
  return -1;
}

test.each(Object.keys(REQUIRED) as ErrorType[])("%s can be repaired, 25 days at the earliest", type => {
  expect(repairedOn(type, ["dictation"])).toBe(25);
  expect(repairedOn(type, ALL)).toBe(25);
});

test("a guess goes back one step and a miss starts over", () => {
  const e: Review = { ...fresh("misheard"), step: 4, passed: ["dictation"], repaired: true };
  expect(nextError(e, "dictation", "shaky", "2027-01-01", ["dictation"])).toMatchObject({ step: 3, due: "2027-01-15", repaired: false });
  expect(nextError(e, "dictation", "wrong", "2027-01-01", ["dictation"])).toMatchObject({ step: 0, due: "2027-01-02", passed: [], repaired: false });
});

test("an error without content yet has no next form", () => {
  expect(nextError(fresh("misheard"), "dictation", "solid", "2027-01-01", ["dictation"], []).nextForm).toBeNull();
});

test("maps results to error types", () => {
  expect(errorType("correct", null)).toBeNull();
  expect(errorType("over_limit", null)).toBeNull();
  expect(errorType("spelling", false)).toBe("spelling");
  expect(errorType("distractor", true)).toBe("distractor");
  for (const r of ["misheard", "confusable", "blank"] as const) {
    expect(errorType(r, false)).toBe("vocab");
    expect(errorType(r, true)).toBe("misheard");
  }
  expect([outcome(true, 1), outcome(true, 2), outcome(false, 3)]).toEqual(["shaky", "solid", "wrong"]);
  expect(outcome(true, 3, { firstKeyMs: 4200, backspaces: 0 })).toBe("shaky");
  expect(outcome(true, 3, { firstKeyMs: 900, backspaces: 2 })).toBe("shaky");
  expect(outcome(true, 3, { firstKeyMs: 900, backspaces: 1 })).toBe("solid");
});
