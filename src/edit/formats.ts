import type { Aspect, Project } from '../../shared/types.ts';
import { modelById } from '../../shared/models.ts';
import { ANGLE_INFO, ratio, SIZE_INFO } from '../film/optics.ts';
import { moveInfo } from '../film/camera.ts';
import { ordered, slate } from '../film/facts.ts';
import { slug, timecode } from '../lib/util.ts';
import { cutLength, place } from './timeline.ts';

/** Montaj dasturlari uchun almashinuv fayllari: CMX3600 EDL, FCPXML 1.10, SRT, CSV. */
export const clipFile = (p: Project, i: number, ext = 'mp4') => { const x = place(p)[i]!; return `${String(i + 1).padStart(3, '0')}_${x.shot ? slate(p, x.shot) : 'x'}_${slug(x.shot?.label ?? 'klip')}.${ext}`; };
const reel = (n: number) => `AX${String(n + 1).padStart(6, '0')}`;

export function toEdl(p: Project): string {
  const o = [`TITLE: ${p.title.replace(/[‘’ʻ]/g, "'").normalize('NFKD').replace(/[^\x20-\x7e]/g, '').toUpperCase() || 'MIZAN'}`, 'FCM: NON-DROP FRAME', '']; const base = 3600; let n = 1; const L = place(p); const tc = (t: number) => timecode(t, p.fps);
  for (const [i, x] of L.entries()) { const c = x.clip; const ev = String(n++).padStart(3, '0'); const src = `${tc(c.in)} ${tc(c.in + x.length)}`, rec = `${tc(base + x.start)} ${tc(base + x.end)}`;
    if (x.overlap > 0) { const f = Math.round(x.overlap * p.fps), pr = L[i - 1]!; const end = tc(pr.clip.in + pr.length - x.overlap); o.push(`${ev}  ${reel(i - 1).padEnd(8)} V     C        ${end} ${end} ${tc(base + x.start)} ${tc(base + x.start)}`, `${ev}  ${reel(i).padEnd(8)} V     D    ${String(f).padStart(3, '0')} ${src} ${rec}`, `* FROM CLIP NAME: ${clipFile(p, i - 1)}`, `* TO CLIP NAME: ${clipFile(p, i)}`); } else o.push(`${ev}  ${reel(i).padEnd(8)} V     C        ${src} ${rec}`, `* FROM CLIP NAME: ${clipFile(p, i)}`);
    if (c.speed !== 1) o.push(`M2   ${reel(i).padEnd(8)} ${(p.fps * c.speed).toFixed(1).padStart(5, '0')}                ${tc(c.in)}`); if (x.shot) o.push(`* COMMENT: ${x.shot.label}`); o.push(''); } return o.join('\r\n');
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function frameSize(a: Aspect, h = 1080): [number, number] { const r = ratio(a); if (r >= 1) { const w = Math.min(1920, h * r); return [Math.round(w / 2) * 2, Math.round(w / r / 2) * 2]; } const hh = 1920; return [Math.round((hh * r) / 2) * 2, hh]; }
export function toFcpxml(p: Project): string {
  const [w, h] = frameSize(p.aspect), f = p.fps; const T = (t: number) => { const n = Math.round(t * f); return n % f === 0 ? `${n / f}s` : `${n * 100}/${f * 100}s`; }; const L = place(p); const total = cutLength(p);
  const assets = L.map((x, i) => `    <asset id="r${i + 2}" name="${esc(x.shot?.label ?? 'Klip')}" start="0s" duration="${T(Math.max(x.clip.out, x.shot?.duration ?? 0))}" hasVideo="1" format="r1"><media-rep kind="original-media" src="./${clipFile(p, i)}"/></asset>`);
  const spine = L.map((x, i) => { const cut = x.overlap; const tr = cut > 0 ? `            <transition name="Cross Dissolve" offset="${T(x.start)}" duration="${T(cut)}"/>\n` : ''; const next = L[i + 1]; const len = x.length - (next?.overlap ?? 0); const speed = x.clip.speed !== 1 ? `<timeMap><timept time="0s" value="${T(x.clip.in)}" interp="linear"/><timept time="${T(x.length)}" value="${T(x.clip.out)}" interp="linear"/></timeMap>` : ''; return `${tr}            <asset-clip ref="r${i + 2}" name="${esc(x.shot ? `${slate(p, x.shot)} ${x.shot.label}` : 'Klip')}" offset="${T(x.start)}" start="${T(x.clip.in)}" duration="${T(len)}" tcFormat="NDF">${speed}${x.shot?.action ? `<note>${esc(x.shot.action)}</note>` : ''}</asset-clip>`; });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n<fcpxml version="1.10">\n  <resources>\n    <format id="r1" name="FFVideoFormatRateUndefined" frameDuration="100/${f * 100}s" width="${w}" height="${h}"/>\n${assets.join('\n')}\n  </resources>\n  <library><event name="${esc(p.title)}"><project name="${esc(p.title)}">\n        <sequence format="r1" duration="${T(total)}" tcStart="3600s" tcFormat="NDF">\n          <spine>\n${spine.join('\n')}\n          </spine>\n        </sequence>\n  </project></event></library>\n</fcpxml>\n`;
}
const st = (t: number) => { const ms = Math.round(t * 1000); const q = (n: number, d = 2) => String(n).padStart(d, '0'); return `${q(Math.floor(ms / 3600000))}:${q(Math.floor(ms / 60000) % 60)}:${q(Math.floor(ms / 1000) % 60)},${q(ms % 1000, 3)}`; };
export const toSrt = (p: Project) => p.cut.titles.filter((t) => t.style === 'subtitle').sort((a, b) => a.start - b.start).map((t, i) => `${i + 1}\n${st(t.start)} --> ${st(t.start + t.duration)}\n${t.text}\n`).join('\n');
const q = (v: string | number) => { const s = String(v); const safe = /^[=+\-@\t]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
export function toCsv(p: Project): string {
  const rows: (string | number)[][] = [['Kadr', 'Sahna', 'Nomi', 'Plan', 'Burchak', 'Harakat', 'Linza mm', 'T', 'Uzunlik s', 'Obrazlar', 'Harakat (EN)', 'Kayfiyat', 'Tovush', 'Nutq', 'Model']]; for (const s of ordered(p)) rows.push([slate(p, s), p.scenes.find((x) => x.id === s.sceneId)?.heading ?? '', s.label, SIZE_INFO[s.size].uz, ANGLE_INFO[s.angle].uz, moveInfo(s.move).uz, s.camera.keys[0]!.focal, s.camera.tstop, s.duration, s.actors.map((a) => p.cast.find((c) => c.id === a.characterId)?.name).filter(Boolean).join(' + '), s.action, s.mood, s.sound, s.dialogue.map((d) => d.text).join(' / '), modelById(s.modelId).name]); return '\uFEFF' + rows.map((r) => r.map(q).join(',')).join('\r\n');
}
