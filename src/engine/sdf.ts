/** Kichik SDF modellashtirish yadrosi: primitivlar, silliq birlashma va naive surface nets. */
export type V = [number, number, number];

export interface Prim {
  f: (x: number, y: number, z: number) => number;
  /** Chegaralovchi shar: uzoq nuqtalarda f() chaqirilmaydi */
  c: V; r: number;
  bone: number; region: number;
  /** Silliq birlashma radiusi */
  k: number; cut?: boolean;
}

const hyp = Math.hypot;
export const add = (a: V, b: V, s = 1): V => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const mirror = (a: V): V => [-a[0], a[1], a[2]];

export function cone(a: V, b: V, r1: number, r2: number, bone: number, region: number, k = 0.03): Prim {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2]; const l2 = bx * bx + by * by + bz * bz || 1e-9;
  return {
    f: (x, y, z) => {
      const px = x - a[0], py = y - a[1], pz = z - a[2];
      let t = (px * bx + py * by + pz * bz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      return hyp(px - bx * t, py - by * t, pz - bz * t) - (r1 + (r2 - r1) * t);
    },
    c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], r: Math.sqrt(l2) / 2 + Math.max(r1, r2), bone, region, k,
  };
}

export function ell(c: V, r: V, bone: number, region: number, k = 0.03): Prim {
  return {
    f: (x, y, z) => {
      const px = x - c[0], py = y - c[1], pz = z - c[2];
      const k0 = hyp(px / r[0], py / r[1], pz / r[2]); const k1 = hyp(px / (r[0] * r[0]), py / (r[1] * r[1]), pz / (r[2] * r[2]));
      return k1 < 1e-6 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
    },
    c, r: Math.max(r[0], r[1], r[2]), bone, region, k,
  };
}

/** Elliptik kesik konus: palto etagi, ko'ylak, shlyapa toji */
export function skirt(y0: number, y1: number, r0: [number, number], r1: [number, number], z0: number, z1: number, round: number, bone: number, region: number, k = 0.02, hollow = 0): Prim {
  const h = (y0 - y1) / 2, cy = (y0 + y1) / 2;
  return {
    f: (x, y, z) => {
      const t = Math.min(Math.max((y0 - y) / (y0 - y1), 0), 1);
      const rx = r0[0] + (r1[0] - r0[0]) * t, rz = r0[1] + (r1[1] - r0[1]) * t; const pz = z - (z0 + (z1 - z0) * t);
      const q = hyp(x / rx, pz / rz); let d = (q - 1) * Math.min(rx, rz);
      if (hollow) d = Math.max(d, -(d + hollow));
      const dy = Math.abs(y - cy) - h;
      const a = Math.max(d + round, 0), b = Math.max(dy + round, 0);
      return Math.min(Math.max(d + round, dy + round), 0) + hyp(a, b) - round;
    },
    c: [0, cy, (z0 + z1) / 2], r: hyp(h, Math.max(r0[0], r0[1], r1[0], r1[1])) + 0.02, bone, region, k,
  };
}

/** Yo'naltirilgan yumaloq quti (kaft). Uch o'q ortonormal bo'lishi kerak. */
export function obox(c: V, ax: [V, V, V], h: V, round: number, bone: number, region: number, k = 0.012): Prim {
  return {
    f: (x, y, z) => {
      const px = x - c[0], py = y - c[1], pz = z - c[2]; let o = 0, m = -1e9;
      for (let i = 0; i < 3; i++) {
        const a = ax[i]!; const q = Math.abs(px * a[0] + py * a[1] + pz * a[2]) - h[i]! + round;
        if (q > 0) o += q * q; if (q > m) m = q;
      }
      return Math.sqrt(o) + Math.min(m, 0) - round;
    },
    c, r: hyp(h[0], h[1], h[2]), bone, region, k,
  };
}

const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

export function field(prims: Prim[]) {
  const solid = prims.filter((p) => !p.cut), cuts = prims.filter((p) => p.cut);
  return (x: number, y: number, z: number) => {
    let d = 0.4;
    for (const p of solid) {
      const lb = hyp(x - p.c[0], y - p.c[1], z - p.c[2]) - p.r;
      if (lb > d + p.k) continue;
      d = smin(d, p.f(x, y, z), p.k);
    }
    for (const p of cuts) {
      if (hyp(x - p.c[0], y - p.c[1], z - p.c[2]) - p.r > p.k + 0.02) continue;
      d = smax(d, -p.f(x, y, z), p.k);
    }
    return d;
  };
}

export interface NetMesh { pos: number[]; nrm: number[]; idx: number[] }

/** Naive surface nets: har bir kesilgan katakda bitta vertex, tekis va toza to'r. */
export function surfaceNets(f: (x: number, y: number, z: number) => number, lo: V, hi: V, cell: number, floor = -1): NetMesh {
  const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1, ny = Math.ceil((hi[1] - lo[1]) / cell) + 1, nz = Math.ceil((hi[2] - lo[2]) / cell) + 1;
  const g = new Float32Array(nx * ny * nz); const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const fc = floor >= 0 ? (x: number, y: number, z: number) => Math.max(f(x, y, z), floor - y) : f;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
    const y = lo[1] + j * cell, z = lo[2] + k * cell; let i = 0;
    while (i < nx) {
      const d = fc(lo[0] + i * cell, y, z); const n = at(i, j, k); g[n] = d;
      // Uzoq bo'sh joyda bir necha katakni sakrab o'tamiz
      const skip = d > cell * 4 ? Math.min(Math.floor(d / cell) - 2, nx - 1 - i) : 0;
      for (let s = 1; s <= skip; s++) g[n + s] = d - s * cell > cell ? d - s * cell : cell;
      i += 1 + Math.max(skip, 0);
    }
  }
  const vid = new Int32Array(nx * ny * nz).fill(-1); const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
  const c = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let v = 0; v < 8; v++) { const d = g[at(i + (v & 1), j + ((v >> 1) & 1), k + (v >> 2))]!; c[v] = d; if (d < 0) mask |= 1 << v; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let a = 0; a < 8; a++) for (let ax = 1; ax <= 4; ax <<= 1) {
      if (a & ax) continue; const b = a | ax; const da = c[a]!, db = c[b]!;
      if ((da < 0) === (db < 0)) continue; const t = da / (da - db);
      sx += (a & 1) + (ax === 1 ? t : 0); sy += ((a >> 1) & 1) + (ax === 2 ? t : 0); sz += (a >> 2) + (ax === 4 ? t : 0); n++;
    }
    const x = lo[0] + (i + sx / n) * cell, y = lo[1] + (j + sy / n) * cell, z = lo[2] + (k + sz / n) * cell; const e = cell * 0.6;
    let gx = fc(x + e, y, z) - fc(x - e, y, z), gy = fc(x, y + e, z) - fc(x, y - e, z), gz = fc(x, y, z + e) - fc(x, y, z - e); const l = hyp(gx, gy, gz) || 1;
    gx /= l; gy /= l; gz /= l; vid[at(i, j, k)] = pos.length / 3; pos.push(x, y, z); nrm.push(gx, gy, gz);
  }
  const quad = (a: number, b: number, d: number, e: number, flip: boolean) => { if (a < 0 || b < 0 || d < 0 || e < 0) return; if (flip) idx.push(a, d, b, a, e, d); else idx.push(a, b, d, a, d, e); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = g[at(i, j, k)]! < 0;
    if (s !== g[at(i + 1, j, k)]! < 0) quad(vid[at(i, j - 1, k - 1)]!, vid[at(i, j, k - 1)]!, vid[at(i, j, k)]!, vid[at(i, j - 1, k)]!, !s);
    if (s !== g[at(i, j + 1, k)]! < 0) quad(vid[at(i - 1, j, k - 1)]!, vid[at(i - 1, j, k)]!, vid[at(i, j, k)]!, vid[at(i, j, k - 1)]!, !s);
    if (s !== g[at(i, j, k + 1)]! < 0) quad(vid[at(i - 1, j - 1, k)]!, vid[at(i, j - 1, k)]!, vid[at(i, j, k)]!, vid[at(i - 1, j, k)]!, !s);
  }
  return { pos, nrm, idx };
}

export function bounds(prims: Prim[], pad: number): [V, V] {
  const lo: V = [1e9, 1e9, 1e9], hi: V = [-1e9, -1e9, -1e9];
  for (const p of prims) if (!p.cut) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i]!, p.c[i]! - p.r - pad); hi[i] = Math.max(hi[i]!, p.c[i]! + p.r + pad); }
  return [lo, hi];
}
