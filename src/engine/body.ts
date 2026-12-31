import * as THREE from 'three';
import type { Build, Character, Hair, Outfit } from '../../shared/types.ts';
import { add, bounds, cone, ell, field, mirror, obox, skirt, surfaceNets, type Prim, type V } from './sdf.ts';

/** Skelet: barcha suyaklar tinch holatda dunyo o'qlariga parallel. Aktyor +Z ga qaraydi, chap tomoni +X. */
export const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'upperArmL', 'foreArmL', 'handL', 'upperArmR', 'foreArmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'eyeL', 'eyeR'] as const;
export type BoneName = (typeof BONES)[number];
export const B = Object.fromEntries(BONES.map((n, i) => [n, i])) as Record<BoneName, number>;
const PARENT: Record<BoneName, BoneName | null> = {
  hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', upperArmL: 'chest', foreArmL: 'upperArmL', handL: 'foreArmL', upperArmR: 'chest', foreArmR: 'upperArmR', handR: 'foreArmR',
  thighL: 'hips', shinL: 'thighL', footL: 'shinL', thighR: 'hips', shinR: 'thighR', footR: 'shinR', eyeL: 'head', eyeR: 'head',
};

/** Rang hududlari */
export const R = { skin: 0, top: 1, bottom: 2, hair: 3, shoe: 4, lip: 5, white: 6, iris: 7, pupil: 8, accent: 9 } as const;

interface Dim { sh: number; hip: number; chest: number; waist: number; belly: number; bust: number; limb: number; head: number; jaw: number; neck: number }
const DIM: Record<Build, Dim> = {
  male: { sh: 0.185, hip: 0.094, chest: 1, waist: 1, belly: 0, bust: 0, limb: 1, head: 1, jaw: 1, neck: 1 },
  female: { sh: 0.16, hip: 0.1, chest: 0.86, waist: 0.84, belly: 0, bust: 1, limb: 0.86, head: 0.97, jaw: 0.86, neck: 0.8 },
  child: { sh: 0.158, hip: 0.09, chest: 0.86, waist: 0.98, belly: 0.25, bust: 0, limb: 0.92, head: 1.26, jaw: 0.86, neck: 0.8 },
  heavy: { sh: 0.2, hip: 0.105, chest: 1.18, waist: 1.36, belly: 1, bust: 0, limb: 1.22, head: 1.04, jaw: 1.16, neck: 1.28 },
  elder: { sh: 0.17, hip: 0.094, chest: 0.94, waist: 1.04, belly: 0.35, bust: 0, limb: 0.88, head: 1, jaw: 0.94, neck: 0.84 },
};

export type Joints = Record<BoneName, V>;
export function joints(build: Build): Joints {
  const d = DIM[build]; const s = d.sh, j: Partial<Joints> = {
    hips: [0, 0.95, 0], spine: [0, 1.07, -0.005], chest: [0, 1.25, -0.012], neck: [0, 1.47, -0.018], head: [0, 1.56, 0],
    upperArmL: [s, 1.408, -0.012], foreArmL: [s + 0.18, 1.203, -0.016], handL: [s + 0.34, 1.012, 0],
    thighL: [d.hip, 0.93, 0], shinL: [d.hip + 0.008, 0.5, 0.008], footL: [d.hip + 0.012, 0.085, -0.012],
    eyeL: [0.0315 * d.head, 1.56 + 0.108 * d.head, 0.0755 * d.head],
  };
  for (const n of ['upperArm', 'foreArm', 'hand', 'thigh', 'shin', 'foot', 'eye'] as const) j[`${n}R`] = mirror(j[`${n}L`]!);
  return j as Joints;
}
export const TOE: V = [0.012, -0.05, 0.16];

function bodyPrims(build: Build, outfit: Outfit): Prim[] {
  const d = DIM[build], j = joints(build), o: Prim[] = []; const clothed = outfit !== 'base';
  const top = clothed ? R.top : R.skin, bot = clothed ? R.bottom : R.skin; const jacket = outfit === 'coat' || outfit === 'suit' || outfit === 'casual';
  const puff = outfit === 'coat' ? 0.021 : outfit === 'casual' ? 0.014 : outfit === 'suit' ? 0.012 : outfit === 'dress' ? 0.004 : 0;
  const longCoat = outfit === 'dress' || outfit === 'coat'; const L = d.limb, W = d.waist, C = d.chest;
  // Tana
  o.push(ell([0, 0.955, -0.004], [0.142 * (d.hip / 0.094) + puff * 0.5, 0.105, 0.105 * (0.5 + W / 2) + puff * 0.5], B.hips, clothed ? top : bot, 0.05));
  o.push(ell([0, 1.075, 0.002], [0.124 * W + puff, 0.12, 0.09 * W + puff], B.spine, top, 0.06));
  o.push(ell([0, 1.265, -0.006], [0.15 * C + puff, 0.175, 0.108 * C + puff], B.chest, top, 0.06));
  o.push(cone([-j.upperArmL[0] + 0.045, 1.405, -0.016], [j.upperArmL[0] - 0.045, 1.405, -0.016], 0.052 * C + puff * 0.6, 0.052 * C + puff * 0.6, B.chest, top, 0.05));
  for (const s of [1, -1]) {
    o.push(cone([s * 0.035, 1.47, -0.024], [s * (j.upperArmL[0] - 0.03), 1.425, -0.02], 0.034 * d.neck + puff * 0.5, 0.036 + puff * 0.5, B.chest, top, 0.04));
    o.push(ell([s * 0.066, 0.9, -0.05], [0.078, 0.088, 0.075 * (0.7 + 0.3 * W)], B.hips, longCoat ? top : bot, 0.045));
    if (d.bust) o.push(ell([s * 0.062, 1.268, 0.074], [0.056 + puff * 0.4, 0.058 + puff * 0.4, 0.05 + puff * 0.4], B.chest, top, 0.045));
    else o.push(ell([s * 0.068 * C, 1.305, 0.056 * C], [0.07, 0.052, 0.046 + puff], B.chest, top, 0.05));
  }
  if (d.belly) o.push(ell([0, 1.05, 0.05], [0.125 * W * 0.92 + puff, 0.13, 0.095 * d.belly + 0.03 + puff], B.spine, top, 0.08));
  if (clothed) o.push(cone([0, 1.42, -0.022], [0, outfit === 'dress' ? 1.44 : 1.478, -0.018], 0.066 * d.neck + puff * 0.3, 0.0585 * d.neck, B.chest, top, 0.022));
  else o.push(cone([0, 1.43, -0.02], [0, 1.575, -0.002], 0.056 * d.neck, 0.05 * d.neck, B.neck, R.skin, 0.03));
  if (outfit === 'coat' || outfit === 'suit') {
    o.push(cone([0.055, 1.474, -0.03], [-0.055, 1.474, -0.03], 0.03, 0.03, B.chest, top, 0.016));
    for (const s of [1, -1]) o.push(cone([s * 0.056, 1.468, -0.012], [s * 0.022, 1.32, 0.106 * C + puff], 0.021, 0.014, B.chest, top, 0.012));
    if (outfit === 'suit') o.push(cone([0, 1.452, 0.03], [0, 1.33, 0.109 * C + puff], 0.026, 0.013, B.chest, R.accent, 0.004));
  }
  if (outfit === 'casual') o.push(cone([0.05, 1.478, -0.034], [-0.05, 1.478, -0.034], 0.034, 0.034, B.chest, top, 0.03), ell([0, 1.445, -0.082], [0.085, 0.052, 0.036], B.chest, top, 0.035));
  // Etaklar
  if (outfit === 'coat') o.push(skirt(1.08, 0.5, [0.14 * W + puff, 0.104 * W + puff], [0.205 * (0.6 + 0.4 * W), 0.158], 0, -0.004, 0.014, B.hips, top, 0.05, 0.03));
  if (outfit === 'dress') o.push(skirt(1.04, 0.5, [0.13 * W, 0.1 * W], [0.22, 0.185], 0, 0, 0.01, B.hips, top, 0.06, 0.024));
  if (outfit === 'suit' || outfit === 'casual') o.push(skirt(1.08, 0.865, [0.136 * W + puff, 0.1 * W + puff], [0.158 * (0.6 + 0.4 * W) + puff, 0.12 + puff], 0, -0.004, 0.012, B.hips, top, 0.04));
  // Qo'l va oyoqlar
  for (const side of ['L', 'R'] as const) {
    const m = side === 'L' ? (v: V) => v : mirror; const A = (n: 'upperArm' | 'foreArm' | 'hand' | 'thigh' | 'shin' | 'foot') => j[`${n}${side}`];
    const sleeve = clothed && !(outfit === 'dress' && build === 'child'); const ar = sleeve ? top : R.skin, ap = sleeve ? puff : 0;
    o.push(ell(add(A('upperArm'), m([0.002, -0.006, 0])), [0.049 * L + ap, 0.056 * L + ap, 0.052 * L + ap], B[`upperArm${side}`], ar, 0.04));
    o.push(cone(A('upperArm'), A('foreArm'), 0.047 * L + ap, 0.039 * L + ap, B[`upperArm${side}`], ar, 0.035));
    const cuff: V = add(A('foreArm'), [(A('hand')[0] - A('foreArm')[0]), (A('hand')[1] - A('foreArm')[1]), (A('hand')[2] - A('foreArm')[2])], 0.96);
    o.push(cone(A('foreArm'), cuff, 0.041 * L + ap, (jacket ? 0.034 : 0.027) * L + ap * 0.7, B[`foreArm${side}`], ar, 0.03));
    if (sleeve) o.push(cone(add(A('foreArm'), [A('hand')[0] - A('foreArm')[0], A('hand')[1] - A('foreArm')[1], 0.004], 0.8), A('hand'), 0.027, 0.0245, B[`foreArm${side}`], R.skin, 0.006));
    const lr = outfit === 'dress' ? R.skin : bot, lp = clothed && outfit !== 'dress' ? 0.012 : 0;
    o.push(cone(add(A('thigh'), m([-0.004, 0.0, -0.004])), A('shin'), 0.084 * (0.4 + 0.6 * L) + lp, 0.054 * L + lp, B[`thigh${side}`], longCoat ? top : lr, 0.04));
    o.push(ell(add(A('shin'), [0, -0.12, -0.022]), [0.05 * L + lp * 0.6, 0.115, 0.052 * L + lp * 0.6], B[`shin${side}`], lr, 0.05));
    const hem = add(A('foot'), [0, clothed && outfit !== 'dress' ? -0.012 : 0.02, 0]);
    o.push(cone(A('shin'), hem, 0.053 * L + lp, 0.036 * L + lp * 1.6, B[`shin${side}`], lr, 0.03));
    const fr = clothed ? R.shoe : R.skin, f = A('foot');
    o.push(cone(add(f, m([0, -0.045, -0.028])), add(f, m([0.008, -0.052, 0.085])), 0.043, 0.037, B[`foot${side}`], fr, 0.025));
    o.push(cone(add(f, m([0.002, -0.054, 0.075])), add(f, m([0.014, -0.058, 0.15])), 0.038, 0.029, B[`foot${side}`], fr, 0.03));
    o.push(cone(add(f, [0, 0.012, 0]), add(f, m([0.003, -0.03, 0.035])), clothed ? 0.041 : 0.036, 0.036, B[`foot${side}`], fr, 0.03));
  }
  return o;
}

function handPrims(build: Build, side: 'L' | 'R'): Prim[] {
  const j = joints(build), m = side === 'L' ? (v: V) => v : mirror; const w = j[`hand${side}`]; const s = DIM[build].limb * 0.35 + 0.65; const bone = B[`hand${side}`];
  const d = m([0.642, -0.7667, 0]), z: V = [0, 0, 1], n = m([-0.7667, -0.642, 0]); // n: kaft tomoni (tanaga)
  const at = (a: number, b: number, c: number): V => [w[0] + (d[0] * a + z[0] * b + n[0] * c) * s, w[1] + (d[1] * a + z[1] * b + n[1] * c) * s, w[2] + (d[2] * a + z[2] * b + n[2] * c) * s];
  const o: Prim[] = [cone(at(-0.03, 0, 0), at(0.02, 0, 0), 0.0255 * s, 0.026 * s, B[`foreArm${side}`], R.skin, 0.02), obox(at(0.052, 0, 0), [d, z, n], [0.045 * s, 0.038 * s, 0.0145 * s], 0.012 * s, bone, R.skin, 0.02)];
  const fingers: [number, number][] = [[0.0285, 0.066], [0.0095, 0.076], [-0.0095, 0.071], [-0.0275, 0.054]];
  fingers.forEach(([b, len], i) => {
    const c = 0.012 + i * 0.003; const k1 = at(0.09, b, 0.001), k2 = at(0.09 + len * 0.5, b * 1.06, c * 0.7), k3 = at(0.09 + len * 0.94, b * 1.04, c * 2.3);
    o.push(cone(k1, k2, 0.0094 * s, 0.0086 * s, bone, R.skin, 0.006), cone(k2, k3, 0.0086 * s, 0.0068 * s, bone, R.skin, 0.006));
  });
  o.push(cone(at(0.018, 0.024, 0.006), at(0.05, 0.05, 0.016), 0.0145 * s, 0.0112 * s, bone, R.skin, 0.014), cone(at(0.05, 0.05, 0.016), at(0.084, 0.058, 0.022), 0.0108 * s, 0.0082 * s, bone, R.skin, 0.006));
  return o;
}

function headPrims(build: Build, hair: Hair): Prim[] {
  const d = DIM[build], S = d.head, J = d.jaw, b = B.head; const p = (x: number, y: number, z: number): V => [x * S, 1.56 + y * S, z * S]; const s = (v: V): V => [v[0] * S, v[1] * S, v[2] * S];
  const o: Prim[] = [
    ell(p(0, 0.132, -0.014), s([0.0745, 0.0885, 0.0945]), b, R.skin, 0.03),
    ell(p(0, 0.082, 0.022), s([0.0575 * (0.5 + J / 2), 0.082, 0.066]), b, R.skin, 0.035),
    ell(p(0, 0.022, 0.066), s([0.024 * J, 0.019, 0.02]), b, R.skin, 0.026),
    cone([0, 1.44, -0.022], p(0, 0.035, -0.012), 0.0535 * d.neck, 0.05 * d.neck, B.neck, R.skin, 0.03),
    cone(p(-0.03, 0.128, 0.077), p(0.03, 0.128, 0.077), 0.0125 * S, 0.0125 * S, b, R.skin, 0.018),
    cone(p(0, 0.116, 0.084), p(0, 0.081, 0.1035), 0.0078 * S, 0.0098 * S, b, R.skin, 0.014),
    ell(p(0, 0.0775, 0.099), s([0.0158, 0.0085, 0.0115]), b, R.skin, 0.008),
    ell(p(0, 0.05, 0.0775), s([0.026, 0.017, 0.016]), b, R.skin, 0.02),
    ell(p(0, 0.0535, 0.0865), s([0.0215, 0.0036, 0.0088]), b, R.lip, 0.003),
    ell(p(0, 0.0468, 0.0862), s([0.0178, 0.0046, 0.0084]), b, R.lip, 0.003),
  ];
  for (const x of [1, -1]) {
    o.push(cone(p(x * 0.052 * J, 0.052, 0.004), p(x * 0.018, 0.018, 0.062), 0.0195 * S, 0.0165 * S, b, R.skin, 0.03));
    o.push(ell(p(x * 0.043, 0.083, 0.058), s([0.021, 0.018, 0.021]), b, R.skin, 0.024));
    o.push(ell(p(x * 0.0765, 0.098, -0.008), s([0.0085, 0.029, 0.0175]), b, R.skin, 0.008));
    const cut = ell(p(x * 0.0315, 0.108, 0.0985), s([0.0172, 0.0082, 0.0165]), b, R.skin, 0.007); cut.cut = true; o.push(cut);
    // Yuqori qovoq va qosh
    o.push(cone(p(x * 0.0175, 0.1105, 0.085), p(x * 0.0315, 0.1158, 0.0882), 0.0038 * S, 0.0046 * S, b, R.skin, 0.005), cone(p(x * 0.0315, 0.1158, 0.0882), p(x * 0.0465, 0.1085, 0.079), 0.0046 * S, 0.0038 * S, b, R.skin, 0.005));
    o.push(cone(p(x * 0.02, 0.1008, 0.0842), p(x * 0.044, 0.1002, 0.08), 0.0034 * S, 0.0034 * S, b, R.skin, 0.006));
    o.push(cone(p(x * 0.0145, 0.1275, 0.0898), p(x * 0.036, 0.1322, 0.0852), 0.0032 * S, 0.0034 * S, b, R.hair, 0.003), cone(p(x * 0.036, 0.1322, 0.0852), p(x * 0.052, 0.1245, 0.0715), 0.0034 * S, 0.0018 * S, b, R.hair, 0.003));
  }
  if (hair !== 'none') {
    const shell = ell(p(0, 0.143, -0.02), s([0.0835, 0.094, 0.1015]), b, R.hair, 0.008); const base = shell.f; const long = hair === 'long' || hair === 'bun';
    // Yuz uchun old tomonni ochib qo'yamiz: soch chizig'i peshonadan quloqqa tushadi
    shell.f = (x, y, z) => { const hy = (y - 1.56) / S, hz = z / S, hx = Math.abs(x) / S; const line = (0.166 - Math.max(0, 0.055 - hz) * 1.05 - hx * 0.14) - hy; const low = (long ? 0.03 : 0.048) - hy; const clump = (Math.sin(Math.atan2(x, z + 0.02) * 23 + hy * 34) + 0.6 * Math.sin(Math.atan2(x, z) * 51 - hy * 60)) * 0.0011; return Math.max(base(x, y, z) + clump, line * S * 0.7, low * S); };
    if (hair !== 'hat') o.push(shell); else { const f2 = shell.f; shell.f = (x, y, z) => Math.max(f2(x, y, z), y - 1.56 - 0.165 * S); o.push(shell); }
    if (hair === 'short') o.push(ell(p(0.012, 0.21, 0.028), s([0.06, 0.026, 0.055]), b, R.hair, 0.02));
    if (hair === 'bun') o.push(ell(p(0, 0.178, -0.122), s([0.041, 0.039, 0.035]), b, R.hair, 0.01));
    if (hair === 'long') {
      o.push(cone(p(0, 0.12, -0.075), p(0, -0.085, -0.078), 0.062 * S, 0.05 * S, b, R.hair, 0.03));
      for (const x of [1, -1]) o.push(cone(p(x * 0.071, 0.125, -0.014), p(x * 0.074, -0.075, -0.028), 0.026 * S, 0.021 * S, b, R.hair, 0.022));
    }
    if (hair === 'cap') o.push(ell(p(0, 0.17, -0.012), s([0.093, 0.062, 0.108]), b, R.accent, 0.004), ell(p(0, 0.158, 0.1), s([0.062, 0.0075, 0.05]), b, R.accent, 0.008));
    if (hair === 'hat') {
      const brim = ell(p(0, 0.166, 0.002), s([0.148, 0.0085, 0.162]), b, R.accent, 0.01); o.push(brim, skirtAt(p(0, 0, -0.004), 0.255 * S, 0.165 * S, [0.074 * S, 0.09 * S], [0.086 * S, 0.104 * S], b));
    }
  }
  return o;
}
function skirtAt(c: V, y1: number, y0: number, r0: [number, number], r1: [number, number], bone: number): Prim {
  const base = skirt(c[1] + y1, c[1] + y0, r0, r1, c[2], c[2], 0.014, bone, R.accent, 0.01); return base;
}

export interface BodyData { geo: THREE.BufferGeometry; regA: Uint8Array; regB: Uint8Array; regW: Float32Array; joints: Joints }
const cache = new Map<string, BodyData>();

/** Shu suyakka qo'shni bo'lmagan suyaklar vaznga aralashmaydi (qo'l tanaga, chap oyoq o'ngga yopishmaydi). */
const NEAR: number[][] = BONES.map((n) => {
  const s = new Set<number>([B[n]]); const p = PARENT[n]; if (p) s.add(B[p]);
  for (const c of BONES) if (PARENT[c] === n) s.add(B[c]); return [...s];
});

export function bodyData(build: Build, outfit: Outfit, hair: Hair): BodyData {
  const key = `${build}|${outfit}|${hair}`; const hit = cache.get(key); if (hit) return hit;
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [], si: number[] = [], sw: number[] = [], ra: number[] = [], rb: number[] = [], rw: number[] = [];
  const j = joints(build); const longCloth = outfit === 'coat' || outfit === 'dress';
  const part = (prims: Prim[], cell: number, floor = -1, ySplit?: number) => {
    const [lo, hi] = bounds(prims, cell * 2.5); if (ySplit !== undefined) lo[1] = ySplit;
    const base = pos.length / 3; const net = surfaceNets(field(prims), lo, hi, cell, floor); const solid = prims.filter((p) => !p.cut);
    const ds = new Float64Array(BONES.length), rs = new Float64Array(10);
    for (let i = 0; i < net.pos.length; i += 3) {
      const x = net.pos[i]!, y = net.pos[i + 1]!, z = net.pos[i + 2]!; ds.fill(9); rs.fill(9);
      for (const p of solid) {
        if (Math.hypot(x - p.c[0], y - p.c[1], z - p.c[2]) - p.r > 0.12) continue;
        const v = p.f(x, y, z); if (v < ds[p.bone]!) ds[p.bone] = v; if (v < rs[p.region]!) rs[p.region] = v;
      }
      let bi = 0; for (let b = 1; b < ds.length; b++) if (ds[b]! < ds[bi]!) bi = b;
      const w = new Map<number, number>();
      for (const b of NEAR[bi]!) if (ds[b]! < 8) w.set(b, Math.exp(-(ds[b]! - ds[bi]!) / 0.02));
      // Palto va ko'ylak etagi sonlarga qisman ergashadi
      if (longCloth && y < 0.94 && (bi === B.hips) && ds[bi]! < 0.02) {
        const t = Math.min((0.94 - y) / 0.4, 1) * 0.72; const l = 1 / (1 + Math.exp(-x / 0.035)); w.clear(); w.set(B.hips, 1 - t); w.set(B.thighL, t * l); w.set(B.thighR, t * (1 - l));
      }
      const top = [...w.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4); const sum = top.reduce((a, e) => a + e[1], 0) || 1;
      for (let q = 0; q < 4; q++) { si.push(top[q]?.[0] ?? 0); sw.push((top[q]?.[1] ?? 0) / sum); }
      let r1 = 0; for (let r = 1; r < 10; r++) if (rs[r]! < rs[r1]!) r1 = r; let r2 = r1 === 0 ? 1 : 0; for (let r = 0; r < 10; r++) if (r !== r1 && rs[r]! < rs[r2]!) r2 = r;
      ra.push(r1); rb.push(r2); rw.push(Math.max(0, 0.5 - (rs[r2]! - rs[r1]!) / (cell * 0.5)));
      pos.push(x, y, z); nrm.push(net.nrm[i]!, net.nrm[i + 1]!, net.nrm[i + 2]!);
    }
    for (const q of net.idx) idx.push(base + q);
  };
  part(bodyPrims(build, outfit), 0.0125, 0.0015);
  part(headPrims(build, hair), 0.0042);
  part(handPrims(build, 'L'), 0.0048); part(handPrims(build, 'R'), 0.0048);
  // Ko'zlar: alohida mayin sharlar, nigoh yo'nalishi yaqin planda o'qiladi
  for (const side of ['L', 'R'] as const) {
    const g = new THREE.SphereGeometry(0.0128 * DIM[build].head, 28, 20); g.rotateX(Math.PI / 2); const e = j[`eye${side}`]; const base = pos.length / 3; const p = g.attributes.position!, n = g.attributes.normal!;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i) + e[0], p.getY(i) + e[1], p.getZ(i) + e[2]); nrm.push(n.getX(i), n.getY(i), n.getZ(i)); si.push(B[`eye${side}`], 0, 0, 0); sw.push(1, 0, 0, 0);
      const a = Math.acos(Math.min(1, n.getZ(i))); const reg = a < 0.23 ? R.pupil : a < 0.53 ? R.iris : R.white; ra.push(reg); rb.push(reg); rw.push(0);
    }
    for (let i = 0; i < g.index!.count; i++) idx.push(base + g.index!.getX(i)); g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); geo.setIndex(idx);
  const data: BodyData = { geo, regA: Uint8Array.from(ra), regB: Uint8Array.from(rb), regW: Float32Array.from(rw), joints: j }; cache.set(key, data); return data;
}

/** Hudud bo'yicha g'adir-budurlik: teri, mato, soch, charm, ko'z */
const ROUGH = [0.5, 0.86, 0.88, 0.62, 0.4, 0.36, 0.1, 0.06, 0.05, 0.7];
function paint(d: BodyData, pal: THREE.Color[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'skinIndex', 'skinWeight']) g.setAttribute(n, d.geo.getAttribute(n)); g.setIndex(d.geo.index);
  const n = d.regA.length, c = new Float32Array(n * 3), rg = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = pal[d.regA[i]!]!, b = pal[d.regB[i]!]!, w = d.regW[i]!; c[i * 3] = a.r + (b.r - a.r) * w; c[i * 3 + 1] = a.g + (b.g - a.g) * w; c[i * 3 + 2] = a.b + (b.b - a.b) * w; rg[i] = ROUGH[d.regA[i]!]!; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aRgh', new THREE.BufferAttribute(rg, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.4); return g;
}

const col = (h: string) => new THREE.Color(h);
export function clayPalette(tape: string): THREE.Color[] {
  const t = col(tape), k = (f: number) => t.clone().multiplyScalar(f); const pale = t.clone().lerp(col('#ffffff'), 0.32);
  return [pale, t, k(0.72), k(0.42), k(0.34), pale.clone().lerp(t, 0.4), col('#e6e3dc'), k(0.22), col('#101010'), k(0.6)];
}
export function filmPalette(c: Pick<Character, 'skin' | 'clothTop' | 'clothBottom' | 'hairColor'>): THREE.Color[] {
  const skin = col(c.skin), top = col(c.clothTop); const lip = skin.clone().lerp(col('#8e3a34'), 0.42);
  return [skin, top, col(c.clothBottom), col(c.hairColor), col('#17130f'), lip, col('#d8d2c8'), col('#3a2415'), col('#050505'), top.clone().lerp(col('#e9e4d8'), 0.35)];
}

export interface Rig { root: THREE.Group; bones: THREE.Bone[]; skeleton: THREE.Skeleton; clay: THREE.SkinnedMesh; film: THREE.SkinnedMesh; joints: Joints; scale: number }

export function buildRig(c: Character, clayMat: THREE.Material, filmMat: THREE.Material): Rig {
  const d = bodyData(c.build, c.outfit, c.hair); const bones = BONES.map((n) => { const b = new THREE.Bone(); b.name = n; return b; });
  BONES.forEach((n, i) => { const p = PARENT[n]; const a = d.joints[n], o = p ? d.joints[p] : ([0, 0, 0] as V); bones[i]!.position.set(a[0] - o[0], a[1] - o[1], a[2] - o[2]); if (p) bones[B[p]]!.add(bones[i]!); });
  const root = new THREE.Group(); root.name = c.id; root.add(bones[0]!); root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones); const mk = (pal: THREE.Color[], m: THREE.Material) => { const s = new THREE.SkinnedMesh(paint(d, pal), m); s.bind(skeleton, new THREE.Matrix4()); s.castShadow = s.receiveShadow = true; s.frustumCulled = false; root.add(s); return s; };
  const clay = mk(clayPalette(c.tape), clayMat), film = mk(filmPalette(c), filmMat); const scale = c.height / 1.78; root.scale.setScalar(scale);
  return { root, bones, skeleton, clay, film, joints: d.joints, scale };
}
