const DB_NAME = "EnglishPassportMediaDB";
const STORE_NAME = "recordings";

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) { reject(new Error("IndexedDB is not available")); return; }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open recording storage"));
  });
}

export async function saveRecording(key: string, blob: Blob) {
  const db = await openMediaDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put({ blob, type: blob.type, size: blob.size, savedAt: Date.now() }, key);
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error || new Error("Could not save recording"));
      tx.onabort = () => reject(tx.error || new Error("Recording save was aborted"));
    });
  } finally { db.close(); }
}

export async function getRecording(key: string): Promise<Blob | null> {
  const db = await openMediaDb();
  try {
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly"); const request = tx.objectStore(STORE_NAME).get(key);
      request.onsuccess = () => {
        const value = request.result as { blob?: Blob } | Blob | undefined;
        resolve(value instanceof Blob ? value : value?.blob instanceof Blob ? value.blob : null);
      };
      request.onerror = () => reject(request.error || new Error("Could not load recording"));
    });
  } finally { db.close(); }
}

export async function deleteRecording(key: string) {
  const db = await openMediaDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite"); tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error || new Error("Could not delete recording"));
    });
  } finally { db.close(); }
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary);
}
function base64ToBytes(value: string) {
  const binary = atob(value); const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
export async function exportRecordings(): Promise<Record<string, { data: string; type: string; size: number; savedAt: number }>> {
  const db = await openMediaDb();
  try {
    const entries = await new Promise<Array<[IDBValidKey, unknown]>>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly"); const request = tx.objectStore(STORE_NAME).openCursor(); const result: Array<[IDBValidKey, unknown]> = [];
      request.onsuccess = () => { const cursor = request.result; if (!cursor) { resolve(result); return; } result.push([cursor.key, cursor.value]); cursor.continue(); };
      request.onerror = () => reject(request.error || new Error("Could not export recordings"));
    });
    const output: Record<string, { data: string; type: string; size: number; savedAt: number }> = {};
    for (const [key, raw] of entries) {
      const value = raw as { blob?: Blob; type?: string; size?: number; savedAt?: number };
      const blob = value?.blob instanceof Blob ? value.blob : raw instanceof Blob ? raw : null;
      if (!blob) continue;
      output[String(key)] = { data: bytesToBase64(new Uint8Array(await blob.arrayBuffer())), type: blob.type || value.type || "audio/webm", size: blob.size, savedAt: Number(value.savedAt) || Date.now() };
    }
    return output;
  } finally { db.close(); }
}
export async function importRecordings(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const db = await openMediaDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite"); const store = tx.objectStore(STORE_NAME);
      for (const [key, raw] of Object.entries(value)) {
        if (!raw || typeof raw !== "object" || typeof (raw as { data?: unknown }).data !== "string") continue;
        const item = raw as { data: string; type?: string; savedAt?: number };
        const blob = new Blob([base64ToBytes(item.data)], { type: item.type || "audio/webm" });
        store.put({ blob, type: blob.type, size: blob.size, savedAt: Number(item.savedAt) || Date.now() }, key);
      }
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error || new Error("Could not restore recordings")); tx.onabort = () => reject(tx.error || new Error("Recording restore aborted"));
    });
  } finally { db.close(); }
}

export async function clearRecordings() {
  const db = await openMediaDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite"); tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error || new Error("Could not clear recordings"));
    });
  } finally { db.close(); }
}

/** Keys of every stored recording (used to cross-check what a backup references vs. what it contains). */
export async function listRecordingKeys(): Promise<string[]> {
  const db = await openMediaDb();
  try {
    return await new Promise<string[]>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAllKeys();
      request.onsuccess = () => resolve((request.result as IDBValidKey[]).map(String));
      request.onerror = () => reject(request.error || new Error("Could not list recordings"));
    });
  } finally { db.close(); }
}

/**
 * Atomically replace all recordings with the ones from a backup.
 * Everything is decoded first; clear + put then run in ONE transaction, so if anything fails the
 * browser rolls the whole transaction back and the user's existing recordings stay untouched
 * (the previous restore cleared first and imported afterwards, which could lose audio on failure).
 * Entries that cannot be decoded are skipped and counted instead of aborting the restore.
 */
export async function replaceRecordings(value: unknown): Promise<{ restored: number; skipped: number }> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid recordings payload");
  const prepared: Array<[string, { blob: Blob; type: string; size: number; savedAt: number }]> = [];
  let skipped = 0;
  for (const [key, raw] of Object.entries(value)) {
    const item = raw as { data?: unknown; type?: string; savedAt?: number } | null;
    if (!item || typeof item !== "object" || typeof item.data !== "string") { skipped += 1; continue; }
    try {
      const blob = new Blob([base64ToBytes(item.data)], { type: item.type || "audio/webm" });
      prepared.push([key, { blob, type: blob.type, size: blob.size, savedAt: Number(item.savedAt) || Date.now() }]);
    } catch { skipped += 1; }
  }
  const db = await openMediaDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite"); const store = tx.objectStore(STORE_NAME);
      store.clear();
      for (const [key, entry] of prepared) store.put(entry, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("Could not restore recordings"));
      tx.onabort = () => reject(tx.error || new Error("Recording restore aborted"));
    });
  } finally { db.close(); }
  return { restored: prepared.length, skipped };
}
