/** Kichik IndexedDB qatlami. Baza yopiq bo'lsa (maxfiy rejim, sandbox) xotirada ishlaydi. */
type StoreName = 'projects' | 'media';
const mem: Record<StoreName, Map<string, unknown>> = { projects: new Map(), media: new Map() }; let dbp: Promise<IDBDatabase | null> | null = null;
function open(): Promise<IDBDatabase | null> { return (dbp ??= new Promise((res) => { try { const r = indexedDB.open('mizan', 1); r.onupgradeneeded = () => { r.result.createObjectStore('projects'); r.result.createObjectStore('media'); }; r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null); } catch { res(null); } })); }
export const persistent = async () => (await open()) !== null;
function run<X>(s: StoreName, mode: IDBTransactionMode, f: (o: IDBObjectStore) => IDBRequest<X>): Promise<X | undefined> { return open().then((db) => (db ? new Promise<X>((res, rej) => { const tx = db.transaction(s, mode); const q = f(tx.objectStore(s)); tx.oncomplete = () => res(q.result); tx.onerror = tx.onabort = () => rej(tx.error ?? new Error('IndexedDB')); }) : undefined)); }
export async function put(s: StoreName, key: string, v: unknown) { if (await open()) await run(s, 'readwrite', (o) => o.put(v, key)); else mem[s].set(key, v); }
export async function get<X>(s: StoreName, key: string): Promise<X | undefined> { if (await open()) return (await run(s, 'readonly', (o) => o.get(key))) as X | undefined; return mem[s].get(key) as X | undefined; }
export async function del(s: StoreName, key: string) { if (await open()) await run(s, 'readwrite', (o) => o.delete(key)); else mem[s].delete(key); }
export async function all<X>(s: StoreName): Promise<X[]> { if (await open()) return ((await run(s, 'readonly', (o) => o.getAll())) ?? []) as X[]; return [...mem[s].values()] as X[]; }
