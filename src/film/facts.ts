import type { Aspect, Character, Project, Shot, ShotAngle, ShotSize, Vec3 } from '../../shared/types.ts';
import { actorAt, depthOf, dist, headAt, project, shotCam, sub, type CamState } from '../engine/evaluate.ts';
import { classifyAngle, classifySize, ratio, sensorById, vfov } from './optics.ts';

/** 3D sahnadan o'lchanadigan faktlar: prompt va nazoratchi taxmin qilmaydi, shu raqamlarga tayanadi. */
type Ctx = Pick<Project, 'cast' | 'aspect' | 'sensorId' | 'motion'>;
const D = Math.PI / 180;
export interface ActorFact { id: string; name: string; x: number; y: number; depth: number; visible: boolean; facing: 'camera' | 'three-quarter' | 'profile' | 'away'; look: 'left' | 'right' | 'none'; pose: string; moving: number; head: Vec3; topY: number }
export interface Moment { t: number; cam: CamState; size: ShotSize; angle: ShotAngle; visible: number; actors: ActorFact[]; elev: number; azimuth: number; subjectDist: number }

export function subjectOf(s: Shot): string | null { return s.camera.focusId ?? s.actors[0]?.characterId ?? null; }

export function momentAt(p: Ctx, s: Shot, t: number): Moment {
  const cam = shotCam(s, p.cast, t, true), sensor = sensorById(p.sensorId), fov = vfov(cam.focal, sensor, p.aspect as Aspect), r = ratio(p.aspect);
  const actors: ActorFact[] = s.actors.flatMap((tr) => {
    const c = p.cast.find((x) => x.id === tr.characterId); if (!c) return []; const head = headAt(tr, c, t), st = actorAt(tr, t, p.motion); const q = project(cam, head, fov, r), top = project(cam, [head[0], head[1] + 0.075 * c.height, head[2]], fov, r);
    const toCam = Math.atan2(cam.pos[0] - st.x, cam.pos[2] - st.z) / D; let a = ((((st.rot - toCam) % 360) + 540) % 360) - 180; const target = lookPoint(p.cast, s, tr, t, cam); if (target) { const la = Math.atan2(target[0] - head[0], target[2] - head[2]) / D; let d = ((((la - toCam) % 360) + 540) % 360) - 180; if (Math.abs(((d - a + 540) % 360) - 180) > 80) d = a + Math.sign(((d - a + 540) % 360) - 180) * 80; a = ((d + 540) % 360) - 180; }
    const m = Math.abs(a);
    return [{ id: c.id, name: c.name, x: q.x, y: q.y, depth: q.z, visible: q.z > 0.1 && Math.abs(q.x) < 1 && Math.abs(q.y) < 1.05, facing: m < 25 ? 'camera' : m < 65 ? 'three-quarter' : m < 115 ? 'profile' : 'away', look: m < 14 || m > 166 ? 'none' : a > 0 ? 'right' : 'left', pose: st.poseId, moving: st.moving, head, topY: top.y } satisfies ActorFact];
  });
  const sid = subjectOf(s); const sub0 = actors.find((a) => a.id === sid) ?? null; const d = sub0 ? Math.max(sub0.depth, 0.1) : dist(cam.pos, cam.target); const visible = 2 * d * Math.tan(fov / 2); const H = p.cast.find((c) => c.id === sid)?.height ?? 1.75;
  const v = sub(cam.pos, cam.target), h = Math.hypot(v[0], v[2]); const elev = Math.atan2(v[1], h) / D; const insert = s.size === 'INSERT' || !sub0?.visible; return { t, cam, visible, size: insert ? 'INSERT' : classifySize(visible, H), angle: classifyAngle(elev, cam.pos[1], cam.roll), actors, elev, azimuth: Math.atan2(v[0], v[2]) / D, subjectDist: d };
}
function lookPoint(cast: Character[], s: Shot, tr: Shot['actors'][number], t: number, cam: CamState): Vec3 | null { if (tr.look.type === 'camera') return cam.pos; if (tr.look.type !== 'actor') return null; const id = tr.look.id; const o = s.actors.find((x) => x.characterId === id), c = cast.find((x) => x.id === id); return o && c && id !== tr.characterId ? headAt(o, c, t) : null; }

/** Kamera qanday harakat qilganini kalitlardan o'lchaydi */
export interface CameraFacts { dolly: number; lateral: number; rise: number; orbit: number; zoom: number; panDeg: number; tiltDeg: number; travel: number }
export function cameraFacts(p: Ctx, s: Shot): CameraFacts {
  const n = 12; const ms = Array.from({ length: n + 1 }, (_, i) => shotCam(s, p.cast, (i / n) * s.duration, true)); const a = ms[0]!, b = ms[n]!; const f = sub(a.target, a.pos), fl = Math.hypot(...f) || 1; const F: Vec3 = [f[0] / fl, f[1] / fl, f[2] / fl]; const rl = Math.hypot(F[0], F[2]) || 1; const R: Vec3 = [-F[2] / rl, 0, F[0] / rl]; const m = sub(b.pos, a.pos);
  let travel = 0, orbit = 0; const az = (c: CamState) => Math.atan2(c.pos[0] - c.target[0], c.pos[2] - c.target[2]) / D; for (let i = 0; i < n; i++) { travel += dist(ms[i]!.pos, ms[i + 1]!.pos); orbit += ((((az(ms[i + 1]!) - az(ms[i]!)) % 360) + 540) % 360) - 180; }
  const yaw = (c: CamState) => Math.atan2(c.target[0] - c.pos[0], c.target[2] - c.pos[2]) / D, pitch = (c: CamState) => Math.atan2(c.target[1] - c.pos[1], Math.hypot(c.target[0] - c.pos[0], c.target[2] - c.pos[2])) / D; const targetMoved = dist(a.target, b.target);
  return { dolly: depthOf(a.pos, a.target, b.pos), lateral: m[0] * R[0] + m[2] * R[2], rise: m[1], orbit: targetMoved < 0.4 && travel > 0.4 ? orbit : 0, zoom: b.focal / a.focal, panDeg: -(((((yaw(b) - yaw(a)) % 360) + 540) % 360) - 180), tiltDeg: pitch(b) - pitch(a), travel };
}
export const shotsOf = (p: Project, sceneId: string) => p.shots.filter((s) => s.sceneId === sceneId);
/** Kadr raqami: 2-sahna, 3-kadr = "2C" emas, xalqaro slate usulida "2-3" */
export function slate(p: Project, s: Shot): string { const i = p.scenes.findIndex((x) => x.id === s.sceneId); return `${i + 1}-${shotsOf(p, s.sceneId).findIndex((x) => x.id === s.id) + 1}`; }
/** Montaj tartibidagi barcha kadrlar */
export const ordered = (p: Project) => p.scenes.flatMap((sc) => shotsOf(p, sc.id));
