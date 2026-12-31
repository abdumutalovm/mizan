import { create } from 'zustand';
import type { Character, Project, Scene, Shot } from '../../shared/types.ts';
import type { PassId } from '../engine/engine.ts';
import { sampleProject } from '../film/sample.ts';
import * as idb from '../lib/idb.ts';
import { uid } from '../lib/util.ts';

export interface Toast { id: string; text: string; kind: 'ok' | 'error' | 'info'; action?: { label: string; run: () => void } }
export interface JobView { id: string; shotId: string; modelId: string; stage: string; progress: number | null; state: 'running' | 'error' | 'done'; error?: string; startedAt: number; cancel?: () => void }
export type SaveState = 'saved' | 'saving' | 'memory' | 'error';

interface State {
  ready: boolean; project: Project; past: Project[]; future: Project[]; save: SaveState;
  sceneId: string; shotId: string; actorId: string | null; propId: string | null; lightId: string | null; t: number; playing: boolean; pass: PassId; loop: boolean;
  jobs: JobView[]; toasts: Toast[];
  edit: (f: (p: Project) => Project, merge?: string) => void; undo: () => void; redo: () => void; open: (p: Project) => void; set: (x: Partial<State>) => void; selectShot: (id: string) => void; toast: (text: string, kind?: Toast['kind'], action?: Toast['action']) => void; dismiss: (id: string) => void; job: (j: Partial<JobView> & { id: string }) => void;
}
/** Bitta sudrash = bitta "bekor qilish" qadami, qancha davom etsa ham */
let held = false; if (typeof window !== 'undefined') { addEventListener('pointerdown', () => { held = true; mergeKey = ''; }, true); for (const e of ['pointerup', 'pointercancel', 'blur']) addEventListener(e, () => { held = false; mergeAt = performance.now(); }, true); }
let mergeKey = '', mergeAt = 0, timer: ReturnType<typeof setTimeout> | undefined; const LAST = 'mizan.last';
const first = (p: Project) => { const sc = p.scenes[0]; const s = p.shots.find((x) => x.sceneId === sc?.id) ?? p.shots[0]; return { sceneId: sc?.id ?? '', shotId: s?.id ?? '', actorId: null, propId: null, lightId: null, t: 0, playing: false }; };

export const useStudio = create<State>((set, get) => {
  const initial = sampleProject();
  const persist = () => { clearTimeout(timer); set({ save: 'saving' }); timer = setTimeout(() => { const p = get().project; idb.put('projects', p.id, p).then(async () => { try { localStorage.setItem(LAST, p.id); } catch { /* sandbox */ } set({ save: (await idb.persistent()) ? 'saved' : 'memory' }); }).catch(() => set({ save: 'error' })); }, 500); };
  return {
    ready: false, project: initial, past: [], future: [], save: 'saved', ...first(initial), pass: 'film', loop: true, jobs: [], toasts: [],
    edit: (f, merge) => {
      const s = get(), next = f(s.project); if (next === s.project) return; const now = performance.now(); const same = Boolean(merge) && merge === mergeKey && (held || now - mergeAt < 900); mergeKey = merge ?? ''; mergeAt = now; const p = { ...next, updatedAt: Date.now() };
      const fix: Partial<State> = {}; if (!p.scenes.some((x) => x.id === s.sceneId)) fix.sceneId = p.scenes[0]?.id ?? ''; if (!p.shots.some((x) => x.id === s.shotId)) { fix.shotId = p.shots.find((x) => x.sceneId === (fix.sceneId ?? s.sceneId))?.id ?? p.shots[0]?.id ?? ''; fix.t = 0; } set({ project: p, past: same ? s.past : [...s.past.slice(-79), s.project], future: [], ...fix }); persist();
    },
    undo: () => { const s = get(), p = s.past[s.past.length - 1]; if (!p) return; mergeKey = ''; set({ project: p, past: s.past.slice(0, -1), future: [s.project, ...s.future], ...(p.shots.some((x) => x.id === s.shotId) ? {} : first(p)) }); persist(); },
    redo: () => { const s = get(), p = s.future[0]; if (!p) return; mergeKey = ''; set({ project: p, past: [...s.past, s.project], future: s.future.slice(1), ...(p.shots.some((x) => x.id === s.shotId) ? {} : first(p)) }); persist(); },
    open: (p) => { mergeKey = ''; set({ project: p, past: [], future: [], ready: true, ...first(p) }); persist(); },
    set: (x) => set(x), selectShot: (id) => { const s = get().project.shots.find((x) => x.id === id); if (s) set({ shotId: id, sceneId: s.sceneId, t: 0, playing: false, actorId: s.actors.some((a) => a.characterId === get().actorId) ? get().actorId : null }); },
    toast: (text, kind = 'ok', action) => { const id = uid('t'); set({ toasts: [...get().toasts.slice(-3), { id, text, kind, ...(action ? { action } : {}) }] }); setTimeout(() => get().dismiss(id), kind === 'error' ? 9000 : action ? 7000 : 3600); }, dismiss: (id) => set({ toasts: get().toasts.filter((x) => x.id !== id) }),
    job: (j) => { const l = get().jobs, i = l.findIndex((x) => x.id === j.id); set({ jobs: i < 0 ? [...l, { shotId: '', modelId: '', stage: '', progress: null, state: 'running', startedAt: Date.now(), ...j }] : l.map((x) => (x.id === j.id ? { ...x, ...j } : x)) }); },
  };
});
/** Oxirgi loyihani ochadi; topilmasa namuna film qoladi */
export async function boot() { try { const id = localStorage.getItem(LAST); if (id) { const p = await idb.get<Project>('projects', id); if (p?.v === 1 && Array.isArray(p.shots) && p.scenes.length) { useStudio.setState({ project: p, ready: true, past: [], future: [], ...first(p) }); return; } } } catch { /* baza yo'q */ } useStudio.setState({ ready: true }); }

/* ---------- Qisqa yo'llar ---------- */
const E = () => useStudio.getState();
export const curShot = (s: { project: Project; shotId: string }): Shot | null => s.project.shots.find((x) => x.id === s.shotId) ?? null; export const curScene = (s: { project: Project; sceneId: string }): Scene | null => s.project.scenes.find((x) => x.id === s.sceneId) ?? null;
type Up<X> = Partial<X> | ((x: X) => X); const apply = <X extends object>(x: X, u: Up<X>): X => (typeof u === 'function' ? u(x) : { ...x, ...u });
export const patchShot = (id: string, u: Up<Shot>, merge?: string) => E().edit((p) => ({ ...p, shots: p.shots.map((s) => (s.id === id ? apply(s, u) : s)) }), merge && `${merge}:${id}`);
export const patchScene = (id: string, u: Up<Scene>, merge?: string) => E().edit((p) => ({ ...p, scenes: p.scenes.map((s) => (s.id === id ? apply(s, u) : s)) }), merge && `${merge}:${id}`);
export const patchCast = (id: string, u: Up<Character>, merge?: string) => E().edit((p) => ({ ...p, cast: p.cast.map((s) => (s.id === id ? apply(s, u) : s)) }), merge && `${merge}:${id}`);
export const patchProject = (u: Up<Project>, merge?: string) => E().edit((p) => apply(p, u), merge);
export const notify = (text: string, kind: Toast['kind'] = 'ok', action?: Toast['action']) => E().toast(text, kind, action);
/** Kadrlar ro'yxatini sahna ichida o'zgartiradi, montajdan o'chirilganlarini tozalaydi */
export function setSceneShots(sceneId: string, shots: Shot[], merge?: string) { E().edit((p) => { const rest = p.shots.filter((s) => s.sceneId !== sceneId); const order = p.scenes.flatMap((sc) => (sc.id === sceneId ? shots : rest.filter((s) => s.sceneId === sc.id))); const ids = new Set(order.map((s) => s.id)); return { ...p, shots: order, cut: { ...p.cut, clips: p.cut.clips.filter((c) => ids.has(c.shotId)) } }; }, merge); }
