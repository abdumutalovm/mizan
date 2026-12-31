import * as THREE from 'three';
import type { Pose, Vec3 } from '../../shared/types.ts';
import { B, joints, type Rig } from './body.ts';

const D = Math.PI / 180;
/** Yo'nalish vektori: fwd (oldinga +), out (tanadan tashqariga +), gradusda pastga osilgan holatdan */
const dir = (fwd: number, out = 0, side = 1): Vec3 => { const f = fwd * D, o = out * D; return [Math.sin(o) * side, -Math.cos(f) * Math.cos(o), Math.sin(f) * Math.cos(o)]; };
const v = (x: number, y: number, z: number): Vec3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

type Part = Partial<Pose>;
const L = (a: Vec3, b: Vec3): [Vec3, Vec3] => [a, b];
const hang: Pose = {
  hips: [0, 0, 0], spine: [1, 0, 0], chest: [-1, 0, 0], neck: [6, 0, 0], head: [-5, 0, 0],
  armL: L(dir(2, 10), dir(14, 4)), armR: L(dir(2, 10, -1), dir(14, 4, -1)), legL: L(dir(1, 4), dir(-3, 2)), legR: L(dir(1, 4, -1), dir(-3, 2, -1)),
  handL: [0, 0, 0], handR: [0, 0, 0], footL: 0, footR: 0, seat: null,
};
const mk = (p: Part): Pose => ({ ...structuredClone(hang), ...p });

export interface PoseDef { id: string; uz: string; en: string; group: 'turish' | 'harakat' | 'otirish' | 'holat' | 'his'; pose: Pose; prompt: string; freeArms?: boolean; freeLegs?: boolean }
const P = (id: string, uz: string, en: string, group: PoseDef['group'], prompt: string, p: Part, opt: { freeArms?: boolean; freeLegs?: boolean } = {}): PoseDef => ({ id, uz, en, group, prompt, pose: mk(p), ...opt });

export const POSES: PoseDef[] = [
  P('stand', 'Tik turish', 'Stand', 'turish', 'standing still, arms at the sides', {}, { freeArms: true, freeLegs: true }),
  P('relaxed', 'Erkin turish', 'Relaxed', 'turish', 'standing with weight on one leg', { hips: [0, 6, -4], spine: [2, -3, 5], chest: [-1, -4, 2], head: [-4, 5, -2], legL: L(dir(2, 7), dir(-2, 3)), legR: L(dir(12, 9, -1), dir(-14, 6, -1)), armL: L(dir(4, 12), dir(20, 0)), armR: L(dir(-4, 11, -1), dir(12, 2, -1)) }, { freeArms: true, freeLegs: true }),
  P('armsCrossed', "Qo'l chalishtirgan", 'Arms crossed', 'turish', 'standing with arms crossed over the chest', { spine: [-2, 0, 0], armL: L(dir(26, 13), v(-0.88, 0.1, 0.42)), armR: L(dir(30, 12, -1), v(0.86, 0.26, 0.46)), handL: [0, 0, 10], handR: [0, 0, -10] }, { freeLegs: true }),
  P('handsPockets', "Qo'l cho'ntakda", 'Hands in pockets', 'turish', 'standing with hands in coat pockets', { spine: [3, 0, 0], chest: [2, 0, 0], armL: L(dir(-14, 17), v(-0.3, -0.86, 0.42)), armR: L(dir(-14, 17, -1), v(0.3, -0.86, 0.42)) }, { freeLegs: true }),
  P('handsHips', "Qo'l belda", 'Hands on hips', 'turish', 'standing with hands on hips', { spine: [-3, 0, 0], armL: L(dir(-12, 44), v(-0.8, -0.55, 0.22)), armR: L(dir(-12, 44, -1), v(0.8, -0.55, 0.22)), handL: [0, 0, 30], handR: [0, 0, -30], legL: L(dir(2, 9), dir(-2, 6)), legR: L(dir(2, 9, -1), dir(-2, 6, -1)) }, { freeLegs: true }),
  P('phoneCall', 'Telefonda gaplashish', 'Phone call', 'turish', 'holding a phone to the ear', { head: [-3, 4, 6], armR: L(dir(30, 26, -1), v(0.36, 0.86, -0.02)), handR: [0, 0, 16], armL: L(dir(6, 11), dir(24, 0)) }, { freeLegs: true }),
  P('lookPhone', 'Telefonga qarash', 'Looking at phone', 'turish', 'looking down at a phone held in both hands', { spine: [4, 0, 0], chest: [6, 0, 0], neck: [18, 0, 0], head: [14, 0, 0], armL: L(dir(16, 9), v(-0.34, 0.34, 0.88)), armR: L(dir(16, 9, -1), v(0.34, 0.34, 0.88)) }, { freeLegs: true }),
  P('holdCup', 'Finjon ushlash', 'Holding a cup', 'turish', 'holding a cup near the chest', { armR: L(dir(14, 8, -1), v(0.3, 0.42, 0.86)), armL: L(dir(4, 11), dir(18, 2)) }, { freeLegs: true }),
  P('carry', "Chamadon ko'tarish", 'Carrying a case', 'turish', 'carrying a heavy suitcase in one hand', { spine: [1, 0, 5], chest: [0, 0, 4], head: [-3, 0, -5], armR: L(dir(0, 7, -1), dir(2, 2, -1)), armL: L(dir(2, 22), dir(18, 14)) }, { freeLegs: true }),
  P('point', "Ko'rsatish", 'Pointing', 'turish', 'pointing straight ahead with an extended arm', { chest: [0, 14, 0], head: [-4, -10, 0], armR: L(dir(84, 6, -1), dir(88, 2, -1)) }, { freeLegs: true }),
  P('reach', "Qo'l cho'zish", 'Reaching', 'turish', 'reaching forward with an open hand', { spine: [8, 6, 0], chest: [6, 10, 0], armR: L(dir(62, 8, -1), dir(80, 0, -1)), armL: L(dir(-8, 12), dir(10, 4)), legL: L(dir(18, 4), dir(2, 2)), legR: L(dir(-12, 4, -1), dir(-24, 3, -1)), footR: 16 }),
  P('wave', "Qo'l silkitish", 'Waving', 'turish', 'raising one hand to wave', { armR: L(dir(70, 48, -1), v(-0.16, 0.96, 0.16)) }, { freeLegs: true }),
  P('leanWall', 'Devorga suyanish', 'Leaning back', 'turish', 'leaning back against a wall', { hips: [-7, 0, 0], spine: [-2, 0, 0], neck: [10, 0, 0], legL: L(dir(13, 4), dir(13, 2)), legR: L(dir(34, 6, -1), dir(-30, 3, -1)), footR: 24, armL: L(dir(-6, 14), v(-0.26, -0.82, 0.5)), armR: L(dir(-6, 14, -1), v(0.26, -0.82, 0.5)) }),
  P('walk', 'Yurish', 'Walk', 'harakat', 'walking at an even pace', { spine: [3, 0, 0] }, { freeArms: true, freeLegs: true }),
  P('run', 'Yugurish', 'Run', 'harakat', 'running fast', { hips: [8, 0, 0], spine: [6, 0, 0], neck: [-4, 0, 0] }, { freeArms: true, freeLegs: true }),
  P('sneak', 'Pusib yurish', 'Sneak', 'harakat', 'moving low and careful', { hips: [18, 0, 0], spine: [12, 0, 0], neck: [-16, 0, 0], head: [-10, 0, 0], legL: L(dir(56, 8), dir(-36, 4)), legR: L(dir(34, 8, -1), dir(-46, 5, -1)), footR: 18, armL: L(dir(26, 16), dir(88, -4)), armR: L(dir(10, 16, -1), dir(74, -4, -1)) }),
  P('fight', 'Jang holati', 'Fighting stance', 'harakat', 'in a guarded fighting stance', { hips: [4, -28, 0], spine: [6, 4, 0], head: [2, 20, 0], legL: L(dir(26, 10), dir(-18, 6)), legR: L(dir(-2, 14, -1), dir(-40, 10, -1)), footR: 18, armL: L(dir(44, 14), v(-0.1, 0.72, 0.68)), armR: L(dir(20, 16, -1), v(0.24, 0.86, 0.44)) }),
  P('punch', 'Zarba', 'Punch', 'harakat', 'throwing a straight punch', { hips: [6, 26, 0], spine: [6, 14, 0], chest: [2, 16, 0], head: [0, -42, 0], legL: L(dir(34, 8), dir(-16, 4)), legR: L(dir(-22, 8, -1), dir(-32, 6, -1)), footR: 34, armR: L(dir(80, 2, -1), v(0.16, 0.02, 0.98)), armL: L(dir(18, 14), v(-0.24, 0.88, 0.4)) }),
  P('push', 'Itarish', 'Pushing', 'harakat', 'pushing hard with both hands', { hips: [24, 0, 0], spine: [8, 0, 0], neck: [-14, 0, 0], armL: L(dir(58, 6), dir(84, 0)), armR: L(dir(58, 6, -1), dir(84, 0, -1)), legL: L(dir(52, 5), dir(-12, 3)), legR: L(dir(-14, 5, -1), dir(-28, 3, -1)), footR: 34 }),
  P('fall', 'Qoqilish', 'Stumbling', 'harakat', 'losing balance and stumbling forward', { hips: [28, 8, 6], spine: [16, 0, 0], neck: [-20, 0, 0], legL: L(dir(62, 6), dir(-6, 4)), legR: L(dir(-22, 6, -1), dir(-74, 4, -1)), footR: 50, armL: L(dir(74, 34), dir(92, 14)), armR: L(dir(40, 46, -1), dir(86, 20, -1)) }),
  P('sit', "O'tirish", 'Sit', 'otirish', 'sitting upright', { hips: [-4, 0, 0], spine: [4, 0, 0], legL: L(dir(88, 8), dir(-2, 3)), legR: L(dir(88, 8, -1), dir(-2, 3, -1)), armL: L(dir(18, 9), v(-0.1, -0.3, 0.95)), armR: L(dir(18, 9, -1), v(0.1, -0.3, 0.95)), seat: 0.53 }),
  P('sitLean', "Egilib o'tirish", 'Sit, leaning in', 'otirish', 'sitting and leaning forward, elbows on knees', { hips: [20, 0, 0], spine: [16, 0, 0], chest: [8, 0, 0], neck: [-14, 0, 0], head: [-12, 0, 0], legL: L(dir(98, 14), dir(-8, 3)), legR: L(dir(98, 14, -1), dir(-8, 3, -1)), armL: L(dir(56, 6), v(-0.4, -0.16, 0.9)), armR: L(dir(56, 6, -1), v(0.4, -0.16, 0.9)), seat: 0.53 }),
  P('sitSlump', "Bo'shashib o'tirish", 'Sit, slumped', 'otirish', 'slumped back in the seat', { hips: [-24, 0, 0], spine: [12, 0, 0], chest: [12, 0, 0], neck: [18, 0, 0], head: [8, 0, 6], legL: L(dir(106, 12), dir(14, 4)), legR: L(dir(104, 14, -1), dir(6, 5, -1)), armL: L(dir(8, 18), v(-0.1, -0.5, 0.86)), armR: L(dir(8, 18, -1), v(0.1, -0.5, 0.86)), seat: 0.52 }),
  P('drive', 'Rulda', 'Driving', 'otirish', 'sitting at the wheel with both hands on it', { hips: [-10, 0, 0], spine: [4, 0, 0], legL: L(dir(92, 8), dir(22, 3)), legR: L(dir(92, 6, -1), dir(28, 2, -1)), armL: L(dir(46, 9), v(-0.16, 0.12, 0.98)), armR: L(dir(46, 9, -1), v(0.16, 0.12, 0.98)), seat: 0.5 }),
  P('floorSit', "Yerda o'tirish", 'Sit on the ground', 'otirish', 'sitting on the ground hugging the knees', { hips: [-16, 0, 0], spine: [20, 0, 0], chest: [14, 0, 0], neck: [10, 0, 0], legL: L(dir(128, 7), dir(-22, 3)), legR: L(dir(126, 7, -1), dir(-24, 3, -1)), armL: L(dir(62, 7), v(-0.62, -0.24, 0.74)), armR: L(dir(62, 7, -1), v(0.62, -0.3, 0.72)), seat: 0.11 }),
  P('kneel', "Tiz cho'kish", 'Kneel', 'holat', 'kneeling on one knee', { spine: [6, 0, 0], legL: L(dir(90, 6), dir(-4, 2)), legR: L(dir(-2, 6, -1), dir(-88, 3, -1)), footR: 62, armL: L(dir(34, 10), v(-0.2, -0.36, 0.9)), armR: L(dir(6, 12, -1), dir(24, 0, -1)) }),
  P('crouch', 'Cho\'kkalash', 'Crouch', 'holat', 'crouching low', { hips: [28, 0, 0], spine: [14, 0, 0], neck: [-22, 0, 0], head: [-10, 0, 0], legL: L(dir(124, 14), dir(-40, 4)), legR: L(dir(114, 14, -1), dir(-46, 4, -1)), footL: 20, footR: 26, armL: L(dir(58, 8), dir(84, -8)), armR: L(dir(50, 8, -1), dir(70, -8, -1)) }),
  P('lie', 'Yotish', 'Lying down', 'holat', 'lying on the back', { hips: [-90, 0, 0], spine: [2, 0, 0], neck: [8, 0, 0], legL: L(dir(2, 7), dir(-3, 6)), legR: L(dir(14, 9, -1), dir(-14, 6, -1)), armL: L(dir(2, 22), dir(12, 12)), armR: L(dir(10, 20, -1), v(0.7, -0.3, 0.6)), seat: 0.12 }),
  P('collapse', 'Yiqilgan', 'Collapsed', 'holat', 'lying on one side on the ground', { hips: [0, 0, 86], spine: [16, 0, -6], neck: [12, 0, -8], legL: L(dir(46, 4), dir(-32, 2)), legR: L(dir(22, 2, -1), dir(-26, 2, -1)), armL: L(dir(56, -4), v(0.2, -0.3, 0.92)), armR: L(dir(96, 4, -1), dir(110, 0, -1)), seat: 0.16 }),
  P('lookUp', 'Osmonga qarash', 'Looking up', 'his', 'head tilted back, looking up', { spine: [-5, 0, 0], chest: [-6, 0, 0], neck: [-16, 0, 0], head: [-22, 0, 0], armL: L(dir(-4, 13), dir(8, 8)), armR: L(dir(-4, 13, -1), dir(8, 8, -1)) }, { freeLegs: true }),
  P('despair', 'Umidsizlik', 'Despair', 'his', 'both hands pressed to the head', { spine: [8, 0, 0], chest: [6, 0, 0], neck: [16, 0, 0], head: [10, 0, 0], armL: L(dir(78, 40), v(-0.62, 0.76, -0.14)), armR: L(dir(78, 40, -1), v(0.62, 0.76, -0.14)) }, { freeLegs: true }),
  P('cry', 'Yuzini yopgan', 'Covering the face', 'his', 'covering the face with both hands', { spine: [10, 0, 0], chest: [8, 0, 0], neck: [18, 0, 0], head: [10, 0, 0], armL: L(dir(46, 8), v(-0.4, 0.9, 0.12)), armR: L(dir(46, 8, -1), v(0.4, 0.9, 0.12)) }, { freeLegs: true }),
  P('shrug', 'Yelka qisish', 'Shrug', 'his', 'shrugging with open palms', { head: [-2, 0, 8], armL: L(dir(4, 22), v(0.5, 0.3, 0.8)), armR: L(dir(4, 22, -1), v(-0.5, 0.3, 0.8)), handL: [0, 0, -30], handR: [0, 0, 30] }, { freeLegs: true }),
  P('hug', "Quchoqlash", 'Embrace', 'his', 'arms wrapped around the other person', { spine: [5, 0, 0], neck: [6, 0, 0], head: [2, 0, 12], armL: L(dir(66, 24), v(-0.76, 0.12, 0.62)), armR: L(dir(54, 24, -1), v(0.8, -0.04, 0.58)) }, { freeLegs: true }),
  P('pray', 'Duo', 'Prayer', 'his', 'palms held open in front of the chest', { spine: [4, 0, 0], neck: [12, 0, 0], head: [8, 0, 0], armL: L(dir(20, 8), v(-0.3, 0.44, 0.84)), armR: L(dir(20, 8, -1), v(0.3, 0.44, 0.84)) }, { freeLegs: true }),
];
const MAP = new Map(POSES.map((p) => [p.id, p]));
export const poseDef = (id: string): PoseDef => MAP.get(id) ?? POSES[0]!;

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mixN = (a: Vec3, b: Vec3, t: number): Vec3 => v(...mix(a, b, t));
const mix2 = (a: [Vec3, Vec3], b: [Vec3, Vec3], t: number): [Vec3, Vec3] => [mixN(a[0], b[0], t), mixN(a[1], b[1], t)];
export function blendPose(a: Pose, b: Pose, t: number): Pose {
  if (t <= 0) return a; if (t >= 1) return b;
  return {
    hips: mix(a.hips, b.hips, t), spine: mix(a.spine, b.spine, t), chest: mix(a.chest, b.chest, t), neck: mix(a.neck, b.neck, t), head: mix(a.head, b.head, t),
    armL: mix2(a.armL, b.armL, t), armR: mix2(a.armR, b.armR, t), legL: mix2(a.legL, b.legL, t), legR: mix2(a.legR, b.legR, t), handL: mix(a.handL, b.handL, t), handR: mix(a.handR, b.handR, t),
    footL: a.footL + (b.footL - a.footL) * t, footR: a.footR + (b.footR - a.footR) * t,
    seat: a.seat === null && b.seat === null ? null : a.seat === null ? (t > 0.5 ? b.seat : null) : b.seat === null ? (t < 0.5 ? a.seat : null) : a.seat + (b.seat - a.seat) * t,
  };
}

/** Ikki bo'g'inli IK: tizza oldinga qaraydi. Natija birlik yo'nalishlar. */
export function twoBone(target: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): [Vec3, Vec3] {
  const d = Math.min(target.length(), (l1 + l2) * 0.9995); const n = target.clone().normalize(); const cos = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d); const a = Math.acos(Math.min(1, Math.max(-1, cos)));
  const side = pole.clone().addScaledVector(n, -pole.dot(n)).normalize(); const u = n.clone().multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a)); const knee = u.clone().multiplyScalar(l1); const w = n.multiplyScalar(d).sub(knee).normalize();
  return [[u.x, u.y, u.z], [w.x, w.y, w.z]];
}

const J0 = joints('male'); const THIGH = Math.hypot(J0.shinL[0] - J0.thighL[0], J0.shinL[1] - J0.thighL[1], J0.shinL[2] - J0.thighL[2]); const SHIN = Math.hypot(J0.footL[0] - J0.shinL[0], J0.footL[1] - J0.shinL[1], J0.footL[2] - J0.shinL[2]);

/**
 * Yurish/yugurish sikli. Oyoq tayanch fazasida yerga nisbatan qo'zg'almaydi
 * (qadam uzunligi haqiqiy tezlikdan olinadi), shuning uchun oyoqlar "sirpanmaydi".
 */
export function gait(phase: number, speed: number): { legL: [Vec3, Vec3]; legR: [Vec3, Vec3]; armL: [Vec3, Vec3]; armR: [Vec3, Vec3]; footL: number; footR: number; drop: number; hips: Vec3; chest: Vec3; stride: number } {
  const run = Math.min(Math.max((speed - 1.9) / 1.4, 0), 1); const stance = 0.61 - run * 0.25; const cyc = strideLength(speed); const reach = (cyc * stance) / 2;
  const bob = Math.cos(phase * Math.PI * 4); const drop = 0.022 + run * 0.045 + bob * (0.014 + run * 0.026);
  const leg = (ph: number, s: number) => {
    const p = ((ph % 1) + 1) % 1; let z: number, y: number, pitch: number;
    if (p < stance) { const u = p / stance; z = reach - 2 * reach * u; const off = Math.max(0, (u - 0.62) / 0.38); pitch = off * off * (34 + run * 12) - Math.max(0, 1 - u / 0.14) * (16 - run * 12); y = off * off * 0.075; }
    else { const u = (p - stance) / (1 - stance); const e = u * u * (3 - 2 * u); z = -reach + 2 * reach * e; y = 0.075 * (1 - u) * (1 - u) + Math.sin(u * Math.PI) * (0.075 + run * 0.24) * (1 - u * 0.35); pitch = (34 + run * 12) * (1 - u) * (1 - u) - 16 * u * u * (1 - run); }
    const h = 0.93 - 0.085 - drop; const t = new THREE.Vector3(s * (0.012 - 0.02), -h + y, z);
    return { d: twoBone(t, THIGH, SHIN, new THREE.Vector3(s * 0.06, 0.12, 1)), pitch };
  };
  const l = leg(phase, 1), r = leg(phase + 0.5, -1); const sw = Math.cos(phase * Math.PI * 2 + 0.25), A = 21 + run * 26; const elbow = 16 + run * 74;
  const arm = (s: number, side: number): [Vec3, Vec3] => [dir(-4 + s * A, 8 + run * 4, side), dir(-4 + s * A + elbow + Math.max(0, s) * 14, 0 - run * 10, side)];
  return { legL: l.d, legR: r.d, footL: l.pitch, footR: r.pitch, drop, armL: arm(-sw, 1), armR: arm(sw, -1), hips: [0, -sw * (5 + run * 4), 0], chest: [0, sw * (8 + run * 8), 0], stride: cyc };
}
export const strideLength = (speed: number) => 0.62 + Math.min(speed, 6) * 0.56;

const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), qa = new THREE.Quaternion(), e1 = new THREE.Euler(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
const euler = (a: Vec3, out: THREE.Quaternion) => out.setFromEuler(e1.set(a[0] * D, a[1] * D, a[2] * D, 'YXZ'));

/** Pozani skeletga qo'llaydi: minimal burilish, oyoqlarni yerga avtomatik qo'yish. */
export function applyPose(rig: Rig, p: Pose) {
  const b = rig.bones, j = rig.joints;
  euler(p.hips, b[B.hips]!.quaternion); euler(p.spine, b[B.spine]!.quaternion); euler(p.chest, b[B.chest]!.quaternion); euler(p.neck, b[B.neck]!.quaternion); euler(p.head, b[B.head]!.quaternion);
  const limb = (up: number, lo: number, end: number, a: readonly number[], bb: readonly number[], c: readonly number[], d: [Vec3, Vec3]) => {
    const r1 = v1.set(bb[0]! - a[0]!, bb[1]! - a[1]!, bb[2]! - a[2]!).normalize(); q1.setFromUnitVectors(r1, v2.set(...d[0]).normalize()); b[up]!.quaternion.copy(q1);
    const r2 = v3.set(c[0]! - bb[0]!, c[1]! - bb[1]!, c[2]! - bb[2]!).normalize().applyQuaternion(q1); q2.setFromUnitVectors(r2, v2.set(...d[1]).normalize()); // dunyo burilishi = q2*q1
    b[lo]!.quaternion.copy(q1).invert().multiply(q2).multiply(q1); return end;
  };
  limb(B.upperArmL, B.foreArmL, B.handL, j.upperArmL, j.foreArmL, j.handL, p.armL); euler(p.handL, b[B.handL]!.quaternion);
  limb(B.upperArmR, B.foreArmR, B.handR, j.upperArmR, j.foreArmR, j.handR, p.armR); euler(p.handR, b[B.handR]!.quaternion);
  const hipsQ = b[B.hips]!.quaternion; let low = Infinity;
  for (const s of ['L', 'R'] as const) {
    const th = B[`thigh${s}`], sh = B[`shin${s}`], ft = B[`foot${s}`]; limb(th, sh, ft, j[`thigh${s}`], j[`shin${s}`], j[`foot${s}`], s === 'L' ? p.legL : p.legR);
    const shinW = q3.copy(hipsQ).multiply(b[th]!.quaternion).multiply(b[sh]!.quaternion); const down = v1.set(0, 1, 0).applyQuaternion(shinW).y; // 1 = tik
    const flat = Math.min(Math.max((down - 0.05) / 0.4, 0), 1); e1.setFromQuaternion(hipsQ, 'YXZ'); const yaw = e1.y; const pitch = (s === 'L' ? p.footL : p.footR) * D;
    qa.setFromEuler(e1.set(pitch, yaw + (s === 'L' ? 7 : -7) * D, 0, 'YXZ')); const follow = q2.copy(shinW).multiply(q1.setFromEuler(e1.set(24 * D, 0, 0))); follow.slerp(qa, flat); b[ft]!.quaternion.copy(shinW.invert()).multiply(follow);
  }
  // Tos balandligi: eng past nuqta (tovon, oyoq uchi, tizza) yerga tegadi
  const hb = b[B.hips]!; hb.position.set(0, 0, 0); hb.updateMatrixWorld(true); const inv = rig.root.matrixWorld.clone().invert();
  if (p.seat !== null) hb.position.y = p.seat; else {
    for (const s of ['L', 'R'] as const) {
      const f = b[B[`foot${s}`]]!; const pts: [THREE.Bone, Vec3][] = [[f, [0, -0.085, -0.05]], [f, [0.012, -0.085, 0.15]], [b[B[`shin${s}`]]!, [0, 0, 0.055]]];
      for (const [bone, o] of pts) { v1.set(...o).applyMatrix4(bone.matrixWorld).applyMatrix4(inv); if (v1.y < low) low = v1.y; }
    }
    hb.position.y = -low;
  }
  hb.updateMatrixWorld(true);
}

/** Bosh va ko'zlar nishonga buriladi. Bo'yin 38%, bosh 62%, qolganini ko'z bajaradi. */
export function applyLook(rig: Rig, target: THREE.Vector3 | null, weight: number) {
  const head = rig.bones[B.head]!, neck = rig.bones[B.neck]!; const eL = rig.bones[B.eyeL]!, eR = rig.bones[B.eyeR]!; eL.quaternion.identity(); eR.quaternion.identity();
  if (!target || weight <= 0) return;
  const chestQ = rig.bones[B.chest]!.getWorldQuaternion(q3).invert(); head.getWorldPosition(v1); const s = rig.scale; v1.y += 0.1 * s; const d = v2.copy(target).sub(v1).applyQuaternion(chestQ);
  const yaw = Math.atan2(d.x, d.z), pit = -Math.atan2(d.y, Math.hypot(d.x, d.z)); if (Math.abs(yaw) > 2.4) return;
  const cy = Math.max(-1.18, Math.min(1.18, yaw)), cp = Math.max(-0.62, Math.min(0.62, pit)); const w = weight * 0.86;
  neck.quaternion.slerp(q1.setFromEuler(e1.set(cp * 0.38, cy * 0.38, 0, 'YXZ')), w); head.quaternion.slerp(q2.setFromEuler(e1.set(cp * 0.62, cy * 0.62, 0, 'YXZ')), w); head.updateMatrixWorld(true);
  for (const e of [eL, eR]) {
    const hq = head.getWorldQuaternion(q3).invert(); e.getWorldPosition(v1); const g = v2.copy(target).sub(v1).applyQuaternion(hq); const y = Math.max(-0.5, Math.min(0.5, Math.atan2(g.x, g.z))), x = Math.max(-0.35, Math.min(0.35, -Math.atan2(g.y, Math.hypot(g.x, g.z)))); e.quaternion.setFromEuler(e1.set(x * weight, y * weight, 0, 'YXZ'));
  }
}
