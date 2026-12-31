export const uid = (p = 'x') => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
export const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
export const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
export const rng = (seed: number) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const money = (v: number) => (v === 0 ? '$0' : v < 1 ? `$${v.toFixed(2)}` : `$${v.toFixed(v < 10 ? 2 : 1)}`);
export function timecode(t: number, fps: number): string {
  const f = Math.round(t * fps); const p = (n: number) => String(n).padStart(2, '0'); return `${p(Math.floor(f / fps / 3600))}:${p(Math.floor(f / fps / 60) % 60)}:${p(Math.floor(f / fps) % 60)}:${p(f % fps)}`;
}
export const secs = (t: number) => `${t % 1 === 0 ? t : t.toFixed(1)} s`;
type Saver = { save: (r: { filename: string; data: Blob }) => Promise<unknown> };
const PLAIN = /\.(png|jpe?g|webp|gif|mp4|webm|txt|json|md|csv|html|svg|pdf|zip|mp3|m4a)$/i;
/** Faylni saqlaydi. claude.ai ichida ochilganda brauzer yuklab olishni bloklaydi, shuning uchun platformaning o'z saqlash oynasi ishlatiladi. */
export function saveBlob(blob: Blob, name: string) {
  const plain = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20_000); };
  const use = (globalThis as { claude?: { use?: (n: string) => Promise<Saver | null> } }).claude?.use; if (!use) return plain();
  void use('downloads').then((d) => (d ? d.save({ filename: PLAIN.test(name) ? name : `${name}.txt`, data: blob }) : plain())).catch((e: { code?: string }) => { if (e?.code !== 'declined') window.dispatchEvent(new Event('mizan:save-failed')); });
}
export const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '') || 'mizan';
/** O'zbek yozuvidagi tutuq belgilarini to'g'ri tipografik ko'rinishga keltiradi */
export const uzType = (s: string) => s.replace(/([oOgG])'/g, '$1\u2018').replace(/'/g, '\u2019');
