import { Breakdown, PromptOut, ScriptOut, ShotPlan, TakeReview } from '../../shared/director.ts';
import type { Project, Scene, Shot, Take } from '../../shared/types.ts';
import { renderStill } from '../edit/export.ts';
import { COVERAGE, fromPlan, type Coverage } from '../film/coverage.ts';
import { applyBreakdown } from '../film/build.ts';
import { parseFountain } from '../film/fountain.ts';
import { shotBrief } from '../film/prompt.ts';
import { setSceneShots, useStudio } from '../state/store.ts';
import { ApiFail, b64, director, has } from './api.ts';
import { T, useLang } from './i18n.ts';
import { mediaBlob } from './media.ts';

/** Claude bilan ishlaydigan amallar. Javob sxema bilan qayta tekshiriladi, keyin loyihaga qo'llanadi. */
export const canThink = () => has('anthropic');
const lang = () => (useLang.getState().lang === 'uz' ? 'Uzbek (Latin script)' : 'English');
const parse = <X,>(schema: { safeParse: (x: unknown) => { success: true; data: X } | { success: false } }, x: unknown): X => { const r = schema.safeParse(x); if (!r.success) throw new ApiFail(T("Claude javobi kutilgan shaklda kelmadi. Qayta urinib ko'ring.", 'Claude returned an unexpected shape. Try again.')); return r.data; };
export const norm = (s: string) => s.toLowerCase().replace(/[ʻʼ’‘`']/g, "'").replace(/\s+/g, ' ').trim();

export const writeScript = async (idea: string, genre: string, minutes: number, names: string[]) => parse(ScriptOut, await director('script', `Idea: ${idea}\nGenre: ${genre}\nTarget length: about ${minutes} minutes of screen time.\n${names.length ? `Characters to use: ${names.join(', ')}\n` : ''}Write in ${lang()}. Scene headings start with INT. or EXT.`));
export const reviseScript = async (script: string, ask: string) => parse(ScriptOut, await director('script', `Current screenplay:\n<script>\n${script}\n</script>\n\nRevise it as asked and return the whole screenplay. Keep every scene heading that does not need to change exactly as it is.\nRequest: ${ask}`));
export async function breakdown(): Promise<void> { const p = useStudio.getState().project; const b = parse(Breakdown, await director('breakdown', `Title: ${p.title}\nLogline: ${p.logline}\n<script>\n${p.script}\n</script>\nReturn character and place names exactly as the script writes them.`)); useStudio.getState().edit((q) => applyBreakdown(q, b)); }
export function sceneText(p: Project, sc: Scene): string { const s = parseFountain(p.script).scenes.find((x) => norm(x.heading) === norm(sc.heading)); return s ? [s.heading, ...s.els.map((e) => e.text)].join('\n') : `${sc.heading}\n${sc.synopsis}`; }
export async function planShots(sc: Scene, style: Coverage): Promise<number> {
  const p = useStudio.getState().project; const c = COVERAGE.find((x) => x.id === style)!; const names = p.cast.map((x) => x.name); const plan = parse(ShotPlan, await director('shots', `Film: ${p.title}. ${p.logline}\nAspect ratio: ${p.aspect}\nCoverage style: ${c.en}. ${c.note.en}\nCharacters (exact names): ${names.join(', ')}\nPlace: ${p.places.find((x) => x.id === sc.placeId)?.description ?? sc.synopsis}\nLabels and mood in ${lang()}.\n<scene>\n${sceneText(p, sc)}\n</scene>`)); const here = parseFountain(p.script).scenes.find((x) => norm(x.heading) === norm(sc.heading))?.characters ?? []; const shots = fromPlan(p, sc, plan, here.length ? here : names.map((x) => x.toUpperCase())); if (!shots.length) throw new ApiFail(T("Claude kadr bermadi. Qayta urinib ko'ring.", 'Claude returned no shots. Try again.')); setSceneShots(sc.id, shots); return shots.length;
}
export async function polishPrompt(s: Shot, ask: string): Promise<PromptOut> { const p = useStudio.getState().project; return parse(PromptOut, await director('polish', `${shotBrief(p, s)}\n\n${ask ? `Director's note: ${ask}\n` : ''}Write the prompt in English. Write the list of changes in ${lang()}.`)); }
export async function reviewTake(s: Shot, k: Take): Promise<TakeReview> { const p = useStudio.getState().project; const still = k.kind === 'still' ? await mediaBlob(k.mediaId) : k.posterId ? await mediaBlob(k.posterId) : null; if (!still) throw new ApiFail(T("Dubl rasmi topilmadi", 'No frame for this take')); const prev = await renderStill(p, s, Math.min(0.4, s.duration / 2), 'clay', 540, false, 'image/jpeg'); const im = async (b: Blob) => ({ mime: b.type || 'image/jpeg', data: await b64(b) }); return parse(TakeReview, await director('review', `${shotBrief(p, s)}\n\nPrompt used:\n${k.prompt || '(none)'}\n\nAnswer in ${lang()}.`, [await im(prev), await im(still)])); }
