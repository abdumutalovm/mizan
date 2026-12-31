import type { ActorTrack, CameraRig, Character, MotionClip, Pose, Shot, Vec3 } from '../../shared/types.ts';
import { clamp, hash, lerp, smooth } from '../lib/util.ts';
import { blendPose, gait, poseDef, strideLength } from './pose.ts';

/** Vaqt bo'yicha holatni hisoblaydigan sof funksiyalar. Three.js'ga bog'liq emas: plan, tekshiruv va testlar ham shundan foydalanadi. */
const DEG = Math.PI / 180;
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const plus = (a: Vec3, b: Vec3, s = 1): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a: Vec3, b: Vec3) => len(sub(a, b));
const turn = (a: number, b: number, t: number) => { const d = ((((b - a) % 360) + 540) % 360) - 180; return a + d * t; };

/* ---------- Aktyor ---------- */
interface Seg { a: number; b: number; len: number; dir: number }
const segs = new WeakMap<ActorTrack['keys'], Seg[]>();
function segments(k: ActorTrack['keys']): Seg[] {
  let s = segs.get(k); if (!s) { s = []; for (let i = 0; i < k.length - 1; i++) { const a = k[i]!, b = k[i + 1]!; const dx = b.x - a.x, dz = b.z - a.z; s.push({ a: a.t, b: b.t, len: Math.hypot(dx, dz), dir: Math.atan2(dx, dz) / DEG }); } segs.set(k, s); }
  return s;
}
export interface ActorState { x: number; y: number; z: number; rot: number; speed: number; pose: Pose; poseId: string; moving: number }

/** Boshi va oxiri yumshoq, o'rtasi bir tekis: odam shunday yuradi. Qiymat va hosila qaytadi. */
function walkEase(u: number, dur: number): [number, number] {
  const e = clamp(0.35 / Math.max(dur, 0.1), 0.05, 0.5); const peak = 1 / (1 - e);
  if (u < e) return [(peak * u * u) / (2 * e), (peak * u) / e]; if (u > 1 - e) { const w = 1 - u; return [1 - (peak * w * w) / (2 * e), (peak * w) / e]; } return [peak * (u - e / 2), peak];
}

export function actorAt(tr: ActorTrack, t: number, clips: MotionClip[] = []): ActorState {
  const k = tr.keys; const first = k[0]!; let x = first.x, y = first.y, z = first.z, rot = first.rot, speed = 0, travelled = 0, mv = 0, cruise = 1.3, pathDir = first.rot; let A = first, C = first, u = 0;
  const S = segments(k);
  for (let i = 0; i < S.length; i++) {
    const s = S[i]!; if (t >= s.b) { travelled += s.len; A = C = k[i + 1]!; x = C.x; y = C.y; z = C.z; rot = C.rot; pathDir = C.rot; continue; } if (t < s.a) break;
    const d = Math.max(s.b - s.a, 1e-3); u = clamp((t - s.a) / d, 0, 1); A = k[i]!; C = k[i + 1]!; const [e, de] = walkEase(u, d);
    x = lerp(A.x, C.x, e); y = lerp(A.y, C.y, e); z = lerp(A.z, C.z, e); travelled += s.len * e; speed = (s.len * de) / d; cruise = Math.max(s.len / Math.max(d - 0.35, d * 0.5), 0.5); mv = smooth((speed - 0.12) / 0.45); rot = turn(A.rot, C.rot, smooth(u)); pathDir = s.dir;
    if (mv > 0) rot = turn(rot, pathDir, mv); break;
  }
  const pa = A.custom ?? poseDef(A.pose).pose, pc = C.custom ?? poseDef(C.pose).pose; const pd = C === A ? 0 : clamp((C.t - A.t) * 0.5, 0.35, 1.1); const bt = C === A ? 0 : smooth((t - (C.t - pd)) / pd);
  let pose = blendPose(pa, pc, bt); const def = poseDef(bt > 0.5 ? C.pose : A.pose); const custom = bt > 0.5 ? C.custom : A.custom;
  const clip = tr.clipId ? clips.find((c) => c.id === tr.clipId) : undefined;
  if (clip?.frames.length) { const f = clamp(t * clip.fps, 0, clip.frames.length - 1); const i = Math.floor(f); pose = blendPose(clip.frames[i]!, clip.frames[Math.min(i + 1, clip.frames.length - 1)]!, f - i); }
  else if (mv > 0.001 || ((def.id === 'walk' || def.id === 'run') && !custom)) {
    // Joyida "yurish" pozasi berilsa ham sikl aylanadi (yugurish yo'lakchasi kabi)
    const still = mv <= 0.001; const sp = still ? (def.id === 'run' ? 3.4 : 1.3) : cruise; const g = gait((still ? t * sp : travelled) / strideLength(sp), sp); const w = still ? 1 : mv;
    const over: Pose = { ...pose, legL: g.legL, legR: g.legR, footL: g.footL, footR: g.footR, seat: null, hips: plus(pose.seat === null ? pose.hips : [2, 0, 0], g.hips) };
    if (def.freeArms && !custom) { over.armL = g.armL; over.armR = g.armR; over.chest = plus(pose.chest, g.chest); }
    pose = blendPose(pose, over, w);
  }
  // Nafas va vazn ko'chishi: qotib qolgan maneken AI natijani ham qotirib qo'yadi
  const h = (hash(tr.characterId) % 100) / 16; const n = 0.5 + tr.energy; const br = Math.sin(t * 1.55 + h) * n; const sway = Math.sin(t * 0.53 + h * 2.1) * n;
  pose = { ...pose, spine: plus(pose.spine, [br * 0.5, 0, sway * 0.55]), chest: plus(pose.chest, [-br * 1.1, sway * 0.6, -sway * 0.4]), neck: plus(pose.neck, [br * 0.5, Math.sin(t * 0.37 + h) * 1.2 * n, 0]), head: plus(pose.head, [Math.sin(t * 0.71 + h) * 0.8 * n, Math.sin(t * 0.43 + h * 3) * 1.4 * n, sway * 0.5]) };
  return { x, y, z, rot, speed, pose, poseId: def.id, moving: mv };
}

/** Bosh markazi: [balandlik, oldinga siljish, yonga siljish], 1.78 m li skeletda o'lchangan. */
const HEAD: Record<string, [number, number, number?]> = {
  sneak: [1.38, 0.3], fight: [1.57, 0.1], punch: [1.56, 0.12], push: [1.45, 0.32], fall: [1.34, 0.4], run: [1.57, 0.13], walk: [1.61, 0.04], reach: [1.61, 0.13], leanWall: [1.59, -0.07],
  sit: [1.23, 0.01], sitLean: [1.12, 0.36], sitSlump: [1.18, -0.02], drive: [1.19, -0.06], floorSit: [0.77, 0.13], kneel: [1.28, 0.06], crouch: [0.91, 0.37], lie: [0.16, -0.7], collapse: [0.28, 0.14, -0.66], lookUp: [1.63, -0.13], despair: [1.61, 0.15], cry: [1.6, 0.18], lookPhone: [1.62, 0.12],
};
export function headAt(tr: ActorTrack, c: Pick<Character, 'height'>, t: number): Vec3 {
  const s = actorAt(tr, t); const k = c.height / 1.78; const [h, f, x = 0] = HEAD[s.poseId] ?? [1.65, 0.03]; const r = s.rot * DEG, sn = Math.sin(r), cs = Math.cos(r); return [s.x + (sn * f + cs * x) * k, s.y + h * k, s.z + (cs * f - sn * x) * k];
}

/* ---------- Kamera ---------- */
export interface CamState { pos: Vec3; target: Vec3; focal: number; roll: number; focus: number; tstop: number }
const EASE = { linear: (u: number) => u, smooth, in: (u: number) => u * u, out: (u: number) => 1 - (1 - u) * (1 - u) };
const cat = (a: number, b: number, c: number, d: number, u: number) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
const cat3 = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, u: number): Vec3 => [cat(a[0], b[0], c[0], d[0], u), cat(a[1], b[1], c[1], d[1], u), cat(a[2], b[2], c[2], d[2], u)];
const noise = (t: number, s: number) => Math.sin(t * 1.13 + s) * 0.5 + Math.sin(t * 2.71 + s * 1.7) * 0.28 + Math.sin(t * 5.9 + s * 2.9) * 0.13 + Math.sin(t * 11.3 + s * 4.1) * 0.05;

export function cameraAt(rig: CameraRig, t: number, dur: number, ctx: { actors: ActorTrack[]; cast: Character[]; seed: string }, still = false): CamState {
  const k = rig.keys; const a0 = k[0]!, z0 = k[k.length - 1]!; let pos = a0.pos, target = a0.target, focal = a0.focal, roll = a0.roll, focus = a0.focus;
  if (k.length > 1) {
    const span = Math.max(z0.t - a0.t, 1e-3); const e = a0.t + EASE[rig.ease](clamp((t - a0.t) / span, 0, 1)) * span; let i = 0; while (i < k.length - 2 && e > k[i + 1]!.t) i++;
    const a = k[i]!, b = k[i + 1]!; const u = clamp((e - a.t) / Math.max(b.t - a.t, 1e-3), 0, 1); const p = k[i - 1] ?? a, n = k[i + 2] ?? b;
    pos = cat3(p.pos, a.pos, b.pos, n.pos, u); target = cat3(p.target, a.target, b.target, n.target, u); focal = lerp(a.focal, b.focal, u); roll = lerp(a.roll, b.roll, u); focus = a.focus !== null && b.focus !== null ? lerp(a.focus, b.focus, u) : (u < 0.5 ? a.focus : b.focus);
  }
  const head = (id: string, at: number): Vec3 | null => { const tr = ctx.actors.find((x) => x.characterId === id), c = ctx.cast.find((x) => x.id === id); return tr && c ? headAt(tr, c, at) : null; };
  // Kuzatuvchi kamera yengil kechikadi: operator reaksiyasi
  if (rig.followId) { const h0 = head(rig.followId, 0), h1 = head(rig.followId, Math.max(0, t - 0.12)); if (h0 && h1) { const d = sub(h1, h0); pos = plus(pos, d); target = plus(target, d); } }
  if (rig.lookId) { const h0 = head(rig.lookId, 0), h1 = head(rig.lookId, Math.max(0, t - 0.1)); if (h0 && h1) { const base = rig.followId ? 0 : 1; target = plus(target, sub(h1, h0), base); } }
  if (rig.shake > 0 && !still) {
    const s = (hash(ctx.seed) % 1000) / 10, a = rig.shake, d = dist(pos, target); pos = plus(pos, [noise(t * 0.8, s) * 0.035 * a, noise(t * 0.9, s + 5) * 0.028 * a, noise(t * 0.7, s + 9) * 0.03 * a]);
    target = plus(target, [noise(t, s + 13) * 0.03 * a * d, noise(t * 1.1, s + 21) * 0.024 * a * d, noise(t, s + 34) * 0.03 * a * d]); roll += noise(t * 0.6, s + 3) * 0.9 * a;
  }
  if (focus === null) { const f = rig.focusId ? head(rig.focusId, t) : null; focus = f ? depthOf(pos, target, f) : dist(pos, target); }
  void dur; return { pos, target, focal, roll, focus: Math.max(focus, 0.15), tstop: rig.tstop };
}
/** Nuqtaning kamera o'qi bo'yicha chuqurligi (rezkost tekisligi) */
export function depthOf(pos: Vec3, target: Vec3, p: Vec3): number { const d = sub(target, pos), l = len(d) || 1; const q = sub(p, pos); return (q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / l; }

export interface Proj { x: number; y: number; z: number }
/** Dunyo nuqtasini kadrga proyeksiya qiladi: x,y ∈ [-1,1], z = chuqurlik (m), manfiy = kamera ortida */
export function project(c: CamState, p: Vec3, vfov: number, ratio: number): Proj {
  const f = sub(c.target, c.pos), fl = len(f) || 1; const F: Vec3 = [f[0] / fl, f[1] / fl, f[2] / fl]; let rx = -F[2], rz = F[0]; const rl = Math.hypot(rx, rz); if (rl < 1e-4) { rx = 1; rz = 0; } else { rx /= rl; rz /= rl; }
  const Rr: Vec3 = [rx, 0, rz]; const U: Vec3 = [Rr[1] * F[2] - Rr[2] * F[1], Rr[2] * F[0] - Rr[0] * F[2], Rr[0] * F[1] - Rr[1] * F[0]]; const q = sub(p, c.pos);
  const z = q[0] * F[0] + q[1] * F[1] + q[2] * F[2]; let X = q[0] * Rr[0] + q[2] * Rr[2], Y = q[0] * U[0] + q[1] * U[1] + q[2] * U[2]; const r = c.roll * DEG; const cs = Math.cos(r), sn = Math.sin(r); [X, Y] = [X * cs + Y * sn, -X * sn + Y * cs];
  const h = Math.tan(vfov / 2) * Math.max(Math.abs(z), 1e-3); return { x: X / (h * ratio), y: Y / h, z };
}
export const shotCam = (s: Shot, cast: Character[], t: number, still = false) => cameraAt(s.camera, t, s.duration, { actors: s.actors, cast, seed: s.id }, still);
