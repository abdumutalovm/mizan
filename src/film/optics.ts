import type { Aspect, ShotAngle, ShotSize } from '../../shared/types.ts';

/** Sensor o'lchamlari (mm) ishlab chiqaruvchilarning ochiq texnik ma'lumotlari bo'yicha. */
export interface Sensor { id: string; name: string; w: number; h: number; squeeze: number }
export const SENSORS: Sensor[] = [
  { id: 's35', name: 'Super 35 (4-perf)', w: 24.89, h: 18.66, squeeze: 1 },
  { id: 'alexa35', name: 'ARRI ALEXA 35 Open Gate', w: 27.99, h: 19.22, squeeze: 1 },
  { id: 'lf', name: 'ARRI ALEXA LF Open Gate', w: 36.7, h: 25.54, squeeze: 1 },
  { id: 'ff', name: 'Full frame 36×24', w: 36, h: 24, squeeze: 1 },
  { id: 'ana2x', name: 'Super 35 anamorfik 2x', w: 21.95, h: 18.6, squeeze: 2 },
  { id: '65', name: 'ALEXA 65 Open Gate', w: 54.12, h: 25.58, squeeze: 1 },
  { id: 'imax', name: 'IMAX 15/70', w: 70.41, h: 52.63, squeeze: 1 },
  { id: 's16', name: 'Super 16', w: 12.52, h: 7.41, squeeze: 1 },
];
export const sensorById = (id: string) => SENSORS.find((s) => s.id === id) ?? SENSORS[1]!;
export const FOCALS = [14, 18, 21, 24, 28, 35, 40, 50, 65, 75, 85, 100, 135];
export const TSTOPS = [1.3, 1.8, 2.8, 4, 5.6, 8, 11];
export const ASPECTS: Aspect[] = ['2.39:1', '1.85:1', '16:9', '4:3', '1:1', '4:5', '9:16'];
export const ratio = (a: Aspect): number => { const [w, h] = a.split(':').map(Number); return w! / h!; };

/** Kadr nisbatiga moslab sensorning ishlatiladigan qismi (mm, siqishdan keyin). */
export function gate(s: Sensor, aspect: Aspect): { w: number; h: number } {
  const r = ratio(aspect), W = s.w * s.squeeze, H = s.h; return W / H > r ? { w: H * r, h: H } : { w: W, h: W / r };
}
export const vfov = (focal: number, s: Sensor, aspect: Aspect) => 2 * Math.atan(gate(s, aspect).h / 2 / focal);
export const hfov = (focal: number, s: Sensor, aspect: Aspect) => 2 * Math.atan(gate(s, aspect).w / 2 / focal);

/** Rezkost chuqurligi (metr). CoC = sensor kengligi / 1500 qoidasi. */
export function dof(focal: number, tstop: number, focus: number, s: Sensor) {
  const c = s.w / 1500; const f = focal; const H = (f * f) / (tstop * c) + f; const d = focus * 1000;
  const near = (d * (H - f)) / (H + d - 2 * f), far = d >= H ? Infinity : (d * (H - f)) / (H - d);
  return { near: near / 1000, far: far / 1000, hyperfocal: H / 1000, total: (far - near) / 1000 };
}

/** Plan o'lchami: kadr balandligiga sig'adigan tana ulushi (bosh tepasidan) */
export const SIZE_INFO: Record<ShotSize, { uz: string; en: string; span: number; prompt: string }> = {
  EWS: { uz: "Juda umumiy", en: 'Extreme wide', span: 4.6, prompt: 'extreme wide shot' },
  WS: { uz: 'Umumiy', en: 'Wide', span: 1.35, prompt: 'wide shot, full body' },
  MLS: { uz: "O'rta-umumiy", en: 'Medium long', span: 0.86, prompt: 'medium long shot from the knees up' },
  MS: { uz: "O'rta", en: 'Medium', span: 0.6, prompt: 'medium shot from the waist up' },
  MCU: { uz: "O'rta-yirik", en: 'Medium close-up', span: 0.36, prompt: 'medium close-up from the chest up' },
  CU: { uz: 'Yirik', en: 'Close-up', span: 0.225, prompt: 'close-up of the face' },
  ECU: { uz: 'Juda yirik', en: 'Extreme close-up', span: 0.1, prompt: 'extreme close-up' },
  INSERT: { uz: 'Detal', en: 'Insert', span: 0.24, prompt: 'insert shot of a detail' },
};
export const ANGLE_INFO: Record<ShotAngle, { uz: string; en: string; elev: number; roll: number; prompt: string }> = {
  eye: { uz: "Ko'z balandligida", en: 'Eye level', elev: 0, roll: 0, prompt: 'at eye level' },
  low: { uz: 'Pastdan', en: 'Low', elev: -16, roll: 0, prompt: 'from a low angle' },
  high: { uz: 'Yuqoridan', en: 'High', elev: 24, roll: 0, prompt: 'from a high angle' },
  top: { uz: 'Tepadan', en: 'Top', elev: 82, roll: 0, prompt: 'from directly overhead' },
  worm: { uz: 'Yerdan', en: 'Ground level', elev: -7, roll: 0, prompt: 'from ground level looking up' },
  dutch: { uz: 'Qiya', en: 'Dutch', elev: 0, roll: 11, prompt: 'with a tilted dutch angle' },
};
/** Kadr balandligida ko'rinadigan metr bo'yicha plan o'lchami (odam bo'yi H) */
export function classifySize(visible: number, H = 1.75): ShotSize {
  const s = visible / H; return s > 2.6 ? 'EWS' : s > 1.05 ? 'WS' : s > 0.72 ? 'MLS' : s > 0.47 ? 'MS' : s > 0.285 ? 'MCU' : s > 0.155 ? 'CU' : 'ECU';
}
export function classifyAngle(elevDeg: number, camY: number, roll: number): ShotAngle {
  if (Math.abs(roll) >= 6) return 'dutch'; if (elevDeg > 62) return 'top'; if (elevDeg > 13) return 'high'; if (camY < 0.4 && elevDeg < 2) return 'worm'; if (elevDeg < -9) return 'low'; return 'eye';
}
