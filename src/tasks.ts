import type { StoredRow } from "./db";
import type { Episode } from "./episode";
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

export type Skill = "listen" | "read" | "speak" | "write";
export const SKILLS: Skill[] = ["listen", "read", "speak", "write"];

// Kept in the "attempt" store beside dictation answers, so one backup holds everything
export interface TaskRow extends StoredRow {
  milestone: "task";
  itemId: string;             // "ep1-read"
  skill: Exclude<Skill, "listen">;
  input: string;              // reading: answers joined by " | "; writing: the text; speaking: ""
  seconds: number;
  correct?: number;           // reading
  total?: number;
  recorded?: boolean;         // speaking
  talkSeconds?: number;
  pauses?: number;
  longest?: number;
}

export const taskRows = (rows: StoredRow[]) => rows.filter((r): r is TaskRow => r.milestone === "task");

export function newTask(ep: Episode, skill: TaskRow["skill"], rest: Omit<TaskRow, "id" | "milestone" | "itemId" | "skill" | "createdAt">): TaskRow {
  return { id: crypto.randomUUID(), milestone: "task", itemId: `${ep.id}-${skill}`, skill, createdAt: new Date().toISOString(), ...rest };
}

// When each part of an episode was first finished
export function stages(ep: Episode, attempts: Attempt[], tasks: TaskRow[]): Record<Skill, string | null> {
  const firsts = ep.items.map(i => attempts.find(a => a.itemId === i.id && a.kind === "new" && a.listenNo === 1)?.createdAt);
  const at = (skill: Skill) => tasks.filter(t => t.itemId === `${ep.id}-${skill}`).map(t => t.createdAt).sort()[0] ?? null;
  return {
    listen: firsts.every(Boolean) ? (firsts as string[]).sort().at(-1)! : null,
    read: at("read"), speak: at("speak"), write: at("write"),
  };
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
