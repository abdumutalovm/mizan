import { edgeMatch, toPercent } from '../src/lib/generate.ts';
import { describe, expect, it } from 'vitest';
import type { Project } from '../shared/types.ts';
import { sampleProject } from '../src/film/sample.ts';
import { assemble, clipLen, cutLength, frameAt, move, place, splitAt } from '../src/edit/timeline.ts';
import { frameSize, toCsv, toEdl, toFcpxml, toSrt } from '../src/edit/formats.ts';
import { bakeLut, defaultGrade, gradeColor, parseCube, sampleLut, STOCKS, writeCube } from '../src/color/grade.ts';
import { PRESETS, presetFor, synth } from '../src/audio/synth.ts';
import { checkProject, mediaIds, pack } from '../src/lib/bundle.ts';
import { poseFromLandmarks, steady } from '../src/lib/mocap.ts';
import { pdfFromJpegs } from '../src/film/pdf.ts';
import { ASPECTS, ratio } from '../src/film/optics.ts';
import { uid, uzType } from '../src/lib/util.ts';

const tcFrames = (s: string, fps: number) => { const [h, m, q, f] = s.split(':').map(Number); return ((h! * 60 + m!) * 60 + q!) * fps + f!; };
describe('montaj', () => {
  const p = sampleProject();
  it('kesimlar uzluksiz, eriish ustma-ust', () => { const l = place(p); for (let i = 1; i < l.length; i++) expect(l[i]!.start).toBeCloseTo(l[i - 1]!.end - l[i]!.overlap, 5); expect(cutLength(p)).toBeCloseTo(l.reduce((a, x) => a + x.length - x.overlap, 0), 5); });
  it('har lahzada tasvir bor', () => { const l = place(p); for (let t = 0; t < cutLength(p); t += 0.037) { const f = frameAt(l, t); expect(f.layers.length, String(t)).toBeGreaterThan(0); for (const x of f.layers) { expect(x.local).toBeGreaterThanOrEqual(0); expect(x.local).toBeLessThanOrEqual(x.placed.clip.out + 1e-6); expect(x.alpha).toBeGreaterThanOrEqual(0); expect(x.alpha).toBeLessThanOrEqual(1); } } expect(frameAt(l, 0).black).toBeGreaterThan(0.9); expect(frameAt(l, cutLength(p)).black).toBeGreaterThan(0.95); });
  it('kesish umumiy uzunlikni o\'zgartirmaydi', () => { const c = splitAt(p, 6.2, uid)!; const q: Project = { ...p, cut: c }; expect(c.clips.length).toBe(p.cut.clips.length + 1); expect(cutLength(q)).toBeCloseTo(cutLength(p), 5); expect(new Set(c.clips.map((x) => x.id)).size).toBe(c.clips.length); expect(splitAt(p, 0.01, uid)).toBeNull(); });
  it('tezlik', () => expect(clipLen({ ...p.cut.clips[0]!, in: 0, out: 4, speed: 2 })).toBe(2));
  it('qayta yig\'ish mavjud kesimni saqlaydi', () => { const c = assemble({ ...p, cut: { ...p.cut, clips: [{ ...p.cut.clips[2]!, in: 0.5 }] } }, uid); expect(c.clips.length).toBe(p.shots.length); expect(c.clips.find((x) => x.shotId === p.cut.clips[2]!.shotId)!.in).toBe(0.5); });
  it('tartib', () => { expect(move([1, 2, 3, 4], 0, 2)).toEqual([2, 3, 1, 4]); expect(move([1, 2, 3], 2, 0)).toEqual([3, 1, 2]); });
});
describe('almashinuv formatlari', () => {
  const p = sampleProject();
  it('EDL: har hodisada manba va yozuv uzunligi teng, yozuv uzluksiz', () => { const ev = toEdl(p).split('\r\n').filter((l) => /^\d{3} {2}/.test(l)).map((l) => l.match(/\d\d:\d\d:\d\d:\d\d/g)!.map((x) => tcFrames(x, p.fps))); expect(ev.length).toBeGreaterThanOrEqual(p.cut.clips.length); let last: number | null = null; for (const [a, b, c, d] of ev) { expect(Math.abs((b! - a!) - (d! - c!))).toBeLessThanOrEqual(1); if (last !== null) expect(Math.abs(c! - last)).toBeLessThanOrEqual(Math.round(p.fps * 1.6)); last = d!; } });
  it('FCPXML: to\'g\'ri XML, vaqtlar kadrga teng', () => { const x = toFcpxml({ ...p, title: 'A & B <"x">' }); expect(x).toContain('A &amp; B &lt;'); const open: string[] = []; for (const m of x.replace(/<\?.*?\?>|<!.*?>/g, '').matchAll(/<(\/?)([\w-]+)[^>]*?(\/?)>/g)) { if (m[1]) expect(open.pop()).toBe(m[2]); else if (!m[3]) open.push(m[2]!); } expect(open).toEqual([]); for (const m of x.matchAll(/(?:offset|duration|start)="(\d+)(?:\/(\d+))?s"/g)) { const f = (Number(m[1]) / Number(m[2] ?? 1)) * p.fps; expect(Math.abs(f - Math.round(f))).toBeLessThan(1e-6); } });
  it('SRT', () => { const s = toSrt(p); expect(s).toMatch(/^1\n00:00:\d\d,\d{3} --> 00:00:\d\d,\d{3}\n/); expect(s.split('\n\n').length).toBeGreaterThanOrEqual(4); });
  it('CSV: ustunlar teng, formula ishlamaydi', () => { const q = { ...p, shots: p.shots.map((s, i) => (i ? s : { ...s, label: '=HYPERLINK("x")', mood: 'a, "b"\nc' })) }; const t = toCsv(q); expect(t).toContain('\'=HYPERLINK'); const cols = t.replace(/^\uFEFF/, '').split(/\r?\n(?=\d)/).map((l) => { let n = 1, qq = false; for (const ch of l) { if (ch === '"') qq = !qq; else if (ch === ',' && !qq) n++; } return n; }); expect(new Set(cols).size).toBe(1); });
  it('kadr o\'lchami juft va nisbatga mos', () => { for (const a of ASPECTS) for (const h of [720, 1080]) { const [w, q] = frameSize(a, h); expect(w % 2).toBe(0); expect(q % 2).toBe(0); expect(Math.abs(w / q / ratio(a) - 1)).toBeLessThan(0.01); } });
});
describe('rang', () => {
  it('neytral rang deyarli o\'zgarmaydi', () => { const g = { ...defaultGrade('neutral'), halation: 0, bloom: 0, grain: 0, vignette: 0 }; for (const v of [0.1, 0.42, 0.8]) { const o = gradeColor([v, v, v], g); expect(Math.max(...o) - Math.min(...o)).toBeLessThan(0.02); expect(Math.abs(o[1] - v)).toBeLessThan(0.09); } });
  it('barcha plyonkalar chegarada, qora va oq tartibda', () => { for (const s of STOCKS) { let last = -1; for (let i = 0; i <= 20; i++) { const v = i / 20, o = gradeColor([v, v, v], defaultGrade(s.id)); for (const c of o) { expect(Number.isFinite(c)).toBe(true); expect(c).toBeGreaterThanOrEqual(-0.001); expect(c).toBeLessThanOrEqual(1.001); } const y = o[0] * 0.21 + o[1] * 0.72 + o[2] * 0.07; expect(y, `${s.id} ${v}`).toBeGreaterThanOrEqual(last - 1e-3); last = y; } } });
  it('.cube yozish va o\'qish', () => { const g = defaultGrade('tungsten500'); const l = bakeLut(g, null, 17); const b = parseCube(writeCube(l, 'Sinov')); expect(b.size).toBe(17); for (const c of [[0.2, 0.5, 0.8], [0.9, 0.1, 0.3]] as [number, number, number][]) { const x = sampleLut(l, ...c), y = sampleLut(b, ...c); x.forEach((v, i) => expect(y[i]).toBeCloseTo(v, 3)); } expect(() => parseCube('salom')).toThrow(); expect(() => parseCube('LUT_3D_SIZE 2\n0 0 0\n')).toThrow(); });
});
describe('ovoz', () => {
  it('har tovush eshitiladi va buzilmaydi', () => { for (const x of PRESETS) { const [a, b] = synth(x.id, 7, Math.min(x.seconds, 6), 22050); let pk = 0, e = 0; for (let i = 0; i < a.length; i++) { const v = Math.max(Math.abs(a[i]!), Math.abs(b[i]!)); if (!(v <= 1.001)) throw new Error(`${x.id} ${v}`); pk = Math.max(pk, v); e += a[i]! ** 2; } expect(pk, x.id).toBeGreaterThan(0.05); expect(Math.sqrt(e / a.length), x.id).toBeGreaterThan(0.002); } });
  it('bir xil urug\' bir xil tovush', () => { const a = synth('wind', 3, 1, 8000)[0], b = synth('wind', 3, 1, 8000)[0]; expect(Array.from(a.slice(100, 120))).toEqual(Array.from(b.slice(100, 120))); });
  it('matndan tovush topadi', () => { expect(presetFor('Yomg‘ir yog‘moqda')?.id).toBe('rain'); expect(presetFor('low diesel idle of the train')?.id).toBe('trainIdle'); expect(presetFor('zzz')).toBeNull(); });
});
describe('loyiha fayli', () => {
  it('yaxlit yozuv o\'qiladi, buzuq fayl rad etiladi', async () => { const p = sampleProject(); const j = JSON.parse(await (await pack({ ...p, cast: p.cast.map((c) => ({ ...c, refs: [] })), takes: [] })).text()); expect(checkProject(j.project).title).toBe(p.title); for (const bad of [null, 1, {}, { v: 1 }, { ...p, v: 2 }, { ...p, shots: null }, { ...p, scenes: [] }, { ...p, cut: {} }]) expect(() => checkProject(bad)).toThrow(); });
  it('media ro\'yxati takrorsiz', () => { const p = sampleProject(); const q: Project = { ...p, luts: [{ id: 'a', name: 'a', mediaId: 'm1' }, { id: 'b', name: 'b', mediaId: 'm1' }] }; expect(mediaIds(q)).toEqual(['m1']); });
  it('PDF tuzilishi', async () => { const b = await pdfFromJpegs([{ jpeg: new Uint8Array([255, 216, 255, 217]), w: 100, h: 50 }, { jpeg: new Uint8Array([255, 216, 255, 217]), w: 100, h: 50 }], 'Sinov').text(); expect(b.startsWith('%PDF-')).toBe(true); expect(b.trimEnd().endsWith('%%EOF')).toBe(true); expect(b).toMatch(/\/Count 2/); });
  it('o\'zbek tutuq belgisi', () => { expect(uzType("O'zbek so'z, ma'no")).toBe('O‘zbek so‘z, ma’no'); });
});
describe('mocap', () => {
  const lm = (f: (a: { x: number; y: number; z: number }[]) => void) => { const a = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 1 })); const s = (i: number, x: number, y: number, z = 0) => Object.assign(a[i]!, { x, y, z }); s(0, 0, -0.66, -0.12); s(7, 0.07, -0.66, 0); s(8, -0.07, -0.66, 0); s(11, 0.18, -0.5); s(12, -0.18, -0.5); s(13, 0.2, -0.22); s(14, -0.2, -0.22); s(15, 0.2, 0.03); s(16, -0.2, 0.03); s(23, 0.1, 0); s(24, -0.1, 0); s(25, 0.1, 0.42); s(26, -0.1, 0.42); s(27, 0.1, 0.84); s(28, -0.1, 0.84); s(29, 0.1, 0.88, 0.04); s(30, -0.1, 0.88, 0.04); s(31, 0.1, 0.9, -0.12); s(32, -0.1, 0.9, -0.12); f(a); return poseFromLandmarks(a); };
  const fin = (v: unknown): boolean => typeof v === 'number' ? Number.isFinite(v) : v && typeof v === 'object' ? Object.values(v).every(fin) : true;
  it('tik turgan odam', () => { const p = lm(() => undefined); expect(fin(p)).toBe(true); });
  it('qo\'l ko\'tarilsa poza o\'zgaradi, silliqlash sonni buzmaydi', () => { const a = lm(() => undefined), b = lm((q) => { Object.assign(q[13]!, { x: 0.3, y: -0.75 }); Object.assign(q[15]!, { x: 0.32, y: -1 }); }); expect(JSON.stringify(a)).not.toBe(JSON.stringify(b)); const s = steady([a, a, b, b, b, a]); expect(s.length).toBe(6); expect(s.every(fin)).toBe(true); });
});

describe('previz bilan moslik', () => {
  const W = 120, H = 50; const box = (dx: number, tone = 200) => { const d = new Uint8ClampedArray(W * H * 4).fill(255); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const on = x > 30 + dx && x < 60 + dx && y > 10 && y < 44; d.fill(on ? tone : 60, (y * W + x) * 4, (y * W + x) * 4 + 3); } return d; };
  it('bir xil geometriya yuqori, boshqa joydagi obyekt past ball oladi', () => { expect(edgeMatch(box(0), box(0), W, H)).toBeGreaterThan(90); expect(edgeMatch(box(0), box(0, 130), W, H)).toBeGreaterThan(80); expect(edgeMatch(box(0), box(40), W, H)).toBeLessThan(30); });
  it('foiz shkalasi uzluksiz va o\'suvchi', () => { expect([0, 20, 40, 60, 100].map(toPercent)).toEqual([0, 30, 72, 92, 100]); for (let i = 1; i <= 100; i++) expect(toPercent(i)).toBeGreaterThanOrEqual(toPercent(i - 1)); });
});
