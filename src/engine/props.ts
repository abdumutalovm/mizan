import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PropKind } from '../../shared/types.ts';
import { rng } from '../lib/util.ts';

/** Protsedurali rekvizit va dekor. Har bir predmet o'lchami metrda, asosi yerda, old tomoni +Z. */
export type Surf = 'main' | 'dark' | 'light' | 'metal' | 'glass' | 'wood' | 'fabric' | 'glow' | 'glowCool' | 'brick' | 'plaster' | 'concrete' | 'leaf' | 'bark' | 'rubber';
export interface Piece { surf: Surf; geo: THREE.BufferGeometry }
export interface PropInfo { kind: PropKind; uz: string; en: string; w: number; h: number; d: number; color: string; group: 'dekor' | 'mebel' | 'predmet' | 'tashqi'; prompt: string }

const I = (kind: PropKind, uz: string, en: string, w: number, h: number, d: number, color: string, group: PropInfo['group'], prompt = en.toLowerCase()): PropInfo => ({ kind, uz, en, w, h, d, color, group, prompt });
export const PROPS: PropInfo[] = [
  I('wall', 'Devor', 'Wall', 4, 2.8, 0.16, '#8a857b', 'dekor', 'plaster wall'), I('wallDoor', 'Eshikli devor', 'Wall with doorway', 4, 2.8, 0.16, '#8a857b', 'dekor', 'wall with an open doorway'), I('wallWindow', 'Derazali devor', 'Wall with window', 4, 2.8, 0.16, '#8a857b', 'dekor', 'wall with a tall window'),
  I('door', 'Eshik', 'Door', 0.95, 2.1, 0.06, '#5b4330', 'dekor', 'wooden door'), I('floor', "Pol bo'lagi", 'Floor panel', 4, 0.04, 4, '#6d5a45', 'dekor', 'wooden floor'), I('platform', 'Platforma', 'Raised platform', 12, 0.9, 4, '#6f6d69', 'dekor', 'concrete platform'), I('stairs', 'Zinapoya', 'Stairs', 2, 1.6, 2.6, '#77736c', 'dekor', 'concrete stairs'),
  I('column', 'Ustun', 'Column', 0.4, 4, 0.4, '#5e625f', 'dekor', 'steel column'), I('arch', 'Arka', 'Arch', 3.4, 4, 0.7, '#8d7a62', 'dekor', 'brick arch'), I('building', 'Bino', 'Building', 14, 18, 10, '#4c4b4a', 'tashqi', 'apartment building with a few lit windows'),
  I('table', 'Stol', 'Table', 1.4, 0.75, 0.8, '#6a4a30', 'mebel', 'wooden table'), I('desk', 'Ish stoli', 'Desk', 1.5, 0.76, 0.7, '#54402e', 'mebel', 'desk'), I('chair', 'Stul', 'Chair', 0.46, 0.9, 0.5, '#5a3f2b', 'mebel', 'wooden chair'), I('bench', "O'rindiq", 'Bench', 1.8, 0.85, 0.55, '#5b4632', 'mebel', 'slatted bench'),
  I('sofa', 'Divan', 'Sofa', 2, 0.82, 0.92, '#4e5a55', 'mebel', 'worn fabric sofa'), I('bed', 'Karavot', 'Bed', 1.6, 0.95, 2.1, '#b3aca0', 'mebel', 'bed with rumpled sheets'), I('counter', 'Peshtaxta', 'Counter', 2.6, 1.06, 0.65, '#5c4636', 'mebel', 'bar counter'), I('shelf', 'Javon', 'Shelf', 1.2, 2, 0.35, '#54402e', 'mebel', 'bookshelf'),
  I('lamp', 'Torsher', 'Floor lamp', 0.4, 1.6, 0.4, '#c9a873', 'predmet', 'floor lamp'), I('pendant', 'Osma chiroq', 'Pendant lamp', 0.42, 0.3, 0.42, '#3a4038', 'predmet', 'hanging pendant lamp'), I('streetLamp', "Ko'cha chirog'i", 'Street lamp', 0.5, 4.6, 1.2, '#2f3330', 'tashqi', 'street lamp'),
  I('car', 'Avtomobil', 'Car', 1.84, 1.45, 4.5, '#4a2022', 'tashqi', 'parked sedan'), I('train', 'Poyezd vagoni', 'Train car', 18, 3.5, 2.8, '#2f5a4c', 'tashqi', 'passenger train car with lit windows'), I('tree', 'Daraxt', 'Tree', 3.6, 6, 3.6, '#46552f', 'tashqi', 'tree'), I('rock', 'Tosh', 'Rock', 1.6, 1, 1.3, '#716a60', 'tashqi', 'boulder'), I('fence', "Panjara", 'Fence', 3, 1.1, 0.06, '#33373a', 'tashqi', 'iron fence'),
  I('crate', 'Quti', 'Crate', 0.7, 0.7, 0.7, '#7d6344', 'predmet', 'wooden crate'), I('barrel', 'Bochka', 'Barrel', 0.6, 0.88, 0.6, '#5a4437', 'predmet', 'metal barrel'), I('suitcase', 'Chamadon', 'Suitcase', 0.62, 0.48, 0.2, '#6b3a22', 'predmet', 'old leather suitcase'), I('phone', 'Telefon', 'Phone', 0.075, 0.012, 0.155, '#16181a', 'predmet', 'smartphone with a lit screen'), I('cup', 'Finjon', 'Cup', 0.085, 0.09, 0.085, '#d9d3c5', 'predmet', 'ceramic cup'),
  I('sign', 'Tablo', 'Sign', 2, 0.5, 0.12, '#16324a', 'predmet', 'illuminated station sign'), I('screen', 'Ekran', 'Screen', 1.3, 0.8, 0.06, '#101214', 'predmet', 'glowing screen'),
];
export const propInfo = (k: PropKind) => PROPS.find((p) => p.kind === k)!;

type G = THREE.BufferGeometry;
const at = (g: G, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): G => { if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; };
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0): G => at(new THREE.BoxGeometry(w, h, d), x, y + h / 2, z);
const rbox = (w: number, h: number, d: number, r: number, x = 0, y = 0, z = 0): G => at(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), x, y + h / 2, z);
const cyl = (r1: number, r2: number, h: number, x = 0, y = 0, z = 0, seg = 24): G => at(new THREE.CylinderGeometry(r1, r2, h, seg), x, y + h / 2, z);
const rod = (r: number, l: number, x: number, y: number, z: number, axis: 'x' | 'z'): G => at(new THREE.CylinderGeometry(r, r, l, 12), x, y, z, 0, axis === 'z' ? Math.PI / 2 : 0, axis === 'x' ? Math.PI / 2 : 0);

/** Qirrali tosh: tasodifiy tekisliklar bilan kesilgan shar */
function crag(r: number, seed: number, sq: [number, number, number]): G {
  const g = new THREE.IcosahedronGeometry(r, 14); const p = g.attributes.position!; const v = new THREE.Vector3(), q = rng(seed); const cuts = Array.from({ length: 26 }, () => ({ n: new THREE.Vector3(q() * 2 - 1, q() * 1.7 - 0.7, q() * 2 - 1).normalize(), d: r * (0.66 + q() * 0.3) }));
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); let k = 1; const n = v.clone().normalize(); for (const c of cuts) { const t = n.dot(c.n); if (t > 0.05) k = Math.min(k, c.d / (t * r)); } const w = 1 + 0.018 * Math.sin(n.x * 23 + n.y * 17) * Math.cos(n.z * 19 + n.y * 9); v.multiplyScalar(k * w); p.setXYZ(i, v.x * sq[0], v.y * sq[1], v.z * sq[2]); } g.computeVertexNormals(); return g;
}
function blob(r: number, seed: number, detail: number, sq: [number, number, number], amp: number): G {
  const raw = new THREE.IcosahedronGeometry(r, detail); raw.deleteAttribute('normal'); raw.deleteAttribute('uv'); const g = mergeVertices(raw, 1e-4); const p = g.attributes.position!; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = v.clone().normalize(); const k = Math.sin(n.x * 3.1 + seed) * Math.cos(n.y * 4.3 + seed * 2) + 0.6 * Math.sin(n.z * 7.7 + seed * 3 + n.x * 5) + 0.35 * Math.sin(n.y * 13 + n.z * 11 + seed); v.multiplyScalar(1 + k * amp); p.setXYZ(i, v.x * sq[0], v.y * sq[1], v.z * sq[2]); }
  g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.count * 2), 2)); return g;
}

const MAKE: Record<PropKind, () => [Surf, G][]> = {
  wall: () => [['plaster', box(4, 2.8, 0.16)], ['wood', box(4, 0.1, 0.19)]],
  wallDoor: () => [['plaster', box(1.45, 2.8, 0.16, -1.275)], ['plaster', box(1.45, 2.8, 0.16, 1.275)], ['plaster', box(1.1, 0.66, 0.16, 0, 2.14)], ['wood', box(0.07, 2.14, 0.22, -0.53)], ['wood', box(0.07, 2.14, 0.22, 0.53)], ['wood', box(1.13, 0.07, 0.22, 0, 2.1)]],
  wallWindow: () => [['plaster', box(1.3, 2.8, 0.16, -1.35)], ['plaster', box(1.3, 2.8, 0.16, 1.35)], ['plaster', box(1.4, 0.85, 0.16)], ['plaster', box(1.4, 0.4, 0.16, 0, 2.4)], ['wood', box(1.5, 0.05, 0.28, 0, 0.83, 0.05)], ['wood', box(0.05, 1.55, 0.08, 0, 0.85)], ['wood', box(1.4, 0.04, 0.08, 0, 1.75)], ['wood', box(0.05, 1.55, 0.2, -0.69, 0.85)], ['wood', box(0.05, 1.55, 0.2, 0.69, 0.85)]],
  door: () => [['wood', rbox(0.95, 2.1, 0.045, 0.006)], ['wood', rbox(0.7, 0.8, 0.055, 0.01, 0, 0.18)], ['wood', rbox(0.7, 0.8, 0.055, 0.01, 0, 1.12)], ['metal', at(new THREE.SphereGeometry(0.03, 16, 12), 0.4, 1.02, 0.05)]],
  floor: () => [['wood', box(4, 0.04, 4)]],
  platform: () => [['concrete', box(12, 0.9, 4)], ['light', box(12, 0.006, 0.12, 0, 0.9, 1.72)], ['dark', box(12, 0.12, 0.05, 0, 0.72, 2.0)]],
  stairs: () => Array.from({ length: 8 }, (_, i): [Surf, G] => ['concrete', box(2, 0.2 * (i + 1), 0.325, 0, 0, 1.3 - 0.1625 - i * 0.325)]),
  column: () => [['metal', box(0.26, 4, 0.035, 0, 0, 0.12)], ['metal', box(0.26, 4, 0.035, 0, 0, -0.12)], ['metal', box(0.03, 4, 0.24)], ['concrete', box(0.48, 0.24, 0.48)], ['metal', box(0.44, 0.05, 0.44, 0, 0.24)]],
  arch: () => { const s = new THREE.Shape(); s.moveTo(-1.7, 0); s.lineTo(-1.7, 4); s.lineTo(1.7, 4); s.lineTo(1.7, 0); s.lineTo(1.1, 0); s.lineTo(1.1, 2.2); s.absarc(0, 2.2, 1.1, 0, Math.PI, false); s.lineTo(-1.1, 0); s.closePath(); return [['brick', at(new THREE.ExtrudeGeometry(s, { depth: 0.7, bevelEnabled: false, curveSegments: 24 }), 0, 0, -0.35)]]; },
  building: () => {
    const o: [Surf, G][] = [['concrete', box(14, 18, 10)], ['dark', box(14.3, 0.4, 10.3, 0, 18)]]; const r = rng(7);
    for (let f = 0; f < 6; f++) for (let i = 0; i < 6; i++) for (const s of [1, -1]) { const lit = r(); o.push([lit > 0.82 ? 'glow' : lit > 0.76 ? 'glowCool' : 'glass', box(1.15, 1.5, 0.04, -5.8 + i * 2.32, 1 + f * 2.85, s * 5.01)]); o.push(['light', box(1.35, 0.08, 0.16, -5.8 + i * 2.32, 0.92 + f * 2.85, s * 5.05)]); }
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) for (const s of [1, -1]) o.push([r() > 0.84 ? 'glow' : 'glass', box(0.04, 1.5, 1.15, s * 7.01, 1 + f * 2.85, -3.5 + i * 2.32)]); return o;
  },
  table: () => [['wood', rbox(1.4, 0.045, 0.8, 0.012, 0, 0.705)], ['wood', box(1.24, 0.08, 0.03, 0, 0.62, 0.33)], ['wood', box(1.24, 0.08, 0.03, 0, 0.62, -0.33)], ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]): [Surf, G] => ['wood', cyl(0.032, 0.022, 0.7, x! * 0.62, 0, z! * 0.33, 12)])],
  desk: () => [['wood', rbox(1.5, 0.04, 0.7, 0.008, 0, 0.72)], ['wood', box(0.42, 0.7, 0.62, 0.5)], ['wood', box(0.04, 0.72, 0.62, -0.71)], ['metal', rod(0.007, 0.14, 0.5, 0.56, 0.325, 'x')], ['metal', rod(0.007, 0.14, 0.5, 0.34, 0.325, 'x')], ['dark', box(0.4, 0.008, 0.62, 0.5, 0.46, 0.005)]],
  chair: () => [['wood', rbox(0.44, 0.035, 0.43, 0.012, 0, 0.44)], ...[[1, 1], [-1, 1]].map(([x]): [Surf, G] => ['wood', cyl(0.018, 0.013, 0.44, x! * 0.19, 0, 0.18, 10)]), ...[1, -1].map((x): [Surf, G] => ['wood', at(cyl(0.014, 0.018, 0.92, 0, 0, 0, 10), x * 0.19, 0, -0.19, 0, -0.06)]), ['wood', rbox(0.38, 0.1, 0.02, 0.008, 0, 0.78, -0.235)], ['wood', rbox(0.38, 0.06, 0.02, 0.008, 0, 0.6, -0.225)]],
  bench: () => [...[-0.16, -0.05, 0.06, 0.17].map((z): [Surf, G] => ['wood', rbox(1.8, 0.03, 0.085, 0.008, 0, 0.43, z)]), ...[0.56, 0.68, 0.8].map((y, i): [Surf, G] => ['wood', rbox(1.8, 0.085, 0.028, 0.008, 0, y - 0.03, -0.235 - i * 0.025)]), ...[-0.7, 0.7].flatMap((x): [Surf, G][] => [['metal', box(0.045, 0.43, 0.05, x, 0, 0.18)], ['metal', at(box(0.045, 0.88, 0.05), x, 0, -0.21, 0, -0.08)], ['metal', box(0.045, 0.045, 0.44, x, 0.39)], ['metal', box(0.045, 0.035, 0.44, x, 0.64, -0.02)]])],
  sofa: () => [['fabric', rbox(2, 0.26, 0.9, 0.05, 0, 0.12)], ['fabric', rbox(2, 0.5, 0.24, 0.09, 0, 0.32, -0.34)], ['fabric', rbox(0.2, 0.44, 0.9, 0.08, -0.9, 0.14)], ['fabric', rbox(0.2, 0.44, 0.9, 0.08, 0.9, 0.14)], ['fabric', rbox(0.78, 0.16, 0.66, 0.06, -0.4, 0.36, 0.1)], ['fabric', rbox(0.78, 0.16, 0.66, 0.06, 0.4, 0.36, 0.1)], ['fabric', at(rbox(0.72, 0.4, 0.16, 0.07), -0.4, 0.46, -0.2, 0, -0.16)], ['fabric', at(rbox(0.72, 0.4, 0.16, 0.07), 0.4, 0.46, -0.2, 0, -0.16)], ...[[-0.9, 0.36], [0.9, 0.36], [-0.9, -0.36], [0.9, -0.36]].map(([x, z]): [Surf, G] => ['wood', cyl(0.024, 0.016, 0.12, x!, 0, z!, 10)])],
  bed: () => [['wood', rbox(1.68, 0.26, 2.12, 0.02, 0, 0.12)], ['wood', rbox(1.68, 0.95, 0.06, 0.02, 0, 0, -1.06)], ['fabric', rbox(1.6, 0.22, 2.02, 0.08, 0, 0.34)], ['light', at(rbox(0.66, 0.15, 0.42, 0.07), -0.38, 0.54, -0.76, 0.05, -0.12)], ['light', at(rbox(0.66, 0.15, 0.42, 0.07), 0.38, 0.54, -0.76, -0.07, -0.12)], ['main', rbox(1.7, 0.1, 1.36, 0.05, 0, 0.5, 0.34)]],
  counter: () => [['wood', box(2.5, 1, 0.55)], ['main', rbox(2.6, 0.05, 0.65, 0.014, 0, 1.01)], ...[-0.94, -0.31, 0.31, 0.94].map((x): [Surf, G] => ['wood', rbox(0.54, 0.74, 0.03, 0.01, x, 0.14, 0.28)]), ['metal', rod(0.018, 2.5, 0, 0.17, 0.38, 'x')]],
  shelf: () => { const o: [Surf, G][] = [['wood', box(0.03, 2, 0.35, -0.585)], ['wood', box(0.03, 2, 0.35, 0.585)], ['wood', box(1.2, 2, 0.015, 0, 0, -0.167)]]; for (let i = 0; i < 6; i++) o.push(['wood', box(1.14, 0.025, 0.33, 0, i * 0.39)]); const r = rng(11); const s: Surf[] = ['main', 'dark', 'light', 'fabric']; for (let i = 0; i < 5; i++) { let x = -0.54; while (x < 0.45) { const w = 0.022 + r() * 0.03, h = 0.2 + r() * 0.12; if (r() > 0.12) o.push([s[Math.floor(r() * 4)]!, box(w, h, 0.17 + r() * 0.06, x + w / 2, i * 0.39 + 0.025, 0)]); x += w + 0.003; } } return o; },
  lamp: () => [['metal', cyl(0.15, 0.16, 0.025)], ['metal', cyl(0.011, 0.011, 1.36)], ['glow', cyl(0.13, 0.19, 0.27, 0, 1.33, 0, 32)]],
  pendant: () => [['metal', at(new THREE.CylinderGeometry(0.05, 0.21, 0.17, 32, 1, true), 0, 0.1, 0)], ['metal', cyl(0.05, 0.05, 0.04, 0, 0.18)], ['glow', at(new THREE.SphereGeometry(0.055, 20, 14), 0, 0.06, 0)], ['dark', cyl(0.004, 0.004, 1.4, 0, 0.2)]],
  streetLamp: () => [['metal', cyl(0.045, 0.085, 4.4, 0, 0, 0, 16)], ['metal', cyl(0.13, 0.15, 0.32)], ['metal', at(cyl(0.028, 0.035, 0.95, 0, 0, 0, 12), 0, 4.35, 0, 0, Math.PI / 2 - 0.12)], ['metal', at(rbox(0.26, 0.09, 0.56, 0.03), 0, 4.46, 1.05)], ['glow', at(rbox(0.19, 0.03, 0.44, 0.01), 0, 4.435, 1.05)]],
  car: () => {
    const prof = (pts: [number, number][]) => { const s = new THREE.Shape(); s.moveTo(...pts[0]!); s.splineThru(pts.slice(1).map((p) => new THREE.Vector2(...p))); s.closePath(); return s; };
    const lower = prof([[-2.2, 0.32], [-2.24, 0.62], [-2.12, 0.86], [-1.4, 0.93], [-0.4, 0.95], [0.9, 0.93], [1.9, 0.78], [2.2, 0.58], [2.2, 0.32], [1, 0.24], [-1, 0.24]]); const top = prof([[-1.75, 0.9], [-1.2, 1.32], [-0.5, 1.44], [0.2, 1.4], [0.95, 0.92], [0, 0.88]]);
    const ex = (s: THREE.Shape, w: number, b: number) => { const g = new THREE.ExtrudeGeometry(s, { depth: w - b * 2, bevelEnabled: true, bevelSize: b * 0.6, bevelThickness: b, bevelSegments: 4, curveSegments: 28 }); g.translate(0, 0, -(w - b * 2) / 2); g.rotateY(-Math.PI / 2); return g; };
    const o: [Surf, G][] = [['main', ex(lower, 1.8, 0.14)], ['glass', ex(top, 1.5, 0.16)]]; { const roof = ex(prof([[-1.15, 1.36], [-0.5, 1.46], [0.15, 1.42], [0.1, 1.38], [-0.5, 1.4]]), 1.42, 0.1); o.push(['main', roof]); }
    for (const x of [-0.82, 0.82]) for (const z of [-1.36, 1.38]) o.push(['rubber', at(new THREE.CylinderGeometry(0.33, 0.33, 0.23, 28), x, 0.33, z, 0, 0, Math.PI / 2)], ['metal', at(new THREE.CylinderGeometry(0.2, 0.2, 0.245, 20), x, 0.33, z, 0, 0, Math.PI / 2)]);
    for (const x of [-0.64, 0.64]) o.push(['glowCool', at(rbox(0.36, 0.1, 0.08, 0.03), x, 0.62, 2.16)], ['glow', at(rbox(0.36, 0.09, 0.06, 0.02), x, 0.7, -2.2)]); return o;
  },
  train: () => {
    const s = new THREE.Shape(); s.moveTo(-1.4, 0.75); s.lineTo(-1.42, 2.9); s.quadraticCurveTo(-1.36, 3.42, -0.8, 3.5); s.lineTo(0.8, 3.5); s.quadraticCurveTo(1.36, 3.42, 1.42, 2.9); s.lineTo(1.4, 0.75); s.closePath(); const body = new THREE.ExtrudeGeometry(s, { depth: 18, bevelEnabled: false, curveSegments: 10 }); body.translate(0, 0, -9); body.rotateY(Math.PI / 2);
    const o: [Surf, G][] = [['main', body], ['light', box(18.02, 0.09, 2.87, 0, 1.42)], ['dark', box(17.6, 0.45, 2.3, 0, 0.32)]];
    for (const z of [1, -1]) { for (let i = 0; i < 9; i++) { if (i === 1 || i === 7) continue; const x = -7.4 + i * 1.85; o.push(['dark', rbox(1.36, 0.94, 0.05, 0.02, x, 1.68, z * 1.405)], [i === 4 ? 'glass' : 'glow', rbox(1.22, 0.8, 0.05, 0.02, x, 1.75, z * 1.418)]); } for (const x of [-5.55, 5.55]) o.push(['dark', box(1.02, 2.2, 0.04, x, 0.8, z * 1.41)], ['main', box(0.92, 2.1, 0.05, x, 0.84, z * 1.42)], ['glow', rbox(0.5, 0.75, 0.05, 0.02, x, 1.86, z * 1.428)], ['metal', at(new THREE.CylinderGeometry(0.014, 0.014, 0.7, 10), x + 0.38, 1.6, z * 1.48)]); }
    for (const x of [-6.6, -5, 5, 6.6]) for (const z of [-0.75, 0.75]) o.push(['metal', at(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 24), x, 0.42, z, 0, Math.PI / 2)]); return o;
  },
  tree: () => {
    const o: [Surf, G][] = []; const r = rng(5); const limb = (p: THREE.Vector3, d: THREE.Vector3, l: number, w: number, n: number) => { const g = new THREE.CylinderGeometry(w * 0.62, w, l, 8); g.translate(0, l / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); g.translate(p.x, p.y, p.z); o.push(['bark', g]); const e = p.clone().addScaledVector(d, l * 0.96); if (!n) { o.push(['leaf', at(blob(0.62 + r() * 0.35, r() * 9, 7, [1, 0.74, 1], 0.17), e.x, e.y, e.z)]); return; } const c = n === 3 ? 4 : 3; for (let i = 0; i < c; i++) { const a = (i / c) * Math.PI * 2 + r() * 1.2; limb(e, d.clone().multiplyScalar(0.95).add(new THREE.Vector3(Math.cos(a) * 0.62, 0.16 + r() * 0.25, Math.sin(a) * 0.62)).normalize(), l * (0.6 + r() * 0.16), w * 0.58, n - 1); } }; limb(new THREE.Vector3(), new THREE.Vector3(0.03, 1, 0.02).normalize(), 1.95, 0.17, 3); return o;
  },
  rock: () => [['concrete', at(crag(0.78, 9, [1.12, 0.78, 0.92]), 0, 0.34, 0)]],
  fence: () => [['metal', box(3, 0.04, 0.04, 0, 0.98)], ['metal', box(3, 0.04, 0.04, 0, 0.14)], ...Array.from({ length: 21 }, (_, i): [Surf, G] => ['metal', cyl(0.009, 0.009, 1.08, -1.5 + i * 0.15, 0, 0, 8)])],
  crate: () => [['wood', box(0.64, 0.64, 0.64, 0, 0.03)], ...[0.02, 0.6].flatMap((y): [Surf, G][] => [['wood', box(0.7, 0.08, 0.03, 0, y, 0.335)], ['wood', box(0.7, 0.08, 0.03, 0, y, -0.335)], ['wood', box(0.03, 0.08, 0.7, 0.335, y)], ['wood', box(0.03, 0.08, 0.7, -0.335, y)]]), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]): [Surf, G] => ['wood', box(0.06, 0.7, 0.06, x! * 0.32, 0, z! * 0.32)])],
  barrel: () => [['metal', at(new THREE.LatheGeometry([[0, 0], [0.27, 0], [0.285, 0.02], [0.285, 0.28], [0.3, 0.3], [0.285, 0.32], [0.285, 0.58], [0.3, 0.6], [0.285, 0.62], [0.285, 0.86], [0.27, 0.88], [0.26, 0.86], [0, 0.86]].map(([x, y]) => new THREE.Vector2(x, y)), 32), 0, 0, 0)]],
  suitcase: () => [['main', rbox(0.62, 0.42, 0.2, 0.035, 0, 0.01)], ['dark', rbox(0.63, 0.42, 0.012, 0.004, 0, 0.01)], ['dark', at(new THREE.TorusGeometry(0.065, 0.011, 10, 20, Math.PI), 0, 0.435, 0)], ...[-0.2, 0.2].flatMap((x): [Surf, G][] => [['dark', rbox(0.035, 0.428, 0.208, 0.008, x, 0.006)], ['metal', rbox(0.045, 0.045, 0.02, 0.004, x, 0.34, 0.1)]])],
  phone: () => [['dark', rbox(0.075, 0.009, 0.155, 0.004)], ['glowCool', box(0.068, 0.0008, 0.146, 0, 0.009)]],
  cup: () => [['light', at(new THREE.LatheGeometry([[0, 0], [0.027, 0], [0.032, 0.006], [0.041, 0.05], [0.0425, 0.088], [0.0385, 0.088], [0.036, 0.05], [0.028, 0.012], [0, 0.01]].map(([x, y]) => new THREE.Vector2(x, y)), 32), 0, 0, 0)], ['light', at(new THREE.TorusGeometry(0.02, 0.005, 10, 18), 0.05, 0.048, 0)], ['dark', cyl(0.037, 0.037, 0.002, 0, 0.07)]],
  sign: () => [['dark', rbox(2, 0.5, 0.1, 0.015)], ['main', box(1.94, 0.44, 0.112, 0, 0.03)], ...[-0.62, -0.38, -0.2, 0.04, 0.27, 0.46, 0.68].map((x, i): [Surf, G] => ['glowCool', box(0.13 + (i % 3) * 0.03, 0.13, 0.118, x, 0.19)])],
  screen: () => [['dark', rbox(1.3, 0.8, 0.05, 0.012)], ['glowCool', box(1.24, 0.74, 0.004, 0, 0.03, 0.026)]],
};

const geoCache = new Map<PropKind, Piece[]>();
export function propPieces(kind: PropKind): Piece[] {
  let r = geoCache.get(kind); if (r) return r; const by = new Map<Surf, G[]>();
  for (const [s, g] of MAKE[kind]()) { const n = g.index ? g.toNonIndexed() : g; for (const a of Object.keys(n.attributes)) if (a !== 'position' && a !== 'normal' && a !== 'uv') n.deleteAttribute(a); (by.get(s) ?? by.set(s, []).get(s)!).push(n); }
  r = [...by].map(([surf, gs]) => ({ surf, geo: gs.length > 1 ? mergeGeometries(gs) : gs[0]! })); geoCache.set(kind, r); return r;
}
