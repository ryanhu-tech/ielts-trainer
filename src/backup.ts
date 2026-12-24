import type { StoredRow } from "./db";
import { REQUIRED } from "./schedule";
import type { ErrorRecord } from "./session";

export interface Backup { attempt: StoredRow[]; error: ErrorRecord[] }

export const toBackup = (data: Backup, now: Date): string =>
  JSON.stringify({ app: "ielts-trainer", version: 2, exportedAt: now.toISOString(), ...data }, null, 2);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const strings = (v: Record<string, unknown>, keys: string[]) => keys.every(k => typeof v[k] === "string");

const isAttempt = (v: unknown): v is StoredRow =>
  isObject(v) && strings(v, ["id", "milestone", "itemId", "input", "createdAt"]) &&
  (v.milestone !== "m1" || (strings(v, ["kind", "result"]) && (v.listenNo === 1 || v.listenNo === 2)));

const isError = (v: unknown): v is ErrorRecord =>
  isObject(v) && strings(v, ["id", "itemId", "type", "wrong", "right", "due", "createdAt", "updatedAt"]) &&
  Object.hasOwn(REQUIRED, v.type as string) && /^\d{4}-\d\d-\d\d$/.test(v.due as string) &&
  Number.isInteger(v.step) && Array.isArray(v.passed);

export function readBackup(text: string): Backup {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error("這不是備份檔，內容無法讀取");
  }
  if (!isObject(body) || body.app !== "ielts-trainer") throw new Error("這不是這個網頁的備份檔");
  if (body.version !== 1 && body.version !== 2) throw new Error("備份檔來自較新的版本，請先重新整理網頁");
  const attempt = body.attempt, error = body.error ?? [];
  if (!Array.isArray(attempt) || !attempt.every(isAttempt)) throw new Error("備份檔的作答紀錄不完整");
  if (!Array.isArray(error) || !error.every(isError)) throw new Error("備份檔的錯誤紀錄不完整");
  return { attempt, error };
}

// Add what is missing; where both sides have an error, keep the newer one
export function merge(local: Backup, incoming: Backup): Backup {
  const known = new Set(local.attempt.map(a => a.id));
  const mine = new Map(local.error.map(e => [e.id, e]));
  return {
    attempt: incoming.attempt.filter(a => !known.has(a.id)),
    error: incoming.error.filter(e => (mine.get(e.id)?.updatedAt ?? "") < e.updatedAt),
  };
}
