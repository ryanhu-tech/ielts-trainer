import type { StoredRow } from "./db";
import type { Episode } from "./episode";
import type { Fix, Review } from "./gemini";
import { grade } from "./grade";
import { addDays } from "./schedule";
import { type Attempt, type ErrorRecord, taipeiDay } from "./session";

export interface ReadingQuestion {
  text: string;               // "___" marks the gap
  answer: string; why: string; evidence: string | null;
  options?: string[];         // choice
  also?: string[]; forms?: string[]; head?: string; // gap
}
export interface ReadingGroup {
  kind: "pick" | "choice" | "match" | "gap";
  lead: string; title?: string; scale?: string[]; options?: [string, string][]; flow?: boolean; questions: ReadingQuestion[];
}
export interface Reading { title: string; first: number; letters: boolean; paragraphs: string[]; groups: ReadingGroup[] }
export interface Speaking { topic: string; points: string[]; phrases: string[]; sample: string; audio: string }
export interface Writing { topic: string; instruction: string; min: number; tips: string[]; sample: string }

export const questionsOf = (read: Reading) => read.groups.flatMap(g => g.questions);

export const isRight = (group: ReadingGroup, q: ReadingQuestion, given: string): boolean => group.kind !== "gap" ? given === q.answer
  : grade(given, { accepted: [q.answer, ...q.also ?? []], forms: q.forms ?? [], confusables: [], maxWords: 1 }) === "correct";

// A passage is done in two sittings, so one day's practice stays short
export const halves = (read: Reading): [ReadingGroup[], ReadingGroup[]] => [read.groups.slice(0, -1), read.groups.slice(-1)];

export type Skill = "listen" | "read" | "speak" | "write";
export const SKILLS: Skill[] = ["listen", "read", "speak", "write"];

// Kept in the "attempt" store beside dictation answers, so one backup holds everything
export interface TaskRow extends StoredRow {
  milestone: "task";
  itemId: string;             // "ep1-read", "ep1-read-1" for the first sitting, or "talk-home" for a conversation
  skill: Exclude<Skill, "listen">;
  input: string;              // reading: answers joined by " | "; writing: the text; speaking: "" or the conversation
  seconds: number;
  correct?: number;           // reading
  total?: number;
  recorded?: boolean;         // speaking
  talkSeconds?: number;
  pauses?: number;
  longest?: number;
  fixes?: Fix[];              // conversation
  review?: Review;            // writing
}

export const taskRows = (rows: StoredRow[]) => rows.filter((r): r is TaskRow => r.milestone === "task");

export function newTask(ep: Episode, skill: TaskRow["skill"], rest: Omit<TaskRow, "id" | "milestone" | "itemId" | "skill" | "createdAt">): TaskRow {
  return { id: crypto.randomUUID(), milestone: "task", itemId: `${ep.id}-${skill}`, skill, createdAt: new Date().toISOString(), ...rest };
}

// When each part of an episode was first finished
export function stages(ep: Episode, attempts: Attempt[], tasks: TaskRow[]): Record<Skill, string | null> {
  const firsts = ep.items.map(i => attempts.find(a => a.itemId === i.id && a.kind === "new" && a.listenNo === 1)?.createdAt);
  const at = (skill: string) => tasks.filter(t => t.itemId === `${ep.id}-${skill}`).map(t => t.createdAt).sort()[0] ?? null;
  const parts = [at("read-1"), at("read-2")];
  return {
    listen: firsts.every(Boolean) ? (firsts as string[]).sort().at(-1)! : null,
    read: at("read") ?? (parts.every(Boolean) ? (parts as string[]).sort()[1] : null), speak: at("speak"), write: at("write"),
  };
}

export type Part = "listen" | "read-1" | "read-2" | "speak" | "write";
export const PARTS: Record<Part, { name: string; minutes: number }> = {
  listen: { name: "聽故事", minutes: 5 }, "read-1": { name: "讀長文，前半", minutes: 10 }, "read-2": { name: "讀長文，後半", minutes: 10 },
  speak: { name: "開口說", minutes: 5 }, write: { name: "寫一段", minutes: 15 },
};

// One part is a day's share; an episode lasts about five days
export function nextPart(ep: Episode, attempts: Attempt[], tasks: TaskRow[]): Part | null {
  const done = stages(ep, attempts, tasks);
  if (!done.listen) return "listen";
  if (!done.read) return tasks.some(t => t.itemId === `${ep.id}-read-1`) ? "read-2" : "read-1";
  return !done.speak ? "speak" : !done.write ? "write" : null;
}

export const talkRows = (tasks: TaskRow[]) => tasks.filter(t => t.itemId.startsWith("talk-"));

// A conversation is an extra, so it does not take the place of the day's part
export const didShare = (episodes: Episode[], attempts: Attempt[], tasks: TaskRow[], today: string): boolean =>
  [...tasks.filter(t => !t.itemId.startsWith("talk-")).map(t => t.createdAt), ...episodes.map(ep => stages(ep, attempts, tasks).listen)].some(at => at !== null && taipeiDay(at) === today);

// Latest score for a passage, done whole or in two sittings. Older, shorter versions do not count.
export function readingScore(ep: Episode, tasks: TaskRow[]): { correct: number; total: number } | null {
  const total = questionsOf(ep.read).length;
  const last = (id: string, size: number) => tasks.filter(t => t.itemId === id && t.total === size).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1);
  const whole = last(`${ep.id}-read`, total);
  const [a, b] = halves(ep.read).map((g, n) => last(`${ep.id}-read-${n + 1}`, g.flatMap(x => x.questions).length));
  if (a && b && (!whole || b.createdAt > whole.createdAt)) return { correct: a.correct! + b.correct!, total };
  return whole ? { correct: whole.correct!, total } : null;
}

export function finishedAt(ep: Episode, attempts: Attempt[], tasks: TaskRow[]): string | null {
  const done = Object.values(stages(ep, attempts, tasks));
  return done.every(Boolean) ? (done as string[]).sort().at(-1)! : null;
}

// Two people on two phones and no server: whoever finishes sends a short code.
export const WAIT_DAYS = 2;
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // nothing that looks alike

export const newPlayerId = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), n => LETTERS[n % LETTERS.length]).join("");
export const codeFor = (episode: number, player: string) => `QH${episode}-${player}`;

// Accepts a whole chat message with the code somewhere inside
export function readCode(text: string): { episode: number; player: string } | null {
  const m = text.toUpperCase().match(/QH(\d{1,3})-([A-Z2-9]{4})(?![A-Z0-9])/);
  return m ? { episode: Number(m[1]), player: m[2] } : null;
}

export const partnerRow = (episode: number, player: string): StoredRow & { itemId: string; input: string } =>
  ({ id: `partner-${episode}-${player}`, milestone: "partner", itemId: `ep${episode}`, input: codeFor(episode, player), createdAt: new Date().toISOString() });

export type Lock = { open: true } | { open: false; opens: string | null };

// The next episode opens at once when somebody else finished this one too,
// and after WAIT_DAYS at the latest, so nobody is ever stuck waiting
export function lockAfter(previous: Episode | undefined, attempts: Attempt[], rows: StoredRow[], today: string): Lock {
  if (!previous) return { open: true };
  const at = finishedAt(previous, attempts, taskRows(rows));
  if (!at) return { open: false, opens: null };
  const opens = addDays(taipeiDay(at), WAIT_DAYS);
  const together = rows.some(r => r.milestone === "partner" && (readCode((r as { input?: string }).input ?? "")?.episode ?? 0) >= previous.number);
  return together || today >= opens ? { open: true } : { open: false, opens };
}

// Words that were wrong once and right in their latest review
export const rescued = (errors: ErrorRecord[]) =>
  errors.filter(e => e.passed.includes("dictation")).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

export const WEEK_GOAL = 4;
