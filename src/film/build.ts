import type { Aspect, Character, Place, Project, Scene, Shot } from '../../shared/types.ts';
import type { Breakdown } from '../../shared/director.ts';
import { defaultGrade } from '../color/grade.ts';
import { assemble } from '../edit/timeline.ts';
import { uid } from '../lib/util.ts';
import { planScene, type Coverage } from './coverage.ts';
import { blankProject, newCharacter, newScene } from './factory.ts';
import { parseFountain, titleCase, type ScriptDoc, type ScriptScene } from './fountain.ts';
import { guessStage, light, stageById } from './stages.ts';

/** Ssenariydan butun filmni yig'adi: obrazlar, joylar, 3D sahnalar, kadrlar va birinchi montaj. */
const norm = (s: string) => s.toLowerCase().replace(/[ʻʼ’‘`]/g, "'").replace(/\s+/g, ' ').trim();
/** Ssenariydagi yangi ismlarni obrazlar ro'yxatiga qo'shadi */
function mergeCast(p: Project, doc: ScriptDoc): Character[] { const o = [...p.cast]; for (const c of doc.characters) if (!o.some((x) => norm(x.name) === norm(c.name))) o.push(newCharacter(titleCase(c.name), o.length)); return o; }
function placeFor(places: Place[], sc: ScriptScene): { places: Place[]; id: string } { const f = places.find((x) => norm(x.name) === norm(sc.place)); if (f) return { places, id: f.id }; const t = guessStage(sc.heading, sc.inside, sc.els.filter((e) => e.type === 'action').map((e) => e.text).join(' ')); const pl: Place = { id: uid('pl'), name: titleCase(sc.place || sc.heading), description: t.prompt, materials: t.materials, light: t.light, refs: [] }; return { places: [...places, pl], id: pl.id }; }

/** Ssenariydagi sahnalarni loyihaga moslaydi. Sarlavhasi o'zgarmagan sahnalar (dekori va kadrlari) saqlanadi. */
export function syncScript(p: Project, style: Coverage | null = null): Project {
  const doc = parseFountain(p.script); const cast = mergeCast(p, doc); let places = [...p.places]; const left = [...p.scenes]; const scenes: Scene[] = []; const shots: Shot[] = []; const q = { ...p, cast };
  for (const s of doc.scenes) {
    const i = left.findIndex((x) => norm(x.heading) === norm(s.heading)); const r = placeFor(places, s); places = r.places; const synopsis = s.els.filter((e) => e.type === 'action').map((e) => e.text).join(' ').slice(0, 220);
    if (i >= 0) { const old = left.splice(i, 1)[0]!; scenes.push({ ...old, synopsis, time: s.time || old.time, inside: s.inside }); shots.push(...p.shots.filter((x) => x.sceneId === old.id)); continue; }
    const t = guessStage(s.heading, s.inside, synopsis); const sc = newScene(s.heading, t, { inside: s.inside, time: s.time, synopsis, placeId: r.id }); sc.stage = timeOfDay(sc); scenes.push(sc); shots.push(...planScene(q, sc, s, style ?? 'classic'));
  }
  // Matnda yo'q, lekin qo'lda qo'shilgan sahnalar yo'qolib qolmasin
  for (const s of left) { scenes.push(s); shots.push(...p.shots.filter((x) => x.sceneId === s.id)); }
  const next = { ...p, title: p.title || doc.title, cast, places, scenes, shots }; return { ...next, cut: { ...assemble(next, uid) } };
}
/** Dekor kunduzgi yoki tungi bo'lishi mumkin; sahna vaqti boshqacha bo'lsa nur va osmon shunga moslanadi */
const lum = (h: string) => { const n = parseInt(h.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255; };
const mix = (a: string, b: string, k: number) => { const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16); const c = (n: number) => Math.round(((x >> n) & 255) * (1 - k) + ((y >> n) & 255) * k); return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`; };
export function timeOfDay(sc: Pick<Scene, 'stage' | 'time' | 'inside' | 'synopsis'>): Scene['stage'] {
  const st = sc.stage, e = st.env, n = sc.time.toLowerCase(); const dawn = /\b(tong|sahar|dawn|morning|ertalab|sunrise)/.test(n), day = dawn || /\b(kun\b|kunduz|day|noon|peshin|tush|afternoon)/.test(n), night = !day && /\b(tun\b|tunda|yarim|night|midnight)/.test(n); const isDay = lum(e.skyTop) > 0.3, dusk = lum(e.skyBottom) > 0.42; if (e.groundMat === 'studio') return st;
  if (day && !isDay && sc.inside === 'EXT') {
    const rain = /yomg|rain/i.test(sc.synopsis); const sun = dawn ? light('Tong quyoshi', 'sun', [13, 5, -11], [0, 0, 0], 66, 3100, { softness: 0.35 }) : light('Quyosh', 'sun', [8.5, 10, 11], [0, 0, 0], 84, 5000, { softness: 0.12 });
    return { ...st, props: st.props.map((x) => (x.kind === 'building' ? { ...x, color: mix(x.color, '#c9b89f', 0.62) } : x)), lights: [sun, light("Osmon to'ldirishi", 'soft', [4, 7, 8], [0, 1.1, 0], dawn ? 70 : 54, dawn ? 7600 : 5800, { cone: 85, shadow: false })], env: { ...e, ...(dawn ? { skyTop: '#5f7f9f', skyBottom: '#e6b98c' } : { skyTop: '#5c86b4', skyBottom: '#bccad3' }), ground: '#767069', groundMat: e.groundMat === 'wet' && !rain ? 'asphalt' : e.groundMat, weather: rain ? 'rain' : 'none', fog: 0.05, haze: 0.08, ambient: dawn ? 0.5 : 0.6, exposure: dawn ? -0.15 : -0.25 } };
  }
  if (night && (isDay || (dusk && sc.inside === 'EXT'))) {
    const warm = st.lights.filter((l) => l.kind !== 'sun' && l.kelvin < 3000 && l.intensity < 200); if (sc.inside === 'EXT') return { ...st, lights: [light('Oy', 'sun', [-9, 11, -10], [0, 0, 0], 15, 9200, { softness: 0.3 }), light('Oy konturi', 'spot', [-4.5, 4.6, -4.5], [0, 1.1, 0], 230, 8800, { cone: 46, softness: 0.6 }), light("To'ldirish", 'soft', [4, 4, 6], [0, 1.2, 0], 30, 8600, { cone: 90, shadow: false }), ...(warm.length ? warm : [light('Iliq chiroq', 'soft', [2.6, 1.3, 1.8], [0, 1.2, 0], 16, 2300, { cone: 100 })])], env: { ...e, skyTop: '#060a14', skyBottom: '#182338', fog: Math.min(e.fog, 0.08), haze: 0.2, ambient: 0.2, exposure: 0.35 } };
    return { ...st, lights: st.lights.map((l) => (Math.abs(l.x) > 5 || Math.abs(l.z) > 5 ? { ...l, name: 'Oy nuri', kelvin: 8800, intensity: Math.round(l.intensity * 0.16) } : l.kelvin >= 6000 ? { ...l, kelvin: 9000, intensity: Math.round(l.intensity * 0.3) } : { ...l, intensity: Math.round(l.intensity * 1.7) })), env: { ...e, skyTop: '#070b15', skyBottom: '#16202f', ambient: 0.1, exposure: 0.25 } };
  }
  return st;
}

export interface NewFilm { title: string; logline: string; genre: string; aspect: Aspect; style: Coverage; script: string }
export function buildFilm(o: NewFilm): Project { const b = blankProject(o.title.trim() || parseFountain(o.script).title || 'Yangi film', o.aspect); const g = genreById(o.genre); const p: Project = { ...b, logline: o.logline.trim(), genre: g.id, script: o.script.trim(), look: { ...b.look, stockId: g.stock }, grade: defaultGrade(g.stock) }; return syncScript(p, o.style); }
/** Claude tahlilini loyihaga qo'llaydi: bo'sh maydonlar to'ladi, foydalanuvchi yozgani o'zgarmaydi */
export function applyBreakdown(p: Project, b: Breakdown): Project {
  const cast = [...p.cast]; for (const c of b.characters) { const i = cast.findIndex((x) => norm(x.name) === norm(c.name)); const d = { age: c.age, look: c.look, wardrobe: c.wardrobe, marks: c.marks, voice: c.voice }; if (i < 0) cast.push(newCharacter(titleCase(c.name), cast.length, { ...d, build: c.build, outfit: c.outfit, hair: c.hair, height: H[c.build] })); else { const x = cast[i]!; const blank = !x.look && !x.wardrobe; cast[i] = { ...x, ...Object.fromEntries(Object.entries(d).filter(([k]) => !x[k as keyof typeof d].trim())), ...(blank ? { build: c.build, outfit: c.outfit, hair: c.hair, height: H[c.build] } : {}) }; } }
  const places = p.places.map((x) => { const f = b.places.find((y) => norm(y.name) === norm(x.name) || norm(x.name).includes(norm(y.name))); return f ? { ...x, description: f.description, materials: f.materials, light: f.light } : x; }); const palette = b.look.palette.filter((x) => /^#[0-9a-f]{6}$/i.test(x)); return { ...p, title: p.title || b.title, logline: p.logline || b.logline, cast, places, look: { ...p.look, texture: b.look.texture, lensFamily: b.look.lensFamily, palette: palette.length ? palette : p.look.palette } };
}
const H = { male: 1.79, female: 1.68, child: 1.28, heavy: 1.8, elder: 1.7 };
export function addScene(p: Project, stageId: string): { p: Project; scene: Scene } { const t = stageById(stageId); const n = p.scenes.length + 1; const scene = newScene(`${t.inside === 'INT' ? 'INT' : 'EXT'}. ${t.uz.toUpperCase()} - ${t.inside === 'INT' ? 'KUN' : 'TUN'}`, t, { synopsis: `${n}-sahna` }); const place = { id: uid('pl'), name: t.uz, description: t.prompt, materials: t.materials, light: t.light, refs: [] }; scene.placeId = place.id; const q = { ...p, places: [...p.places, place], scenes: [...p.scenes, scene] }; const shots = planScene(q, scene, null, 'classic'); return { p: { ...q, shots: [...p.shots, ...shots] }, scene }; }

/* ---------- Oflayn hikoya skeletlari ---------- */
export interface Genre { id: string; uz: string; en: string; stock: string; hint: { uz: string; en: string }; make: (a: string, b: string, idea: string) => string }
const head = (t: string, idea: string) => `Title: ${t || 'Yangi film'}\n\n${idea ? `[[G'oya: ${idea}]]\n\n` : ''}`;
export const GENRES: Genre[] = [
  { id: 'drama', uz: 'Drama', en: 'Drama', stock: 'daylight250', hint: { uz: "Ikki odam, bitta aytilmagan gap", en: 'Two people and one thing left unsaid' }, make: (a, b, i) => `${head('', i)}INT. OSHXONA - TONG

${a} stolda o'tiribdi. Oldida ikki finjon choy, bittasiga tegilmagan.

${b} kiradi. Paltosini yechmaydi.

${a.toUpperCase()}
Choy sovib qoldi.

${b.toUpperCase()}
(eshikka qarab)
Men faqat narsalarimni olgani keldim.

${a} ikkinchi finjonni ohista uning tomoniga suradi.

${a.toUpperCase()}
Unda nega o'tirding?

EXT. KO'CHA - KUN

${b} yurib ketmoqda. To'xtaydi. Ortiga qaraydi.

${a} derazadan qarab turibdi. Qo'lida o'sha finjon.

${b.toUpperCase()}
(o'ziga)
Issiq ekan.
` },
  { id: 'thriller', uz: 'Triller', en: 'Thriller', stock: 'tungsten500', hint: { uz: "Kimdir yolg'on gapiryapti", en: 'Someone is lying' }, make: (a, b, i) => `${head('', i)}INT. YO'LAK - TUN

${a} uzun yo'lakdan yuradi. Lampa bir marta o'chib yonadi.

Yo'lak oxirida ${b} turibdi. Yuzi soyada.

${a.toUpperCase()}
Bu qavat yopiq deyishgan edi.

${b.toUpperCase()}
(jilmaymay)
Kim aytdi?

${a} orqaga bir qadam tashlaydi. Telefoniga qaraydi: signal yo'q.

${b.toUpperCase()}
Kalit sizda. Shuni bilaman.

EXT. TOM - TUN

${a} yugurib chiqadi. Shahar chiroqlari pastda.

${b} eshikda to'xtaydi. Qo'lini uzatadi.

${b.toUpperCase()}
Men sizga yordam bergani keldim.

${a} kafti ichidagi kalitga qaraydi va uni pastga tashlaydi.
` },
  { id: 'scifi', uz: 'Ilmiy fantastika', en: 'Science fiction', stock: 'nordic', hint: { uz: "Oddiy odam, g'ayrioddiy signal", en: 'An ordinary person, an extraordinary signal' }, make: (a, b, i) => `${head('', i)}EXT. CHO'L - KUN

${a} qum ustida yolg'iz yuradi. Yelkasida eski antenna.

Uzoqda qora tosh ustun turibdi. Kecha u yo'q edi.

${a.toUpperCase()}
(ratsiyaga)
${b}, buni ko'ryapsanmi?

INT. OFIS - TUN

${b} ekranlar oldida o'tiribdi. Hamma ekranda bir xil chiziq.

${b.toUpperCase()}
Signal u yerdan kelmayapti.

${b} sekin o'rnidan turadi va orqasiga qaraydi.

${b.toUpperCase()}
Signal shu xonadan chiqyapti.

EXT. CHO'L - TUN

${a} ustunga qo'lini uzatadi. Tosh iliq.

${a} osmonga qaraydi. Yulduzlar bittalab o'chmoqda.
` },
  { id: 'romance', uz: 'Muhabbat', en: 'Romance', stock: 'cross', hint: { uz: "Uchrashuv yoki xayrlashuv", en: 'A meeting or a goodbye' }, make: (a, b, i) => `${head('', i)}INT. KAFE - KECHQURUN

${a} deraza yonida o'tiribdi. Tashqarida yomg'ir.

${b} kiradi va noto'g'ri stolga keladi.

${b.toUpperCase()}
Kechirasiz, siz Laylo emassiz.

${a.toUpperCase()}
Yo'q. Lekin u ham kelmadi shekilli.

${b} kulib yuboradi va qarama-qarshi stulga o'tiradi.

${b.toUpperCase()}
(finjonga qarab)
Qancha kutdingiz?

${a.toUpperCase()}
Yetarlicha.

EXT. KO'CHA - TUN

Ikkalasi bitta soyabon ostida yuradi. Hech kim gapirmaydi.

${a} to'xtaydi va qo'lini yomg'irga uzatadi.
` },
  { id: 'action', uz: 'Jangari', en: 'Action', stock: 'bleach', hint: { uz: "Quvish, qisqa kadrlar, bitta maqsad", en: 'A chase, short shots, one goal' }, make: (a, b, i) => `${head('', i)}EXT. KO'CHA - TUN

${a} yugurib burchakdan chiqadi. Nafasi og'ir.

Ortidan ${b} yuguradi. Oraliq qisqarmoqda.

${a} yiqiladi va darhol turadi.

INT. YO'LAK - TUN

${a} devorga suyanadi. Qadam tovushlari yaqinlashadi.

${b} pusib keladi. Musht ko'taradi.

${a.toUpperCase()}
(shivirlab)
Sumkada pul yo'q.

${b.toUpperCase()}
Pul kerakligini kim aytdi?

EXT. TOM - TONG

${a} va ${b} yonma-yon turibdi. Oralarida ochiq sumka.

${b} sumkadan bolalar rasmini oladi.
` },
  { id: 'brand', uz: 'Reklama / klip', en: 'Commercial / music video', stock: 'print', hint: { uz: "Bitta predmet, bitta his, 30 soniya", en: 'One object, one feeling, 30 seconds' }, make: (a, _b, i) => `${head('', i)}EXT. TOM - TONG

${a.toUpperCase()} shahar ustida turibdi. Shamol paltosini ko'taradi.

${a} ko'zini yumadi va nafas oladi.

INT. STUDIYA - KUN

${a} bo'sh studiyada yolg'iz yuradi. Bitta nur unga ergashadi.

${a} to'xtaydi va to'g'ri kameraga qaraydi.

EXT. KO'CHA - TUN

${a} ho'l asfalt ustidan yugurib o'tadi. Chiroqlar oyog'i ostida akslanadi.

${a} to'xtaydi. Jilmayadi.
` },
];
export const genreById = (id: string) => GENRES.find((g) => g.id === id) ?? GENRES[0]!;
export const outline = (genre: string, title: string, idea: string, a: string, b: string) => { const s = genreById(genre).make(a.trim() || 'Zarina', b.trim() || 'Timur', idea.trim()); return title.trim() ? s.replace(/^Title: .*/, `Title: ${title.trim()}`) : s; };
