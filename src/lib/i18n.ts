import { uzType } from './util.ts';
import { create } from 'zustand';
export type Lang = 'uz' | 'en';
const read = (): Lang => { try { return localStorage.getItem('mizan.lang') === 'en' ? 'en' : 'uz'; } catch { return 'uz'; } };
export const useLang = create<{ lang: Lang; set: (l: Lang) => void }>((set) => ({ lang: read(), set: (lang) => { try { localStorage.setItem('mizan.lang', lang); } catch { /* sandbox */ } document.documentElement.lang = lang; set({ lang }); } }));
/** O'zbek lotin yozuvidagi tutuq va o', g' belgilarini tipografik ko'rinishga keltiradi */
export { uzType };
/** Interfeys matni: T('o'zbekcha', 'english'). Ilova ildizi til o'zgarganda qayta chiziladi. */
export const T = (uz: string, en: string): string => (useLang.getState().lang === 'uz' ? uzType(uz) : en);
export const L = (o: { uz: string; en: string }): string => T(o.uz, o.en);
