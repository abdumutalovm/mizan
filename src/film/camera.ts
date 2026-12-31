import type { ActorTrack, Aspect, CameraKey, CameraRig, Character, MoveId, ShotAngle, ShotSize, Vec3 } from '../../shared/types.ts';
import { actorAt, dist, headAt, plus, sub } from '../engine/evaluate.ts';
import { uid } from '../lib/util.ts';
import { ANGLE_INFO, sensorById, SIZE_INFO, vfov } from './optics.ts';

const D = Math.PI / 180;
export interface MoveInfo { id: MoveId; uz: string; en: string; prompt: string; why: { uz: string; en: string }; min: number }
const M = (id: MoveId, uz: string, en: string, prompt: string, wu: string, we: string, min = 2): MoveInfo => ({ id, uz, en, prompt, why: { uz: wu, en: we }, min });
export const MOVES: MoveInfo[] = [
  M('static', "Qo'zg'almas", 'Static', 'locked-off static camera', "Kuzatuv, kutish. Harakat faqat aktyorda.", 'Observation. Only the actor moves.', 1), M('dollyIn', 'Yaqinlashish', 'Dolly in', 'slow dolly in', 'Qahramon qaror qabul qiladi yoki anglaydi.', 'A character realises or decides.'), M('dollyOut', 'Uzoqlashish', 'Dolly out', 'slow dolly out', "Yolg'izlik, yo'qotish, sahna yakuni.", 'Loneliness, loss, an ending.'),
  M('push', 'Sezilmas yaqinlashish', 'Slow push', 'almost imperceptible push in', 'Suhbat ichida taranglikni sekin oshiradi.', 'Raises tension inside a conversation.', 3), M('truckL', 'Chapga siljish', 'Truck left', 'lateral truck to the left', "Fazoni ochadi, old plan bilan chuqurlik beradi.", 'Reveals space with parallax.'), M('truckR', "O'ngga siljish", 'Truck right', 'lateral truck to the right', "Fazoni ochadi, old plan bilan chuqurlik beradi.", 'Reveals space with parallax.'),
  M('pan', 'Burilish (pan)', 'Pan', 'horizontal pan', "Nigohni bir narsadan ikkinchisiga olib o'tadi.", 'Moves attention from one thing to another.'), M('tilt', 'Vertikal burilish', 'Tilt up', 'tilt up', "Miqyos va hokimiyatni ko'rsatadi.", 'Shows scale and power.'), M('craneUp', "Kran yuqoriga", 'Crane up', 'crane up and away', 'Voqeadan chekinish, yakuniy kadr.', 'Stepping back from events.', 3), M('craneDown', 'Kran pastga', 'Crane down', 'crane down towards the subject', "Dunyodan qahramonga kirish.", 'From the world into the character.', 3),
  M('orbitL', 'Aylanish chapga', 'Orbit left', 'smooth orbit to the left around the subject', "Ikkilanish, holat o'zgarishi.", 'Doubt, a change of state.', 3), M('orbitR', "Aylanish o'ngga", 'Orbit right', 'smooth orbit to the right around the subject', "Ikkilanish, holat o'zgarishi.", 'Doubt, a change of state.', 3), M('handheld', "Qo'lda", 'Handheld', 'handheld camera with subtle natural sway', "Hujjatli yaqinlik, bezovtalik.", 'Documentary closeness, unease.', 1),
  M('follow', 'Ortidan ergashish', 'Follow', 'tracking shot following from behind', "Tomoshabin qahramon bilan birga boradi.", 'The viewer goes with the character.'), M('lead', 'Oldindan chekinish', 'Lead', 'tracking shot leading the subject, moving backwards', "Qahramon yuzini yurishda ko'rsatadi.", 'Shows the face while walking.'), M('dollyZoom', 'Vertigo', 'Dolly zoom', 'dolly zoom, the background stretches while the subject stays the same size', "Dunyo egilgandek. Filmda bir martadan ko'p emas.", 'The world warps. Once per film.', 2), M('crash', 'Keskin yaqinlashish', 'Crash zoom', 'fast crash zoom in', "Zarba, kutilmagan topilma.", 'Shock, sudden discovery.', 1),
];
export const moveInfo = (id: MoveId) => MOVES.find((m) => m.id === id)!;

export interface FrameSpec { size: ShotSize; angle: ShotAngle; move: MoveId; focal: number; duration: number; actors: ActorTrack[]; cast: Character[]; subject: string | null; over?: string | null; side?: 1 | -1; yaw?: number; aspect: Aspect; sensorId: string; point?: Vec3; tstop?: number }

/** Kadrlash yechuvchisi: plan, burchak va linzadan kamera o'rnini hisoblaydi. */
export function buildCamera(f: FrameSpec): CameraRig {
  const s = sensorById(f.sensorId); const find = (id: string | null | undefined) => (id ? f.actors.find((a) => a.characterId === id) : undefined); const ch = (id: string) => f.cast.find((c) => c.id === id)!;
  const tr = find(f.subject) ?? (f.point ? undefined : f.actors[0]); const over = find(f.over); const c = tr ? ch(tr.characterId) : null; const H = c?.height ?? 1.75; const head: Vec3 = tr && c ? headAt(tr, c, 0) : (f.point ?? [0, 1, 0]); const st = tr ? actorAt(tr, 0) : null;
  const wide = f.size === 'EWS' || f.size === 'WS' || f.size === 'MLS'; const [aw, ah] = f.aspect.split(':').map(Number) as [number, number]; const group = !f.point && f.actors.length > 1 && !over && (!f.subject || (wide && !over && f.actors.length > 1 && !['follow', 'lead'].includes(f.move)));
  const fov = vfov(f.focal, s, f.aspect); let span = SIZE_INFO[f.size].span * H; let mid: Vec3 = head, base = st?.rot ?? 0;
  if (group && f.actors.length) { const hs = f.actors.map((a) => headAt(a, ch(a.characterId), 0)); mid = [avg(hs, 0), avg(hs, 1), avg(hs, 2)]; const w = Math.max(...hs.map((h) => dist(h, mid))) * 2 + 1.3; span = Math.max(span, (w * ah) / aw); }
  // Kadr markazi: bosh tepasidan pastga, bosh usti bo'shlig'i 8%
  const crown = group ? Math.max(...f.actors.map((a) => headAt(a, ch(a.characterId), 0)[1])) : mid[1]; const top = crown + 0.13 * H * 0.66; const feet = st?.y ?? 0; let cy = top + span * 0.08 - span / 2; if (f.size === 'WS') cy = Math.max(feet + span * 0.44, cy); if (f.size === 'EWS') cy = feet + span * 0.36; if (f.size === 'CU' || f.size === 'ECU') cy = head[1] + (f.size === 'ECU' ? 0.035 : 0.005); if (!tr) cy = mid[1];
  let d = span / 2 / Math.tan(fov / 2); let yaw: number; const side = f.side ?? 1; const N = lineNormal(f.actors);
  if (f.yaw !== undefined) yaw = f.yaw; else if (over && tr) { const h2 = headAt(over, ch(over.characterId), 0); yaw = (Math.atan2(h2[0] - head[0], h2[2] - head[2]) / D); }
  else if (group) yaw = Math.atan2(N[0] * side, N[2] * side) / D + (f.actors.length > 1 ? 12 : 24); else if (f.move === 'follow') yaw = base + 180; else { const o = f.size === 'CU' || f.size === 'ECU' ? 28 : 36; yaw = f.move === 'lead' ? base + 12 : pickSide([base + o, base - o], N, side); }
  const elev = ANGLE_INFO[f.angle].elev; let target: Vec3 = [mid[0], cy, mid[2]]; const at = (ya: number, el: number, dd: number): Vec3 => [target[0] + Math.sin(ya * D) * Math.cos(el * D) * dd, target[1] + Math.sin(el * D) * dd, target[2] + Math.cos(ya * D) * Math.cos(el * D) * dd];
  let pos: Vec3;
  if (over && tr) { // Yelka ortidan: kamera suhbatdoshning orqasida va yon tomonida
    const o = headAt(over, ch(over.characterId), 0); const v = sub(o, head), L = Math.hypot(v[0], v[2]) || 1; const nx = v[0] / L, nz = v[2] / L; const back = Math.max(0.62, d - L); const sg = (-nz * N[0] + nx * N[2]) * side >= 0 ? 1 : -1; const px = -nz * sg, pz = nx * sg; const half = Math.tan(fov / 2) * (aw / ah); const lat = Math.min((1.12 * half * back * (L + back)) / L, 1.7); pos = [o[0] + nx * back + px * lat, Math.max(0.1, o[1] + 0.02 + Math.tan(elev * D) * back), o[2] + nz * back + pz * lat]; const off = Math.min(0.3 * half * (L + back), 0.42); target = [head[0] - px * off, cy, head[2] - pz * off]; d = dist(pos, target);
  } else { const lens = 0.5 * span; const look = lookRoom(tr, yaw, base) * lens * 0.34; if (tr && !group) target = [target[0] + Math.cos(yaw * D) * look, target[1], target[2] - Math.sin(yaw * D) * look]; pos = at(yaw, elev, d); if (f.angle === 'worm') pos = [pos[0], 0.14, pos[2]]; if (pos[1] < 0.1) pos = [pos[0], 0.1, pos[2]]; }
  const roll = ANGLE_INFO[f.angle].roll; const key = (t: number, p: Vec3, tg: Vec3, fl = f.focal): CameraKey => ({ id: uid('k'), t, pos: p, target: tg, focal: fl, roll, focus: null });
  const rig: CameraRig = { keys: [key(0, pos, target)], ease: 'smooth', shake: 0, tstop: f.tstop ?? (wide ? 4 : 2.8), followId: null, lookId: null, focusId: tr?.characterId ?? null }; if (tr && actorAt(tr, f.duration).speed + dist(headAt(tr, c!, 0), headAt(tr, c!, f.duration)) > 0.6 && f.move !== 'follow' && f.move !== 'lead' && !group) rig.lookId = tr.characterId;
  return applyMove(rig, f.move, f.duration, { yaw, elev, base, subject: tr?.characterId ?? null, top: tr && !f.point ? top + 0.02 : undefined });
}
const avg = (v: Vec3[], i: 0 | 1 | 2) => v.reduce((a, x) => a + x[i], 0) / v.length;
/** 180° chizig'iga perpendikulyar birlik vektor: kamera qoladigan tomon. */
export function lineNormal(actors: ActorTrack[], t = 0): Vec3 {
  if (actors.length < 2) return [0, 0, 1]; const p = actorAt(actors[0]!, t), q = actorAt(actors[1]!, t); const x = q.x - p.x, z = q.z - p.z, l = Math.hypot(x, z); if (l < 0.05) return [0, 0, 1]; const n: Vec3 = [-z / l, 0, x / l]; const s = Math.abs(n[2]) > 0.05 ? Math.sign(n[2]) : Math.sign(n[0]); return [n[0] * s, 0, n[2] * s];
}
const pickSide = (yaws: number[], n: Vec3, side: number) => yaws.reduce((a, y) => ((Math.sin(y * D) * n[0] + Math.cos(y * D) * n[2]) * side > (Math.sin(a * D) * n[0] + Math.cos(a * D) * n[2]) * side ? y : a));
/** Nigoh yo'nalishida bo'sh joy: kadrda aktyor qaragan tomonga siljiydi */
function lookRoom(tr: ActorTrack | undefined, yaw: number, base: number): number { if (!tr) return 0; return Math.sin((base - yaw) * D) > 0 ? Math.min(Math.sin((base - yaw) * D), 0.8) : Math.max(Math.sin((base - yaw) * D), -0.8); }

/** Kamera harakati shablonini mavjud birinchi kalit ustiga quradi (qayta qo'llash xavfsiz). */
export function applyMove(rig: CameraRig, move: MoveId, dur: number, ctx: { yaw?: number; elev?: number; base?: number; subject: string | null; top?: number }): CameraRig {
  const a = rig.keys[0]!; const P = a.pos, T = a.target; const v = sub(P, T), d = Math.hypot(...v); const n: Vec3 = [v[0] / d, v[1] / d, v[2] / d]; const rl = Math.hypot(n[0], n[2]) || 1; const right: Vec3 = [n[2] / rl, 0, -n[0] / rl]; // kameraning o'ng tomoni
  const key = (t: number, p: Vec3, tg: Vec3, focal = a.focal): CameraKey => ({ ...a, id: uid('k'), t, pos: p[1] < 0.08 ? [p[0], 0.08, p[2]] : p, target: tg, focal }); const out: CameraRig = { ...rig, keys: [{ ...a, t: 0 }], shake: 0, followId: null, ease: 'smooth' }; if (move === 'follow' || move === 'lead') out.lookId = null; const amt = Math.min(1, 0.45 + dur / 8); // Yaqinlashganda bosh ustidagi joy saqlansin: nishon ham shunga mos ko'tariladi
  const lift = (k: number) => (ctx.top === undefined ? 0 : Math.max(0, (ctx.top - T[1]) * k));
  switch (move) {
    case 'static': break;
    case 'handheld': out.shake = 0.55; break;
    case 'dollyIn': { const y = lift(0.36 * amt); out.keys.push(key(dur, plus(plus(P, n, -d * 0.36 * amt), [0, y, 0]), plus(T, [0, y, 0]))); break; }
    case 'push': { const y = lift(0.12); out.keys.push(key(dur, plus(plus(P, n, -d * 0.12), [0, y, 0]), plus(T, [0, y, 0]))); out.ease = 'linear'; break; }
    case 'dollyOut': out.keys.push(key(dur, plus(P, n, d * 0.55 * amt), T)); break;
    case 'crash': out.keys.push(key(Math.min(dur, 0.7), P, T, a.focal * 2.4)); out.ease = 'in'; break;
    case 'truckL': case 'truckR': { const s = (move === 'truckL' ? -1 : 1) * Math.min(d * 0.62, 2.6) * amt; out.keys = [key(0, plus(P, right, -s / 2), plus(T, right, -s / 2)), key(dur, plus(P, right, s / 2), plus(T, right, s / 2))]; break; }
    case 'pan': { const s = d * 0.62; out.keys = [key(0, P, plus(T, right, -s)), key(dur, P, T)]; break; }
    case 'tilt': { out.keys = [key(0, P, plus(T, [0, -d * 0.5, 0])), key(dur, P, T)]; break; }
    case 'craneUp': out.keys.push(key(dur, [P[0] + n[0] * d * 0.35, P[1] + Math.min(2.6, d * 0.8) * amt, P[2] + n[2] * d * 0.35], T)); break;
    case 'craneDown': out.keys = [key(0, [P[0] + n[0] * d * 0.35, P[1] + Math.min(2.6, d * 0.8) * amt, P[2] + n[2] * d * 0.35], T), key(dur, P, T)]; break;
    case 'orbitL': case 'orbitR': { const sw = (move === 'orbitL' ? -1 : 1) * Math.min(62, 14 + dur * 8); const y0 = Math.atan2(v[0], v[2]), h = Math.hypot(v[0], v[2]); out.keys = [0, 0.25, 0.5, 0.75, 1].map((u) => { const y = y0 + (u - 0.5) * sw * D; return key(u * dur, [T[0] + Math.sin(y) * h, P[1], T[2] + Math.cos(y) * h], T); }); break; }
    case 'follow': case 'lead': out.followId = ctx.subject; out.shake = 0.22; break;
    case 'dollyZoom': { const f2 = a.focal * 2.1; out.keys.push(key(dur, plus(T, n, d * 2.1), T, f2)); out.ease = 'smooth'; break; }
  }
  return out;
}
