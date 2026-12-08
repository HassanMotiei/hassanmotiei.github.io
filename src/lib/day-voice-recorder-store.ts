/**
 * User voice recordings for each lesson. Kept separately from lesson audio and app backups.
 */
const DB_NAME = "EnglishPassportVoiceRecordings";
const STORE = "recordings";
export type VoiceRecording = { id: string; day: number; name: string; blob: Blob; type: string; size: number; createdAt: number };
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("day", "day", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Voice recording storage unavailable"));
  });
}
async function transact<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? req.error ?? new Error("Voice recording storage error"));
      tx.onabort = () => reject(tx.error ?? new Error("Voice recording operation aborted"));
    });
  } finally { db.close(); }
}
export async function listVoiceRecordings(day: number): Promise<VoiceRecording[]> {
  const all = await transact<VoiceRecording[]>("readonly", (store) => store.index("day").getAll(day));
  return (all ?? []).sort((a, b) => a.createdAt - b.createdAt);
}
export async function saveVoiceRecording(record: VoiceRecording): Promise<void> {
  await transact("readwrite", (store) => store.put(record));
}
export async function deleteVoiceRecording(id: string): Promise<void> {
  await transact("readwrite", (store) => store.delete(id));
}
export async function renameVoiceRecording(id: string, name: string): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const req = store.get(id);
      req.onsuccess = () => {
        if (!req.result) return;
        store.put({ ...req.result, name });
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Rename failed"));
    });
  } finally { db.close(); }
}
