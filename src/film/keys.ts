import type { ActorKey, ActorTrack, CameraKey, Character, Shot, Vec3 } from '../../shared/types.ts';
import { actorAt, cameraAt, headAt, sub, plus } from '../engine/evaluate.ts';
import { clamp, round, uid } from '../lib/util.ts';

/** Kalitlarni tahrirlash. Avto-kalit yoqilgan bo'lsa t vaqtga kalit qo'yiladi, aks holda butun yo'l suriladi. */
export const NEAR = 0.12;
export interface CamEdit { pos: Vec3; target: Vec3; focal: number; roll: number }
const r3 = (v: Vec3): Vec3 => [round(v[0], 3), round(v[1], 3), round(v[2], 3)];
/** Kuzatuv rejimida kamera kalitlari aktyor siljishisiz saqlanadi */
function shift(s: Shot, cast: Character[], t: number): { pos: Vec3; target: Vec3 } { const z: Vec3 = [0, 0, 0]; const rig = s.camera; const d = (id: string | null, lag: number): Vec3 => { const tr = s.actors.find((a) => a.characterId === id), c = cast.find((x) => x.id === id); return tr && c ? sub(headAt(tr, c, Math.max(0, t - lag)), headAt(tr, c, 0)) : z; }; const f = d(rig.followId, 0.12), l = rig.followId ? z : d(rig.lookId, 0.1); return { pos: f, target: plus(f, l) }; }
export const rawCam = (s: Shot, cast: Character[], t: number) => cameraAt({ ...s.camera, shake: 0 }, t, s.duration, { actors: s.actors, cast, seed: s.id }, true);
export function editCam(s: Shot, cast: Character[], t: number, auto: boolean, f: (c: CamEdit) => CamEdit): Shot {
  const c = rawCam(s, cast, t); const n = f({ pos: c.pos, target: c.target, focal: c.focal, roll: c.roll }); n.pos = [n.pos[0], clamp(n.pos[1], 0.05, 40), n.pos[2]]; n.focal = clamp(n.focal, 8, 300); const keys = s.camera.keys; const near = keys.findIndex((k) => Math.abs(k.t - t) < NEAR);
  if (auto && !(keys.length === 1 && near === 0)) { const o = shift(s, cast, t); const v = { pos: r3(sub(n.pos, o.pos)), target: r3(sub(n.target, o.target)), focal: round(n.focal, 1), roll: round(n.roll, 1) }; if (near >= 0) return { ...s, camera: { ...s.camera, keys: keys.map((k, i) => (i === near ? { ...k, ...v } : k)) } }; const k: CameraKey = { id: uid('k'), t: round(t, 2), focus: null, ...v }; return { ...s, camera: { ...s.camera, keys: [...keys, k].sort((a, b) => a.t - b.t) } }; }
  const dp = sub(n.pos, c.pos), dt = sub(n.target, c.target), q = n.focal / c.focal, dr = n.roll - c.roll; return { ...s, camera: { ...s.camera, keys: keys.map((k) => ({ ...k, pos: r3(plus(k.pos, dp)), target: r3(plus(k.target, dt)), focal: round(k.focal * q, 1), roll: round(k.roll + dr, 1) })) } };
}
export interface ActorEdit { x: number; y: number; z: number; rot: number; pose?: string }
export function editActor(s: Shot, id: string, t: number, auto: boolean, f: (a: ActorEdit) => ActorEdit): Shot {
  return { ...s, actors: s.actors.map((tr) => { if (tr.characterId !== id) return tr; const near = tr.keys.findIndex((k) => Math.abs(k.t - t) < NEAR); const base = near >= 0 ? tr.keys[near]! : null; const a = actorAt(tr, t); const c: ActorEdit = base ? { x: base.x, y: base.y, z: base.z, rot: base.rot, pose: base.pose } : { x: a.x, y: a.y, z: a.z, rot: a.rot, pose: a.poseId }; const n = f(c); const w = { x: round(n.x, 3), y: round(n.y, 3), z: round(n.z, 3), rot: round(((n.rot + 540) % 360) - 180, 1) };
    if (auto && !(tr.keys.length === 1 && near === 0)) { if (near >= 0) return { ...tr, keys: tr.keys.map((k, i) => (i === near ? { ...k, ...w, pose: n.pose ?? k.pose } : k)) }; const k: ActorKey = { id: uid('a'), t: round(t, 2), ...w, pose: n.pose ?? a.poseId }; return { ...tr, keys: [...tr.keys, k].sort((p, q) => p.t - q.t) }; }
    const dx = n.x - c.x, dy = n.y - c.y, dz = n.z - c.z, dr = n.rot - c.rot; return { ...tr, keys: tr.keys.map((k, i) => ({ ...k, x: round(k.x + dx, 3), y: round(k.y + dy, 3), z: round(k.z + dz, 3), rot: round(k.rot + dr, 1), ...(n.pose && n.pose !== c.pose && (tr.keys.length === 1 || i === Math.max(near, 0)) ? { pose: n.pose } : {}) })) }; }) };
}
/** t nuqtaga hozirgi holatni kalit qilib yozadi */
export const keyCam = (s: Shot, cast: Character[], t: number) => (s.camera.keys.some((k) => Math.abs(k.t - t) < NEAR) ? s : editCam(s, cast, t, true, (c) => c));
export const keyActor = (s: Shot, id: string, t: number) => { const tr = s.actors.find((a) => a.characterId === id); return !tr || tr.keys.some((k) => Math.abs(k.t - t) < NEAR) ? s : editActor(s, id, t, true, (a) => a); };
export function moveKey(s: Shot, lane: 'camera' | string, id: string, t: number): Shot { const to = round(clamp(t, 0, s.duration), 2); const go = <K extends { id: string; t: number }>(k: K[]) => k.map((x) => (x.id === id ? { ...x, t: to } : x)).sort((a, b) => a.t - b.t); return lane === 'camera' ? { ...s, camera: { ...s.camera, keys: go(s.camera.keys) } } : { ...s, actors: s.actors.map((a): ActorTrack => (a.characterId === lane ? { ...a, keys: go(a.keys) } : a)) }; }
export function dropKey(s: Shot, lane: 'camera' | string, id: string): Shot { return lane === 'camera' ? (s.camera.keys.length < 2 ? s : { ...s, camera: { ...s.camera, keys: s.camera.keys.filter((k) => k.id !== id) } }) : { ...s, actors: s.actors.map((a) => (a.characterId === lane && a.keys.length > 1 ? { ...a, keys: a.keys.filter((k) => k.id !== id) } : a)) }; }
/** Jonli yozilgan kamera harakatini ortiqcha nuqtalarsiz kalitlarga aylantiradi (Ramer–Douglas–Peucker) */
export function simplify(pts: (CamEdit & { t: number })[], eps = 0.035): (CamEdit & { t: number })[] {
  if (pts.length < 3) return pts; const a = pts[0]!, b = pts[pts.length - 1]!; let m = 0, at = 0; for (let i = 1; i < pts.length - 1; i++) { const p = pts[i]!, u = (p.t - a.t) / Math.max(b.t - a.t, 1e-6); let e = 0; for (const k of ['pos', 'target'] as const) for (let j = 0; j < 3; j++) e = Math.max(e, Math.abs(p[k][j]! - (a[k][j]! + (b[k][j]! - a[k][j]!) * u))); e = Math.max(e, (Math.abs(p.focal - (a.focal + (b.focal - a.focal) * u)) / a.focal) * 1.5); if (e > m) { m = e; at = i; } } if (m < eps) return [a, b]; return [...simplify(pts.slice(0, at + 1), eps).slice(0, -1), ...simplify(pts.slice(at), eps)];
}
export function bakeCam(s: Shot, pts: (CamEdit & { t: number })[]): Shot { const l = simplify(pts); if (!l.length) return s; return { ...s, camera: { ...s.camera, followId: null, lookId: null, ease: 'linear', keys: l.map((p) => ({ id: uid('k'), t: round(p.t, 2), pos: r3(p.pos), target: r3(p.target), focal: round(p.focal, 1), roll: round(p.roll, 1), focus: null })) } }; }
