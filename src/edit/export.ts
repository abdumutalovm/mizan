import { ALL_FORMATS, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec, Input, Mp4OutputFormat, Output, WebMOutputFormat, type VideoCodec } from 'mediabunny';
import type { Project, Shot } from '../../shared/types.ts';
import { mixdown } from '../audio/mix.ts';
import { engine, type PassId } from '../engine/engine.ts';
import { ratio } from '../film/optics.ts';
import { mediaBlob, mediaUrl } from '../lib/media.ts';
import { gradeOf, lutFor, world } from '../ui/draw.ts';
import { renderProgram } from './program.ts';
import { frameAt, place, totalLength } from './timeline.ts';

/** Kadrma-kadr eksport (WebCodecs). Real vaqtga bog'liq emas: sekin kompyuterda ham bitta kadr ham tushib qolmaydi. */
export class Cancelled extends Error { constructor() { super('Bekor qilindi'); } }
export interface VideoOut { blob: Blob; ext: 'mp4' | 'webm'; codec: string; duration: number }
const even = (v: number) => Math.max(16, Math.round(v / 2) * 2);
export function dims(p: Pick<Project, 'aspect'>, short: number): [number, number] { const r = ratio(p.aspect); return r >= 1 ? [even(short * Math.min(r, 16 / 9)), even((short * Math.min(r, 16 / 9)) / r)] : [even(short), even(short / r)]; }
export async function pickCodec(w: number, h: number, bitrate: number): Promise<{ codec: VideoCodec; mp4: boolean } | null> { if (typeof VideoEncoder === 'undefined') return null; const a = await getFirstEncodableVideoCodec(['avc', 'hevc'], { width: w, height: h, bitrate }).catch(() => null); if (a) return { codec: a, mp4: true }; const b = await getFirstEncodableVideoCodec(['vp9', 'vp8', 'av1'], { width: w, height: h, bitrate }).catch(() => null); return b ? { codec: b, mp4: false } : null; }

async function encode(cv: HTMLCanvasElement, fps: number, frames: number, bitrate: number, draw: (i: number) => void | Promise<void>, audio: AudioBuffer | null, on?: (u: number) => void, signal?: AbortSignal): Promise<VideoOut> {
  const pick = await pickCodec(cv.width, cv.height, bitrate); if (!pick) throw new Error("Bu brauzer video kodlashni (WebCodecs) qo'llamaydi. Chrome yoki Edge'ning yangi versiyasidan foydalaning."); const target = new BufferTarget(); const out = new Output({ format: pick.mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target }); const vs = new CanvasSource(cv, { codec: pick.codec, bitrate, keyFrameInterval: 1 }); out.addVideoTrack(vs, { frameRate: fps });
  let as: AudioBufferSource | null = null; if (audio) { const ac = await getFirstEncodableAudioCodec(pick.mp4 ? ['aac', 'opus'] : ['opus', 'vorbis'], { numberOfChannels: 2, sampleRate: audio.sampleRate, bitrate: 192_000 }).catch(() => null); if (ac) { as = new AudioBufferSource({ codec: ac, bitrate: 192_000 }); out.addAudioTrack(as); } }
  try { await out.start(); if (as && audio) { await as.add(audio); as.close(); } let last = performance.now(); for (let i = 0; i < frames; i++) { if (signal?.aborted) throw new Cancelled(); await draw(i); await vs.add(i / fps, 1 / fps); if (performance.now() - last > 40) { on?.((i + 1) / frames); await new Promise((r) => setTimeout(r, 0)); last = performance.now(); } } vs.close(); await out.finalize(); on?.(1); } catch (e) { await out.cancel().catch(() => undefined); throw e; }
  if (!target.buffer) throw new Error("Video fayl yozilmadi"); const ext = pick.mp4 ? 'mp4' : 'webm'; return { blob: new Blob([target.buffer], { type: `video/${ext}` }), ext, codec: pick.codec, duration: frames / fps };
}

export interface PassOpts { pass: PassId; short?: number; bitrate?: number; graded?: boolean; min?: number; signal?: AbortSignal; on?: (u: number) => void; size?: [number, number] }
/** Bitta kadrni bitta qatlamda video qiladi: boshqaruv signali yoki bepul "Mizan Render" dubli */
export async function renderPass(p: Project, s: Shot, o: PassOpts): Promise<VideoOut> {
  const sc = p.scenes.find((x) => x.id === s.sceneId); if (!sc) throw new Error('Sahna topilmadi'); const [w, h] = o.size ?? dims(p, o.short ?? 720); const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d', { alpha: false })!; const dur = Math.max(s.duration, o.min ?? 0); const frames = Math.max(2, Math.round(dur * p.fps)); const g = gradeOf(p, s);
  return encode(cv, p.fps, frames, o.bitrate ?? (o.pass === 'film' ? 9_000_000 : 3_200_000), (i) => { engine().frame(s, Math.min(i / p.fps, s.duration), world(p, sc), { pass: o.pass, w, h, ...(o.graded ? { grade: g, lut: lutFor(p, g.lutId) } : {}) }, x); }, null, o.on, o.signal);
}
/** Bitta lahzani rasm qilib beradi */
export async function renderStill(p: Project, s: Shot, t: number, pass: PassId, short = 1080, graded = false, type = 'image/png'): Promise<Blob> { const sc = p.scenes.find((x) => x.id === s.sceneId)!; const [w, h] = dims(p, short); const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = gradeOf(p, s); engine().frame(s, t, world(p, sc), { pass, w, h, still: true, ...(graded ? { grade: g, lut: lutFor(p, g.lutId) } : {}) }, cv.getContext('2d')!); return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('Rasm yaratilmadi'))), type, 0.92)); }

export interface FilmOpts { short: number; titles: boolean; audio: boolean; quality: 'draft' | 'high' | 'master'; signal?: AbortSignal; on?: (u: number, label: string) => void }
export async function exportFilm(p: Project, o: FilmOpts): Promise<VideoOut> {
  const list = place(p), total = totalLength(p); if (!list.length) throw new Error("Montajda kadr yo'q"); const [w, h] = dims(p, o.short); const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d', { alpha: false })!; await document.fonts?.ready;
  o.on?.(0, 'Tovush yig\'ilmoqda'); const audio = o.audio ? await mixdown(p, total) : null; const sinks = new Map<string, CanvasSink>(), imgs = new Map<string, HTMLImageElement>(), now = new Map<string, HTMLCanvasElement | OffscreenCanvas>(); const open: Input[] = [];
  for (const q of list) { const t = q.take; if (!t) continue; if (t.kind === 'still') { if (imgs.has(t.id)) continue; const u = await mediaUrl(t.mediaId); if (u) { const im = new Image(); im.src = u; await im.decode().catch(() => undefined); imgs.set(t.id, im); } } else { const b = await mediaBlob(t.mediaId); if (!b) continue; const input = new Input({ source: new BlobSource(b), formats: ALL_FORMATS }); open.push(input); const tr = await input.getPrimaryVideoTrack(); if (tr && (await tr.canDecode())) sinks.set(q.clip.id, new CanvasSink(tr, { poolSize: 2 })); } }
  const bpp = { draft: 0.07, high: 0.13, master: 0.24 }[o.quality]; const frames = Math.max(1, Math.round(total * p.fps));
  try { return await encode(cv, p.fps, frames, Math.round(w * h * p.fps * bpp), async (i) => { const t = Math.min(i / p.fps, total - 1e-4); for (const l of frameAt(list, t).layers) { const s = sinks.get(l.placed.clip.id); if (s) { const c = await s.getCanvas(l.local); if (c) now.set(l.placed.clip.id, c.canvas); } } renderProgram(x, p, list, t, (q) => (q.take!.kind === 'still' ? (imgs.get(q.take!.id) ?? null) : (now.get(q.clip.id) ?? null)), { titles: o.titles }); }, audio, (u) => o.on?.(u, 'Kadrlar yozilmoqda'), o.signal); } finally { for (const i of open) i.dispose(); }
}
