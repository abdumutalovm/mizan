import { modelById } from '../../shared/models.ts';
import type { Project, Scene, Shot, ShotSize, Vec3 } from '../../shared/types.ts';
import { actorAt, dist, headAt, shotCam } from '../engine/evaluate.ts';
import { propInfo } from '../engine/props.ts';
import { clamp, uid } from '../lib/util.ts';
import { buildCamera, lineNormal } from './camera.ts';
import { speechTime } from './coverage.ts';
import { cameraFacts, momentAt, shotsOf, subjectOf, type Moment } from './facts.ts';
import { dof, sensorById, SIZE_INFO } from './optics.ts';
import { fitRoom, roomOf, type Room } from './room.ts';

/** Nazoratchi (script supervisor): kadrlar orasidagi xatolarni pul sarflashdan oldin topadi. Hammasi 3D sahnadan o'lchanadi. */
export type Rule = 'line' | 'thirty' | 'jump' | 'direction' | 'eyeline' | 'frame' | 'headroom' | 'lens' | 'speech' | 'limit' | 'focus' | 'clearance' | 'rhythm';
export interface Issue { id: string; rule: Rule; level: 'error' | 'warn' | 'info'; shotId: string; prevId: string | null; uz: string; en: string; fix?: (s: Shot) => Shot; fixUz?: string; fixEn?: string }
export const RULES: Record<Rule, { uz: string; en: string; why: { uz: string; en: string } }> = {
  line: { uz: "180° chizig'i", en: '180° line', why: { uz: "Kamera ikki obraz orasidagi o'qdan o'tsa, ular ekranda joy almashgandek ko'rinadi.", en: 'Crossing the axis makes two characters appear to swap places on screen.' } },
  thirty: { uz: '30° qoidasi', en: '30° rule', why: { uz: "Bir xil planda burchak 30° dan kam o'zgarsa, kesim sakrash bo'lib tuyuladi.", en: 'A cut that changes the angle by less than 30° at the same size reads as a jump.' } },
  jump: { uz: 'Plan sakrashi', en: 'Size jump', why: { uz: "Juda umumiydan juda yirikka to'g'ridan-to'g'ri o'tish ko'zni adashtiradi. Ataylab bo'lsa, qoldiring.", en: 'Cutting from extreme wide to extreme close can disorient. Keep it if intended.' } },
  direction: { uz: "Harakat yo'nalishi", en: 'Screen direction', why: { uz: "Bir kadrda chapga ketgan odam keyingisida o'ngga yursa, ortiga qaytgandek ko'rinadi.", en: 'A character leaving screen left should not be moving right in the next shot.' } },
  eyeline: { uz: 'Nigoh mosligi', en: 'Eyeline match', why: { uz: "Suhbatdagi ikki yakka plan bir-biriga qarama-qarshi tomonga qarashi kerak.", en: 'Two singles in a conversation must look in opposite screen directions.' } },
  frame: { uz: 'Kadrdan chiqish', en: 'Out of frame', why: { uz: "Kadr egasi kadrdan chiqib ketgan.", en: 'The subject leaves the frame.' } }, headroom: { uz: "Bosh usti bo'shlig'i", en: 'Headroom', why: { uz: "Bosh kesilgan yoki ustida ortiqcha bo'shliq bor.", en: 'The head is cropped or floats too low.' } },
  lens: { uz: 'Linza mosligi', en: 'Matching lens', why: { uz: "Savol-javob kadrlarida linza bir xil bo'lsa, orqa fon bir xil siqiladi.", en: 'Reverse shots on the same lens compress the background equally.' } }, speech: { uz: 'Nutq uzunligi', en: 'Speech length', why: { uz: "Gap kadrga sig'maydi.", en: 'The line does not fit the shot.' } },
  limit: { uz: 'Model chegarasi', en: 'Model limit', why: { uz: 'Tanlangan model bu uzunlikni qaytarmaydi.', en: 'The chosen model cannot return this length.' } }, focus: { uz: 'Fokus', en: 'Focus', why: { uz: "Harakatlanayotgan obraz rezkostdan chiqib ketadi.", en: 'The moving subject drifts out of focus.' } },
  clearance: { uz: "Kamera to'silgan", en: 'Camera clearance', why: { uz: "Kamera obraz yoki predmet ichida turibdi.", en: 'The camera sits inside an actor or prop.' } }, rhythm: { uz: 'Ritm', en: 'Rhythm', why: { uz: "Kadrlar uzunligi bir xil bo'lsa, montaj nafas olmaydi.", en: 'Shots of equal length make the edit monotonous.' } },
};
const ORDER: ShotSize[] = ['EWS', 'WS', 'MLS', 'MS', 'MCU', 'CU', 'ECU']; const D = Math.PI / 180;

/** Kameraning 180° chizig'iga nisbatan tomoni: +1, -1 yoki 0 (o'q ustida yoki 2 kishidan kam) */
export function lineSide(p: Pick<Project, 'cast'>, s: Shot, t: number): number {
  if (s.actors.length < 2) return 0; const n = lineNormal(s.actors, t), a = actorAt(s.actors[0]!, t), b = actorAt(s.actors[1]!, t); const c = shotCam(s, p.cast, t, true).pos; const d = (c[0] - (a.x + b.x) / 2) * n[0] + (c[2] - (a.z + b.z) / 2) * n[2]; return Math.abs(d) < 0.12 ? 0 : Math.sign(d);
}
/** Kamerani chiziqning narigi tomoniga ko'zguda ko'chiradi */
export function mirrorCamera(s: Shot): Shot {
  if (s.actors.length < 2) return s; const n = lineNormal(s.actors), a = actorAt(s.actors[0]!, 0); const flip = (v: Vec3): Vec3 => { const d = (v[0] - a.x) * n[0] + (v[2] - a.z) * n[2]; return [v[0] - 2 * d * n[0], v[1], v[2] - 2 * d * n[2]]; }; const mv = { truckL: 'truckR', truckR: 'truckL', orbitL: 'orbitR', orbitR: 'orbitL' } as const;
  return { ...s, move: mv[s.move as keyof typeof mv] ?? s.move, camera: { ...s.camera, keys: s.camera.keys.map((k) => ({ ...k, id: uid('k'), pos: flip(k.pos), target: flip(k.target), roll: -k.roll })) } };
}
/** Butun kamera yo'lini nishon atrofida buradi */
export function rotateCamera(s: Shot, deg: number): Shot { const c = s.camera.keys[0]!.target, a = deg * D, cs = Math.cos(a), sn = Math.sin(a); const r = (v: Vec3): Vec3 => { const x = v[0] - c[0], z = v[2] - c[2]; return [c[0] + x * cs + z * sn, v[1], c[2] - x * sn + z * cs]; }; return { ...s, camera: { ...s.camera, keys: s.camera.keys.map((k) => ({ ...k, id: uid('k'), pos: r(k.pos), target: r(k.target) })) } }; }
/** Linzani almashtiradi, kadr o'lchami saqlanadi: kamera masofasi mos o'zgaradi */
export function relens(s: Shot, focal: number, focus: Vec3 | null = null): Shot { const f = s.camera.keys[0]!.focal; const q = focal / f; return { ...s, camera: { ...s.camera, keys: s.camera.keys.map((k) => { const c = focus ?? k.target; return { ...k, id: uid('k'), focal: Math.round(k.focal * q * 10) / 10, pos: [c[0] + (k.pos[0] - c[0]) * q, c[1] + (k.pos[1] - c[1]) * q, c[2] + (k.pos[2] - c[2]) * q] as Vec3 }; }) } }; }
/** Kadrni o'z sozlamalari (plan, burchak, harakat) bo'yicha qaytadan kadrlaydi */
export function reframe(p: Project, s: Shot, o: Partial<Pick<Shot, 'size' | 'angle' | 'move' | 'duration'>> & { focal?: number; subject?: string | null; over?: string | null; side?: 1 | -1; yaw?: number } = {}): Shot {
  const size = o.size ?? s.size, angle = o.angle ?? s.angle, move = o.move ?? s.move, duration = o.duration ?? s.duration; const k0 = s.camera.keys[0]!; const subject = o.subject !== undefined ? o.subject : subjectOf(s); const side = o.side ?? ((lineSide(p, s, 0) || 1) as 1 | -1); let yaw = o.yaw; if (yaw === undefined && !o.over && o.side === undefined && o.subject === undefined && move !== 'follow' && move !== 'lead') yaw = Math.atan2(k0.pos[0] - k0.target[0], k0.pos[2] - k0.target[2]) / D;
  const camera = buildCamera({ size, angle, move, focal: o.focal ?? k0.focal, duration, actors: s.actors, cast: p.cast, subject: size === 'INSERT' ? null : subject, over: o.over ?? null, side, yaw, aspect: p.aspect, sensorId: p.sensorId, tstop: s.camera.tstop, ...(size === 'INSERT' ? { point: k0.target } : {}) }); const out = { ...s, size, angle, move, duration, camera }; const sc = p.scenes?.find((x) => x.id === s.sceneId); const room = sc && roomOf(sc.stage); return room ? fitRoom(room, out) : out;
}
/** Kamera yo'li devor yoki odam ichidan o'tsa, shu kadrga eng yaqin toza yechimni topadi */
export function clearPath(p: Pick<Project, 'cast' | 'aspect' | 'sensorId'>, sc: Scene, s0: Shot): Shot {
  const q = p as Project; const room: Room | null = roomOf(sc.stage); const fit = (x: Shot) => (room ? fitRoom(room, x) : x); const s = fit(s0); const free = (x: Shot) => !blocked(q, sc, x); if (free(s)) { if (!hidden(q, s)) return s; const side = lineSide(q, s, 0); for (const a of [20, -20, 38, -38, 56, -56, 80, -80]) { const t = fit(rotateCamera(s, a)); if (free(t) && !hidden(q, t) && (!side || lineSide(q, t, 0) === side)) return t; } return s; } const k0 = s.camera.keys[0]!; const twin: Partial<Record<Shot['move'], Shot['move']>> = { orbitR: 'orbitL', orbitL: 'orbitR', truckR: 'truckL', truckL: 'truckR', dollyOut: 'dollyIn', craneUp: 'dollyIn', lead: 'follow' };
  const moves = [...new Set([s.move, twin[s.move] ?? s.move, 'push', 'static'] as Shot['move'][])]; for (const f of [1, 0.72, 0.5]) for (const move of moves) { const t = fit(reframe(q, s, { move, focal: Math.max(16, Math.round(k0.focal * f)) })); if (!blocked(q, sc, t)) return t; } return s;
}
function keepInFrame(p: Project, s: Shot, id: string): Shot {
  const c = p.cast.find((x) => x.id === id), tr = s.actors.find((x) => x.characterId === id); if (!c || !tr) return s; const k0 = s.camera.keys[0]!; const h = headAt(tr, c, 0); const m = momentAt(p, s, 0); const y = h[1] - m.visible * 0.14; return { ...s, camera: { ...s.camera, lookId: s.camera.followId === id ? null : id, keys: s.camera.keys.length > 1 && !s.camera.followId ? [{ ...k0, target: [h[0], y, h[2]] }, { ...s.camera.keys[s.camera.keys.length - 1]!, target: [h[0], y, h[2]] }] : [{ ...k0, target: [h[0], y, h[2]] }] } };
}

/** Reja tayyor bo'lgach 30° va kadrdan chiqish xatolarini o'zi tuzatadi. Faqat ogohlantirishlar kamaysa o'zgartiradi. */
export function polish(p: Pick<Project, 'cast' | 'aspect' | 'sensorId'>, sc: Scene, shots: Shot[]): Shot[] {
  const weight = (x: Shot[]) => { const is = checkScene({ ...(p as Project), scenes: [sc], shots: x }, sc); return { is, n: is.reduce((a, i) => a + (i.level === 'error' ? 4 : i.level === 'warn' ? 1 : 0), 0) }; };
  let cur = shots, w = weight(cur); const tried = new Set<string>();
  for (let i = 0; i < 24 && w.n > 0; i++) {
    const it = w.is.find((x) => x.level !== 'info' && x.fix && !tried.has(`${x.rule}${x.shotId}`)); if (!it) break; tried.add(`${it.rule}${it.shotId}`);
    const options = it.rule === 'thirty' ? [it.fix!, (x: Shot) => rotateCamera(x, -36), (x: Shot) => rotateCamera(x, 52), (x: Shot) => rotateCamera(x, -52)] : [it.fix!];
    for (const fix of options) { const next = cur.map((x) => (x.id === it.shotId ? clearPath(p, sc, fix(x)) : x)); const v = weight(next); if (v.n < w.n) { cur = next; w = v; break; } }
  } return cur;
}

export function checkScene(p: Project, sc: Scene): Issue[] {
  const out: Issue[] = []; const shots = shotsOf(p, sc.id); const M = shots.map((s) => [momentAt(p, s, 0), momentAt(p, s, s.duration * 0.5), momentAt(p, s, s.duration)] as const); const add = (i: Omit<Issue, 'id'>) => out.push({ ...i, id: `${i.rule}:${i.prevId ?? ''}:${i.shotId}` }); const f1 = (v: number) => (Math.round(v * 10) / 10).toString();
  let axis = 0, axisShot: Shot | null = null;
  shots.forEach((s, i) => {
    const [a, mid, b] = M[i]!; const prev = i > 0 ? shots[i - 1]! : null; const [, , pb] = prev ? M[i - 1]! : [null, null, null]; const sid = subjectOf(s); const own = a.actors.find((x) => x.id === sid), end = b.actors.find((x) => x.id === sid), half = mid.actors.find((x) => x.id === sid); const insert = s.size === 'INSERT';
    // 180°: sahnaning chizig'i birinchi ikkilik kadrda o'rnatiladi
    if (!insert && s.actors.length > 1) { const v = [a, b].filter((m) => m.actors.filter((x) => x.visible).length > 0).length; const s0 = lineSide(p, s, 0), s1 = lineSide(p, s, s.duration); if (v && axis && s0 && s0 !== axis) add({ rule: 'line', level: 'error', shotId: s.id, prevId: axisShot?.id ?? null, uz: "Kamera 180° chizig'ini kesib o'tdi: obrazlar ekranda o'rin almashadi.", en: 'The camera crossed the 180° line: characters swap screen sides.', fix: mirrorCamera, fixUz: 'Kamerani qaytarish', fixEn: 'Mirror camera back' }); if (!axis && s0) { axis = s0; axisShot = s; } if (s0 && s0 === axis && s1 && s1 !== axis) axis = s1; }
    if (prev && pb && !insert && prev.size !== 'INSERT') {
      const same = sid && sid === subjectOf(prev); const da = angleGap(pb, a); const st = Math.abs(ORDER.indexOf(a.size) - ORDER.indexOf(pb.size)); const lin = Math.abs(Math.log(a.visible / pb.visible));
      if (same && da < 30 && lin < 0.42) add({ rule: 'thirty', level: 'warn', shotId: s.id, prevId: prev.id, uz: `Burchak farqi ${Math.round(da)}°, plan ham deyarli bir xil. Kesim sakraydi.`, en: `Only ${Math.round(da)}° between the angles at nearly the same size. The cut will jump.`, fix: (x) => { const n = rotateCamera(x, 34), q = rotateCamera(x, -34); return lineSide(p, n, 0) === lineSide(p, x, 0) || !lineSide(p, x, 0) ? n : q; }, fixUz: 'Burchakni 34° burish', fixEn: 'Rotate 34°' });
      if (same && a.size !== 'INSERT' && pb.size !== 'INSERT' && st >= 5) add({ rule: 'jump', level: 'info', shotId: s.id, prevId: prev.id, uz: `${SIZE_INFO[pb.size].uz} plandan ${SIZE_INFO[a.size].uz.toLowerCase()} planga sakradi.`, en: `Cuts from ${SIZE_INFO[pb.size].en.toLowerCase()} straight to ${SIZE_INFO[a.size].en.toLowerCase()}.` });
      const q0 = pb.actors.find((x) => x.id === sid), pa = M[i - 1]![0].actors.find((x) => x.id === sid); if (own && end && q0 && pa) { const v1 = screenRun(pa, q0), v2 = screenRun(own, end); if (v1 * v2 < 0 && Math.abs(v1) > 0.35 && Math.abs(v2) > 0.35) add({ rule: 'direction', level: 'warn', shotId: s.id, prevId: prev.id, uz: `${own.name} oldingi kadrda ${v1 > 0 ? "o'ngga" : 'chapga'}, bu kadrda ${v2 > 0 ? "o'ngga" : 'chapga'} yuradi.`, en: `${own.name} moves ${v1 > 0 ? 'right' : 'left'} in the previous shot and ${v2 > 0 ? 'right' : 'left'} here.` }); }
      const po = pb.actors.find((x) => x.id === subjectOf(prev)); if (own && po && own.id !== po.id && facing(s, own.id, po.id) && facing(prev, po.id, own.id) && own.look !== 'none' && own.look === po.look && isSingle(a.size) && isSingle(pb.size)) add({ rule: 'eyeline', level: 'error', shotId: s.id, prevId: prev.id, uz: `${po.name} va ${own.name} ikkalasi ham ekranning ${own.look === 'left' ? 'chap' : "o'ng"} tomoniga qaragan. Bir-biriga qaramayotgandek ko'rinadi.`, en: `${po.name} and ${own.name} both look screen ${own.look}. They will not seem to face each other.`, fix: mirrorCamera, fixUz: "Kamerani ko'zgulash", fixEn: 'Mirror camera' });
      const f0 = prev.camera.keys[0]!.focal, f = s.camera.keys[0]!.focal; if (own && po && own.id !== po.id && a.size === pb.size && isSingle(a.size) && Math.max(f / f0, f0 / f) > 1.3) add({ rule: 'lens', level: 'info', shotId: s.id, prevId: prev.id, uz: `Javob kadri ${f1(f)} mm, oldingisi ${f1(f0)} mm. Fon turlicha siqiladi.`, en: `Reverse shot is ${f1(f)} mm against ${f1(f0)} mm.`, fix: (x) => relens(x, f0, own.head), fixUz: `${f1(f0)} mm ga moslash`, fixEn: `Match ${f1(f0)} mm` });
    }
    if (own && !insert) {
      const gone = [own, half, end].filter((x) => x && !x.visible).length; const exits = s.actors.find((x) => x.characterId === own.id)!.keys.length > 1; if (gone && !(exits && own.visible && gone === 1)) add({ rule: 'frame', level: gone > 1 ? 'error' : 'warn', shotId: s.id, prevId: null, uz: `${own.name} ${own.visible ? 'kadrdan chiqib ketadi' : "kadrda ko'rinmaydi"}.`, en: `${own.name} ${own.visible ? 'leaves the frame' : 'is not in frame'}.`, fix: (x) => keepInFrame(p, x, own.id), fixUz: 'Kamerani obrazga bog\'lash', fixEn: 'Lock camera to subject' });
      else if (own.visible && ['MLS', 'MS', 'MCU'].includes(a.size) && a.angle !== 'top') { const room = 1 - own.topY; if (room < -0.06 || room > 0.62) { const dy = (room - 0.16) * a.visible * 0.5; add({ rule: 'headroom', level: 'warn', shotId: s.id, prevId: null, uz: room < 0 ? 'Bosh tepasi kesilgan.' : `Bosh ustida kadrning ${Math.round(room * 50)}% i bo'sh.`, en: room < 0 ? 'The top of the head is cropped.' : `${Math.round(room * 50)}% of the frame above the head is empty.`, fix: (x) => ({ ...x, camera: { ...x.camera, keys: x.camera.keys.map((k) => ({ ...k, id: uid('k'), pos: [k.pos[0], Math.max(0.1, k.pos[1] - dy), k.pos[2]] as Vec3, target: [k.target[0], k.target[1] - dy, k.target[2]] as Vec3 })) } }), fixUz: 'Kadrni tuzatish', fixEn: 'Fix framing' }); } }
      const z = dof(a.cam.focal, s.camera.tstop, a.cam.focus, sensorById(p.sensorId)); if (end && s.camera.keys.some((k) => k.focus !== null) && s.camera.focusId === null && Math.abs(end.depth - b.cam.focus) > z.total) add({ rule: 'focus', level: 'warn', shotId: s.id, prevId: null, uz: `Rezkost zonasi ${f1(z.total * 100)} sm, obraz undan chiqib ketadi.`, en: `Depth of field is ${f1(z.total * 100)} cm and the subject leaves it.`, fix: (x) => ({ ...x, camera: { ...x.camera, focusId: own.id, keys: x.camera.keys.map((k) => ({ ...k, focus: null })) } }), fixUz: "Fokusni obrazga bog'lash", fixEn: 'Track focus' });
    }
    const over = !blocked(p, sc, s) && hidden(p, s); if (over) add({ rule: 'clearance', level: 'warn', shotId: s.id, prevId: null, uz: `${over} kadr egasini to'sib turibdi.`, en: `${over} blocks the subject.`, fix: (x) => clearPath(p, sc, x), fixUz: 'Kamerani ochiq joyga surish', fixEn: 'Move the camera clear' }); const hit = blocked(p, sc, s); if (hit) add({ rule: 'clearance', level: 'error', shotId: s.id, prevId: null, uz: `Kamera "${hit}" ichida turibdi.`, en: `The camera is inside "${hit}".`, fix: (x) => relens(x, x.camera.keys[0]!.focal * 0.72), fixUz: 'Kengroq linza, yaqinroq kamera', fixEn: 'Wider lens, closer camera' });
    const need = s.dialogue.reduce((q, d) => q + speechTime(d.text), 0); if (need > s.duration + 0.4) { const to = Math.ceil((need + 0.4) * 2) / 2; add({ rule: 'speech', level: 'warn', shotId: s.id, prevId: null, uz: `Gapga taxminan ${f1(need)} s kerak, kadr ${f1(s.duration)} s.`, en: `The line needs about ${f1(need)} s, the shot is ${f1(s.duration)} s.`, fix: (x) => stretch(x, to), fixUz: `${f1(to)} s ga uzaytirish`, fixEn: `Extend to ${f1(to)} s` }); }
    const m = modelById(s.modelId); if (m.kind === 'video' && s.duration > m.durations[1]) add({ rule: 'limit', level: 'warn', shotId: s.id, prevId: null, uz: `${m.name} eng ko'pi ${m.durations[1]} s qaytaradi.`, en: `${m.name} returns ${m.durations[1]} s at most.`, fix: (x) => stretch(x, m.durations[1]), fixUz: `${m.durations[1]} s ga qisqartirish`, fixEn: `Trim to ${m.durations[1]} s` });
  });
  if (shots.length > 4) { const d = shots.map((s) => s.duration), avg = d.reduce((x, y) => x + y, 0) / d.length; const dev = Math.sqrt(d.reduce((x, y) => x + (y - avg) ** 2, 0) / d.length); if (dev / avg < 0.12) add({ rule: 'rhythm', level: 'info', shotId: shots[0]!.id, prevId: null, uz: `Barcha kadrlar ${f1(avg)} s atrofida. Hal qiluvchi lahzani uzaytiring, reaksiyalarni qisqartiring.`, en: `Every shot is about ${f1(avg)} s. Hold the turning point longer and shorten reactions.` }); }
  return out;
}
export const checkProject = (p: Project) => p.scenes.flatMap((s) => checkScene(p, s));
/** Kadr uzunligini o'zgartiradi: kamera va aktyor kalitlari nisbatan cho'ziladi */
export function stretch(s: Shot, d: number): Shot { const to = clamp(Math.round(d * 100) / 100, 0.5, 60), q = to / s.duration; if (q === 1) return s; return { ...s, duration: to, camera: { ...s.camera, keys: s.camera.keys.map((k) => ({ ...k, t: k.t * q })) }, actors: s.actors.map((a) => ({ ...a, keys: a.keys.map((k) => ({ ...k, t: k.t * q })) })) }; }

const isSingle = (s: ShotSize) => s === 'MS' || s === 'MCU' || s === 'CU' || s === 'ECU';
const facing = (s: Shot, a: string, b: string) => { const l = s.actors.find((x) => x.characterId === a)?.look; return l?.type === 'actor' && l.id === b; };
const screenRun = (a: { x: number; head: Vec3 }, b: { x: number; head: Vec3 }) => (dist(a.head, b.head) > 0.6 ? b.x - a.x : 0);
function angleGap(a: Moment, b: Moment): number { const u = (m: Moment): Vec3 => { const f: Vec3 = [m.cam.target[0] - m.cam.pos[0], m.cam.target[1] - m.cam.pos[1], m.cam.target[2] - m.cam.pos[2]]; const l = Math.hypot(...f) || 1; return [f[0] / l, f[1] / l, f[2] / l]; }; const x = u(a), y = u(b); return Math.acos(clamp(x[0] * y[0] + x[1] * y[1] + x[2] * y[2], -1, 1)) / D; }
/** Kadr egasini boshqa odam to'sib qo'ydimi: kameradan boshgacha chiziq uning tanasidan o'tadimi */
function hidden(p: Project, s: Shot): string | null {
  if (s.size === 'INSERT' || s.size === 'EWS') return null; const id = subjectOf(s), me = s.actors.find((a) => a.characterId === id), mc = p.cast.find((c) => c.id === id); if (!me || !mc) return null;
  for (const u of [0, 0.5, 1]) { const t = u * s.duration, c = shotCam(s, p.cast, t, true).pos, h = headAt(me, mc, t); const vx = h[0] - c[0], vz = h[2] - c[2], L = vx * vx + vz * vz || 1; for (const o of s.actors) { if (o === me) continue; const oc = p.cast.find((x) => x.id === o.characterId); if (!oc) continue; const a = actorAt(o, t), top = headAt(o, oc, t)[1] + 0.12; const k = ((a.x - c[0]) * vx + (a.z - c[2]) * vz) / L; if (k < 0.04 || k > 0.93) continue; const off = Math.hypot(c[0] + vx * k - a.x, c[2] + vz * k - a.z), y = c[1] + (h[1] - c[1]) * k; if (off < 0.24 && y < top) return oc.name; } } return null;
}
/** Kamera odam yoki to'siq ichidami: yo'l bo'ylab 5 nuqtada tekshiriladi */
function blocked(p: Project, sc: Scene, s: Shot): string | null {
  for (let i = 0; i <= 4; i++) {
    const t = (i / 4) * s.duration, c = shotCam(s, p.cast, t, true).pos; for (const a of s.actors) { const st = actorAt(a, t); const ch = p.cast.find((x) => x.id === a.characterId); if (ch && Math.hypot(c[0] - st.x, c[2] - st.z) < 0.2 && c[1] < ch.height + 0.05) return ch.name; }
    for (const q of sc.stage.props) { if (q.kind === 'floor' || q.kind === 'platform' || q.kind === 'pendant' || q.kind === 'streetLamp' || q.kind === 'tree' || q.kind === 'arch' || q.kind === 'wallDoor' || q.kind === 'wallWindow') continue; const f = propInfo(q.kind), r = -q.rot * D; const dx = c[0] - q.x, dz = c[2] - q.z; const x = dx * Math.cos(r) + dz * Math.sin(r), z = -dx * Math.sin(r) + dz * Math.cos(r); if (Math.abs(x) < (f.w * q.sx) / 2 && Math.abs(z) < (f.d * q.sz) / 2 && c[1] > q.y && c[1] < q.y + f.h * q.sy) return q.name; }
  } return null;
}
export interface SceneStats { shots: number; duration: number; asl: number; sizes: Partial<Record<ShotSize, number>>; moving: number; sides: Record<string, number> }
export function sceneStats(p: Project, shots: Shot[]): SceneStats { const d = shots.reduce((a, s) => a + s.duration, 0); const sizes: SceneStats['sizes'] = {}, sides: Record<string, number> = {}; for (const s of shots) { sizes[s.size] = (sizes[s.size] ?? 0) + 1; for (const x of s.dialogue) sides[x.characterId] = (sides[x.characterId] ?? 0) + speechTime(x.text); } return { shots: shots.length, duration: d, asl: shots.length ? d / shots.length : 0, sizes, moving: shots.filter((s) => cameraFacts(p, s).travel > 0.15 || s.camera.keys.length > 1).length, sides }; }

