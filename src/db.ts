import type { Attempt, ErrorRecord } from "./session";

// Version 1 (M0) stored device-test rows in the same table; they are kept as they are
export interface StoredRow { id: string; milestone: string; createdAt: string }

const open = () => new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open("ielts-trainer", 2);
  req.onupgradeneeded = event => {
    if (event.oldVersion < 1) req.result.createObjectStore("attempt", { keyPath: "id" });
    if (event.oldVersion < 2) req.result.createObjectStore("error", { keyPath: "id" });
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

async function using<T>(work: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await open();
  try {
    return await work(db);
  } finally {
    db.close();
  }
}

export interface Rows { attempt?: StoredRow[]; error?: ErrorRecord[] }

// One transaction, so an answer and its review date are never saved apart
export const save = (rows: Rows): Promise<void> => using(db => new Promise((resolve, reject) => {
  const tx = db.transaction(["attempt", "error"], "readwrite", { durability: "strict" });
  for (const row of rows.attempt ?? []) tx.objectStore("attempt").put(row);
  for (const row of rows.error ?? []) tx.objectStore("error").put(row);
  tx.oncomplete = () => resolve();
  tx.onabort = tx.onerror = () => reject(tx.error);
}));

export const load = (): Promise<{ attempt: StoredRow[]; error: ErrorRecord[] }> => using(async db => {
  const tx = db.transaction(["attempt", "error"]);
  const all = <T>(store: string) => new Promise<T[]>((resolve, reject) => {
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const [attempt, error] = await Promise.all([all<StoredRow>("attempt"), all<ErrorRecord>("error")]);
  attempt.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return { attempt, error };
});

// The first M1 release told learners to write one word for a number and then
// rejected "three hundred". Those answers stay stored but do not count.
const voided = (a: Attempt) => a.itemId === "m1-001" && a.result === "over_limit";

export const practice = (rows: StoredRow[]): Attempt[] =>
  rows.filter((r): r is Attempt => r.milestone === "m1" && !voided(r as Attempt));
