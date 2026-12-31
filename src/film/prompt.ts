import { modelById, type ModelInfo } from '../../shared/models.ts';
import type { Character, ControlFlags, Project, Scene, Shot } from '../../shared/types.ts';
import { stockById } from '../color/grade.ts';
import { dist } from '../engine/evaluate.ts';
import { poseDef } from '../engine/pose.ts';
import { propInfo } from '../engine/props.ts';
import { cameraFacts, momentAt, type ActorFact } from './facts.ts';
import { tapeWord } from './factory.ts';
import { ANGLE_INFO, sensorById, SIZE_INFO } from './optics.ts';
import { guessStage } from './stages.ts';

/**
 * Prompt kompilyatori. 3D sahna + obrazlar + ko'rinish qoidalaridan har bir modelning o'z tilida so'rov yig'adi.
 * Havolalar tartibi server/payloads.ts dagi orderedImages/orderedVideos bilan bir xil bo'lishi shart.
 */
export interface RefSlot { kind: 'firstFrame' | 'lastFrame' | 'cast' | 'place' | 'clay' | 'pose' | 'depth'; token: string; mediaId?: string; ownerId?: string; label: string }
export interface LintNote { level: 'warn' | 'info'; uz: string; en: string }
export interface Compiled { text: string; negative: string; images: RefSlot[]; videos: RefSlot[]; controls: ControlFlags; lint: LintNote[] }

export function activeControls(shot: Shot, m: ModelInfo): ControlFlags {
  const o = { ...shot.controls }; for (const k of Object.keys(o) as (keyof ControlFlags)[]) o[k] = Boolean(m.accepts[k] && (o[k] || m.requires?.includes(k))); return o;
}
const num = (v: number, d = 1) => String(Math.round(v * 10 ** d) / 10 ** d);
const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
const dot = (s: string) => { const t = s.trim(); return !t ? '' : /[.!?]$/.test(t) ? t : `${t}.`; };
const list = (a: string[]) => (a.length < 2 ? (a[0] ?? '') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

function token(m: ModelInfo, kind: 'Image' | 'Video', i: number): string { return m.dialect === 'minimax' || m.dialect === 'spatial' || m.dialect === 'image' ? `${kind} ${i}` : `@${kind}${i}`; }

/** Obrazning o'zgarmas tavsifi: har bir promptda so'zma-so'z takrorlanadi. */
export function identity(c: Character): string {
  const age = c.age.trim(); const who = { male: 'man', female: 'woman', child: 'child', heavy: 'heavy-set man', elder: 'elderly person' }[c.build]; const out = { base: '', casual: 'sweater and trousers', coat: 'knee-length coat', dress: 'dress', suit: 'suit' }[c.outfit];
  return [`${age ? `${/^\d+$/.test(age) ? `${age}-year-old` : age} ` : ''}${who}`, c.look.trim(), c.wardrobe.trim() || (out && `wearing a ${out}`), c.marks.trim()].filter(Boolean).join(', ');
}

/** Kamera gapi: sozlamadan emas, 3D kamera haqiqatda nima qilganidan yoziladi */
export function cameraSentence(p: Project, s: Shot): string {
  const a = momentAt(p, s, 0), b = momentAt(p, s, s.duration), f = cameraFacts(p, s); const lens = `${num(a.cam.focal, 0)} mm${sensorById(p.sensorId).squeeze > 1 ? ' anamorphic' : ''} lens`; const open = `${cap(SIZE_INFO[s.size === 'INSERT' ? 'INSERT' : a.size].prompt)} ${ANGLE_INFO[a.angle].prompt}, ${lens}`; const mv: string[] = []; const speed = f.travel / Math.max(s.duration, 0.5); const pace = speed < 0.25 ? 'very slowly' : speed < 0.7 ? 'slowly' : speed < 1.6 ? 'steadily' : 'quickly';
  const dollyZoom = Math.abs(f.zoom - 1) > 0.35 && Math.abs(f.dolly) > 0.8 && Math.sign(f.zoom - 1) === -Math.sign(f.dolly);
  if (dollyZoom) mv.push(`performs a dolly zoom: it ${f.dolly < 0 ? 'pulls back' : 'moves in'} ${num(Math.abs(f.dolly))} m while the lens goes from ${num(a.cam.focal, 0)} to ${num(b.cam.focal, 0)} mm, the subject keeps the same size and the background ${f.zoom > 1 ? 'closes in' : 'stretches away'}`);
  else if (s.camera.followId) { const who = p.cast.find((c) => c.id === s.camera.followId)?.name ?? 'the subject'; mv.push(s.move === 'lead' ? `leads ${who}, moving backwards at the same walking pace` : `follows ${who} at the same walking pace`); }
  else if (Math.abs(f.orbit) > 12) mv.push(`orbits ${num(Math.abs(f.orbit), 0)} degrees ${f.orbit > 0 ? 'to the right' : 'to the left'} around the subject ${pace}`);
  else {
    if (Math.abs(f.dolly) > 0.18) mv.push(`${pace} ${f.dolly > 0 ? 'dollies in' : 'dollies out'} ${num(Math.abs(f.dolly))} m`); if (Math.abs(f.lateral) > 0.25) mv.push(`${pace} trucks ${f.lateral > 0 ? 'right' : 'left'} ${num(Math.abs(f.lateral))} m`); if (Math.abs(f.rise) > 0.3) mv.push(`cranes ${f.rise > 0 ? 'up' : 'down'} ${num(Math.abs(f.rise))} m`);
    if (Math.abs(f.zoom - 1) > 0.12) mv.push(`${s.duration < 2 || s.move === 'crash' ? 'crash zooms' : 'zooms'} ${f.zoom > 1 ? 'in' : 'out'} from ${num(a.cam.focal, 0)} to ${num(b.cam.focal, 0)} mm`); if (!mv.length && Math.abs(f.panDeg) > 6) mv.push(`pans ${f.panDeg > 0 ? 'right' : 'left'} ${num(Math.abs(f.panDeg), 0)} degrees`); if (!mv.length && Math.abs(f.tiltDeg) > 5) mv.push(`tilts ${f.tiltDeg > 0 ? 'up' : 'down'} ${num(Math.abs(f.tiltDeg), 0)} degrees`);
  }
  const hand = s.camera.shake > 0.3 && !s.camera.followId ? ' Handheld with a light natural sway.' : ''; const end = mv.length && b.size !== a.size && s.size !== 'INSERT' ? `, ending on a ${SIZE_INFO[b.size].prompt}` : ''; const dofs = s.camera.tstop <= 2 ? ' Very shallow depth of field.' : s.camera.tstop <= 2.8 ? ' Shallow depth of field.' : '';
  return `${open}. The camera ${mv.length ? `${list(mv)}${end}` : 'is locked off and does not move'}.${hand}${dofs}`;
}
const where = (a: ActorFact) => `${a.x < -0.33 ? 'frame left' : a.x > 0.33 ? 'frame right' : 'centre frame'}`;
const FACING = { camera: 'facing the camera', 'three-quarter': 'in three-quarter view', profile: 'in profile', away: 'with their back to the camera' };
const look = (a: ActorFact) => (a.facing === 'camera' ? FACING.camera : a.facing === 'away' ? FACING.away : `${FACING[a.facing]}, looking ${a.look === 'none' ? 'ahead' : `to screen ${a.look}`}`);

/** Mizansahna: kim kadrning qayerida, qanday holatda boshlaydi va qayerda tugatadi */
export function blocking(p: Project, s: Shot): { start: string; motion: string; end: string } {
  const a = momentAt(p, s, 0), b = momentAt(p, s, s.duration); const st: string[] = [], mo: string[] = [], en: string[] = [];
  for (const x of a.actors) {
    const y = b.actors.find((q) => q.id === x.id)!; const tr = s.actors.find((q) => q.characterId === x.id)!; const moved = dist(x.head, y.head); const vis = x.visible || y.visible; if (!vis) continue;
    st.push(x.visible ? `${x.name} is ${where(x)}, ${poseDef(tr.keys[0]!.pose).prompt}, ${look(x)}` : `${x.name} is still outside the frame`);
    if (moved > 0.5) { const run = tr.keys.some((k) => k.pose === 'run'); const dx = y.x - x.x; const dir = !x.visible ? `enters from ${x.x < 0 ? 'frame left' : 'frame right'}` : !y.visible ? `exits ${y.x < 0 ? 'frame left' : 'frame right'}` : Math.abs(dx) > 0.3 ? `crosses from screen ${dx > 0 ? 'left to right' : 'right to left'}` : y.depth < x.depth ? 'comes towards the camera' : 'moves away from the camera'; mo.push(`${x.name} ${run ? 'runs' : 'walks'} ${num(moved)} m and ${dir}`); }
    const last = tr.keys[tr.keys.length - 1]!; if (tr.keys.length > 1 && y.visible && last.pose !== tr.keys[0]!.pose) en.push(`${x.name} ends ${where(y)}, ${poseDef(last.pose).prompt}`);
  }
  return { start: st.join('; '), motion: mo.join('; '), end: en.join('; ') };
}

function lightSentence(p: Project, sc: Scene): string {
  const pl = p.places.find((x) => x.id === sc.placeId); if (pl?.light.trim()) return `Lighting: ${dot(pl.light)}`; const on = sc.stage.lights.filter((l) => l.on).sort((a, b) => b.intensity - a.intensity); const k = on[0]; if (!k) return 'Lighting: only dim ambient light.';
  const temp = k.gel ? 'coloured' : k.kelvin < 3000 ? 'warm tungsten' : k.kelvin < 4500 ? 'warm' : k.kelvin < 6000 ? 'neutral daylight' : 'cool blue'; const from = `${k.x < k.tx - 0.8 ? 'the left' : k.x > k.tx + 0.8 ? 'the right' : 'above'}${k.z < k.tz - 0.8 ? ', behind the subject' : ''}`; const e = sc.stage.env; return `Lighting: ${k.softness > 0.55 || k.kind === 'soft' ? 'soft' : 'hard'} ${temp} key light from ${from}${e.haze > 0.4 ? ', visible haze in the beams' : ''}${e.ambient < 0.2 ? ', deep shadows' : ''}.`;
}
function placeSentence(p: Project, sc: Scene): string { const pl = p.places.find((x) => x.id === sc.placeId); const d = pl?.description.trim() || guessStage(sc.heading, sc.inside).prompt; const m = pl?.materials.trim(); return dot(`${cap(d)}${m ? `. Materials: ${m}` : ''}`); }
function weather(sc: Scene): string { return { none: '', rain: 'Steady rain is falling.', snow: 'Snow is falling.', dust: 'Fine dust hangs in the air.' }[sc.stage.env.weather]; }
function lookSentence(p: Project): string { const l = p.look, s = stockById(l.stockId); const seen: string[] = []; const parts = [s.prompt, l.lensFamily && `shot on ${l.lensFamily}`, l.texture].filter(Boolean).join(', ').split(/,\s+/).filter((x) => { const k = ['grain', 'roll-off', 'halation', 'contrast'].find((w) => x.includes(w)) ?? x.toLowerCase(); if (seen.includes(k)) return false; seen.push(k); return true; }); return dot(`Look: ${parts.join(', ')}`); }

/** Kadr uchun yuboriladigan havola fayllar (rasm + boshqaruv videolari) */
export function references(p: Project, s: Shot, sc: Scene, m: ModelInfo): { images: RefSlot[]; videos: RefSlot[]; controls: ControlFlags } {
  const c = activeControls(s, m); if (m.kind === 'video') { c.firstFrame = c.firstFrame && Boolean(s.keyframeTakeId || m.requires?.includes('firstFrame')); c.lastFrame = c.lastFrame && Boolean(s.endframeTakeId || m.requires?.includes('lastFrame')); } const images: RefSlot[] = [], videos: RefSlot[] = []; const img = (r: Omit<RefSlot, 'token'>) => images.push({ ...r, token: token(m, 'Image', images.length + 1) }), vid = (r: Omit<RefSlot, 'token'>) => videos.push({ ...r, token: token(m, 'Video', videos.length + 1) });
  if (c.firstFrame) img({ kind: 'firstFrame', label: 'Ochilish kadri' }); if (c.lastFrame) img({ kind: 'lastFrame', label: 'Yakuniy kadr' });
  if (c.refs) { const inShot = s.actors.map((a) => p.cast.find((x) => x.id === a.characterId)).filter((x): x is Character => Boolean(x)); const room = () => Math.max(m.maxRefs, images.length) - images.length; for (let r = 0; r < 3; r++) for (const ch of inShot) { const pics = ch.refs.filter((x) => x.kind === 'image'); if (pics[r] && room() > 0) img({ kind: 'cast', mediaId: pics[r]!.id, ownerId: ch.id, label: ch.name }); } const pl = p.places.find((x) => x.id === sc.placeId); for (const r of pl?.refs.filter((x) => x.kind === 'image').slice(0, 2) ?? []) if (room() > 0) img({ kind: 'place', mediaId: r.id, ownerId: pl!.id, label: pl!.name }); }
  if (c.clay) vid({ kind: 'clay', label: 'Loy previz' }); if (c.pose) vid({ kind: 'pose', label: 'Skelet' }); if (c.depth) vid({ kind: 'depth', label: 'Chuqurlik' }); return { images, videos, controls: c };
}

export function compile(p: Project, s: Shot, modelId = s.modelId): Compiled {
  const m = modelById(modelId), sc = p.scenes.find((x) => x.id === s.sceneId)!; const { images, videos, controls } = references(p, s, sc, m); const cast = s.actors.map((a) => p.cast.find((c) => c.id === a.characterId)).filter((c): c is Character => Boolean(c)); const seen = momentAt(p, s, 0).actors.concat(momentAt(p, s, s.duration).actors).filter((a) => a.visible).map((a) => a.id); const vis = cast.filter((c) => seen.includes(c.id));
  const B = blocking(p, s), cam = cameraSentence(p, s); const n = vis.length; const count = s.size === 'INSERT' ? '' : n === 0 ? 'No people in the frame.' : `Exactly ${['zero', 'one', 'two', 'three', 'four', 'five', 'six'][n] ?? n} ${n === 1 ? 'person' : 'people'} in the frame, no duplicates.`; const say = s.dialogue.map((d) => { const c = p.cast.find((x) => x.id === d.characterId); return c ? `${c.name}${d.tone ? ` (${d.tone})` : ''} says: "${d.text}"` : ''; }).filter(Boolean); const w = weather(sc);
  const sound = s.sound.trim() ? `Sound: ${dot(s.sound)}` : ''; const clean = 'No on-screen text, subtitles, logos or music.'; const elem = new Map(cast.filter((c) => c.refs.some((r) => r.kind === 'image')).map((c, i) => [c.id, `@Element${i + 1}`])); const refTok = (id: string) => images.filter((r) => r.kind === 'cast' && r.ownerId === id).map((r) => r.token); const V = (k: RefSlot['kind']) => videos.find((v) => v.kind === k)?.token; const F = (k: RefSlot['kind']) => images.find((v) => v.kind === k)?.token; const out: string[] = []; const action = dot(s.action);
  const people = vis.map((c) => `${c.name}: ${dot(identity(c))}`); const map = (useElem: boolean) => cast.filter((c) => vis.includes(c) || seen.includes(c.id)).map((c) => { const t = refTok(c.id); const src = useElem && elem.get(c.id) ? elem.get(c.id)! : t.length ? list(t) : ''; return `the ${tapeWord(c.tape)} stand-in is ${c.name}${src ? `, whose face, hair and clothes come only from ${src}` : ''}`; });

  if (m.dialect === 'image') {
    const f = F('firstFrame'); if (f) out.push(`${f} is a grey 3D previsualisation frame. Turn it into a photorealistic film still. Keep its camera position, lens, composition, scale, poses and eyelines exactly; replace every mannequin and grey block with the real thing.`); if (map(false).length) out.push(dot(`Mapping: ${map(false).join('; ')}`)); const pl = images.find((r) => r.kind === 'place'); if (pl) out.push(`Location reference: ${pl.token}.`);
    out.push(dot(cam.split('. The camera')[0]!), dot(B.start), action, ...people, placeSentence(p, sc), lightSentence(p, sc), w, lookSentence(p), count, 'Natural skin with pores and small imperfections, real fabric folds. No text, no logos, no clay or CGI look.');
  } else if (m.dialect === 'spatial') {
    // MiniMax 3D: geometriya videodan olinadi, promptda faqat mazmun, sirt va nur bo'ladi
    out.push(`Photorealistic live-action film shot. ${action}`, cap(dot(map(false).join('; '))), ...people, placeSentence(p, sc), lightSentence(p, sc), w, lookSentence(p), count); if (m.id === 'h3-camera') out.push(cam);
  } else if (m.dialect === 'ltx') {
    out.push('3DREAL photorealistic live-action film shot.', action, dot(B.start), ...people, placeSentence(p, sc), lightSentence(p, sc), w, lookSentence(p), 'The camera path, layout and timing match the source render.', count);
  } else if (m.dialect === 'vace') {
    out.push(`Photorealistic live-action film shot. ${action}`, ...people, placeSentence(p, sc), lightSentence(p, sc), w, cam, lookSentence(p), count);
  } else if (m.dialect === 'flux') {
    out.push(`Live-action film shot. ${action}`, dot(B.motion), dot(B.end), cam, ...say.map((x) => (/[.!?…]"$/.test(x) ? x : dot(x))), sound, w, 'Identity, wardrobe, set and light stay identical from the first frame to the last.', clean);
  } else {
    const kling = m.dialect === 'kling'; const g: string[] = [];
    if (V('clay')) g.push(`${V('clay')} is a grey 3D previz of this exact shot. Take only camera movement, framing, blocking and timing from it. Do not copy its grey materials or mannequin look`); if (V('pose')) g.push(`${V('pose')} is the skeleton of the same movement. Take body poses and gesture timing from it`); if (V('depth')) g.push(`${V('depth')} is the depth map. Take spatial layout from it`); if (F('firstFrame') && !kling) g.push(`${F('firstFrame')} is the opening frame of the shot`); if (F('lastFrame') && !kling) g.push(`${F('lastFrame')} is the final frame`); if (V('clay') || refCount(images)) { const mm = map(kling); if (mm.length) g.push(cap(mm.join('; '))); } const pl = images.find((r) => r.kind === 'place'); if (pl && !kling) g.push(`${pl.token} is the location`);
    if (g.length) out.push(g.map(dot).join(' ')); out.push(`Photorealistic live-action film shot, ${sc.inside === 'INT' ? 'interior' : 'exterior'}${sc.time ? `, ${timeWord(sc.time)}` : ''}. ${action}`); const d = Math.max(1, Math.round(s.duration)); const mid = Math.max(1, Math.round(d * 0.4));
    if (m.dialect === 'seedance' && d >= 3) out.push([`0s-${mid}s: ${dot(B.start || s.action)}`, `${mid}s-${d}s: ${dot([B.motion, B.end].filter(Boolean).join('. ') || 'They hold the position; only breathing, blinking and small shifts of weight')}`].join('\n')); else out.push([B.start, B.motion, B.end].filter(Boolean).map(dot).join(' ')); out.push(cam); if (!(kling && refCount(images))) out.push(...people); else out.push(...vis.map((c) => c.marks && dot(`${c.name}: ${c.marks}`)).filter((x): x is string => Boolean(x)));
    out.push(placeSentence(p, sc), lightSentence(p, sc), w, lookSentence(p)); if (say.length) out.push(say.join('. ').replace(/([.!?…]")\. /g, '$1 ') + (/[.!?…]"$/.test(say[say.length - 1]!) ? '' : '.')); out.push(sound, `${count} ${clean}`.trim(), 'Identity, wardrobe, set, light direction and screen direction stay constant through the shot.');
  }
  const text = s.promptOverride ?? out.map((x) => x.trim()).filter(Boolean).join('\n'); return { text, negative: p.look.negative, images, videos, controls, lint: lint(p, s, m, text, controls) };
}
const refCount = (r: RefSlot[]) => r.filter((x) => x.kind === 'cast').length;

/** Sahna vaqti ssenariyda o'zbekcha yozilgan bo'lishi mumkin, promptda inglizcha ketadi */
const TIMES: [RegExp, string][] = [[/tong|saharda|dawn/i, 'dawn'], [/ertalab|morning/i, 'morning'], [/peshin|noon/i, 'midday'], [/shom|quyosh bot|dusk|sunset/i, 'dusk'], [/oqshom|kechqurun|evening/i, 'evening'], [/yarim tun|midnight/i, 'midnight'], [/tun|kecha|night/i, 'night'], [/kun|day/i, 'daytime'], [/davom|continuous/i, 'continuous']];
export const timeWord = (s: string) => TIMES.find(([r]) => r.test(s))?.[1] ?? s.toLowerCase();
export const isUzbek = (s: string) => /[А-Яа-яЎўҚқҒғҲҳ]/.test(s) || /[oOgG][ʻ‘’'`][a-z]/.test(s) || /\p{L}+(moqda|yapti|ibdi|aydi|adi|ydi)\b/iu.test(s) || /\b(va|bilan|uchun|emas|unga|uning)\b/i.test(s);
const VAGUE = /\b(cinematic|epic|stunning|breathtaking|masterpiece|award[- ]winning|hyper[- ]?realistic|ultra[- ]?realistic|8k|beautiful)\b/gi;
/** Yuborishdan oldingi tekshiruv: pul ketmasdan avval topiladigan xatolar */
export function lint(p: Project, s: Shot, m: ModelInfo, text: string, c: ControlFlags): LintNote[] {
  const o: LintNote[] = []; const add = (level: LintNote['level'], uz: string, en: string) => o.push({ level, uz, en }); const user = `${s.action} ${s.promptOverride ?? ''}`; const v = [...new Set(user.match(VAGUE)?.map((x) => x.toLowerCase()) ?? [])]; if (v.length) add('warn', `Bo'sh sifatlar: ${v.join(', ')}. Ularning o'rniga linza, nur manbai yoki harakatni yozing.`, `Vague words: ${v.join(', ')}. Name the lens, light source or movement instead.`);
  if (!s.action.trim()) add('warn', "Harakat yozilmagan. Model nima bo'lishini o'zi o'ylab topadi.", 'No action written. The model will invent one.'); const verbs = s.action.split(/,| then | and then |keyin|so'ng/i).filter((x) => x.trim().split(/\s+/).length > 2).length; if (verbs > Math.max(2, s.duration / 2.5)) add('warn', `${s.duration} soniyada ${verbs} ta harakat bor. 5-8 soniyaga bitta harakat to'g'ri keladi: kadrni bo'ling.`, `${verbs} actions in ${s.duration} s. One action fits 5 to 8 seconds: split the shot.`);
  for (const a of s.actors) { const ch = p.cast.find((x) => x.id === a.characterId); if (!ch) continue; if (m.accepts.refs && !ch.refs.some((r) => r.kind === 'image')) add('warn', `${ch.name} uchun rasm yo'q. Yuz har kadrda o'zgaradi.`, `${ch.name} has no reference image. The face will change between shots.`); else if (!ch.look.trim()) add('info', `${ch.name}: tashqi ko'rinish matni bo'sh.`, `${ch.name}: appearance text is empty.`); }
  if (m.kind === 'video' && m.accepts.firstFrame && s.controls.firstFrame && !s.keyframeTakeId) add(m.requires?.includes('firstFrame') ? 'warn' : 'info', m.requires?.includes('firstFrame') ? `${m.name} ochilish kadrisiz ishlamaydi. Hozircha previz kadri yuboriladi, avval kalit kadr yarating.` : "Ochilish kadri tasdiqlanmagan. Avval kalit kadr yaratsangiz, yuz va nur aniqroq saqlanadi.", m.requires?.includes('firstFrame') ? `${m.name} needs an opening frame. The previz frame is sent for now; make a keyframe first.` : 'No approved opening frame. A keyframe first holds face and light better.');
  if (s.duration < m.durations[0] && m.kind === 'video') add('info', `${m.name} kamida ${m.durations[0]} s qaytaradi. Ortig'i montajda kesiladi.`, `${m.name} returns at least ${m.durations[0]} s. The rest is trimmed in the edit.`); if (s.duration > m.durations[1] && m.kind === 'video') add('warn', `${m.name} chegarasi ${m.durations[1]} s. Kadrni bo'ling yoki boshqa model tanlang.`, `${m.name} is limited to ${m.durations[1]} s. Split the shot or pick another model.`);
  if (m.kind === 'video' && !c.clay && !c.pose && !c.depth && !c.firstFrame) add('warn', "Hech qanday boshqaruv signali yoqilmagan: kompozitsiya tasodifga qoladi.", 'No control signal is on: composition is left to chance.'); if (text.length > 4200) add('info', `Prompt uzun (${text.length} belgi). Eng muhim gaplar boshida ekanini tekshiring.`, `Long prompt (${text.length} characters). Keep the important sentences first.`); if (isUzbek(user)) add('info', "Harakat inglizcha bo'lsa, modellar aniqroq bajaradi.", 'Models follow English action text more precisely.'); return o;
}
export const propWords = (sc: Scene) => [...new Set(sc.stage.props.filter((x) => ['predmet', 'mebel'].includes(propInfo(x.kind).group)).map((x) => propInfo(x.kind).prompt))];

/** Claude uchun kadr konteksti (sayqal va baholash topshiriqlari) */
export function shotBrief(p: Project, s: Shot): string { const c = compile(p, s); return JSON.stringify({ film: p.title, logline: p.logline, model: modelById(s.modelId).name, dialect: modelById(s.modelId).dialect, duration: s.duration, controls: Object.entries(c.controls).filter(([, v]) => v).map(([k]) => k), mood: s.mood, references: [...c.images, ...c.videos].map((r) => ({ token: r.token, is: r.kind, who: r.label })), cast: p.cast.filter((x) => s.actors.some((a) => a.characterId === x.id)).map((x) => ({ name: x.name, tape: tapeWord(x.tape), identity: identity(x) })), prompt: c.text }, null, 1); }
