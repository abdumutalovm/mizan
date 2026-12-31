/** Fountain ssenariy formati: https://fountain.io/syntax. O'zbekcha sarlavhalar (ICHKI/TASHQI) ham tushuniladi. */
export type ElType = 'title' | 'heading' | 'action' | 'character' | 'paren' | 'dialogue' | 'transition' | 'note' | 'section';
export interface El { type: ElType; text: string; line: number; key?: string }
export interface ScriptScene { heading: string; inside: 'INT' | 'EXT'; place: string; time: string; line: number; els: El[]; characters: string[]; eighths: number }
export interface ScriptDoc { title: string; meta: Record<string, string>; els: El[]; scenes: ScriptScene[]; characters: { name: string; lines: number; words: number }[]; minutes: number; dialogueShare: number }

const HEAD = /^(INT\.?\/EXT|I\/E|INT|EXT|EST|ICHKI|TASHQI|ИНТ|НАТ|ЭКСТ)[.\s]/i;
const isExt = (s: string) => /^(EXT|EST|TASHQI|НАТ|ЭКСТ)/i.test(s);
/** Bosh harfdami: raqam va tinish belgilari hisobga olinmaydi */
const upper = (s: string) => { const l = s.replace(/[^\p{L}]/gu, ''); return l.length > 0 && l === l.toUpperCase(); };
const cleanName = (s: string) => s.replace(/^@/, '').replace(/\(.*?\)/g, '').replace(/\^$/, '').trim();

export function parseFountain(src: string): ScriptDoc {
  const lines = src.replace(/\r\n?/g, '\n').split('\n'); const els: El[] = [], meta: Record<string, string> = {}; let i = 0;
  if (/^[\p{L} ]+:\s*\S*/u.test(lines[0] ?? '') && !HEAD.test(lines[0]!)) { let k = ''; for (; i < lines.length && lines[i]!.trim(); i++) { const m = /^([\p{L} ]+):\s*(.*)$/u.exec(lines[i]!); if (m) { k = m[1]!.trim().toLowerCase(); meta[k] = m[2]!.trim(); } else if (k) meta[k] = `${meta[k]} ${lines[i]!.trim()}`.trim(); } }
  let inDialogue = false, note = false;
  for (; i < lines.length; i++) {
    const raw = lines[i]!, t = raw.trim(); const push = (type: ElType, text: string, key?: string) => els.push({ type, text, line: i, ...(key ? { key } : {}) });
    if (note) { if (t.includes(']]') || t.includes('*/')) note = false; continue; } if (!t) { inDialogue = false; continue; }
    if (t.startsWith('/*')) { note = !t.includes('*/'); continue; } if (t.startsWith('[[')) { note = !t.includes(']]'); push('note', t.replace(/\[\[|\]\]/g, '')); continue; }
    const prevBlank = i === 0 || !lines[i - 1]!.trim(), next = lines[i + 1]?.trim() ?? '';
    if (t.startsWith('#')) { push('section', t.replace(/^#+\s*/, '')); continue; }
    if ((t.startsWith('.') && !t.startsWith('..')) || HEAD.test(t)) { push('heading', t.replace(/^\./, '').replace(/#[^#]*#$/, '').trim()); inDialogue = false; continue; }
    if (inDialogue) { if (/^\(.*\)$/.test(t)) push('paren', t.slice(1, -1)); else push('dialogue', t); continue; }
    if (t.startsWith('>') || (prevBlank && upper(t) && /(TO|GA|GACHA):$/i.test(t))) { push('transition', t.replace(/^>\s*/, '').replace(/<$/, '').trim()); continue; }
    if (prevBlank && next && (t.startsWith('@') || (upper(t) && t.length < 42 && !/[.!?]$/.test(t)))) { push('character', cleanName(t), cleanName(t).toUpperCase()); inDialogue = true; continue; }
    push('action', t.replace(/^!/, ''));
  }
  const scenes: ScriptScene[] = []; let cur: ScriptScene | null = null; const stat = new Map<string, { name: string; lines: number; words: number }>(); let who = '', dWords = 0, words = 0;
  for (const e of els) {
    const n = e.text.split(/\s+/).filter(Boolean).length; if (e.type !== 'note' && e.type !== 'section') words += n;
    if (e.type === 'heading') { const body = e.text.replace(HEAD, '').replace(/^[.\s]+/, ''); const parts = body.split(/\s+[-–—]\s+/); const time = parts.length > 1 ? parts.pop()! : ''; cur = { heading: e.text, inside: isExt(e.text) ? 'EXT' : 'INT', place: parts.join(' - ').trim(), time: time.trim(), line: e.line, els: [], characters: [], eighths: 0 }; scenes.push(cur); continue; }
    if (e.type === 'character') { who = e.key!; const s = stat.get(who) ?? { name: titleCase(e.text), lines: 0, words: 0 }; s.lines++; stat.set(who, s); if (cur && !cur.characters.includes(who)) cur.characters.push(who); }
    if (e.type === 'dialogue') { dWords += n; const s = stat.get(who); if (s) s.words += n; }
    if (cur) cur.els.push(e);
  }
  // Gapirmaydigan obraz: harakat matnida BOSH HARFLARDA tanishtiriladi ("ZARINA, 27 yosh, ..." yoki "ZARINA yuguradi")
  for (const e of els) if (e.type === 'action') for (const m of e.text.matchAll(/(?:^|[.!?]\s+)((?:\p{Lu}[\p{Lu}'‘’ʻʼ-]{2,})(?:\s\p{Lu}[\p{Lu}'‘’ʻʼ-]{2,}){0,2})(?=,|\s\(|\s+\p{Ll})/gu)) { const k = m[1]!.toUpperCase(); if (!stat.has(k)) stat.set(k, { name: titleCase(k), lines: 0, words: 0 }); }
  // Harakat matnida tilga olingan, lekin gapirmagan obrazlar ham sahnada bor
  for (const s of scenes) { const a = s.els.filter((e) => e.type === 'action').map((e) => e.text).join(' ').toUpperCase(); for (const k of stat.keys()) if (!s.characters.includes(k) && new RegExp(`(^|[^\\p{L}])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(a)) s.characters.push(k); const w = s.els.reduce((q, e) => q + e.text.split(/\s+/).length * (e.type === 'dialogue' ? 1.35 : 1), 0); s.eighths = Math.max(1, Math.round((w / 190) * 8)); }
  const talk = dWords / 2.4, act = (words - dWords) / 3.4; return { title: meta.title ?? meta.nomi ?? '', meta, els, scenes, characters: [...stat.values()].sort((a, b) => b.lines - a.lines), minutes: (talk + act) / 60, dialogueShare: words ? dWords / words : 0 };
}
export const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
