import { describe, expect, it } from 'vitest';
import type { Project } from '../shared/types.ts';
import { MODELS, modelById } from '../shared/models.ts';
import { sampleProject } from '../src/film/sample.ts';
import { parseFountain } from '../src/film/fountain.ts';
import { buildFilm, GENRES, outline, syncScript } from '../src/film/build.ts';
import { checkProject as check, checkScene, lineSide, mirrorCamera, reframe, relens, rotateCamera, stretch } from '../src/film/continuity.ts';
import { compile, isUzbek, timeWord } from '../src/film/prompt.ts';
import { guessBuild, newCharacter } from '../src/film/factory.ts';
import { momentAt, ordered, slate } from '../src/film/facts.ts';
import { dropKey, editActor, editCam, moveKey, simplify } from '../src/film/keys.ts';
import { dof, FOCALS, SENSORS, sensorById, vfov } from '../src/film/optics.ts';
import { cameraAt } from '../src/engine/evaluate.ts';
import { guessStage, STAGES } from '../src/film/stages.ts';
import { roomOf } from '../src/film/room.ts';
import type { Coverage } from '../src/film/coverage.ts';

const finite = (v: unknown, path = ''): string[] => typeof v === 'number' ? (Number.isFinite(v) ? [] : [path]) : Array.isArray(v) ? v.flatMap((x, i) => finite(x, `${path}[${i}]`)) : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => finite(x, `${path}.${k}`)) : [];

describe('ssenariy', () => {
  it('o\'zbekcha va inglizcha sarlavhalar', () => {
    const d = parseFountain("Title: Sinov\n\nICHKI. OSHXONA - TONG\n\nALI choy quyadi.\n\nALI\n(sekin)\nChoy tayyor.\n\nEXT. O‘RMON - NIGHT\n\nShamol.\n\nLOLA\nKim bor?\n");
    expect(d.title).toBe('Sinov'); expect(d.scenes.map((s) => [s.inside, s.place, s.time])).toEqual([['INT', 'OSHXONA', 'TONG'], ['EXT', 'O‘RMON', 'NIGHT']]); expect(d.characters.map((c) => c.name).sort()).toEqual(['Ali', 'Lola']); expect(d.scenes[0]!.els.map((e) => e.type)).toEqual(['action', 'character', 'paren', 'dialogue']);
  });
  it('gapirmaydigan obraz ham topiladi', () => { const d = parseFountain('EXT. TOM - TONG\n\nMADINA, 25 yosh, tom chetida turibdi. Shamol kuchaydi. KARIM pastdan qaraydi.\n\nTARAQ! Eshik yopiladi.\n'); expect(d.characters.map((c) => c.name).sort()).toEqual(['Karim', 'Madina']); expect(d.scenes[0]!.characters.sort()).toEqual(['KARIM', 'MADINA']); });
  it('bo\'sh va g\'alati matnda yiqilmaydi', () => { for (const t of ['', '\n\n\n', 'faqat matn', 'INT.', 'ALI\n', '***', '/* ochiq izoh', '\r\nINT. UY - KUN\r\n\r\nALI\r\nSalom.\r\n']) expect(() => parseFountain(t)).not.toThrow(); expect(parseFountain('\r\nINT. UY - KUN\r\n\r\nALI\r\nSalom.\r\n').characters[0]!.name).toBe('Ali'); });
  it('ssenariy o\'zgarsa mavjud kadrlar saqlanadi', () => { const p = sampleProject(); const q = syncScript({ ...p, script: p.script + '\n\nTASHQI. BOZOR - KUN\n\nZARINA rastalar orasidan yuradi.\n' }); expect(q.scenes.length).toBe(3); for (const s of p.shots) expect(q.shots.some((x) => x.id === s.id)).toBe(true); expect(q.shots.length).toBeGreaterThan(p.shots.length); });
});

describe('film qurish', () => {
  const styles: Coverage[] = ['classic', 'intimate', 'kinetic', 'oneTake'];
  it('har janr va uslub: sahna, kadr, montaj, son va kamera to\'g\'ri', () => {
    for (const g of GENRES) for (const style of styles) {
      const p = buildFilm({ title: 'T', logline: 'l', genre: g.id, aspect: '2.39:1', style, script: outline(g.id, 'T', '', 'Zarina', 'Timur') }); const tag = `${g.id}/${style}`;
      expect(p.scenes.length, tag).toBeGreaterThan(0); expect(p.cast.length, tag).toBeGreaterThan(0); expect(p.cut.clips.length, tag).toBe(p.shots.length); expect(finite(p), tag).toEqual([]); for (const sc of p.scenes) expect(p.shots.some((s) => s.sceneId === sc.id), tag).toBe(true);
      for (const s of p.shots) { for (const t of [0, s.duration / 2, s.duration]) { const m = momentAt(p, s, t); expect(finite(m), `${tag} ${s.label} ${t}`).toEqual([]); } expect(s.camera.keys.every((k) => k.pos[1] > 0.04), `${tag} ${s.label} kamera yer ostida`).toBe(true); }
      const bad = check(p).filter((i) => i.level !== 'info'); expect(bad.map((i) => `${tag} ${i.rule} ${i.en}`)).toEqual([]);
    }
  });
  it('ichki sahnada kamera xona ichida qoladi', () => {
    let n = 0; for (const g of GENRES) for (const style of styles) { const p = buildFilm({ title: 'T', logline: 'l', genre: g.id, aspect: '2.39:1', style, script: outline(g.id, 'T', '', 'Zarina', 'Timur') });
      for (const sc of p.scenes) { const r = roomOf(sc.stage); if (!r) continue; for (const s of p.shots.filter((x) => x.sceneId === sc.id)) for (const k of s.camera.keys) { n++; const at = `${g.id}/${style} ${sc.heading} ${s.label} ${k.pos.map((x) => x.toFixed(1))}`; expect(k.pos[0] > r.x0 && k.pos[0] < r.x1 && k.pos[2] > r.z0 && k.pos[2] < r.z1 && k.pos[1] < r.h, at).toBe(true); } } }
    expect(n).toBeGreaterThan(50);
  });
  it('sahna vaqti nurni o\'zgartiradi', () => {
    const make = (h: string) => buildFilm({ title: 'T', logline: '', genre: 'drama', aspect: '2.39:1', style: 'classic', script: `${h}\n\nALI turibdi.\n` }).scenes[0]!; const sky = (h: string) => parseInt(make(h).stage.env.skyTop.slice(1, 3), 16);
    expect(sky("EXT. KO'CHA - KUN")).toBeGreaterThan(80); expect(sky("EXT. KO'CHA - TUN")).toBeLessThan(20); expect(sky("EXT. CHO'L - TUN")).toBeLessThan(20); expect(sky("EXT. CHO'L - KUN")).toBeGreaterThan(60); expect(sky('INT. OSHXONA - TUN')).toBeLessThan(20);
    expect(make("EXT. KO'CHA - KUN").stage.lights.some((l) => l.kind === 'sun')).toBe(true); expect(make('INT. STUDIYA - TUN').stage.env.groundMat).toBe('studio');
  });
  it('sarlavhadan dekor to\'g\'ri topiladi', () => { for (const [h, i, id] of [['INT. OSHXONA - TONG', 'INT', 'kitchen'], ['INT. KAFE - KUN', 'INT', 'cafe'], ["EXT. TOM - TUN", 'EXT', 'rooftop'], ["INT. YO'LAK - TUN", 'INT', 'corridor'], ["EXT. YO'L - KUN", 'EXT', 'desert'], ['INT. STUDIYA - KUN', 'INT', 'limbo'], ["EXT. O'RMON - TONG", 'EXT', 'forest'], ['EXT. VOKZAL PLATFORMASI - TUN', 'EXT', 'platform'], ['INT. NOMALUM - KUN', 'INT', 'room']] as const) expect(guessStage(h, i).id, h).toBe(id); });
  it('namuna filmda jiddiy xato yo\'q', () => { const p = sampleProject(); expect(check(p).filter((i) => i.level !== 'info').map((i) => i.en)).toEqual([]); expect(finite(p)).toEqual([]); });
  it('ismdan gavda turi', () => { for (const n of ['Zarina', 'Dilnoza', 'Nilufar', 'Oygul', 'Kamola', 'Sarah', 'Anna']) expect(guessBuild(n), n).toBe('female'); for (const n of ['Timur', 'Akmaljon', 'Jasur', 'Bobur', 'Mustafo', 'John', 'Otabek']) expect(guessBuild(n), n).toBe('male'); expect(newCharacter('Zarina', 1).build).toBe('female'); });
  it('barcha dekorlar quriladi', () => { for (const s of STAGES) { const x = s.make(); expect(x.lights.length, s.id).toBeGreaterThan(0); expect(finite(x), s.id).toEqual([]); } });
});

describe('kontinuitet', () => {
  const p = sampleProject(); const sc = p.scenes[0]!; const two = p.shots.filter((s) => s.sceneId === sc.id && s.actors.length === 2 && lineSide(p, s, 0) !== 0);
  it('chiziq kesilsa topadi va tuzatish taklifi ishlaydi', () => {
    const s = two.at(-1)!; const bad: Project = { ...p, shots: p.shots.map((x) => (x.id === s.id ? mirrorCamera(x) : x)) }; const hit = checkScene(bad, sc).filter((i) => i.rule === 'line' && i.shotId === s.id); expect(hit.length).toBeGreaterThan(0); const fixed = hit[0]!.fix!(bad.shots.find((x) => x.id === s.id)!); expect(Math.sign(lineSide(p, fixed, 0))).toBe(Math.sign(lineSide(p, s, 0)));
  });
  it('30 gradus qoidasi', () => { const s = two[0]!; const twin = { ...rotateCamera(s, 8), id: 'twin', label: 'twin' }; const q: Project = { ...p, shots: p.shots.flatMap((x) => (x.id === s.id ? [x, twin] : [x])) }; expect(checkScene(q, sc).some((i) => i.shotId === 'twin' && (i.rule === 'thirty' || i.rule === 'jump'))).toBe(true); });
  it('ikki marta ko\'zgu asl holatga qaytaradi', () => { const s = two[0]!; const b = mirrorCamera(mirrorCamera(s)); s.camera.keys.forEach((k, i) => k.pos.forEach((v, j) => expect(b.camera.keys[i]!.pos[j]).toBeCloseTo(v, 4))); });
  it('linza almashsa kadr o\'lchami saqlanadi', () => { const s = p.shots.find((x) => x.label.startsWith('Zarina') && x.size === 'MCU')!; const a = momentAt(p, s, 0), b = momentAt(p, relens(s, 35), 0); expect(Math.abs(b.visible / a.visible - 1)).toBeLessThan(0.16); });
  it('uzunlik o\'zgarsa kalitlar mos cho\'ziladi', () => { const s = p.shots.find((x) => x.camera.keys.length > 1)!; const b = stretch(s, s.duration * 2); expect(b.duration).toBeCloseTo(s.duration * 2); expect(b.camera.keys.at(-1)!.t).toBeCloseTo(s.camera.keys.at(-1)!.t * 2, 1); });
  it('qayta kadrlash barcha plan va burchaklarda ishlaydi', () => { const s = two[0]!; for (const size of ['EWS', 'WS', 'MLS', 'MS', 'MCU', 'CU', 'ECU'] as const) for (const angle of ['eye', 'low', 'high', 'top', 'worm', 'dutch'] as const) { const r = reframe(p, s, { size, angle }); expect(finite(r.camera)).toEqual([]); expect(momentAt(p, r, 0).cam.pos[1], `${size}/${angle}`).toBeGreaterThan(0.02); } });
});

describe('prompt', () => {
  const p = sampleProject();
  it('har model va kadr uchun toza, inglizcha, chegaradagi matn', () => {
    for (const s of p.shots) for (const m of MODELS.filter((x) => x.kind !== 'local')) { const c = compile(p, s, m.id); const tag = `${slate(p, s)} ${m.id}`; expect(c.text.length, tag).toBeGreaterThan(80); expect(c.text.length, tag).toBeLessThan(12000); expect(c.text, tag).not.toMatch(/undefined|NaN|null|\[object|\s\.|,,|\.\.(?!\.)| {2,}/); for (const k of Object.keys(c.controls) as (keyof typeof c.controls)[]) if (c.controls[k]) expect(m.accepts[k], `${tag} ${k}`).toBe(true); }
  });
  it('sahna o\'zgarsa prompt ham o\'zgaradi', () => { const s = p.shots[1]!; const a = compile(p, s, 'seedance-25').text, b = compile(p, relens(s, 24), 'seedance-25').text; expect(a).not.toBe(b); expect(b).toMatch(/24 ?mm/); });
  it('o\'zbekcha vaqt inglizchaga o\'giriladi, takror ibora yo\'q', () => { for (const s of p.shots) { const t = compile(p, s, 'seedance-25').text; expect(t).toMatch(/exterior, night|interior, dawn/); expect(t.match(/^Look:.*$/m)![0].match(/grain/g)!.length).toBe(1); expect(t).not.toMatch(/"\.|\.\./); } expect(['TUN', 'KUN', 'YARIM TUN', 'TONG'].map(timeWord)).toEqual(['night', 'daytime', 'midnight', 'dawn']); expect(isUzbek('Zarina derazaga qaraydi')).toBe(true); expect(isUzbek('She turns to the window')).toBe(false); });
  it('obraz tavsifi so\'zma-so\'z takrorlanadi', () => { const z = p.cast[0]!; for (const s of p.shots.filter((x) => x.actors.some((a) => a.characterId === z.id)).slice(0, 4)) { const t = compile(p, s, 'seedance-25').text; if (momentAt(p, s, 0).actors.find((a) => a.id === z.id)?.visible) expect(t).toContain(z.look); } });
  it('qo\'lda yozilgan prompt ustun', () => { const s = { ...p.shots[0]!, promptOverride: 'MY OWN PROMPT' } as (typeof p.shots)[number]; if ('promptOverride' in p.shots[0]!) expect(compile(p, s, 'seedance-25').text).toContain('MY OWN PROMPT'); });
  it('modelById noma\'lum idda yiqilmaydi', () => expect(modelById('zzz').id).toBe('local-previz'));
});

describe('kalitlar va optika', () => {
  const p = sampleProject(); const s = p.shots.find((x) => x.camera.keys.length > 1)!;
  it('avto-kalit o\'rtada yangi kalit qo\'yadi va yo\'l uziluvchan bo\'lmaydi', () => { const t = s.duration / 2; const b = editCam(s, p.cast, t, true, (c) => ({ ...c, pos: [c.pos[0] + 0.5, c.pos[1], c.pos[2]] })); expect(b.camera.keys.length).toBe(s.camera.keys.length + 1); expect(b.camera.keys.map((k) => k.t)).toEqual([...b.camera.keys.map((k) => k.t)].sort((x, y) => x - y)); const at = (q: number) => cameraAt({ ...b.camera, shake: 0 }, q, b.duration, { actors: b.actors, cast: p.cast, seed: b.id }); let last = at(0).pos; for (let q = 0.02; q <= s.duration; q += 0.02) { const c = at(q).pos; expect(Math.hypot(c[0] - last[0], c[1] - last[1], c[2] - last[2])).toBeLessThan(0.12); last = c; } });
  it('kalitni surish va o\'chirish', () => { const k = s.camera.keys.at(-1)!; expect(moveKey(s, 'camera', k.id, 1).camera.keys.find((x) => x.id === k.id)!.t).toBe(1); let q = s; for (const x of s.camera.keys) q = dropKey(q, 'camera', x.id); expect(q.camera.keys.length).toBe(1); });
  it('aktyorni surish', () => { const a = s.actors[0]!; const b = editActor(s, a.characterId, 0, false, (v) => ({ ...v, x: v.x + 1 })); expect(b.actors[0]!.keys[0]!.x).toBeCloseTo(a.keys[0]!.x + 1); });
  it('jonli yozuv siyraklashtiriladi', () => { const pts = Array.from({ length: 120 }, (_, i) => ({ t: i / 24, pos: [i / 24, 1.6, 4] as [number, number, number], target: [0, 1.5, 0] as [number, number, number], focal: 35, roll: 0 })); const r = simplify(pts); expect(r.length).toBeLessThan(6); expect(r[0]!.t).toBe(0); expect(r.at(-1)!.t).toBeCloseTo(119 / 24); });
  it('optika', () => { const se = sensorById('s35') ?? SENSORS[0]!; let last = 9; for (const f of FOCALS) { const v = vfov(f, se, '16:9'); expect(v).toBeLessThan(last); last = v; } const a = dof(50, 1.8, 2, se), b = dof(50, 8, 2, se); expect(JSON.stringify(a)).not.toBe(JSON.stringify(b)); });
  it('kadr raqamlari takrorlanmaydi', () => { const l = ordered(p).map((x) => slate(p, x)); expect(new Set(l).size).toBe(l.length); });
});
