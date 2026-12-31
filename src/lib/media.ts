import { del, get, put } from './idb.ts';
import { uid } from './util.ts';
/** Loyihaga tegishli fayllar (dubl, rasm, ovoz). Blob bazada, manzil esa sessiya davomida keshda. */
const urls = new Map<string, string>(), pending = new Map<string, Promise<string | null>>();
export async function saveMedia(b: Blob, id = uid('m')): Promise<string> { await put('media', id, b); const old = urls.get(id); if (old) URL.revokeObjectURL(old); urls.set(id, URL.createObjectURL(b)); return id; }
export const mediaBlob = (id: string) => get<Blob>('media', id);
export function mediaUrl(id: string): Promise<string | null> { const u = urls.get(id); if (u) return Promise.resolve(u); let q = pending.get(id); if (!q) { q = mediaBlob(id).then((b) => { pending.delete(id); if (!b) return null; const v = URL.createObjectURL(b); urls.set(id, v); return v; }); pending.set(id, q); } return q; }
export const mediaUrlNow = (id: string | null | undefined) => (id ? (urls.get(id) ?? null) : null);
export async function dropMedia(id: string) { const u = urls.get(id); if (u) { URL.revokeObjectURL(u); urls.delete(id); } await del('media', id); }
