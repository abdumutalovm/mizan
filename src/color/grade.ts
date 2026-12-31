import type { Grade, Vec3 } from '../../shared/types.ts';
import { clamp, lerp } from '../lib/util.ts';

/**
 * Rang yagona JS funksiyada hisoblanadi va 33³ LUT'ga pishiriladi: monitor, eksport va .cube fayl
 * aynan bitta manbadan chiqadi, shuning uchun ular bir-biridan farq qilmaydi.
 */
export interface Stock { id: string; name: string; uz: string; en: string; contrast: number; toe: number; sat: number; shadow: Vec3; high: Vec3; mix: number; curve: Vec3; mono?: boolean; halation: number; grain: number; prompt: string }
const S = (id: string, name: string, uz: string, en: string, o: Partial<Stock>): Stock => ({ id, name, uz, en, contrast: 1, toe: 0, sat: 1, shadow: [0, 0, 0], high: [0, 0, 0], mix: 0, curve: [1, 1, 1], halation: 0.1, grain: 0.2, prompt: '', ...o });
export const STOCKS: Stock[] = [
  S('neutral', 'Neytral', "O'zgarishsiz, toza tasvir", 'Untouched, clean image', { halation: 0, grain: 0, prompt: 'neutral colour, natural contrast' }),
  S('tungsten500', 'Tungsten 500', 'Tungi sahna: sovuq soya, iliq chiroq, sezilarli donadorlik', 'Night interiors: cool shadows, warm practicals, visible grain', { contrast: 1.08, toe: 0.02, sat: 0.94, shadow: [-0.012, 0.004, 0.026], high: [0.022, 0.006, -0.022], mix: 0.05, halation: 0.42, grain: 0.42, prompt: 'high-speed tungsten film stock, cool shadows, warm practical lights, soft halation around highlights, fine grain' }),
  S('daylight250', 'Daylight 250', "Kunduzgi plyonka: iliq teri, yumshoq o'tish", 'Daylight film: warm skin, gentle roll-off', { contrast: 1.04, sat: 1.03, shadow: [0.004, 0.004, 0.006], high: [0.018, 0.008, -0.014], mix: 0.04, halation: 0.22, grain: 0.26, prompt: 'daylight film stock, warm skin tones, gentle highlight roll-off, fine grain' }),
  S('print', 'Kino print', "Klassik kinoteatr nusxasi: chuqur qora, to'yingan rang", 'Theatrical print: deep blacks, rich colour', { contrast: 1.22, sat: 1.08, shadow: [-0.01, 0.002, 0.012], high: [0.016, 0.006, -0.018], mix: 0.08, halation: 0.25, grain: 0.22, prompt: 'theatrical film print look, deep blacks, rich but controlled colour' }),
  S('bleach', 'Bleach bypass', "Kumush qoldirilgan: past rang, qattiq kontrast", 'Silver retained: low colour, hard contrast', { contrast: 1.36, sat: 0.46, shadow: [-0.004, 0, 0.008], high: [0.006, 0.006, 0.002], halation: 0.15, grain: 0.5, prompt: 'bleach bypass look, desaturated colour, hard contrast, metallic highlights' }),
  S('cross', "Ko'k-yashil soya", "Zangori soya va iliq teri", 'Teal shadows, warm skin', { contrast: 1.1, sat: 1.02, shadow: [-0.03, 0.01, 0.026], high: [0.034, 0.008, -0.03], mix: 0.05, halation: 0.2, grain: 0.2, prompt: 'cool teal shadows against warm skin tones' }),
  S('pastel', 'Pastel', "Ochiq soyalar, yumshoq ranglar", 'Open shadows, soft colour', { contrast: 0.86, toe: 0.055, sat: 0.84, shadow: [0.02, 0.012, 0.024], high: [0.008, 0.004, 0], halation: 0.12, grain: 0.16, prompt: 'soft pastel palette, lifted shadows, low contrast' }),
  S('earth', 'Tuproq', "Cho'l va qishloq: oxra, olive, quruq havo", 'Desert and village: ochre, olive, dry air', { contrast: 1.08, sat: 0.88, shadow: [0.014, 0.006, -0.012], high: [0.03, 0.016, -0.026], mix: 0.1, curve: [0.98, 1, 1.06], halation: 0.18, grain: 0.28, prompt: 'dry earthy palette of ochre and olive, dusty warm light' }),
  S('nordic', 'Shimoliy', 'Sovuq, bulutli, past rang', 'Cold, overcast, restrained colour', { contrast: 1.02, toe: 0.015, sat: 0.72, shadow: [-0.01, 0.004, 0.02], high: [-0.012, 0.002, 0.014], halation: 0.06, grain: 0.2, prompt: 'cold overcast palette, restrained colour, soft diffuse light' }),
  S('mono', 'Oq-qora', "Klassik oq-qora, qizilga sezgir", 'Classic black and white, red-sensitive', { contrast: 1.2, sat: 0, mono: true, halation: 0.3, grain: 0.5, prompt: 'black and white film, rich tonal range, visible grain' }),
];
export const stockById = (id: string) => STOCKS.find((s) => s.id === id) ?? STOCKS[0]!;

export const defaultGrade = (stockId = 'neutral'): Grade => { const s = stockById(stockId); return { stockId, exposure: 0, contrast: 1, pivot: 0.42, saturation: 1, temp: 0, tint: 0, lift: [0, 0, 0], gamma: [0, 0, 0], gain: [0, 0, 0], halation: s.halation, bloom: 0.12, grain: s.grain, vignette: 0.18, fade: 0, lutId: null, lutMix: 1 }; };
export const mergeGrade = (a: Grade, b: Partial<Grade> | null | undefined): Grade => (b ? { ...a, ...b } : a);

export interface Lut3 { size: number; data: Float32Array }
export function sampleLut(l: Lut3, r: number, g: number, b: number): Vec3 {
  const n = l.size, m = n - 1; const x = clamp(r, 0, 1) * m, y = clamp(g, 0, 1) * m, z = clamp(b, 0, 1) * m; const x0 = Math.min(Math.floor(x), m - 1), y0 = Math.min(Math.floor(y), m - 1), z0 = Math.min(Math.floor(z), m - 1); const fx = x - x0, fy = y - y0, fz = z - z0; const o: Vec3 = [0, 0, 0];
  for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const w = (i ? fx : 1 - fx) * (j ? fy : 1 - fy) * (k ? fz : 1 - fz); const q = (x0 + i + n * (y0 + j + n * (z0 + k))) * 3; o[0] += l.data[q]! * w; o[1] += l.data[q + 1]! * w; o[2] += l.data[q + 2]! * w; } return o;
}
const toLin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toS = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.max(v, 0) ** (1 / 2.4) - 0.055);
const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** Pivot atrofida S-egri: uchlari yumshoq, kesilmaydi */
function curve(v: number, k: number, p: number): number { if (k === 1) return v; const x = clamp(v, 0, 1); return x < p ? p * (x / p) ** k : 1 - (1 - p) * ((1 - x) / (1 - p)) ** k; }

/** sRGB [0..1] -> sRGB [0..1]. Fazoviy effektlar (halation, don, vinyet) bu yerga kirmaydi. */
export function gradeColor(c: Vec3, g: Grade, lut?: Lut3 | null): Vec3 {
  const s = stockById(g.stockId); const e = 2 ** g.exposure; let r = toLin(c[0]) * e * (1 + g.temp * 0.22), gg = toLin(c[1]) * e * (1 - g.tint * 0.14), b = toLin(c[2]) * e * (1 - g.temp * 0.26);
  // Yorug'lik oshirilganda oq kesilmasin: yumshoq yelka
  const sh = (v: number) => (v > 0.8 ? 0.8 + 0.2 * (1 - Math.exp(-(v - 0.8) / 0.2)) * 1.0 : v); if (g.exposure > 0) { r = sh(r); gg = sh(gg); b = sh(b); }
  if (s.mono) { const y = 0.42 * r + 0.42 * gg + 0.16 * b; r = gg = b = y; } else if (s.mix) { const m = s.mix, y = luma(r, gg, b); const nr = r * (1 - m) + gg * m * 0.7 + y * m * 0.3, ng = gg * (1 - m) + (r + b) * m * 0.35 + y * m * 0.3, nb = b * (1 - m) + gg * m * 0.7 + y * m * 0.3; r = nr; gg = ng; b = nb; }
  const v: Vec3 = [toS(r), toS(gg), toS(b)];
  for (let i = 0; i < 3; i++) {
    let x = v[i]!; x = curve(x, g.contrast * s.contrast, g.pivot); if (s.curve[i] !== 1) x = clamp(x, 0, 1) ** s.curve[i]!;
    x = x * (1 + g.gain[i]! * 0.5) + g.lift[i]! * 0.25 * (1 - x); x = clamp(x, 0, 1.2) ** (1 / (1 + g.gamma[i]! * 0.6)); const lo = (1 - clamp(x, 0, 1)) ** 2, hi = clamp(x, 0, 1) ** 1.5; x += s.shadow[i]! * lo * Math.min(x * 12, 1) + s.high[i]! * hi; const f = s.toe + g.fade * 0.16; x = f + x * (1 - f); v[i] = x;
  }
  const y = luma(...v), sat = s.mono ? 0 : g.saturation * s.sat; for (let i = 0; i < 3; i++) v[i] = clamp(y + (v[i]! - y) * sat, 0, 1);
  if (lut && g.lutMix > 0) { const q = sampleLut(lut, ...v); for (let i = 0; i < 3; i++) v[i] = clamp(lerp(v[i]!, q[i]!, g.lutMix), 0, 1); }
  return v;
}
export function bakeLut(g: Grade, lut?: Lut3 | null, size = 33): Lut3 {
  const data = new Float32Array(size ** 3 * 3); let o = 0; const m = size - 1;
  for (let b = 0; b < size; b++) for (let gg = 0; gg < size; gg++) for (let r = 0; r < size; r++) { const v = gradeColor([r / m, gg / m, b / m], g, lut); data[o++] = v[0]; data[o++] = v[1]; data[o++] = v[2]; } return { size, data };
}
export function writeCube(l: Lut3, title: string): string {
  const o = [`TITLE "${title.replace(/"/g, '')}"`, `LUT_3D_SIZE ${l.size}`, 'DOMAIN_MIN 0.0 0.0 0.0', 'DOMAIN_MAX 1.0 1.0 1.0']; for (let i = 0; i < l.data.length; i += 3) o.push(`${l.data[i]!.toFixed(6)} ${l.data[i + 1]!.toFixed(6)} ${l.data[i + 2]!.toFixed(6)}`); return o.join('\n') + '\n';
}
export function parseCube(text: string): Lut3 {
  let size = 0; const v: number[] = []; let min = [0, 0, 0], max = [1, 1, 1];
  for (const raw of text.split(/\r?\n/)) { const l = raw.trim(); if (!l || l.startsWith('#')) continue; const p = l.split(/\s+/); if (p[0] === 'LUT_3D_SIZE') size = Number(p[1]); else if (p[0] === 'LUT_1D_SIZE') throw new Error('1D LUT qo\'llanmaydi, 3D .cube kerak'); else if (p[0] === 'DOMAIN_MIN') min = p.slice(1, 4).map(Number); else if (p[0] === 'DOMAIN_MAX') max = p.slice(1, 4).map(Number); else if (/^[-\d.]/.test(l)) for (let i = 0; i < 3; i++) v.push(Number(p[i])); }
  if (size < 2 || size > 129 || v.length !== size ** 3 * 3 || v.some((x) => !Number.isFinite(x))) throw new Error("LUT fayli buzilgan yoki to'liq emas"); if (min.some((x) => x !== 0) || max.some((x) => x !== 1)) throw new Error('Faqat 0..1 oraliqdagi LUT qo\'llanadi'); return { size, data: Float32Array.from(v) };
}
