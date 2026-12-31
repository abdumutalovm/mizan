import type { Project, Scene, Shot } from '../../shared/types.ts';
import { parseCube, type Lut3 } from '../color/grade.ts';
import { mergeGrade } from '../color/grade.ts';
import { engine, webglOk, type FrameOpts, type World } from '../engine/engine.ts';
import { ratio } from '../film/optics.ts';
import { mediaBlob } from '../lib/media.ts';

/** Chizish navbati: bitta WebGL kontekst barcha ko'rinishlarga navbat bilan xizmat qiladi. */
export const hasGL = typeof document !== 'undefined' && webglOk();
type Job = () => void; const jobs = new Map<string, Job>(); let raf = 0;
export function schedule(key: string, f: Job) { jobs.set(key, f); if (!raf) raf = requestAnimationFrame(flush); }
function flush() { raf = 0; const l = [...jobs.entries()]; jobs.clear(); for (const [, f] of l) { try { f(); } catch (e) { console.error('[draw]', e); } } }
export const unschedule = (key: string) => jobs.delete(key);
export const world = (p: Project, sc: Scene): World => ({ stage: sc.stage, cast: p.cast, motion: p.motion, sensorId: p.sensorId, aspect: p.aspect, key: sc.id });

/* ---------- LUT ---------- */
const luts = new Map<string, Lut3 | null>(); export function lutFor(p: Project, id: string | null): Lut3 | null { if (!id) return null; const l = luts.get(id); if (l !== undefined) return l; luts.set(id, null); const m = p.luts.find((x) => x.id === id); if (m) void mediaBlob(m.mediaId).then(async (b) => { if (b) { luts.set(id, parseCube(await b.text())); bump(); } }).catch(() => undefined); return null; }
export const primeLut = (id: string, l: Lut3) => luts.set(id, l); const subs = new Set<() => void>(); export const onBump = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; }; const bump = () => subs.forEach((f) => f());
export const gradeOf = (p: Project, s: Shot) => mergeGrade(p.grade, s.grade);

/* ---------- Kichik rasmlar ---------- */
interface Thumb { stage: unknown; cast: unknown; grade: unknown; sg: unknown; aspect: string; sensor: string; motion: unknown; url: string }
const cache = new Map<string, Thumb>(); const queue: { id: string; run: () => void }[] = []; let busy = false; const keep = new Map<string, string>(); // shot vizual kaliti
const visual = new WeakMap<Shot, string>(); const vis = (s: Shot) => { let v = visual.get(s); if (!v) { v = JSON.stringify([s.camera, s.actors, s.duration]); visual.set(s, v); } return v; };
function pump() { if (busy) return; const j = queue.shift(); if (!j) return; busy = true; const go = () => { const t0 = performance.now(); try { j.run(); } finally { /* sekin videokartada tanaffus uzayadi: tugmalar bosilaveradi */ const rest = Math.min(500, Math.max(12, (performance.now() - t0) * 0.6)); setTimeout(() => { busy = false; pump(); }, rest); } }; if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 400 }); else setTimeout(go, 30); }
/** Kadrning kichik rasmini beradi; tayyor bo'lmasa navbatga qo'yadi va keyin cb chaqiriladi */
export function thumb(p: Project, s: Shot, cb: (url: string) => void, pass: FrameOpts['pass'] = 'film', u = 0.5): string | null {
  if (!hasGL) return null; const sc = p.scenes.find((x) => x.id === s.sceneId); if (!sc) return null; const id = `${s.id}|${pass}|${u}`; const c = cache.get(id), v = vis(s); if (c && keep.get(id) === v && c.stage === sc.stage && c.cast === p.cast && c.grade === p.grade && c.sg === s.grade && c.aspect === p.aspect && c.sensor === p.sensorId && c.motion === p.motion) return c.url;
  const run = () => { const r = ratio(p.aspect); const w = r >= 1 ? 480 : Math.round(480 * r), h = Math.round(w / r); const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d'); if (!ctx) return; engine().frame(s, s.duration * u, world(p, sc), { pass, w, h, fast: true, ...(pass === 'film' ? { grade: gradeOf(p, s), lut: lutFor(p, gradeOf(p, s).lutId) } : {}) }, ctx); const url = cv.toDataURL('image/jpeg', 0.82); cache.set(id, { stage: sc.stage, cast: p.cast, grade: p.grade, sg: s.grade, aspect: p.aspect, sensor: p.sensorId, motion: p.motion, url }); keep.set(id, v); cb(url); };
  const i = queue.findIndex((q) => q.id === id); if (i >= 0) queue[i] = { id, run }; else queue.push({ id, run }); pump(); return c?.url ?? null;
}
