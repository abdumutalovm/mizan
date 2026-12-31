import * as THREE from 'three';
import { B, type Rig } from './body.ts';

/** COCO-18 (OpenPose) nuqtalari. Ranglar va bog'lanishlar ControlNet/VACE kutadigan tartibda. */
const LIMBS: [number, number][] = [[1, 2], [1, 5], [2, 3], [3, 4], [5, 6], [6, 7], [1, 8], [8, 9], [9, 10], [1, 11], [11, 12], [12, 13], [1, 0], [0, 14], [14, 16], [0, 15], [15, 17]];
const COL = ['255,0,0', '255,85,0', '255,170,0', '255,255,0', '170,255,0', '85,255,0', '0,255,0', '0,255,85', '0,255,170', '0,255,255', '0,170,255', '0,85,255', '0,0,255', '85,0,255', '170,0,255', '255,0,255', '255,0,170', '255,0,85'];
export interface PosePoints { pts: THREE.Vector3[]; face: THREE.Vector3 }
export function posePoints(r: Rig): PosePoints {
  const b = r.bones; const at = (i: number, x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z).applyMatrix4(b[i]!.matrixWorld); const h = B.head;
  // Tartib: burun, bo'yin, O-yelka, O-tirsak, O-bilak, Ch-yelka, Ch-tirsak, Ch-bilak, O-son, O-tizza, O-to'piq, Ch-son, Ch-tizza, Ch-to'piq, O-ko'z, Ch-ko'z, O-quloq, Ch-quloq
  const pts = [at(h, 0, 0.085, 0.112), at(B.neck, 0, -0.03, 0), at(B.upperArmR), at(B.foreArmR), at(B.handR), at(B.upperArmL), at(B.foreArmL), at(B.handL), at(B.thighR), at(B.shinR), at(B.footR), at(B.thighL), at(B.shinL), at(B.footL), at(h, -0.032, 0.112, 0.09), at(h, 0.032, 0.112, 0.09), at(h, -0.078, 0.1, 0), at(h, 0.078, 0.1, 0)];
  return { pts, face: new THREE.Vector3(0, 0, 1).transformDirection(b[h]!.matrixWorld) };
}
export function drawPose(ctx: CanvasRenderingContext2D, people: PosePoints[], cam: { view: THREE.Matrix4; proj: THREE.Matrix4 }, W: number, H: number, alpha = 1) {
  const eye = new THREE.Vector3().setFromMatrixPosition(cam.view.clone().invert()); const sorted = [...people].sort((a, b) => b.pts[1]!.distanceTo(eye) - a.pts[1]!.distanceTo(eye)); ctx.save();
  for (const p of sorted) {
    const toCam = eye.clone().sub(p.pts[0]!).normalize(), facing = p.face.dot(toCam); const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), p.face).dot(toCam); // chap quloq tomoni kameraga qaraganmi
    const q = p.pts.map((x, i) => { const c = x.clone().applyMatrix4(cam.view); if (c.z > -0.05) return null; if (i === 0 || i === 14 || i === 15) { if (facing < -0.15) return null; } if (i === 16 && side > 0.55) return null; if (i === 17 && side < -0.55) return null; c.applyMatrix4(cam.proj); return [(c.x * 0.5 + 0.5) * W, (0.5 - c.y * 0.5) * H] as [number, number]; });
    const th = Math.max(2, H / 150); ctx.globalAlpha = 0.6 * alpha; LIMBS.forEach(([a, b], i) => { const A = q[a], C = q[b]; if (!A || !C) return; const l = Math.hypot(C[0] - A[0], C[1] - A[1]); ctx.fillStyle = `rgb(${COL[i]})`; ctx.beginPath(); ctx.ellipse((A[0] + C[0]) / 2, (A[1] + C[1]) / 2, Math.max(l / 2, 0.1), th, Math.atan2(C[1] - A[1], C[0] - A[0]), 0, Math.PI * 2); ctx.fill(); });
    ctx.globalAlpha = alpha; q.forEach((x, i) => { if (!x) return; ctx.fillStyle = `rgb(${COL[i]})`; ctx.beginPath(); ctx.arc(x[0], x[1], th, 0, Math.PI * 2); ctx.fill(); });
  }
  ctx.restore();
}
