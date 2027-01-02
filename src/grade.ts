import { wordsToDigits } from "./numbers";
import { american } from "./spelling";

export type Result = "correct" | "spelling" | "inflection" | "misheard" | "confusable" | "distractor" | "blank" | "over_limit";

export interface Key { accepted: string[]; forms: string[]; confusables: string[]; distractors?: string[]; maxWords: number }

// Keep . , : / between digits, and keep currency and percent signs
export const norm = (s: string): string => s.normalize("NFKC").toLowerCase()
  .replace(/[’‘]/g, "'").replace(/[‐‑‒–—−]/g, "-").replace(/⁄/g, "/")
  .replace(/(?<=\d),(?=\d{3}(?!\d))/g, "").replace(/(?<![\p{L}\d.])\.(?=\d)/gu, "0.")
  .replace(/(?<!\d)[.,:\/]|[.,:\/](?!\d)/g, "")
  .replace(/[^\p{L}\p{N}'\-\s.,:\/£$€¥%]/gu, "")
  .replace(/([£$€¥])\s+(?=\d)/g, "$1").replace(/(?<=\d)\s+%/g, "%")
  .replace(/\s+/g, " ").trim();

const matrix = (a: string, b: string): number[][] => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  return d;
};

// Swapping two neighbouring letters (ie/ei) counts as one edit
export function editDistance(a: string, b: string): number {
  const d = matrix(a, b);
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
      d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

const both = (list: string[]) => list.map(norm).flatMap(w => [...new Set([w, american(w)])]);

export const isNumber = (key: Pick<Key, "accepted">) => /\d/.test(key.accepted[0]);

// "the twenty-third of March" and "23rd March" both become "23 march"
const plainNumber = (x: string) =>
  wordsToDigits(x).replace(/\b(?:the|of)\b/g, " ").replace(/(\d)(?:st|nd|rd|th)\b/g, "$1").replace(/\s+/g, " ").trim();

// Where a long number is broken up does not matter: "0770 090 0418" is "07700 900418"
const sameNumber = (x: string) => {
  const plain = plainNumber(x);
  return /^(?:\d ?){6,}$/.test(plain) ? plain.replace(/ /g, "") : plain;
};

export function grade(input: string, key: Key): Result {
  const x = norm(input), gold = both(key.accepted);
  if (!x) return "blank";
  if (isNumber(key)) {
    // A number is one answer however many words it takes to write out
    if (gold.map(sameNumber).includes(sameNumber(x))) return "correct";
    if (both(key.distractors ?? []).map(sameNumber).includes(sameNumber(x))) return "distractor";
    return both(key.confusables).map(sameNumber).includes(sameNumber(x)) ? "confusable" : "misheard";
  }
  if (x.split(" ").length > key.maxWords) return "over_limit";
  if (gold.includes(x)) return "correct";
  if (both(key.forms).includes(x)) return "inflection";
  if (both(key.distractors ?? []).includes(x)) return "distractor";
  if (both(key.confusables).includes(x)) return "confusable";
  if (/\d/.test(x)) return "misheard";
  const r = Math.min(...gold.map(g => editDistance(x, g) / g.length));
  return r <= 0.34 ? "spelling" : "misheard";
}

// The accepted answer the learner was aiming at, or the standard one if unclear
export function closest(input: string, accepted: string[]): string {
  const x = norm(input), gap = (a: string) => editDistance(x, norm(a)) / norm(a).length;
  const best = accepted.reduce((b, a) => gap(a) < gap(b) ? a : b);
  return gap(best) <= 0.34 ? best : accepted[0];
}

export interface Letter { ch: string; ok: boolean }

// Line up two words letter by letter; ok is false where they differ
export function compareLetters(typed: string, right: string): { typed: Letter[]; right: Letter[] } {
  const a = typed.toLowerCase(), b = right.toLowerCase();
  const d = matrix(a, b);
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = a[i - 1] === b[j - 1] ? d[i - 1][j - 1] : 1 + Math.min(d[i - 1][j], d[i][j - 1], d[i - 1][j - 1]);
  const left: Letter[] = [], out: Letter[] = [];
  let i = a.length, j = b.length;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      left.unshift({ ch: typed[--i], ok: true });
      out.unshift({ ch: right[--j], ok: true });
    } else if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + 1) {
      left.unshift({ ch: typed[--i], ok: false });
      out.unshift({ ch: right[--j], ok: false });
    } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) {
      left.unshift({ ch: typed[--i], ok: false });
    } else {
      out.unshift({ ch: right[--j], ok: false });
    }
  }
  return { typed: left, right: out };
}
