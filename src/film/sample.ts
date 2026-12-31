import type { ActorTrack, Project, Scene, Shot } from '../../shared/types.ts';
import { defaultGrade } from '../color/grade.ts';
import { uid, uzType } from '../lib/util.ts';
import { blankProject, key, newCharacter, newScene, newShot, track, type ShotSpec } from './factory.ts';
import { prop, stageById } from './stages.ts';

export const SAMPLE_SCRIPT = uzType(`Title: So'nggi poyezd
Author: Mizan namunasi

TASHQI. VOKZAL PLATFORMASI - TUN

Tuman. Yashil poyezd jo'nashga tayyor turibdi. ZARINA, 27 yosh, qizil palto kiygan, yolg'iz kutmoqda. Yonida eski charm chamadon.

TIMUR, 31 yosh, platforma bo'ylab yugurib keladi va ikki qadam narida to'xtaydi.

ZARINA
Kech qolding.

TIMUR
(nafasini rostlab)
Poyezd ham kech qoldi.

Timur chamadonga qaraydi.

TIMUR
Yengil ko'rinadi.

ZARINA
(ovozi pasayib)
Ichida hech narsa yo'q.

Poyezd hushtak chaladi. Hech kim qimirlamaydi.

ICHKI. XONADON - TONG

O'sha chamadon deraza yonida turibdi. ZARINA paltosini yechmagan, tongga qaraydi.

TIMUR divanda oldinga egilib o'tiribdi va undan ko'zini uzmaydi.
`);

/** Ochilganda ko'rinadigan namuna film: 2 sahna, 12 kadr. */
export function sampleProject(): Project {
  const p = blankProject(uzType("So'nggi poyezd")); p.logline = "Zarina shaharni tashlab ketmoqda. Timur uni to'xtatishga ulgurmaydi, lekin chamadon bo'sh ekanini payqaydi."; p.genre = 'Drama'; p.script = SAMPLE_SCRIPT;
  const z = newCharacter('Zarina', 0, { build: 'female', height: 1.68, outfit: 'coat', hair: 'long', clothTop: '#8c2f28', clothBottom: '#20222a', hairColor: '#17100d', skin: '#bd8a68', age: '27', look: 'oval face, dark almond-shaped eyes, straight black hair with a blunt fringe', wardrobe: 'knee-length brick-red wool coat, dark tights, worn leather ankle boots', marks: 'small scar through the left eyebrow, one loose coat button', voice: "Past, sekin, gap oxirida pasayadi", voiceId: 'Charlotte' });
  const t = newCharacter('Timur', 1, { build: 'male', height: 1.81, outfit: 'casual', hair: 'short', clothTop: '#33443a', clothBottom: '#2b2c30', hairColor: '#15110f', skin: '#a9764f', age: '31', look: 'long face, heavy brows, short black hair, two days of stubble', wardrobe: 'moss-green wool sweater with a stretched collar, charcoal trousers, scuffed boots', marks: 'crooked nose bridge, frayed left cuff', voice: "Iliq, biroz bo'g'iq", voiceId: 'Callum' });
  p.cast = [z, t];
  p.places = [
    { id: uid('pl'), name: 'Vokzal platformasi', description: 'a small provincial railway platform at night, a green passenger train standing at the edge, steel columns and a low canopy, thin fog', materials: 'wet asphalt, riveted steel, peeling green train paint, slatted wooden bench', light: 'warm sodium lamps under the canopy from above, warm glow from the train windows behind, cold headlight haze along the track', refs: [] },
    { id: uid('pl'), name: 'Xonadon', description: 'a lived-in apartment room with a tall window, a worn sofa and a bookshelf', materials: 'aged plaster, dark oak floorboards, worn wool upholstery', light: 'low early sun through the tall window on the left, one warm floor lamp still on behind the sofa', refs: [] },
  ];
  p.look = { ...p.look, references: "Tungi vokzal, iliq chiroq va sovuq tuman. Uzoq kutish, qisqa gap." };
  const s1 = newScene('TASHQI. VOKZAL PLATFORMASI - TUN', stageById('platform'), { time: 'TUN', placeId: p.places[0]!.id, synopsis: "Timur kech qoladi, lekin poyezd ham kech qolgan. Chamadon bo'sh.", mood: "Kutish. Ikkalasi ham birinchi gapni boshqasidan kutadi." });
  const s2 = newScene('ICHKI. XONADON - TONG', stageById('room'), { time: 'TONG', placeId: p.places[1]!.id, synopsis: 'Zarina qaytgan. Chamadon hali ochilmagan.', mood: 'Yengillik, lekin hali ishonch emas.' }); s2.stage.props.push(prop('suitcase', -3.05, 0.55, { rot: 78 })); s2.stage.props = s2.stage.props.filter((x) => x.kind !== 'cup' && x.kind !== 'table');
  p.scenes = [s1, s2];
  const zAt = (pose: string, look: ActorTrack['look'] = { type: 'actor', id: t.id }, rot = -84) => track(z.id, [key(0, 0.62, 0, rot, pose)], look, 0.4), tAt = (pose: string, look: ActorTrack['look'] = { type: 'actor', id: z.id }) => track(t.id, [key(0, -0.62, 0, 84, pose)], look, 0.7);
  const add = (sc: Scene, s: ShotSpec, tweak?: (x: Shot) => void) => { const x = newShot(sc.id, p, s); tweak?.(x); p.shots.push(x); return x; };
  const cam = (x: Shot, a: { pos: [number, number, number]; target: [number, number, number]; focal?: number }, b?: { pos: [number, number, number]; target: [number, number, number]; focal?: number }) => { const k = x.camera.keys[0]!; const f = a.focal ?? k.focal; x.camera.keys = [{ ...k, t: 0, pos: a.pos, target: a.target, focal: f }, ...(b ? [{ ...k, id: uid('k'), t: x.duration, pos: b.pos, target: b.target, focal: b.focal ?? f }] : [])]; };

  add(s1, { label: 'Zarina kutmoqda', size: 'EWS', move: 'push', focal: 24, duration: 5, subject: z.id, actors: [zAt('relaxed', { type: 'none' }, -70)], action: 'A woman in a red coat waits alone beside an old leather suitcase as fog drifts along the standing train', mood: "Fazo katta, odam kichik: kutish og'irligi", sound: 'low diesel idle of the train, distant announcement, steam hiss', role: 'establishing' }, (x) => cam(x, { pos: [-4.1, 0.95, 6.3], target: [0.5, 1.55, -0.4] }, { pos: [-3.3, 1, 5.4], target: [0.5, 1.5, -0.4] }));
  add(s1, { label: 'Zarina', size: 'MCU', focal: 65, duration: 3, subject: z.id, actors: [zAt('stand', { type: 'none' }, -62)], action: 'She keeps her eyes on the empty end of the platform and slowly breathes out', mood: "U hali umid qilmoqda", sound: 'her breath, distant footsteps', tstop: 1.8, role: 'single' });
  add(s1, { label: 'Timur yuguradi', size: 'MLS', move: 'follow', focal: 28, duration: 3.5, subject: t.id, actors: [track(t.id, [key(0, -9.4, 0.55, 86, 'run'), key(3.1, -1.5, 0.12, 88, 'relaxed')], { type: 'none' }, 0.9), zAt('relaxed')], action: 'A man in a green sweater runs down the platform towards the woman and slows to a stop', mood: "Biz u bilan birga shoshamiz, Zarinani u bilan birga ko'ramiz", sound: 'running boots on wet asphalt, heavy breathing', role: 'action' }, (x) => cam(x, { pos: [-12.2, 1.52, 1.35], target: [-9.0, 1.2, 0.35] }));
  add(s1, { label: 'Ikkilik', size: 'MS', focal: 40, duration: 3.5, subject: null, actors: [zAt('relaxed'), tAt('relaxed')], action: 'They stand two steps apart; neither moves closer', mood: "Orasidagi ikki qadam hamma gapni aytadi", sound: 'train idle, a chain clinks', dialogue: [{ characterId: z.id, text: 'Kech qolding.', tone: 'quiet, flat' }], role: 'two-shot' });
  add(s1, { label: 'Zarina yelkasi ortidan Timur', size: 'MCU', focal: 50, duration: 5.5, subject: t.id, over: z.id, actors: [zAt('stand'), tAt('relaxed')], action: 'He catches his breath, then his eyes drop to the suitcase', mood: "Zarina tomonidamiz: undan nima kutayotganini ko'ramiz", sound: 'his breathing settles', dialogue: [{ characterId: t.id, text: 'Poyezd ham kech qoldi.', tone: 'catching his breath' }, { characterId: t.id, text: "Yengil ko'rinadi.", tone: 'careful' }], tstop: 1.8, role: 'over' });
  add(s1, { label: 'Detal: chamadon', size: 'INSERT', focal: 65, duration: 2.5, subject: null, point: [1.32, 0.25, 0.18], yaw: -34, actors: [zAt('relaxed'), tAt('relaxed')], action: 'The worn suitcase stands on wet asphalt, its strap hanging loose', mood: "Predmet gapirmaydi, lekin ochib qo'yadi", sound: 'a drop of water falls', tstop: 1.8, role: 'insert' });
  add(s1, { label: 'Zarina', size: 'CU', move: 'push', focal: 75, duration: 4.5, subject: z.id, actors: [zAt('stand'), tAt('stand')], action: 'She holds his gaze and her chin trembles once before she speaks', mood: "Haqiqat aytilgan lahza: kamera sezilmas yaqinlashadi", sound: 'the train noise falls away', dialogue: [{ characterId: z.id, text: "Ichida hech narsa yo'q.", tone: 'voice dropping' }], tstop: 1.8, role: 'single' });
  add(s1, { label: 'Timur', size: 'CU', focal: 75, duration: 2.5, subject: t.id, actors: [zAt('stand'), tAt('stand')], action: 'He understands and says nothing', mood: 'Javob bermaslik ham javob', sound: 'silence, then the train whistle', tstop: 1.8, role: 'reaction' });
  add(s1, { label: 'Hech kim qimirlamaydi', size: 'WS', move: 'craneUp', focal: 28, duration: 5, subject: null, actors: [zAt('relaxed'), tAt('relaxed')], action: 'The whistle blows and the two stay where they are beside the train', mood: 'Kamera chekinadi, ularni yolg\'iz qoldiradi', sound: 'long train whistle, couplings clank', role: 'button' });

  const zw = (pose: string, rot = -104) => track(z.id, [key(0, -2.72, 0.05, rot, pose)], { type: 'none' }, 0.4), tw = (pose: string) => track(t.id, [key(0, -0.45, -2.12, 6, pose)], { type: 'actor', id: z.id }, 0.5);
  add(s2, { label: 'Tong', size: 'EWS', move: 'push', focal: 24, duration: 5, subject: z.id, actors: [zw('relaxed'), tw('sitLean')], action: 'Morning light fills a quiet room; the woman in the red coat stands at the window, the man sits on the sofa behind her', mood: "O'sha chamadon, boshqa joy", sound: 'birds outside, an old fridge hums', role: 'establishing' }, (x) => cam(x, { pos: [2.7, 1.45, 3.5], target: [-1.35, 1.05, -0.95] }, { pos: [2.15, 1.42, 2.9], target: [-1.35, 1.05, -0.95] }));
  add(s2, { label: 'Zarina deraza oldida', size: 'CU', focal: 75, duration: 3.5, subject: z.id, yaw: 6, actors: [zw('stand', -52), tw('sitLean')], action: 'Sunlight moves across her face and she closes her eyes for a second', mood: "Yengillik. Birinchi marta yelkasi tushadi", sound: 'curtain fabric, birds', tstop: 1.8, role: 'single' });
  add(s2, { label: 'Timur', size: 'MS', move: 'push', focal: 50, duration: 4.5, subject: t.id, actors: [zw('relaxed'), tw('sitLean')], action: 'He watches her from the sofa and does not dare to speak first', mood: "Savol ochiq qoladi", sound: 'a clock ticks', tstop: 2.8, role: 'button' });

  p.grade = { ...defaultGrade('tungsten500'), contrast: 1.16, temp: -0.12, saturation: 1.04 }; let at = 0; const starts: number[] = [];
  p.cut.clips = p.shots.map((s, i) => { starts.push(at); at += s.duration; return { id: uid('cl'), shotId: s.id, takeId: null, in: 0, out: s.duration, speed: 1, transition: i === 0 ? 'fadeIn' : i === 9 ? 'dissolve' : i === p.shots.length - 1 ? 'fadeOut' : 'cut', transitionLen: i === 0 ? 1.2 : i === 9 ? 0.8 : i === p.shots.length - 1 ? 1.5 : 0, volume: 1 }; }); at -= 0.8; for (let i = 9; i < starts.length; i++) starts[i]! -= 0.8;
  const A = (name: string, track_: 'sfx' | 'music' | 'dialogue', preset: string, start: number, duration: number, gain: number, fadeIn = 0.6, fadeOut = 0.8) => ({ id: uid('au'), track: track_, name, start, duration, offset: 0, gain, fadeIn, fadeOut, source: { type: 'synth' as const, preset, seed: 7 } }); const s2at = starts[9]!;
  p.cut.audio = [A('Vokzal muhiti', 'sfx', 'trainIdle', 0, s2at + 0.8, 0.5, 1.5, 1), A('Shamol va tuman', 'sfx', 'wind', 0, s2at + 0.6, 0.25, 2, 1), A('Yugurish', 'sfx', 'steps', starts[2]!, 3.1, 0.6, 0.05, 0.2), A('Poyezd hushtagi', 'sfx', 'whistle', starts[8]! + 0.6, 3.2, 0.55, 0.1, 1), A('Xona muhiti', 'sfx', 'room', s2at, at - s2at, 0.4, 0.8, 1.2), A('Tong qushlari', 'sfx', 'birds', s2at + 0.4, at - s2at - 0.4, 0.3, 1, 1.4), A('Sokin torlar', 'music', 'pad', starts[6]! - 1, at - starts[6]! + 1, 0.42, 3, 2.5)];
  p.cut.titles = [{ id: uid('ti'), text: uzType("So'nggi poyezd"), start: 1.3, duration: 3, style: 'title' }, { id: uid('ti'), text: 'Kech qolding.', start: starts[3]! + 0.6, duration: 1.8, style: 'subtitle' }, { id: uid('ti'), text: 'Poyezd ham kech qoldi.', start: starts[4]! + 0.5, duration: 2, style: 'subtitle' }, { id: uid('ti'), text: "Yengil ko'rinadi.", start: starts[4]! + 3.2, duration: 1.8, style: 'subtitle' }, { id: uid('ti'), text: "Ichida hech narsa yo'q.", start: starts[6]! + 1.4, duration: 2.4, style: 'subtitle' }]; return tidy(p);
}
/** O'zbekcha maydonlardagi apostroflarni tipografik belgilarga almashtiradi (inglizcha prompt matnlariga tegmaydi) */
function tidy<V>(v: V, k = ''): V { if (typeof v === 'string') return (/^(logline|synopsis|mood|label|text|name|heading)$/.test(k) ? uzType(v) : v) as V; if (Array.isArray(v)) return v.map((x) => tidy(x, k)) as V; if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([q, x]) => [q, tidy(x, q)])) as V; return v; }
