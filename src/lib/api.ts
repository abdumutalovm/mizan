import { create } from 'zustand';
import type { DirectorTask } from '../../shared/director.ts';
import type { HealthInfo, JobRequest, JobStatus } from '../../shared/types.ts';
import { T } from './i18n.ts';

/** Server bilan aloqa. Kalitlar brauzerda qoladi va faqat shu ilovaning o'z serveriga sarlavhada yuboriladi. */
export interface KeySet { fal: string; anthropic: string; eleven: string; code: string }
const NAME = 'mizan.keys'; const EMPTY: KeySet = { fal: '', anthropic: '', eleven: '', code: '' };
const from = (s: Storage | undefined): KeySet | null => { try { const v = s?.getItem(NAME); return v ? { ...EMPTY, ...(JSON.parse(v) as Partial<KeySet>) } : null; } catch { return null; } };
const store = (k: 'localStorage' | 'sessionStorage') => { try { return window[k]; } catch { return undefined; } };
type Server = 'checking' | 'online' | 'offline';
interface ApiState { server: Server; health: HealthInfo | null; keys: KeySet; remember: boolean; saveKeys: (k: KeySet, remember: boolean) => void; check: () => Promise<void> }
export const useApi = create<ApiState>((set, get) => ({
  server: 'checking', health: null, keys: typeof window === 'undefined' ? EMPTY : (from(store('sessionStorage')) ?? from(store('localStorage')) ?? EMPTY), remember: typeof window !== 'undefined' && Boolean(from(store('localStorage'))),
  saveKeys: (keys, remember) => { try { store('localStorage')?.removeItem(NAME); store('sessionStorage')?.removeItem(NAME); if (Object.values(keys).some(Boolean)) store(remember ? 'localStorage' : 'sessionStorage')?.setItem(NAME, JSON.stringify(keys)); } catch { /* sandbox */ } set({ keys, remember }); void get().check(); },
  check: async () => { try { const r = await fetch('api/health', { headers: headers(), signal: AbortSignal.timeout(8000) }); if (!r.ok || !r.headers.get('content-type')?.includes('json')) throw new Error('offline'); set({ server: 'online', health: (await r.json()) as HealthInfo }); } catch { set({ server: 'offline', health: null }); } },
}));
export function headers(): Record<string, string> { const k = useApi.getState().keys; return { ...(k.fal && { 'x-mizan-fal': k.fal }), ...(k.anthropic && { 'x-mizan-anthropic': k.anthropic }), ...(k.eleven && { 'x-mizan-eleven': k.eleven }), ...(k.code && { 'x-mizan-code': k.code }) }; }
export type Provider = keyof HealthInfo['providers']; export const has = (p: Provider) => Boolean(useApi.getState().health?.providers[p]);
export class ApiFail extends Error { constructor(m: string, public status = 0) { super(m); } }
async function call(path: string, init: RequestInit = {}): Promise<Response> {
  let r: Response; try { r = await fetch(`api${path}`, { ...init, headers: { ...headers(), ...(init.headers as Record<string, string> | undefined) } }); } catch (e) { if (init.signal?.aborted) throw e; throw new ApiFail(T("Serverga ulanib bo'lmadi. Internet va serverni tekshiring.", 'Could not reach the server. Check your connection and the server.')); }
  if (!r.ok) { let m = ''; try { m = ((await r.json()) as { error?: string }).error ?? ''; } catch { /* matn emas */ } throw new ApiFail(m || (r.status === 413 ? T('Fayl juda katta', 'File too large') : `${T('Server xatosi', 'Server error')} ${r.status}`), r.status); } return r;
}
const json = <X,>(path: string, body: unknown, signal?: AbortSignal) => call(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal }).then((r) => r.json() as Promise<X>);

/** 4 MB dan katta fayl to'g'ridan-to'g'ri omborga ketadi (server funksiyalarida so'rov hajmi cheklangan); bu yo'l ishlamasa server orqali yuboriladi */
export async function upload(b: Blob, name: string, signal?: AbortSignal): Promise<string> {
  if (b.size > 4_000_000) { try { const t = await json<{ put: string; url: string }>('/upload/init', { name, type: b.type }, signal); const r = await fetch(t.put, { method: 'PUT', body: b, headers: { 'content-type': b.type }, signal }); if (r.ok) return t.url; } catch (e) { if (signal?.aborted || (e instanceof ApiFail && e.status === 401)) throw e; } }
  const f = new FormData(); f.append('file', new File([b], name, { type: b.type })); return ((await (await call('/upload', { method: 'POST', body: f, signal })).json()) as { url: string }).url;
}
export const submitJob = (r: JobRequest, signal?: AbortSignal) => json<JobStatus>('/jobs', r, signal);
export const submitTool = (r: { tool: 'upscale' | 'lipsync' | 'foley'; videoUrl: string; audioUrl?: string; prompt?: string; duration?: number }) => json<JobStatus>('/tools', r);
export const cancelJob = (id: string) => call(`/jobs/${id}`, { method: 'DELETE' }).catch(() => undefined);
export const fetchMedia = async (url: string) => (await call(`/media?u=${encodeURIComponent(url)}`)).blob();
export const voices = async () => ((await (await call('/voices')).json()) as { voices: { id: string; name: string; note: string }[] }).voices;
export const makeAudio = (r: { kind: 'tts' | 'sfx' | 'music'; text: string; voiceId?: string; seconds?: number; loop?: boolean }) => call('/audio', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(r) }).then((x) => x.blob());
export const director = <X,>(task: DirectorTask, text: string, images?: { mime: string; data: string }[]) => json<X>('/director', { task, text, ...(images ? { images } : {}) });

/** Navbatni kuzatadi. Tarmoq uzilishi ishni to'xtatmaydi: natija provayderda saqlanadi. */
export async function waitJob(id: string, on: (s: JobStatus) => void, signal?: AbortSignal): Promise<JobStatus> {
  let gap = 2000, fails = 0; for (;;) { if (signal?.aborted) throw new DOMException('aborted', 'AbortError'); try { const s = (await (await call(`/jobs/${id}`, { signal })).json()) as JobStatus; fails = 0; on(s); if (s.state === 'done') return s; if (s.state === 'error') throw new ApiFail(s.error ?? T('Model xato qaytardi', 'The model returned an error'), 422); } catch (e) { if (signal?.aborted || (e instanceof ApiFail && [401, 404, 422].includes(e.status))) throw e; if (++fails > 8) throw e; } await new Promise((r) => setTimeout(r, gap)); gap = Math.min(gap * 1.15, 7000); }
}
export const b64 = async (b: Blob) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
