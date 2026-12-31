import type { Clip, Cut, Project, Shot, Take } from '../../shared/types.ts';
import { clamp } from '../lib/util.ts';

/** Montaj matematikasi. Brauzerga bog'liq emas: pleyer, eksport, EDL va testlar shu funksiyalardan foydalanadi. */
export interface Placed { clip: Clip; index: number; start: number; end: number; length: number; overlap: number; shot: Shot | null; take: Take | null }
export const clipLen = (c: Clip) => Math.max(0.04, (c.out - c.in) / c.speed);

/** Kesimlar ketma-ket joylashadi; eriish (dissolve) oldingi kesim ustiga chiqadi. */
export function place(p: Project): Placed[] {
  let t = 0; const o: Placed[] = []; for (const [i, c] of p.cut.clips.entries()) { const length = clipLen(c); const prev = o[i - 1]; const overlap = prev && c.transition === 'dissolve' ? Math.min(c.transitionLen, length * 0.9, prev.length * 0.9) : 0; const start = t - overlap; const shot = p.shots.find((s) => s.id === c.shotId) ?? null; const id = c.takeId ?? shot?.circleTakeId ?? null; o.push({ clip: c, index: i, start, end: start + length, length, overlap, shot, take: id ? (p.takes.find((x) => x.id === id) ?? null) : null }); t = start + length; } return o;
}
export const cutLength = (p: Project) => { const l = place(p); const v = l.length ? l[l.length - 1]!.end : 0; return Math.max(v, 0); };
export const totalLength = (p: Project) => Math.max(cutLength(p), ...p.cut.titles.map((x) => x.start + x.duration), 0);

/** Bitta kadr uchun qatlamlar: pastdan yuqoriga, shaffofligi bilan */
export interface Layer { placed: Placed; local: number; alpha: number }
export interface FrameAt { layers: Layer[]; black: number; white: number }
export function frameAt(list: Placed[], t: number): FrameAt {
  const act = list.filter((x) => t >= x.start - 1e-6 && t < x.end - 1e-6); const out: FrameAt = { layers: [], black: 0, white: 0 }; const last = act.length ? act : list.length && Math.abs(t - list[list.length - 1]!.end) < 1e-3 ? [list[list.length - 1]!] : [];
  for (const x of last) {
    const rel = clamp(t - x.start, 0, x.length), c = x.clip; const local = clamp(c.in + rel * c.speed, 0, c.out); let alpha = 1; const n = c.transitionLen;
    if (c.transition === 'dissolve' && x.overlap > 0) alpha = clamp(rel / x.overlap, 0, 1); if (c.transition === 'fadeIn' && n > 0) out.black = Math.max(out.black, 1 - clamp(rel / n, 0, 1)); if (c.transition === 'dipWhite' && n > 0) out.white = Math.max(out.white, 1 - clamp(rel / n, 0, 1)); if (c.transition === 'fadeOut' && n > 0) out.black = Math.max(out.black, clamp((rel - (x.length - n)) / n, 0, 1)); out.layers.push({ placed: x, local, alpha });
  } return out;
}

/** Kadrlardan yangi montaj: tartib bo'yicha, har biri to'liq uzunlikda */
export function assemble(p: Project, uid: (p?: string) => string): Cut { const shots = p.scenes.flatMap((sc) => p.shots.filter((s) => s.sceneId === sc.id)); return { ...p.cut, clips: shots.map((s, i) => { const old = p.cut.clips.find((c) => c.shotId === s.id); return old ? { ...old, out: Math.min(old.out, s.duration) > old.in ? Math.min(old.out, s.duration) : s.duration } : { id: uid('cl'), shotId: s.id, takeId: null, in: 0, out: s.duration, speed: 1, transition: i === 0 ? 'fadeIn' : 'cut', transitionLen: i === 0 ? 0.8 : 0, volume: 1 }; }) }; }
/** Kesimni t nuqtada ikkiga bo'ladi */
export function splitAt(p: Project, t: number, uid: (p?: string) => string): Cut | null { const x = place(p).find((q) => t > q.start + 0.1 && t < q.end - 0.1); if (!x) return null; const at = x.clip.in + (t - x.start) * x.clip.speed; const a: Clip = { ...x.clip, out: at, ...(x.clip.transition === 'fadeOut' ? { transition: 'cut' as const, transitionLen: 0 } : {}) }, b: Clip = { ...x.clip, id: uid('cl'), in: at, transition: x.clip.transition === 'fadeOut' ? 'fadeOut' : 'cut', transitionLen: x.clip.transition === 'fadeOut' ? x.clip.transitionLen : 0 }; const clips = [...p.cut.clips]; clips.splice(x.index, 1, a, b); return { ...p.cut, clips }; }
export const move = <X>(a: X[], from: number, to: number): X[] => { const o = [...a]; const [x] = o.splice(from, 1); o.splice(clamp(to, 0, o.length), 0, x!); return o; };
