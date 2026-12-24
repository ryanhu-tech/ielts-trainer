export interface Attempt {
  id: string;
  milestone: "m0";
  itemId: string;
  input: string;
  keyboard: "system" | "builtin";
  suggestionsSeen: boolean | null;
  firstKeyMs: number | null;
  typingMs: number | null;
  backspaces: number;
  maxInsert: number;
  createdAt: string;
}

const open = () => new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open("ielts-trainer", 1);
  req.onupgradeneeded = () => req.result.createObjectStore("attempt", { keyPath: "id" });
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

export async function putAttempt(attempt: Attempt): Promise<void> {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      // strict: report success only after the data has reached the disk
      const tx = db.transaction("attempt", "readwrite", { durability: "strict" });
      tx.objectStore("attempt").put(attempt);
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function allAttempts(): Promise<Attempt[]> {
  const db = await open();
  try {
    const rows = await new Promise<Attempt[]>((resolve, reject) => {
      const req = db.transaction("attempt").objectStore("attempt").getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } finally {
    db.close();
  }
}
