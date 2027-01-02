import type { Line } from "./episode";
import type { Key, Result } from "./grade";
import type { Confidence, ErrorType, Form, Review } from "./schedule";
import { errorType } from "./schedule";

export interface Item extends Key { id: string; part: number; audio: string; prompt: string; transcript: string; accent?: string; focus?: [number, number]; zh?: string; wordZh?: string; lines?: Line[] }

// new and review count towards the score; retry and extra are practice only
export type Kind = "new" | "review" | "retry" | "extra";
export type KeyboardMode = "system" | "builtin";

export interface Attempt {
  id: string;
  milestone: "m1";
  kind: Kind;
  itemId: string;
  errorId: string | null;
  form: Form;
  listenNo: 1 | 2;
  input: string;
  result: Result;
  confidence: Confidence | null;
  knewWord: boolean | null;
  firstKeyMs: number | null;
  typingMs: number | null;
  backspaces: number;
  maxInsert: number;
  keyboard: KeyboardMode;
  createdAt: string;
}

export interface ErrorRecord extends Review {
  id: string;
  itemId: string;
  wrong: string;
  right: string;
  highConfidence: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Question { item: Item; kind: Kind; retries: number }

export const NEW_PER_DAY = 5;
export const REVIEWS_PER_DAY = 20;
export const RETRY_GAP = 3;
export const MAX_RETRIES = 2;
const SECONDS_PER_QUESTION = 45; // rough guess until real timings exist

export const taipeiDay = (at: Date | string = new Date()): string =>
  new Date(at).toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });

export const scored = (a: Attempt) => a.listenNo === 1 && (a.kind === "new" || a.kind === "review");

export interface Plan { due: Question[]; fresh: Question[]; unseen: Question[]; seen: Question[]; minutes: number }

export function planToday(items: Item[], attempts: Attempt[], errors: ErrorRecord[], today: string): Plan {
  const byId = new Map(items.map(i => [i.id, i]));
  const ask = (item: Item, kind: Kind): Question => ({ item, kind, retries: 0 });
  const due = errors
    .filter(e => !e.repaired && e.due <= today && e.nextForm !== null && byId.has(e.itemId))
    // Certain but wrong comes first: the learner cannot notice those alone
    .sort((a, b) => Number(b.highConfidence) - Number(a.highConfidence) || a.due.localeCompare(b.due))
    .slice(0, REVIEWS_PER_DAY)
    .map(e => ask(byId.get(e.itemId)!, "review"));
  const firsts = attempts.filter(a => a.kind === "new" && a.listenNo === 1);
  const done = new Set(firsts.map(a => a.itemId));
  // Questions of a story or a longer recording are only asked there, or as a review
  const single = items.filter(i => !i.lines), daily = new Set(single.map(i => i.id));
  const doneToday = firsts.filter(a => daily.has(a.itemId) && taipeiDay(a.createdAt) === today).length;
  const unseen = single.filter(i => !done.has(i.id)).map(i => ask(i, "new"));
  const seen = single.filter(i => done.has(i.id)).map(i => ask(i, "extra"));
  const fresh = unseen.slice(0, Math.max(0, NEW_PER_DAY - doneToday));
  return { due, fresh, unseen, seen, minutes: estimate(due.length + fresh.length) };
}

export const estimate = (questions: number) => Math.max(1, Math.round(questions * SECONDS_PER_QUESTION / 60));

// Ask a missed item again a few questions later, at most MAX_RETRIES times
export function withRetry(queue: Question[], index: number): Question[] {
  const q = queue[index];
  if (q.retries >= MAX_RETRIES) return queue;
  const at = Math.min(queue.length, index + 1 + RETRY_GAP);
  return [...queue.slice(0, at), { item: q.item, kind: "retry", retries: q.retries + 1 }, ...queue.slice(at)];
}

export type Cause = ErrorType | "over_limit";

export function causeOf(a: Pick<Attempt, "result" | "knewWord">): Cause | null {
  return a.result === "over_limit" ? "over_limit" : errorType(a.result, a.knewWord);
}

export function causeCounts(attempts: Attempt[]): [Cause, number][] {
  const counts = new Map<Cause, number>();
  for (const a of attempts.filter(scored)) {
    const c = causeOf(a);
    if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

// Monday to Sunday of the week that contains `today`
export function weekOf(today: string): string[] {
  const d = new Date(today + "T00:00:00Z");
  const monday = d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000;
  return Array.from({ length: 7 }, (_, i) => new Date(monday + i * 86_400_000).toISOString().slice(0, 10));
}
