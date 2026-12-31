import * as THREE from 'three';
import type { Aspect, Project, Take, TitleClip } from '../../shared/types.ts';
import { engine } from '../engine/engine.ts';
import { mediaUrl, mediaUrlNow } from '../lib/media.ts';
import { clamp } from '../lib/util.ts';
import { gradeOf, lutFor, world } from '../ui/draw.ts';
import { frameAt, type Placed } from './timeline.ts';

/** Dastur monitori: montajning t vaqtdagi kadrini chizadi. Pleyer ham, eksport ham shu funksiyani chaqiradi. */
export type Source = (x: Placed, local: number) => CanvasImageSource | null;
interface Buf { c: HTMLCanvasElement; x: CanvasRenderingContext2D; tex: THREE.CanvasTexture }
const bufs: Buf[] = []; function buf(i: number, w: number, h: number): Buf { let b = bufs[i]; if (!b || b.c.width !== w || b.c.height !== h) { b?.tex.dispose(); const c = document.createElement('canvas'); c.width = w; c.height = h; const tex = new THREE.CanvasTexture(c); tex.generateMipmaps = false; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.colorSpace = THREE.NoColorSpace; b = { c, x: c.getContext('2d')!, tex }; bufs[i] = b; } return b; }
const sizeOf = (s: CanvasImageSource): [number, number] => (s instanceof HTMLVideoElement ? [s.videoWidth, s.videoHeight] : s instanceof HTMLImageElement ? [s.naturalWidth, s.naturalHeight] : s instanceof VideoFrame ? [s.displayWidth, s.displayHeight] : [Number((s as HTMLCanvasElement).width), Number((s as HTMLCanvasElement).height)]);
/** Tasvirni kadrga to'liq yopib, markazdan kesib chizadi */
export function cover(x: CanvasRenderingContext2D, s: CanvasImageSource, w: number, h: number) { const [a, b] = sizeOf(s); if (!a || !b) return; const k = Math.max(w / a, h / b); x.drawImage(s, (w - a * k) / 2, (h - b * k) / 2, a * k, b * k); }
/** Tashqi tasvirga (dubl) rang monitorini qo'llaydi */
export function gradeSource(x: CanvasRenderingContext2D, s: CanvasImageSource, p: Project, g: ReturnType<typeof gradeOf>, w: number, h: number, time: number, split?: number) { const b = buf(0, w, h); b.x.fillStyle = '#000'; b.x.fillRect(0, 0, w, h); cover(b.x, s, w, h); b.tex.needsUpdate = true; engine().gradeImage(b.tex, g, { w, h, time, lut: lutFor(p, g.lutId), split }, x); }

export function renderProgram(x: CanvasRenderingContext2D, p: Project, list: Placed[], t: number, get: Source, o: { fast?: boolean; titles?: boolean } = {}) {
  const w = x.canvas.width, h = x.canvas.height; x.globalAlpha = 1; x.fillStyle = '#000'; x.fillRect(0, 0, w, h); const f = frameAt(list, t);
  for (const l of f.layers) {
    const { shot, take } = l.placed; if (!shot) continue; const sc = p.scenes.find((s) => s.id === shot.sceneId); const src = take ? get(l.placed, l.local) : null; const g = gradeOf(p, shot); const lb = l.alpha < 1 ? buf(1, w, h) : null; const dst = lb ? lb.x : x;
    if (src) gradeSource(dst, src, p, g, w, h, t); else if (sc) engine().frame(shot, clamp(l.local, 0, shot.duration), world(p, sc), { pass: 'film', w, h, grade: g, lut: lutFor(p, g.lutId), fast: o.fast }, dst); if (lb) { x.globalAlpha = l.alpha; x.drawImage(lb.c, 0, 0); x.globalAlpha = 1; }
  }
  if (f.black > 0) { x.fillStyle = `rgba(0,0,0,${f.black})`; x.fillRect(0, 0, w, h); } if (f.white > 0) { x.fillStyle = `rgba(255,255,255,${f.white})`; x.fillRect(0, 0, w, h); } if (o.titles !== false) for (const q of p.cut.titles) if (t >= q.start && t < q.start + q.duration) drawTitle(x, q, t, p.aspect);
}
function wrap(x: CanvasRenderingContext2D, s: string, max: number): string[] { const o: string[] = []; for (const para of s.split('\n')) { let l = ''; for (const w of para.split(' ')) { const n = l ? `${l} ${w}` : w; if (l && x.measureText(n).width > max) { o.push(l); l = w; } else l = n; } o.push(l); } return o; }
export function drawTitle(x: CanvasRenderingContext2D, q: TitleClip, t: number, _a: Aspect) {
  const w = x.canvas.width, h = x.canvas.height, u = t - q.start; const fade = q.style === 'subtitle' ? 0.08 : Math.min(0.7, q.duration / 3); const a = clamp(Math.min(u / fade, (q.duration - u) / fade), 0, 1); x.save(); x.globalAlpha = a; const s = Math.min(h, w * 0.62); x.textBaseline = 'alphabetic';
  if (q.style === 'title') { const f = s * 0.115; x.font = `750 ${f}px "Archivo Variable", Archivo, sans-serif`; x.textAlign = 'center'; x.fillStyle = '#f4f1ea'; x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = f * 0.35; if ('letterSpacing' in x) x.letterSpacing = `${f * 0.01}px`; const l = wrap(x, q.text, w * 0.84); l.forEach((s0, i) => x.fillText(s0, w / 2, h / 2 + f * 0.34 + (i - (l.length - 1) / 2) * f * 1.12)); }
  else if (q.style === 'lower') { const f = s * 0.052; x.font = `600 ${f}px "Archivo Variable", Archivo, sans-serif`; x.textAlign = 'left'; x.fillStyle = '#f4f1ea'; x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = f * 0.3; wrap(x, q.text, w * 0.6).forEach((s0, i) => x.fillText(s0, w * 0.06, h * 0.86 + i * f * 1.2)); }
  else { const f = s * 0.05; x.font = `560 ${f}px "Archivo Variable", Archivo, sans-serif`; x.textAlign = 'center'; const l = wrap(x, q.text, w * 0.8); l.forEach((s0, i) => { const y = h * 0.935 - (l.length - 1 - i) * f * 1.25; x.lineJoin = 'round'; x.lineWidth = f * 0.16; x.strokeStyle = 'rgba(0,0,0,.78)'; x.strokeText(s0, w / 2, y); x.fillStyle = '#fff'; x.fillText(s0, w / 2, y); }); } x.restore();
}

/** Jonli pleyer uchun video va rasm manbalari havzasi */
export class LiveSources {
  private vids = new Map<string, HTMLVideoElement>(); private imgs = new Map<string, HTMLImageElement>(); constructor(private redraw: () => void) {}
  private async load(t: Take) { const u = await mediaUrl(t.mediaId); if (!u) return; if (t.kind === 'still') { const i = new Image(); this.imgs.set(t.id, i); i.onload = this.redraw; i.src = u; } }
  get(playing: boolean): Source {
    return (x, local) => {
      const t = x.take!; if (t.kind === 'still') { const i = this.imgs.get(t.id); if (!i) { void this.load(t); return null; } return i.complete && i.naturalWidth ? i : null; } const key = x.clip.id; let v = this.vids.get(key); const url = mediaUrlNow(t.mediaId); if (!url) { void mediaUrl(t.mediaId).then((u) => u && this.redraw()); return null; }
      if (!v || v.dataset.take !== t.id) { v?.pause(); v = document.createElement('video'); v.dataset.take = t.id; v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url; v.onseeked = v.onloadeddata = this.redraw; this.vids.set(key, v); }
      v.playbackRate = clamp(x.clip.speed, 0.1, 8); if (playing) { if (Math.abs(v.currentTime - local) > 0.18) v.currentTime = local; if (v.paused) void v.play().catch(() => undefined); } else { if (!v.paused) v.pause(); if (Math.abs(v.currentTime - local) > 0.02 && !v.seeking) v.currentTime = local; } return v.readyState >= 2 ? v : null;
    };
  }
  idle(active: Set<string>) { for (const [k, v] of this.vids) if (!active.has(k) && !v.paused) v.pause(); }
  dispose() { for (const v of this.vids.values()) { v.pause(); v.removeAttribute('src'); v.load(); } this.vids.clear(); this.imgs.clear(); }
}
