import type { ActorKey, ActorTrack, Aspect, Character, ControlFlags, Look, Project, Scene, Shot, ShotAngle, ShotSize, MoveId, Prop, Stage } from '../../shared/types.ts';
import { defaultGrade } from '../color/grade.ts';
import { uid } from '../lib/util.ts';
import { buildCamera } from './camera.ts';
import { SIZE_INFO } from './optics.ts';
import { stageById, type StageTemplate } from './stages.ts';

/** Aktyor tasmalari: UI, plan va promptda bitta rang. `word` promptda ishlatiladi. */
export const TAPES = [
  { hex: '#ff6b57', word: 'coral', uz: 'marjon' }, { hex: '#1fb5a8', word: 'teal', uz: 'moviy-yashil' }, { hex: '#f4c430', word: 'yellow', uz: 'sariq' }, { hex: '#9a7bff', word: 'violet', uz: 'binafsha' },
  { hex: '#3f8cff', word: 'blue', uz: "ko'k" }, { hex: '#8ccf3f', word: 'lime', uz: 'och yashil' }, { hex: '#ff6fb1', word: 'pink', uz: 'pushti' }, { hex: '#e9e6de', word: 'white', uz: 'oq' },
];
export const tapeWord = (hex: string) => TAPES.find((t) => t.hex === hex)?.word ?? 'grey';

/** Ismga qarab gavda turini taxmin qiladi. Bu faqat boshlang'ich qiymat, Obrazlar sahifasida o'zgartiriladi. */
export function guessBuild(name: string, i = 0): 'female' | 'male' {
  const n = name.toLowerCase().replace(/[^\p{L}]+/gu, ' ').trim().split(' ')[0] ?? '';
  if (/^(ota|dada|aka|bobo|amaki|polkovnik|komissar|mustafo|luka|joshua|noah|ezra|ilya|nikita)/.test(n)) return 'male';
  if (/^(ona|oyi|opa|buvi|xola|amma|ayol|qiz|kelin|nilufar|oydin|woman|girl|mother|sarah|emily|kate|grace|alice|jane|zoe|chloe|rachel|helen)/.test(n)) return 'female';
  if (/(gul|oy|noz|xon|bonu|niso|beka|begim)$/.test(n)) return 'female';
  if (/[aя]$/.test(n) && n.length > 2) return 'female';
  return n ? 'male' : i % 2 ? 'male' : 'female';
}
export function newCharacter(name: string, i: number, o: Partial<Character> = {}): Character {
  const w = (o.build ?? guessBuild(name, i)) === 'female'; const base: Character = { id: uid('c'), name, tape: TAPES[i % TAPES.length]!.hex, build: w ? 'female' : 'male', height: w ? 1.68 : 1.79, outfit: 'casual', hair: w ? 'long' : 'short', skin: '#b98563', clothTop: ['#6e2b26', '#38463f', '#7a6a3c', '#4a4458'][i % 4]!, clothBottom: '#24262b', hairColor: '#1b1411', age: '', look: '', wardrobe: '', marks: '', voice: '', refs: [] };
  return { ...base, ...o };
}
export const key = (t: number, x: number, z: number, rot: number, pose: string, y = 0): ActorKey => ({ id: uid('a'), t, x, y, z, rot, pose });
export const track = (characterId: string, keys: ActorKey[], look: ActorTrack['look'] = { type: 'none' }, energy = 0.5): ActorTrack => ({ characterId, keys, look, energy });
export const defaultControls = (): ControlFlags => ({ clay: true, pose: false, depth: false, firstFrame: true, lastFrame: false, refs: true, audio: false });

/** Odatiy mizansahna: 1 kishi markazda, 2 kishi yuzma-yuz, 3+ yarim doira. */
/** Sahna markazidagi stullar: aktyor shu joyga, stul qaragan tomonga o'tiradi */
export const seatsOf = (st: Stage): Prop[] => st.props.filter((x) => x.kind === 'chair' && Math.abs(x.x) < 1.3 && Math.abs(x.z) < 0.6).sort((a, b) => b.x - a.x);
export function defaultBlocking(cast: Character[], seated = false, seats: Prop[] = []): ActorTrack[] {
  const n = cast.length; if (!n) return []; const at = (i: number) => seats[i]!; if (seated && n <= seats.length && n <= 2) return cast.map((c, i) => track(c.id, [key(0, at(i).x * 0.97, at(i).z, at(i).rot + (at(i).x > 0 ? 6 : -6), i % 2 ? 'sitLean' : 'sit')], n === 2 ? { type: 'actor', id: cast[1 - i]!.id } : { type: 'none' })); const pose = (i: number) => (seated ? (i % 2 ? 'sitLean' : 'sit') : ['relaxed', 'stand', 'handsPockets', 'armsCrossed'][i % 4]!);
  if (n === 1) return [track(cast[0]!.id, [key(0, 0, 0, 14, pose(0))])];
  if (n === 2) { const g = seated ? 0.72 : 0.62; return [track(cast[0]!.id, [key(0, g, 0, -84, pose(0))], { type: 'actor', id: cast[1]!.id }), track(cast[1]!.id, [key(0, -g, 0, 84, pose(1))], { type: 'actor', id: cast[0]!.id })]; }
  return cast.map((c, i) => { const a = -70 + (140 * i) / (n - 1); const r = 0.75 + n * 0.12; const x = Math.sin((a * Math.PI) / 180) * r, z = -Math.cos((a * Math.PI) / 180) * r * 0.8 + 0.3; return track(c.id, [key(0, x, z, (Math.atan2(-x, 0.5 - z) * 180) / Math.PI, pose(i))], { type: 'actor', id: cast[(i + 1) % n]!.id }); });
}

export interface ShotSpec { label: string; size: ShotSize; angle?: ShotAngle; move?: MoveId; focal?: number; duration?: number; subject?: string | null; over?: string | null; action?: string; mood?: string; sound?: string; role?: string; dialogue?: Shot['dialogue']; actors: ActorTrack[]; tstop?: number; side?: 1 | -1; yaw?: number; point?: [number, number, number]; modelId?: string }
export const FOCAL_FOR: Record<ShotSize, number> = { EWS: 21, WS: 28, MLS: 35, MS: 40, MCU: 50, CU: 75, ECU: 100, INSERT: 65 };
export function newShot(sceneId: string, p: Pick<Project, 'cast' | 'aspect' | 'sensorId'>, s: ShotSpec): Shot {
  const size = s.size, focal = s.focal ?? FOCAL_FOR[size], duration = s.duration ?? 4, move = s.move ?? 'static', angle = s.angle ?? 'eye'; const actors = structuredClone(s.actors);
  const camera = buildCamera({ size, angle, move, focal, duration, actors, cast: p.cast, subject: s.subject === undefined ? (actors[0]?.characterId ?? null) : s.subject, over: s.over ?? null, side: s.side, yaw: s.yaw, aspect: p.aspect, sensorId: p.sensorId, point: s.point, tstop: s.tstop });
  return { id: uid('s'), sceneId, label: s.label || SIZE_INFO[size].uz, size, angle, move, role: s.role ?? '', duration, action: s.action ?? '', mood: s.mood ?? '', sound: s.sound ?? '', dialogue: s.dialogue ?? [], camera, actors, modelId: s.modelId ?? 'seedance-25', imageModelId: 'nano-pro', controls: defaultControls(), promptOverride: null, note: '', circleTakeId: null, keyframeTakeId: null, grade: null };
}
export function newScene(heading: string, t: StageTemplate, o: Partial<Scene> = {}): Scene { return { id: uid('sc'), heading, inside: t.inside, time: '', synopsis: '', placeId: null, stage: t.make(), mood: '', ...o }; }
export const defaultLook = (): Look => ({ stockId: 'tungsten500', texture: 'fine film grain, natural skin texture, soft highlight roll-off', palette: ['#16202e', '#2f5a4c', '#c9702f', '#e9cfa0'], lensFamily: 'vintage spherical primes', references: '', negative: 'on-screen text, subtitles, logos, watermark, extra people, duplicated people, extra fingers, distorted hands, plastic skin' });
export function blankProject(title: string, aspect: Aspect = '2.39:1'): Project {
  const now = Date.now(); return { v: 1, id: uid('prj'), title, logline: '', genre: '', aspect, fps: 24, sensorId: 'alexa35', script: '', cast: [], places: [], look: defaultLook(), scenes: [], shots: [], takes: [], cut: { clips: [], audio: [], titles: [], duckMusic: true }, grade: defaultGrade('tungsten500'), motion: [], luts: [], spent: 0, createdAt: now, updatedAt: now };
}
export const emptyStage = (): Stage => stageById('limbo').make();
