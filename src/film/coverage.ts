import type { Character, DialogueLine, Project, Scene, Shot } from '../../shared/types.ts';
import type { ShotPlan } from '../../shared/director.ts';
import { clearPath, polish } from './continuity.ts';
import { propInfo } from '../engine/props.ts';
import { roomOf } from './room.ts';
import { clamp } from '../lib/util.ts';
import { headAt } from '../engine/evaluate.ts';
import { defaultBlocking, key, newShot, seatsOf, track, type ShotSpec } from './factory.ts';
import type { El, ScriptScene } from './fountain.ts';

/** Sahnani kalitsiz (Claude'siz) kadrlarga bo'lish: klassik qamrov + ssenariydagi fe'llar. */
export type Coverage = 'classic' | 'intimate' | 'kinetic' | 'oneTake';
export const COVERAGE: { id: Coverage; uz: string; en: string; note: { uz: string; en: string } }[] = [
  { id: 'classic', uz: 'Klassik', en: 'Classic', note: { uz: "Umumiy, ikkilik, yelka ortidan, yirik. Montajda eng ko'p erkinlik.", en: 'Wide, two-shot, overs, close-ups. Most freedom in the edit.' } },
  { id: 'intimate', uz: 'Yaqin', en: 'Intimate', note: { uz: "Uzun linza, yirik planlar, sekin yaqinlashish.", en: 'Long lenses, close-ups, slow pushes.' } },
  { id: 'kinetic', uz: 'Harakatli', en: 'Kinetic', note: { uz: "Keng linza, qo'lda, ergashuvchi kamera, qisqa kadrlar.", en: 'Wide lenses, handheld, tracking, short shots.' } },
  { id: 'oneTake', uz: 'Uzluksiz plan', en: 'Single take', note: { uz: 'Bitta uzun kadr, kamera sahnani aylanib chiqadi.', en: 'One long shot that travels through the scene.' } },
];

/** Harakat matnidan poza va yurish-turishni taxmin qiladi (o'zbek va ingliz) */
const VERBS: [RegExp, string, ('in' | 'out' | null)?][] = [
  [/\b(yugur|qoch|chop|run|sprint|flee)/i, 'run', 'in'], [/\b(kirib|kiradi|keladi|yaqinlash|enter|approach|arriv|comes? in)/i, 'walk', 'in'], [/\b(ketadi|chiqib|uzoqlash|jo'na|leave|exit|walks? away|depart)/i, 'walk', 'out'], [/\b(yuradi|qadam|walk|step|stroll)/i, 'walk', 'in'],
  [/\b(o'tir|o‘tir|oʻtir|sits?\b|sitting|seated)/i, 'sit'], [/\b(yig'la|yigʻla|ko'z yosh|cr(y|ies)|sob|weep)/i, 'cry'], [/\b(quchoq|embrac|hugs?)/i, 'hug'], [/\b(telefon.*(gaplash|qo'ng'iroq)|on the phone|phone call)/i, 'phoneCall'], [/\b(telefon|phone)/i, 'lookPhone'], [/\b(tiz cho'k|kneel)/i, 'kneel'], [/\b(yiqil|falls?\b|collaps)/i, 'collapse'],
  [/\b(yotadi|yotibdi|lies? down|lying)/i, 'lie'], [/\b(ko'rsat|points?\b)/i, 'point'], [/\b(qo'lini uzat|cho'z|reach|holds? out)/i, 'reach'], [/\b(suyan|leans?\b)/i, 'leanWall'], [/\b(chamadon|sumka|suitcase|carr(y|ies))/i, 'carry'], [/\b(finjon|choy|qahva|cup|tea|coffee)/i, 'holdCup'], [/\b(pusib|yashirin|sneak|hide|creep)/i, 'sneak'], [/\b(urish|musht|punch|fight|hits?\b)/i, 'fight'], [/\b(osmon|yuqoriga qara|looks? up|sky)/i, 'lookUp'], [/\b(itar|push(es)?\b)/i, 'push'], [/\b(duo|ibodat|pray)/i, 'pray'],
];
export function readAction(text: string): { pose: string | null; path: 'in' | 'out' | null } { const t = text.replace(/[ʻʼ’‘`]/g, "'"); for (const [re, pose, path] of VERBS) if (re.test(t)) return { pose, path: path ?? null }; return { pose: null, path: null }; }

export const speechTime = (s: string) => clamp(s.split(/\s+/).filter(Boolean).length / 2.4 + 0.7, 1.4, 14);

export function planScene(p: Pick<Project, 'cast' | 'aspect' | 'sensorId'>, scene: Scene, src: ScriptScene | null, style: Coverage = 'classic'): Shot[] {
  const names = src?.characters ?? []; let cast = p.cast.filter((c) => names.includes(c.name.toUpperCase())); if (!cast.length) cast = p.cast.slice(0, 2); const els: El[] = src?.els ?? []; const actions = els.filter((e) => e.type === 'action').map((e) => e.text); const all = actions.join(' ');
  const seated = /\b(o'tir|oʻtir|stol|sit|table|desk)/i.test(all.replace(/[ʻʼ’‘`]/g, "'")) || scene.stage.props.some((x) => x.kind === 'chair' && Math.abs(x.x) < 1.2 && Math.abs(x.z) < 0.5); const sits = seated && scene.stage.props.some((x) => ['chair', 'sofa', 'bench'].includes(x.kind)); const base = defaultBlocking(cast, sits, seatsOf(scene.stage));
  const out: Shot[] = []; const add = (s: Omit<ShotSpec, 'actors'> & { actors?: ShotSpec['actors'] }) => out.push(newShot(scene.id, p, { actors: base, ...s })); const by = (k?: string) => cast.find((c) => c.name.toUpperCase() === k); const mul = style === 'kinetic' ? 0.78 : style === 'intimate' ? 1.12 : 1;
  const intro = actions[0] ?? scene.synopsis;
  if (style === 'oneTake') { const dl = dialogueOf(els, cast); add({ label: 'Uzluksiz plan', size: 'MS', move: cast.length > 1 ? 'orbitR' : 'dollyIn', focal: 28, duration: clamp(6 + dl.reduce((a, d) => a + speechTime(d.text), 0), 8, 30), subject: cast[0]?.id ?? null, action: intro, dialogue: dl, role: 'master', mood: 'Nafas olmay kuzatamiz' }); return out.map((x) => clearPath(p, scene, x)); }
  add({ label: 'Joyni tanitish', size: 'EWS', angle: style === 'kinetic' ? 'low' : 'eye', move: style === 'kinetic' ? 'truckR' : 'push', duration: 4.5 * mul, subject: cast[0]?.id ?? null, action: intro || 'The place, before anything happens', role: 'establishing', mood: 'Tomoshabin qayerda ekanini tushunadi' });
  const mover = cast[0] ? readAction(intro) : null;
  if (cast[0] && mover?.path) {
    // Tor xonada (yo'lak) odam bo'ylama yuradi, kengroq joyda kadrni kesib o'tadi; devordan tashqarida boshlanmaydi
    const c = cast[0]; const into = mover.path === 'in'; const room = roomOf(scene.stage); const narrow = !!room && room.x1 - room.x0 < 4.4; const far = room ? Math.min(3.4, room.x1 - 0.55) : 3.4; const dur = mover.pose === 'run' ? 2.4 : 4; const me = base.find((b) => b.characterId === c.id)!.keys[0]!;
    const tr = narrow ? track(c.id, [key(0, into ? 0.1 : me.x, into ? -5 : -0.4, into ? 2 : 178, mover.pose!), key(dur - 0.4, into ? me.x : 0.1, into ? -0.5 : -5, into ? 2 : 178, 'relaxed')]) : track(c.id, [key(0, into ? far : 0.6, 0.35, -88, mover.pose!), key(dur - 0.4, into ? 0.6 : far, 0.1, -86, 'relaxed')]);
    add({ label: `${c.name} ${into ? 'kiradi' : 'ketadi'}`, size: 'MLS', move: narrow || style === 'kinetic' ? (into ? 'lead' : 'follow') : into ? 'truckL' : 'truckR', yaw: narrow || style === 'kinetic' || cast.length > 1 ? undefined : 6, duration: dur * mul, subject: c.id, actors: [tr, ...(narrow ? [] : base.filter((b) => b.characterId !== c.id))], action: intro, role: 'action' });
  }
  if (cast.length > 1) add({ label: 'Ikkilik', size: 'MS', focal: 35, move: style === 'kinetic' ? 'handheld' : 'static', duration: 3.5 * mul, subject: null, action: actions[1] ?? 'They face each other', role: 'two-shot', mood: "Orasidagi masofa munosabatni ko'rsatadi" });
  let line = 0; const dl = dialogueOf(els, cast); const pivot = Math.floor(dl.length * 0.65);
  for (const [i, d] of dl.entries()) {
    const c = cast.find((x) => x.id === d.characterId)!; const other = cast.find((x) => x.id !== c.id) ?? null; const late = i >= pivot; const close = style === 'intimate' || late; const size = style === 'intimate' ? (late ? 'ECU' : 'CU') : close ? 'CU' : 'MCU'; const last = out[out.length - 1];
    // Bir odam ketma-ket gapirsa kadrni kesmay davom ettiramiz
    if (last && last.dialogue.length && last.dialogue[last.dialogue.length - 1]!.characterId === c.id && last.duration + speechTime(d.text) < 12) { last.dialogue.push(d); last.duration = Math.round((last.duration + speechTime(d.text)) * 2) / 2; continue; }
    add({ label: other && !close ? `${other.name} yelkasi ortidan ${c.name}` : c.name, size, move: style === 'kinetic' ? 'handheld' : late && i === dl.length - 1 ? 'push' : 'static', duration: Math.round((speechTime(d.text) + 0.6) * 2) / 2, subject: c.id, over: other && !close ? other.id : null, action: d.tone ? `${c.name} speaks, ${d.tone}` : `${c.name} speaks`, dialogue: [d], role: close ? 'single' : 'over' }); line++;
    if (line % 3 === 0 && other && dl[i + 1]?.characterId !== other.id) add({ label: `${other.name} reaksiyasi`, size: 'CU', move: 'static', duration: 2 * mul, subject: other.id, action: `${other.name} listens without answering`, role: 'reaction', mood: "Javob bermaslik ham javob" });
  }
  if (!dl.length) for (const [i, a] of actions.slice(1, 6).entries()) { const c = by(names.find((n) => a.toUpperCase().includes(n))) ?? cast[i % Math.max(cast.length, 1)] ?? null; const r = readAction(a); const actors = c ? base.map((b) => (b.characterId === c.id && r.pose ? { ...b, keys: [key(0, b.keys[0]!.x, b.keys[0]!.z, b.keys[0]!.rot, r.pose!)] } : b)) : base; add({ label: c ? c.name : 'Detal', size: (['MS', 'CU', 'MLS', 'MCU', 'CU'] as const)[i % 5]!, move: i % 2 ? 'static' : style === 'kinetic' ? 'handheld' : 'dollyIn', duration: 3.5 * mul, subject: c?.id ?? null, yaw: cast.length === 1 ? soloYaw(base[0]!.keys[0]!.rot, i) : undefined, actors, action: a, role: 'action' }); }
  // Detal: aktyorlar yonidagi ma'noli predmet; bo'lmasa qo'l
  const obj = (['suitcase', 'phone', 'cup'] as const).map((k) => scene.stage.props.find((x) => x.kind === k && Math.hypot(x.x, x.z) < 2)).find(Boolean); const hand = base[0]?.keys[0]; const who = cast[0];
  if (obj) add({ label: `Detal: ${obj.name}`, size: 'INSERT', angle: obj.kind === 'phone' ? 'high' : 'eye', focal: 65, duration: 2, subject: null, point: [obj.x, obj.y + propInfo(obj.kind).h * obj.sy * 0.5, obj.z], yaw: 24, actors: base, action: `Detail of the ${obj.kind}`, role: 'insert', mood: "Predmet gapirmaydi, lekin eslatadi" });
  else if (hand && who) add({ label: `Detal: ${who.name}ning qo'li`, size: 'INSERT', focal: 65, duration: 2, subject: null, point: [hand.x, (hand.y ?? 0) + who.height * (sits ? 0.42 : 0.52), hand.z], yaw: hand.rot + 38, actors: base, action: `Detail of ${who.name}'s hands`, role: 'insert', mood: "Qo'l yuz yashirgan narsani aytadi" });
  add({ label: 'Yakuniy kadr', size: 'WS', move: 'dollyOut', duration: 4.5 * mul, subject: cast[0]?.id ?? null, action: actions[actions.length - 1] ?? 'The scene settles', role: 'button', mood: 'Birinchi kadrga javob' }); return polish(p, scene, out.map((x) => clearPath(p, scene, x)));
}
/** Yolg'iz aktyorni navbat bilan ikki yonidan va old tomonidan oladi; kamera dekorning ochiq tomonida qoladi */
const soloYaw = (rot: number, i: number) => { const o = [34, -44, -4][i % 3]!; const front = (y: number) => Math.cos((y * Math.PI) / 180); return front(rot + o) > -0.1 ? rot + o : rot - o; };
function dialogueOf(els: El[], cast: Character[]): DialogueLine[] { const o: DialogueLine[] = []; let who: Character | undefined, tone = ''; for (const e of els) { if (e.type === 'character') { who = cast.find((c) => c.name.toUpperCase() === e.key); tone = ''; } else if (e.type === 'paren') tone = e.text; else if (e.type === 'dialogue' && who) { const l = o[o.length - 1]; if (l && l.characterId === who.id && l.tone === tone && !e.text.startsWith('-') && els[els.indexOf(e) - 1]?.type === 'dialogue') l.text += ` ${e.text}`; else o.push({ characterId: who.id, text: e.text, tone }); } } return o; }

/** Claude qaytargan rejani 3D kadrlarga aylantiradi */
export function fromPlan(p: Pick<Project, 'cast' | 'aspect' | 'sensorId'>, scene: Scene, plan: ShotPlan, names: string[]): Shot[] {
  const find = (n: string) => p.cast.find((c) => c.name.toLowerCase() === n.trim().toLowerCase()) ?? null; let cast = p.cast.filter((c) => names.includes(c.name.toUpperCase())); if (!cast.length) cast = p.cast.slice(0, 2); const seats = seatsOf(scene.stage); const base = defaultBlocking(cast, seats.length > 0, seats);
  return polish(p, scene, plan.shots.slice(0, 40).map((s) => { const sub = find(s.subject), over = find(s.over); const r = readAction(s.action); const actors = base.map((b) => (sub && b.characterId === sub.id && r.pose ? { ...b, keys: [key(0, b.keys[0]!.x, b.keys[0]!.z, b.keys[0]!.rot, r.pose)] } : b)); return clearPath(p, scene, newShot(scene.id, p, { label: s.label, size: s.size, angle: s.angle, move: s.move, focal: clamp(s.focal, 12, 200), duration: clamp(s.duration, 1, 30), subject: sub?.id ?? null, over: over && sub && over.id !== sub.id ? over.id : null, action: s.action, mood: s.mood, sound: s.sound, dialogue: s.dialogue.flatMap((d) => { const c = find(d.character); return c ? [{ characterId: c.id, text: d.text, tone: d.tone }] : []; }), actors, role: 'claude' })); }));
}
export const sceneHeads = (s: Shot, cast: Character[], t = 0) => s.actors.map((a) => ({ id: a.characterId, p: headAt(a, cast.find((c) => c.id === a.characterId)!, t) }));
