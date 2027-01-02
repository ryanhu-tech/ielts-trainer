import type { Result } from "./grade";

export type Form = "dictation" | "spot" | "speak" | "write";
export type ErrorType = "spelling" | "inflection" | "misheard" | "vocab" | "grammar" | "distractor";
export type Outcome = "solid" | "shaky" | "wrong";
export type Confidence = 1 | 2 | 3; // 1 guess, 2 unsure, 3 certain

export interface Review {
  type: ErrorType;
  passed: Form[];
  step: number;
  due: string;
  nextForm: Form | null;
  repaired: boolean;
}

export const LADDER = [1, 3, 7, 14, 30, 60]; // days
export const REPAIR_STEP = 3;                // the 14-day review must itself be passed
export const SLOW_FIRST_KEY_MS = 3500;
export const HESITANT_BACKSPACES = 2;

export const REQUIRED: Record<ErrorType, Form[]> = {
  spelling:   ["dictation", "write"],
  inflection: ["dictation", "spot", "write"],
  misheard:   ["dictation"],
  vocab:      ["dictation", "spot"],
  grammar:    ["dictation", "spot", "speak", "write"],
  distractor: ["dictation"],
};

// grade() result -> error type; null means "log the attempt, create no error"
export function errorType(result: Result, knewWord: boolean | null): ErrorType | null {
  if (result === "correct" || result === "over_limit") return null;
  if (result === "spelling" || result === "inflection" || result === "distractor") return result;
  return knewWord === false ? "vocab" : "misheard";
}

export function outcome(
  correct: boolean,
  confidence: Confidence,
  metrics?: { firstKeyMs: number | null; backspaces: number },
): Outcome {
  if (!correct) return "wrong";
  // Correct but slow to start or heavily edited means retrieval is not yet automatic
  const hesitant = (metrics?.firstKeyMs ?? 0) > SLOW_FIRST_KEY_MS || (metrics?.backspaces ?? 0) >= HESITANT_BACKSPACES;
  return confidence === 1 || hesitant ? "shaky" : "solid";
}

export function addDays(day: string, n: number): string {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// enabled: forms this milestone supports (M1: ["dictation"])
// ready:   enabled forms that already have content for this error (audio may lag)
export function nextError<T extends Review>(
  err: T, form: Form, result: Outcome, today: string, enabled: Form[], ready: Form[] = enabled,
): T {
  const required = REQUIRED[err.type].filter(f => enabled.includes(f));
  const passed = result === "solid" ? [...new Set([...err.passed, form])]
    : result === "wrong" ? err.passed.filter(f => f !== form) : err.passed;
  const step = result === "solid" ? Math.min(err.step + 1, LADDER.length - 1)
    : result === "wrong" ? 0 : Math.max(err.step - 1, 0);
  const left = required.filter(f => !passed.includes(f));
  // Unpassed forms first; once all are passed, rotate so none is tested only once
  const usable = required.filter(f => ready.includes(f));
  const i = usable.indexOf(form);
  const nextForm = usable.find(f => left.includes(f)) ?? usable[(i + 1) % usable.length] ?? null;
  return { ...err, passed, step, due: addDays(today, LADDER[step]), nextForm,
           repaired: result === "solid" && left.length === 0 && err.step >= REPAIR_STEP };
}
