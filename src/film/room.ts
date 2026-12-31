import type { CameraKey, Light, Prop, Shot, Stage, Vec3 } from '../../shared/types.ts';
import { uid } from '../lib/util.ts';

/** Xona qutisi: ichki sahnada kamera va nur shu quti ichida turishi kerak. Devori yo'q tomon ochiq (Infinity). */
export interface Room { x0: number; x1: number; z0: number; z1: number; h: number }
const WALLS = new Set(['wall', 'wallDoor', 'wallWindow']);
export function roomOf(st: Stage): Room | null {
  const r: Room = { x0: -Infinity, x1: Infinity, z0: -Infinity, z1: Infinity, h: 2.8 }; let n = 0;
  for (const p of st.props) { if (!WALLS.has(p.kind) || p.y > 0.5) continue; const a = ((p.rot % 180) + 180) % 180; const side = Math.abs(a - 90) < 20, back = a < 20 || a > 160; if (side && Math.abs(p.x) > 0.8) { n++; if (p.x < 0) r.x0 = Math.max(r.x0, p.x); else r.x1 = Math.min(r.x1, p.x); } if (back && Math.abs(p.z) > 0.8) { n++; if (p.z < 0) r.z0 = Math.max(r.z0, p.z); else r.z1 = Math.min(r.z1, p.z); } }
  return n >= 3 && r.x0 > -Infinity && r.x1 < Infinity && r.z0 > -Infinity && r.z1 < Infinity ? r : null;
}
const inside = (r: Room, v: Vec3, m: number) => v[0] > r.x0 + m && v[0] < r.x1 - m && v[2] > r.z0 + m && v[2] < r.z1 - m && v[1] < r.h - Math.min(m, 0.14);
/** Nishondan nuqtaga qarab yurganda devorga yetguncha qancha yo'l bor (0..1) */
export function reach(r: Room, from: Vec3, to: Vec3, m = 0.24): number { if (inside(r, to, m)) return 1; let q = 1; const cut = (a: number, b: number, lo: number, hi: number) => { const d = b - a; if (d > 1e-6 && b > hi) q = Math.min(q, Math.max(0, (hi - a) / d)); if (d < -1e-6 && b < lo) q = Math.min(q, Math.max(0, (lo - a) / d)); }; cut(from[0], to[0], r.x0 + m, r.x1 - m); cut(from[2], to[2], r.z0 + m, r.z1 - m); cut(from[1], to[1], -9, r.h - Math.min(m, 0.14)); return q; }
export const roomReach = (r: Room, s: Shot) => s.camera.keys.reduce((q, k) => Math.min(q, reach(r, k.target, k.pos)), 1);
/** Devor ortiga chiqib ketgan kamerani xona ichiga qaytaradi. Linza kengayadi, shuning uchun kadr o'lchami saqlanadi. */
export function fitRoom(r: Room, s0: Shot): Shot {
  // Ochiq havodagi juda umumiy kadrda nishon balandda turadi; xonada u shift ostiga emas, odam bo'yiga tushishi kerak
  const lift = s0.camera.keys.reduce((m, k) => Math.max(m, k.target[1]), 0) - 1.3; const wide = s0.size === 'EWS' || s0.size === 'WS'; const low = wide && lift > 0; const s: Shot = low ? { ...s0, camera: { ...s0.camera, keys: s0.camera.keys.map((k): CameraKey => ({ ...k, id: uid('k'), target: [k.target[0], k.target[1] - lift, k.target[2]], pos: [k.pos[0], Math.min(k.pos[1] - lift + (s0.angle === 'eye' ? 0.35 : 0), r.h - 0.2), k.pos[2]] })) } } : s0;
  const q = roomReach(r, s); if (q >= 0.999) return s; const min = 14; return { ...s, camera: { ...s.camera, keys: s.camera.keys.map((k): CameraKey => ({ ...k, id: uid('k'), focal: Math.round(Math.max(min, k.focal * q) * 10) / 10, pos: [k.target[0] + (k.pos[0] - k.target[0]) * q, Math.max(0.12, k.target[1] + (k.pos[1] - k.target[1]) * q), k.target[2] + (k.pos[2] - k.target[2]) * q] })) } };
}
/** Chiroqni xona ichiga olib kiradi va yorqinligini masofaga moslaydi */
export function fitLight(r: Room, l: Light): Light { const t: Vec3 = [l.tx, l.ty, l.tz], v: Vec3 = [l.x, l.y, l.z]; if (l.kind !== 'sun' && inside(r, v, 0.15)) return l; const q = Math.max(0.12, reach(r, t, v, 0.18)); const at = (i: 0 | 1 | 2) => Math.round((t[i] + (v[i] - t[i]) * q) * 100) / 100; const d = Math.hypot(v[0] - t[0], v[1] - t[1], v[2] - t[2]) * q; return { ...l, x: at(0), y: at(1), z: at(2), ...(l.kind === 'sun' ? { kind: 'spot' as const, cone: 70, intensity: Math.round(l.intensity * 0.07 * d * d * 2) } : { intensity: Math.round(l.intensity * q * q * 10) / 10 }) }; }

/** Olinadigan devor: kinoda kamera turgan tomondagi devor ko'chiriladi. Shift ham kamera tepada bo'lsa olinadi. */
export function wildWalls(st: Stage, cam: Vec3, target: Vec3): string[] {
  const o: string[] = []; for (const p of st.props) { if (p.kind === 'floor' && p.y > 2 && cam[1] > p.y) { o.push(p.id); continue; } if (WALLS.has(p.kind) && between(p, cam, target)) o.push(p.id); } return o;
}
function between(p: Prop, a: Vec3, b: Vec3): boolean {
  const r = (-p.rot * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); const L = (v: Vec3): Vec3 => { const x = v[0] - p.x, z = v[2] - p.z; return [x * c + z * s, v[1] - p.y, -x * s + z * c]; }; const u = L(a), w = L(b); if (Math.sign(u[2]) === Math.sign(w[2])) return false;
  const k = u[2] / (u[2] - w[2]), x = Math.abs(u[0] + (w[0] - u[0]) * k) / p.sx, y = (u[1] + (w[1] - u[1]) * k) / p.sy; if (p.kind === 'wallWindow' && x < 0.62 && y > 0.9 && y < 2.35) return false; if (p.kind === 'wallDoor' && x < 0.45 && y < 2.1) return false; return true;
}
