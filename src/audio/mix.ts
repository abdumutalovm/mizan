import type { AudioClip, Project } from '../../shared/types.ts';
import { place } from '../edit/timeline.ts';
import { mediaBlob } from '../lib/media.ts';
import { synth } from './synth.ts';

/** Bitta mikser jonli tinglash va eksport uchun: eshitganingiz faylga aynan shunday yoziladi. */
let ctx: AudioContext | null = null; export const audioCtx = () => (ctx ??= new AudioContext());
const cache = new Map<string, Promise<AudioBuffer | null>>(); const SR = 44100;
const k = (c: Pick<AudioClip, 'source'>, sec = 0) => (c.source.type === 'media' ? `m:${c.source.id}` : `s:${c.source.preset}:${c.source.seed}:${Math.ceil(sec)}`);
const make = (n: number) => new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: SR });
async function decode(id: string): Promise<AudioBuffer | null> { const b = await mediaBlob(id); if (!b) return null; try { return await new OfflineAudioContext(2, 1, SR).decodeAudioData(await b.arrayBuffer()); } catch { return null; } }
export function bufferFor(c: Pick<AudioClip, 'source' | 'duration' | 'offset'>): Promise<AudioBuffer | null> { const sec = c.duration + c.offset, key = k(c, sec); let p = cache.get(key); if (!p) { const s = c.source; p = s.type === 'media' ? decode(s.id) : Promise.resolve().then(() => { const [l, r] = synth(s.preset, s.seed, Math.ceil(sec), SR); const b = make(l.length); b.copyToChannel(l as Float32Array<ArrayBuffer>, 0); b.copyToChannel(r as Float32Array<ArrayBuffer>, 1); return b; }); cache.set(key, p); } return p; }
export const dropAudio = (mediaId: string) => cache.delete(`m:${mediaId}`);

interface Item { buffer: AudioBuffer; start: number; offset: number; duration: number; gain: number; fadeIn: number; fadeOut: number; rate: number; duck: boolean; voice: boolean }
/** Montajdagi barcha tovushlarni tayyorlaydi (dublning o'z ovozi ham kiradi) */
export async function collect(p: Project): Promise<Item[]> {
  const o: Item[] = []; const jobs = p.cut.audio.map(async (c) => { const buffer = await bufferFor(c); if (buffer) o.push({ buffer, start: c.start, offset: c.offset, duration: Math.min(c.duration, buffer.duration - c.offset), gain: c.gain, fadeIn: c.fadeIn, fadeOut: c.fadeOut, rate: 1, duck: p.cut.duckMusic && c.track === 'music', voice: c.track === 'dialogue' }); });
  for (const x of place(p)) if (x.take?.kind === 'video' && x.clip.volume > 0) { const id = x.take.mediaId; const key = `m:${id}`; let q = cache.get(key); if (!q) { q = decode(id); cache.set(key, q); } jobs.push(q.then((buffer) => { if (buffer) o.push({ buffer, start: x.start, offset: x.clip.in, duration: Math.min(x.length, (buffer.duration - x.clip.in) / x.clip.speed), gain: x.clip.volume, fadeIn: Math.max(0.02, x.overlap), fadeOut: 0.03, rate: x.clip.speed, duck: false, voice: (x.shot?.dialogue.length ?? 0) > 0 }); })); } await Promise.all(jobs); return o.filter((x) => x.duration > 0.02);
}
/** Ovozlarni kontekstga joylaydi. from = montaj vaqti, at = kontekst vaqti */
export function connect(c: BaseAudioContext, items: Item[], from: number, at: number, dest: AudioNode): () => void {
  const src: AudioBufferSourceNode[] = []; const voices = items.filter((x) => x.voice).map((x) => [x.start, x.start + x.duration] as const).sort((a, b) => a[0] - b[0]); const when = (t: number) => Math.max(at, at + (t - from));
  for (const x of items) {
    const end = x.start + x.duration; if (end <= from + 0.005) continue; const skip = Math.max(0, from - x.start); const s = c.createBufferSource(); s.buffer = x.buffer; s.playbackRate.value = x.rate; const g = c.createGain(); const t0 = Math.max(x.start, from); const G = g.gain; const lvl = (t: number) => x.gain * Math.min(1, x.fadeIn > 0 ? (t - x.start) / x.fadeIn : 1, x.fadeOut > 0 ? (end - t) / x.fadeOut : 1);
    G.setValueAtTime(Math.max(0, lvl(t0)), when(t0)); if (x.fadeIn > 0 && x.start + x.fadeIn > t0) G.linearRampToValueAtTime(x.gain, when(x.start + x.fadeIn)); if (x.fadeOut > 0) { const f = Math.max(end - x.fadeOut, t0, x.start + x.fadeIn); G.setValueAtTime(lvl(f), when(f)); G.linearRampToValueAtTime(0, when(end)); } let tail: AudioNode = g; s.connect(g);
    if (x.duck && voices.length) { const d = c.createGain(); d.gain.setValueAtTime(1, at); let last = -1; for (const [a, b] of voices) { if (b < from) continue; const a0 = Math.max(a - 0.25, last, from); d.gain.setTargetAtTime(0.32, when(a0), 0.09); d.gain.setTargetAtTime(1, when(b + 0.15), 0.28); last = b + 0.15; } g.connect(d); tail = d; } tail.connect(dest); s.start(when(t0), x.offset + skip * x.rate, (end - t0) * x.rate); src.push(s);
  }
  return () => { for (const s of src) { try { s.stop(); } catch { /* boshlanmagan */ } s.disconnect(); } };
}
const master = (c: BaseAudioContext) => { const l = c.createDynamicsCompressor(); l.threshold.value = -5; l.ratio.value = 12; l.attack.value = 0.003; l.release.value = 0.2; l.knee.value = 4; l.connect(c.destination); return l; };
export interface Live { stop: () => void; now: () => number; level: () => number }
/** Jonli tinglash; vaqt audio soatidan olinadi, shuning uchun tasvir va tovush ajralmaydi */
export async function playLive(p: Project, from: number): Promise<Live> { const c = audioCtx(); if (c.state !== 'running') await Promise.race([c.resume(), new Promise((r) => setTimeout(r, 400))]); const items = await collect(p); const m = master(c), an = c.createAnalyser(); an.fftSize = 512; const bus = c.createGain(); bus.connect(m); bus.connect(an); const running = c.state === 'running'; const at = c.currentTime + 0.06, w0 = performance.now(); const stop = running ? connect(c, items, from, at, bus) : () => undefined; const d = new Float32Array(512); return { stop: () => { stop(); bus.disconnect(); }, now: () => (running ? Math.max(from, from + c.currentTime - at) : from + (performance.now() - w0) / 1000), level: () => { an.getFloatTimeDomainData(d); let q = 0; for (const v of d) q = Math.max(q, Math.abs(v)); return q; } }; }
export async function mixdown(p: Project, length: number, sr = 48000): Promise<AudioBuffer | null> { const items = await collect(p); if (!items.length || length <= 0) return null; const c = new OfflineAudioContext(2, Math.ceil(length * sr), sr); connect(c, items, 0, 0, master(c)); return c.startRendering(); }
/** To'lqin ko'rinishi uchun cho'qqilar */
export function peaks(b: AudioBuffer, from: number, to: number, n: number): number[] { const d = b.getChannelData(0), a = Math.floor(from * b.sampleRate), z = Math.min(d.length, Math.floor(to * b.sampleRate)); const st = Math.max(1, (z - a) / n); const o: number[] = []; for (let i = 0; i < n; i++) { let m = 0; const s = Math.floor(a + i * st), e = Math.min(z, Math.floor(a + (i + 1) * st)); const inc = Math.max(1, Math.floor((e - s) / 40)); for (let j = s; j < e; j += inc) m = Math.max(m, Math.abs(d[j]!)); o.push(m); } return o; }
