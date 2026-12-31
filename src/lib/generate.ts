import { estimateCost, modelById, type ModelInfo } from '../../shared/models.ts';
import type { Character, JobRequest, Project, Shot, Take, TakeKind } from '../../shared/types.ts';
import { Cancelled, renderPass, renderStill } from '../edit/export.ts';
import { engine, type PassId } from '../engine/engine.ts';
import { actorAt, shotCam } from '../engine/evaluate.ts';
import { momentAt, slate } from '../film/facts.ts';
import { key, newShot, track } from '../film/factory.ts';
import { compile, identity, type RefSlot } from '../film/prompt.ts';
import { stageById } from '../film/stages.ts';
import { notify, patchShot, useStudio } from '../state/store.ts';
import { world } from '../ui/draw.ts';
import * as api from './api.ts';
import { T } from './i18n.ts';
import { mediaBlob, saveMedia } from './media.ts';
import { clamp, slug, uid } from './util.ts';

/** Suratga olish: 3D sahna -> boshqaruv signallari -> model -> dubl -> previz bilan moslik bahosi. */
const E = () => useStudio.getState();
const PEND = 'mizan.jobs'; interface Pending { job: string; projectId: string; shotId: string; modelId: string; prompt: string; duration: number; cost: number; kind: TakeKind; note: string; which: 'first' | 'last' | null }
const readPending = (): Pending[] => { try { return JSON.parse(localStorage.getItem(PEND) ?? '[]') as Pending[]; } catch { return []; } };
const writePending = (l: Pending[]) => { try { localStorage.setItem(PEND, JSON.stringify(l)); } catch { /* sandbox */ } };
const forget = (id: string) => writePending(readPending().filter((x) => x.job !== id));

/** Kadrning bitta lahzasini mustaqil kadrga aylantiradi (yakuniy kalit kadr uchun) */
export function freeze(p: Project, s: Shot, t: number): Shot { const c = shotCam(s, p.cast, t, true); return { ...s, id: s.id, duration: 1, move: 'static', camera: { ...s.camera, shake: 0, followId: null, lookId: null, keys: [{ id: 'f', t: 0, pos: c.pos, target: c.target, focal: c.focal, roll: c.roll, focus: c.focus }] }, actors: s.actors.map((a) => { const st = actorAt(a, t, p.motion); return { ...a, keys: [{ id: 'f', t: 0, x: st.x, y: st.y, z: st.z, rot: st.rot, pose: st.poseId }] }; }) }; }

async function poster(b: Blob, mime: string, at = 0.4): Promise<Blob | null> {
  const url = URL.createObjectURL(b); try { const c = document.createElement('canvas'); const draw = (s: CanvasImageSource, w: number, h: number) => { const k = Math.min(1, 480 / w); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d')!.drawImage(s, 0, 0, c.width, c.height); };
    if (mime.startsWith('image')) { const i = new Image(); i.src = url; await i.decode(); draw(i, i.naturalWidth, i.naturalHeight); } else { const v = await openVideo(url); await seek(v, Math.min(at, v.duration / 2)); draw(v, v.videoWidth, v.videoHeight); v.removeAttribute('src'); v.load(); } return await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82)); } catch { return null; } finally { URL.revokeObjectURL(url); }
}
function openVideo(url: string): Promise<HTMLVideoElement> { return new Promise((res, rej) => { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.onloadeddata = () => res(v); v.onerror = () => rej(new Error("Videoni ochib bo'lmadi")); v.src = url; }); }
const seek = (v: HTMLVideoElement, t: number) => new Promise<void>((r) => { if (Math.abs(v.currentTime - t) < 0.01) return r(); const done = () => { v.removeEventListener('seeked', done); r(); }; v.addEventListener('seeked', done); v.currentTime = t; setTimeout(done, 4000); });

/* ---------- Moslik bahosi ---------- */
/** Ikki tasvir konturlarini solishtiradi: 0 = tasodifiy, 100 = bir xil geometriya. Testlanadigan sof funksiya. */
export function edgeMatch(a: Uint8ClampedArray, b: Uint8ClampedArray, w: number, h: number): number {
  const lum = (d: Uint8ClampedArray) => { const o = new Float32Array(w * h); for (let i = 0; i < o.length; i++) o[i] = 0.2126 * d[i * 4]! + 0.7152 * d[i * 4 + 1]! + 0.0722 * d[i * 4 + 2]!; const s = new Float32Array(o.length); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { let q = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) q += o[(y + j) * w + x + i]!; s[y * w + x] = q / 9; } return s; };
  const edge = (l: Float32Array) => { const m = new Float32Array(w * h), g = new Float32Array(w * h); const all: number[] = []; for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; const gx = l[i + 1]! - l[i - 1]! + 0.5 * (l[i + 1 - w]! - l[i - 1 - w]! + l[i + 1 + w]! - l[i - 1 + w]!), gy = l[i + w]! - l[i - w]! + 0.5 * (l[i + w - 1]! - l[i - w - 1]! + l[i + w + 1]! - l[i - w + 1]!); m[i] = Math.hypot(gx, gy); g[i] = Math.atan2(gy, gx); all.push(m[i]!); } all.sort((x, y) => y - x); const cut = Math.max(all[Math.floor(all.length * 0.09)] ?? 0, 6); const on = new Uint8Array(w * h); for (let i = 0; i < m.length; i++) on[i] = m[i]! >= cut ? 1 : 0; return { on, g }; };
  const A = edge(lum(a)), B = edge(lum(b)); const hit = (P: typeof A, Q: typeof A) => { let n = 0, k = 0, area = 0, tot = 0; for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) { const i = y * w + x; let f = 0; const ang = P.g[i]!; for (let j = -2; j <= 2 && !f; j++) for (let q = -2; q <= 2; q++) { const o = i + j * w + q; if (Q.on[o] && (!P.on[i] || Math.abs(Math.sin(Q.g[o]! - ang)) < 0.5)) { f = 1; break; } } tot++; area += f; if (P.on[i]) { n++; k += f; } } if (n < 30) return 0; const chance = (area / tot) * 0.6; return clamp((k / n - chance) / (1 - chance), 0, 1); }; return Math.round(100 * Math.sqrt(hit(A, B) * hit(B, A)));
}
/** Xom kontur bahosini foizga o'giradi. O'lchangan: bir xil kadr 41-64, kamera 25 sm siljigan 6-36, boshqa kadr 0-21 */
const SCALE = [[0, 0], [20, 30], [40, 72], [60, 92], [100, 100]] as const;
export function toPercent(raw: number): number { const i = Math.max(1, SCALE.findIndex((q) => raw <= q[0])); const [a, u] = SCALE[i - 1]!, [b, v] = SCALE[i]!; return Math.round(u + ((raw - a) / (b - a)) * (v - u)); }
export async function matchScore(p: Project, s: Shot, b: Blob, mime: string, at: number[] = [0.08, 0.5, 0.92]): Promise<number | null> {
  const sc = p.scenes.find((x) => x.id === s.sceneId); if (!sc) return null; const url = URL.createObjectURL(b); try { const still = mime.startsWith('image'); const src = still ? new Image() : await openVideo(url); if (src instanceof HTMLImageElement) { src.src = url; await src.decode(); } const W = 240, H = Math.max(32, Math.round(W / ratioOf(p))); const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true })!; let sum = 0; const list = still ? [at[0]!] : at;
    for (const u of list) { engine().frame(s, u * s.duration, world(p, sc), { pass: 'clay', w: W * 2, h: H * 2 }, x); const A = x.getImageData(0, 0, W, H).data; const v = src; if (v instanceof HTMLVideoElement) await seek(v, Math.min(u * s.duration, Math.max(v.duration - 0.05, 0))); const [vw, vh] = v instanceof HTMLVideoElement ? [v.videoWidth, v.videoHeight] : [v.naturalWidth, v.naturalHeight]; const k = Math.max(W / vw, H / vh); x.drawImage(v, (W - vw * k) / 2, (H - vh * k) / 2, vw * k, vh * k); sum += edgeMatch(A, x.getImageData(0, 0, W, H).data, W, H); } return toPercent(sum / list.length); } catch { return null; } finally { URL.revokeObjectURL(url); }
}
const ratioOf = (p: Project) => { const [a, b] = p.aspect.split(':').map(Number); return a! / b!; };

/* ---------- Dubl saqlash ---------- */
async function keep(o: { shotId: string; blob: Blob; mime: string; kind: TakeKind; modelId: string; prompt: string; seed?: number | null; cost: number; note?: string; which?: 'first' | 'last' | null; duration?: number }): Promise<Take | null> {
  const p = E().project, s = p.shots.find((x) => x.id === o.shotId); if (!s) return null; const id = uid('tk'); const mediaId = await saveMedia(o.blob); const pb = await poster(o.blob, o.mime); const posterId = pb ? await saveMedia(pb) : null; const ref = o.which === 'last' ? freeze(p, s, s.duration) : s; const match = o.modelId === 'local-previz' ? null : await matchScore(p, ref, o.blob, o.mime, o.kind === 'still' ? [0] : undefined); let duration = o.duration ?? s.duration;
  if (o.kind === 'video' && o.duration === undefined) { const u = URL.createObjectURL(o.blob); try { const v = await openVideo(u); if (Number.isFinite(v.duration)) duration = v.duration; } catch { /* metama'lumot yo'q */ } finally { URL.revokeObjectURL(u); } }
  const take: Take = { id, shotId: s.id, kind: o.kind, modelId: o.modelId, mediaId, mime: o.mime, posterId, duration, prompt: o.prompt, seed: o.seed ?? null, rating: 0, note: o.note ?? '', match, cost: o.cost, createdAt: Date.now() };
  E().edit((q) => ({ ...q, spent: q.spent + o.cost, takes: [...q.takes, take], shots: q.shots.map((x) => (x.id !== s.id ? x : { ...x, ...(o.kind === 'still' ? (o.which === 'last' ? { endframeTakeId: x.endframeTakeId ?? id } : { keyframeTakeId: x.keyframeTakeId ?? id }) : { circleTakeId: x.circleTakeId ?? id }) })) })); return take;
}
export const importTake = (shotId: string, f: File) => keep({ shotId, blob: f, mime: f.type, kind: f.type.startsWith('image') ? 'still' : 'video', modelId: 'import', prompt: '', cost: 0, note: f.name });

/* ---------- Boshqaruv signallari ---------- */
async function slotBlob(p: Project, s: Shot, r: RefSlot, m: ModelInfo, signal: AbortSignal, on: (u: number) => void): Promise<Blob | null> {
  const video = (pass: PassId) => { const min = m.durations[0]; const d = Math.max(s.duration, min); return renderPass(p, s, { pass, short: m.id === 'ltx-real' ? 720 : 640, min, signal, on, bitrate: Math.min(3_200_000, Math.floor((3.9 * 8e6 * 0.92) / d)) }).then((v) => v.blob); };
  if (r.mediaId) return (await mediaBlob(r.mediaId)) ?? null; if (r.kind === 'clay') return video('clay'); if (r.kind === 'pose') return video('pose'); if (r.kind === 'depth') return video('depth');
  if (r.kind === 'firstFrame' || r.kind === 'lastFrame') { const last = r.kind === 'lastFrame'; const id = last ? s.endframeTakeId : s.keyframeTakeId; const tk = id ? p.takes.find((x) => x.id === id) : undefined; if (tk && m.kind === 'video') return (await mediaBlob(tk.mediaId)) ?? null; return renderStill(p, s, last ? s.duration : 0, m.kind === 'image' ? 'clay' : 'film', 1080, false, 'image/jpeg'); } return null;
}
function cameraPath(p: Project, s: Shot): JobRequest['cameraPath'] { const n = 5; const o: NonNullable<JobRequest['cameraPath']> = []; for (let i = 0; i < n; i++) { const t = (s.duration * i) / (n - 1); const m = momentAt(p, s, t); o.push({ time: Math.round(t * 100) / 100, azimuth: Math.round(m.azimuth), elevation: Math.round(clamp(m.elev, -80, 80)), distance: Math.round(m.subjectDist * 100) / 100 }); } const a0 = o[0]!.azimuth; return o.map((x) => ({ ...x, azimuth: ((x.azimuth - a0 + 540) % 360) - 180 })); }

export interface ShootOpts { modelId: string; takes: number; resolution?: string; which?: 'first' | 'last' }
const explain = (e: unknown) => (e instanceof Error ? e.message : String(e));
const running = new Map<string, AbortController>(); export const isBusy = (shotId: string) => E().jobs.some((j) => j.shotId === shotId && j.state === 'running');

/** Bitta kadrni suratga oladi. Har bir dubl alohida ish; xato bo'lsa kadr va boshqa dubllar joyida qoladi. */
export async function shoot(shotId: string, o: ShootOpts): Promise<void> {
  const p = E().project; const orig = p.shots.find((x) => x.id === shotId); if (!orig) return; const m = modelById(o.modelId), id = uid('job'); const ac = new AbortController(); running.set(id, ac); const J = E().job; const cancel = () => { ac.abort(); J({ id, state: 'error', error: T('Bekor qilindi', 'Cancelled') }); }; J({ id, shotId, modelId: m.id, stage: T('Tayyorlanmoqda', 'Preparing'), progress: 0, state: 'running', cancel }); const name = `${slate(p, orig)}`;
  try {
    if (m.kind === 'local') { const v = await renderPass(p, orig, { pass: 'film', short: o.resolution === '1080p' ? 1080 : 720, signal: ac.signal, on: (u) => J({ id, progress: u, stage: T('Render qilinmoqda', 'Rendering') }) }); await keep({ shotId, blob: v.blob, mime: v.blob.type, kind: 'video', modelId: m.id, prompt: '', cost: 0, duration: v.duration }); J({ id, state: 'done', progress: 1 }); notify(T(`${name}: dubl tayyor`, `${name}: take ready`)); return; }
    if (!api.has('fal')) throw new Error(api.useApi.getState().server === 'offline' ? T("Server ulanmagan. Bu demo sahifada faqat Mizan Render ishlaydi.", 'No server connected. Only Mizan Render works on this demo page.') : T("fal kaliti kiritilmagan. Sozlamalardan qo'shing.", 'No fal key yet. Add it in Settings.'));
    const s = m.kind === 'image' && o.which === 'last' ? freeze(p, orig, orig.duration) : orig; const c = compile(p, s, m.id); const slots = [...c.images, ...c.videos]; const urls = new Map<RefSlot, string>();
    for (const [i, r] of slots.entries()) { const blob = await slotBlob(p, s, r, m, ac.signal, (u) => J({ id, stage: T(`Signal: ${r.label}`, `Signal: ${r.label}`), progress: ((i + u * 0.7) / slots.length) * 0.4 })); if (!blob) throw new Error(T(`${r.label} fayli topilmadi`, `File missing: ${r.label}`)); J({ id, stage: T('Yuklanmoqda', 'Uploading'), progress: ((i + 0.8) / slots.length) * 0.4 }); const ext = blob.type.split('/')[1]?.split(';')[0] ?? 'bin'; urls.set(r, await api.upload(blob, `${slug(`${name}-${r.kind}-${i}`)}.${ext}`, ac.signal)); }
    const U = (k: RefSlot['kind'], from: RefSlot[]) => from.filter((r) => r.kind === k).map((r) => urls.get(r)!); const F = U('firstFrame', c.images)[0], LF = U('lastFrame', c.images)[0]; const refs = c.images.filter((r) => r.kind === 'cast' || r.kind === 'place').map((r) => urls.get(r)!); const chars = p.cast.filter((x) => c.images.some((r) => r.ownerId === x.id)).map((x) => ({ name: x.name, images: c.images.filter((r) => r.ownerId === x.id).map((r) => urls.get(r)!) })); const dur = clamp(Math.ceil(s.duration), m.durations[0], m.durations[1]) || 1; const [clay] = U('clay', c.videos), [pose] = U('pose', c.videos), [depth] = U('depth', c.videos);
    const cost = estimateCost(m, s.duration); const one = async (n: number) => {
      const seed = Math.floor(Math.random() * 2 ** 31); const req: JobRequest = { modelId: m.id, prompt: c.text, negative: c.negative, duration: dur, aspect: p.aspect, resolution: o.resolution ?? m.defaultResolution, seed, audio: s.controls.audio, ...(clay && { clayVideo: clay }), ...(pose && { poseVideo: pose }), ...(depth && { depthVideo: depth }), ...(F && { firstFrame: F }), ...(LF && { lastFrame: LF }), ...(refs.length && { refImages: refs }), ...(chars.length && { characters: chars }), ...(m.id === 'h3-camera' && { cameraPath: cameraPath(p, s) }) };
      const jid = n === 0 ? id : uid('job'); if (n) J({ id: jid, shotId, modelId: m.id, stage: T('Navbatda', 'Queued'), progress: 0.4, state: 'running', cancel }); const q = await api.submitJob(req, ac.signal); const rec: Pending = { job: q.id, projectId: p.id, shotId, modelId: m.id, prompt: c.text, duration: s.duration, cost, kind: m.kind === 'image' ? 'still' : 'video', note: '', which: m.kind === 'image' ? (o.which ?? 'first') : null }; writePending([...readPending(), rec]); await follow(rec, jid, ac, seed, name);
    }; const res = await Promise.allSettled(Array.from({ length: Math.max(1, o.takes) }, (_, i) => one(i))); const bad = res.find((r) => r.status === 'rejected'); if (bad && res.every((r) => r.status === 'rejected')) throw (bad as PromiseRejectedResult).reason;
  } catch (e) { if (ac.signal.aborted || e instanceof Cancelled) { J({ id, state: 'error', error: T('Bekor qilindi', 'Cancelled') }); return; } J({ id, state: 'error', error: explain(e) }); notify(`${name}: ${explain(e)}`, 'error'); } finally { running.delete(id); }
}
async function follow(r: Pending, jid: string, ac: AbortController, seed: number | null, name: string) {
  const J = E().job; const t0 = Date.now(); const cancel = () => { ac.abort(); void api.cancelJob(r.job); forget(r.job); J({ id: jid, state: 'error', error: T('Bekor qilindi', 'Cancelled') }); }; J({ id: jid, shotId: r.shotId, modelId: r.modelId, state: 'running', stage: T('Navbatda', 'Queued'), progress: null, cancel });
  try { const d = await api.waitJob(r.job, (s) => J({ id: jid, stage: s.state === 'queued' ? T(`Navbatda${s.position ? `: ${s.position}` : ''}`, `Queued${s.position ? `: ${s.position}` : ''}`) : T(`Model ishlayapti, ${Math.round((Date.now() - t0) / 1000)} s`, `Model running, ${Math.round((Date.now() - t0) / 1000)} s`), progress: null }), ac.signal); J({ id: jid, stage: T('Dubl yuklab olinmoqda', 'Downloading take') }); const blob = await api.fetchMedia(d.url!); if (E().project.id === r.projectId) await keep({ shotId: r.shotId, blob, mime: d.mime ?? blob.type, kind: r.kind, modelId: r.modelId, prompt: r.prompt, seed: d.seed ?? seed, cost: r.cost, which: r.which }); forget(r.job); J({ id: jid, state: 'done', progress: 1 }); notify(T(`${name}: dubl tayyor`, `${name}: take ready`)); } catch (e) { if (e instanceof api.ApiFail && [404, 422].includes(e.status)) forget(r.job); if (!ac.signal.aborted) J({ id: jid, state: 'error', error: explain(e) }); throw e; }
}
/** Sahifa yangilanganda tugamagan ishlarni davom ettiradi */
export function resumeJobs() { const p = E().project; for (const r of readPending()) if (r.projectId === p.id) { const s = p.shots.find((x) => x.id === r.shotId); void follow(r, uid('job'), new AbortController(), null, s ? slate(p, s) : '').catch(() => undefined); } }

/** Tayyor dublga qo'shimcha ishlov: kattalashtirish, lab moslash, foley */
export async function runTool(take: Take, tool: 'upscale' | 'lipsync' | 'foley', audio?: Blob): Promise<void> {
  const p = E().project; const s = p.shots.find((x) => x.id === take.shotId); const id = uid('job'), ac = new AbortController(); const J = E().job; const label = { upscale: T('Kattalashtirish', 'Upscale'), lipsync: T('Lab moslash', 'Lip-sync'), foley: 'Foley' }[tool]; J({ id, shotId: take.shotId, modelId: take.modelId, stage: label, state: 'running', cancel: () => ac.abort() });
  try { if (!api.has('fal')) throw new Error(T('Bu vosita fal kaliti bilan ishlaydi.', 'This tool needs a fal key.')); const b = await mediaBlob(take.mediaId); if (!b) throw new Error(T('Dubl fayli topilmadi', 'Take file missing')); const videoUrl = await api.upload(b, 'take.mp4', ac.signal); const audioUrl = audio ? await api.upload(audio, 'voice.mp3', ac.signal) : undefined; const q = await api.submitTool({ tool, videoUrl, ...(audioUrl ? { audioUrl } : {}), prompt: s?.sound || undefined, duration: clamp(Math.ceil(take.duration), 1, 30) }); const d = await api.waitJob(q.id, () => undefined, ac.signal); const out = await api.fetchMedia(d.url!); await keep({ shotId: take.shotId, blob: out, mime: d.mime ?? out.type, kind: 'video', modelId: take.modelId, prompt: take.prompt, seed: take.seed, cost: 0, note: label }); J({ id, state: 'done' }); notify(`${label}: ${T('tayyor', 'done')}`); } catch (e) { J({ id, state: 'error', error: explain(e) }); if (!ac.signal.aborted) notify(explain(e), 'error'); }
}
/** Montaj uchun: hali dubli yo'q kadrlarni navbat bilan bepul render qiladi */
export async function renderMissing(on?: (i: number, n: number) => void) { const p = E().project; const l = p.shots.filter((s) => !s.circleTakeId); for (const [i, s] of l.entries()) { on?.(i, l.length); await shoot(s.id, { modelId: 'local-previz', takes: 1 }); } }
export const setCircle = (shotId: string, takeId: string | null) => patchShot(shotId, { circleTakeId: takeId });

/* ---------- Obraz varag'i ---------- */
/** Bitta obrazning old, chorak, yon va orqa ko'rinishi. Image modelga asos sifatida beriladi. */
export async function sheetBase(c: Character): Promise<Blob> {
  const p = E().project; const W = 1600, H = 900, w = W / 4; const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d')!; const t = document.createElement('canvas'); t.width = w; t.height = H; const tx = t.getContext('2d')!; const stage = { ...stageById('limbo').make(), props: [] };
  for (const [i, yaw] of [0, -45, -90, 180].entries()) { const s = newShot('sheet', { cast: [c], aspect: '9:16', sensorId: p.sensorId }, { label: '', size: 'WS', actors: [track(c.id, [key(0, 0, 0, yaw, 'relaxed')])], subject: c.id }); s.camera = { ...s.camera, shake: 0, tstop: 11, keys: [{ ...s.camera.keys[0]!, pos: [0, c.height * 0.55, 7], target: [0, c.height * 0.5, 0], focal: 72, roll: 0 }] }; engine().frame(s, 0.5, { stage, cast: [c], motion: [], sensorId: p.sensorId, aspect: '9:16', key: 'sheet' }, { pass: 'film', w, h: H }, tx); x.drawImage(t, i * w, 0); }
  return new Promise((r, j) => cv.toBlob((b) => (b ? r(b) : j(new Error('sheet'))), 'image/jpeg', 0.92));
}
export async function makeSheet(c: Character, modelId = 'nano-pro'): Promise<void> {
  const m = modelById(modelId); const id = uid('job'), ac = new AbortController(); const J = E().job; J({ id, shotId: '', modelId: m.id, stage: T(`${c.name}: obraz varag'i`, `${c.name}: character sheet`), state: 'running', cancel: () => ac.abort() });
  try { const first = await api.upload(await sheetBase(c), 'sheet.jpg', ac.signal); const refs: string[] = []; for (const r of c.refs.slice(0, m.maxRefs - 1)) { const b = await mediaBlob(r.id); if (b) refs.push(await api.upload(b, r.name, ac.signal)); }
    const prompt = `Image 1 is a layout of one person from four angles: front, three-quarter, side, back. Turn it into a photographic character sheet and keep the same four positions, height and framing. ${refs.length ? `Images 2 to ${refs.length + 1} show the face and wardrobe to match exactly. ` : ''}The person: ${identity(c)}. Even soft studio light, plain mid-grey background, natural skin texture, full body visible in all four views, identical face and clothes in every view. No text, no labels.`;
    const q = await api.submitJob({ modelId: m.id, prompt, duration: 1, aspect: '16:9', resolution: m.defaultResolution, seed: null, audio: false, firstFrame: first, ...(refs.length && { refImages: refs }) }, ac.signal); const d = await api.waitJob(q.id, () => undefined, ac.signal); const b = await api.fetchMedia(d.url!); const mid = await saveMedia(b); E().edit((x) => ({ ...x, spent: x.spent + m.price, cast: x.cast.map((k) => (k.id === c.id ? { ...k, refs: [{ id: mid, name: `${c.name} sheet`, kind: 'image', mime: b.type }, ...k.refs] } : k)) })); J({ id, state: 'done' });
  } catch (e) { J({ id, state: 'error', error: explain(e) }); throw e; }
}
