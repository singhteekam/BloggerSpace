// Unsaved writing, kept only in this browser (IndexedDB) until it is saved on the server.
// Every copy belongs to one member and one blog. Nothing here ever sends or publishes anything.

export type LocalDraft<T = unknown> = {
  /** `${userId}|${scope}` */
  key: string;
  userId: string;
  savedAt: number;
  /** Fingerprint of the server version that this text was started from. */
  base: string;
  value: T;
};

const DB = "bloggerspace-writing";
const STORE = "drafts";
const KEEP_DAYS = 30;

let opening: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "key" }).createIndex("userId", "userId");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((e) => { opening = null; throw e; });
  return opening;
}

/** Private windows and full disks can refuse storage. Writing goes on without a local copy then. */
async function run<R>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<R>): Promise<R | null> {
  try {
    const db = await open();
    return await new Promise<R>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } catch {
    return null;
  }
}

export const draftKey = (userId: string, scope: string) => `${userId}|${scope}`;
export const putLocalDraft = async (d: LocalDraft) => (await run("readwrite", (s) => s.put(d))) !== null;
export const getLocalDraft = async <T>(key: string) => ((await run("readonly", (s) => s.get(key))) ?? null) as LocalDraft<T> | null;
export const deleteLocalDraft = (key: string) => run("readwrite", (s) => s.delete(key));
export const localDraftsOf = async (userId: string) => ((await run("readonly", (s) => s.index("userId").getAll(userId))) ?? []) as LocalDraft[];

/** Asked before signing out. True when nothing would be lost, or when the member agrees. */
export async function mayLeaveDrafts(userId: string | undefined): Promise<boolean> {
  const n = userId ? (await localDraftsOf(userId)).length : 0;
  return !n || window.confirm(`${n === 1 ? "A text" : `${n} texts`} on this device ${n === 1 ? "is" : "are"} not saved yet. Sign out and delete ${n === 1 ? "it" : "them"}?`);
}

/** Sign out: the next person at this computer must not find the text. */
export async function deleteLocalDraftsOf(userId: string) {
  for (const d of await localDraftsOf(userId)) await deleteLocalDraft(d.key);
}

export async function deleteOldLocalDrafts(userId: string) {
  const limit = Date.now() - KEEP_DAYS * 86_400_000;
  for (const d of await localDraftsOf(userId)) if (d.savedAt < limit) await deleteLocalDraft(d.key);
}

/** Short, fast fingerprint (cyrb53). Only used to notice that a text changed. */
export function fingerprint(value: unknown): string {
  const s = JSON.stringify(value) ?? "";
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
