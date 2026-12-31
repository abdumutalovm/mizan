import { useMemo, useState } from 'react';
import { checkProject, RULES, type Issue } from '../film/continuity.ts';
import { slate } from '../film/facts.ts';
import { L, T } from '../lib/i18n.ts';
import { patchShot, notify, useStudio } from '../state/store.ts';
import { Btn, Icon, Modal, Thumb } from '../ui/kit.tsx';

/** Kontinuitet nazoratchisi: qoidani tushuntiradi va bir bosishda tuzatadi. Ataylab qilingan bo'lsa, qoldirish mumkin. */
export default function Supervisor({ onClose }: { onClose: () => void }) {
  const st = useStudio(); const p = st.project; const all = useMemo(() => checkProject(p), [p]); const [info, setInfo] = useState(false); const warn = all.filter((x) => x.level !== 'info'), list = info ? all : warn; const fixable = warn.filter((x) => x.fix);
  const fix = (x: Issue) => { if (!x.fix) return; patchShot(x.shotId, x.fix); notify(T('Tuzatildi', 'Fixed'), 'ok', { label: T('Qaytarish', 'Undo'), run: () => useStudio.getState().undo() }); }; const go = (x: Issue) => { st.selectShot(x.shotId); location.hash = 'sahna'; onClose(); };
  const fixAll = () => { let n = 0; for (let i = 0; i < 40; i++) { const q = checkProject(useStudio.getState().project).find((x) => x.level !== 'info' && x.fix && !seen.has(x.id)); if (!q) break; seen.add(q.id); patchShot(q.shotId, q.fix!); n++; } notify(T(`${n} ta tuzatish kiritildi`, `${n} fixes applied`)); }; const seen = new Set<string>();
  return <Modal wide title={T('Kontinuitet nazoratchisi', 'Continuity supervisor')} onClose={onClose} foot={fixable.length > 1 ? <Btn kind="paper" onClick={fixAll}>{T(`Hammasini tuzatish (${fixable.length})`, `Fix all (${fixable.length})`)}</Btn> : undefined}>
    {!list.length && <div className="empty"><Icon n="check" s={28} /><h3>{T('Kadrlar bir-biriga ulanadi', 'The shots cut together')}</h3><p>{T("180° chizig'i, 30° qoidasi, nigoh yo'nalishi, kadrdan chiqish, nutq uzunligi va model chegaralari tekshirildi.", 'Checked the 180° line, the 30° rule, eyelines, subjects leaving frame, speech length and model limits.')}</p></div>}
    <ul className="iss">{list.map((x) => { const s = p.shots.find((q) => q.id === x.shotId), v = x.prevId ? p.shots.find((q) => q.id === x.prevId) : null; if (!s) return null; return <li key={x.id} className={x.level}><div className="pair">{v && <Thumb p={p} s={v} u={0.95} take={false} />}<Thumb p={p} s={s} u={0.05} take={false} /></div><div><b>{L(RULES[x.rule])} <span className="num">{v ? `${slate(p, v)} → ` : ''}{slate(p, s)}</span></b><p>{L(x)}</p><p className="faint">{L(RULES[x.rule].why)}</p><div className="row">{x.fix && <Btn small kind="paper" onClick={() => fix(x)}>{x.fixUz ? T(x.fixUz, x.fixEn ?? x.fixUz) : T('Tuzatish', 'Fix')}</Btn>}<Btn small onClick={() => go(x)}>{T('Sahnada ochish', 'Open on stage')}</Btn></div></div></li>; })}</ul>
    {all.length > warn.length && <Btn small kind="ghost" onClick={() => setInfo(!info)}>{info ? T('Maslahatlarni yashirish', 'Hide suggestions') : T(`${all.length - warn.length} ta maslahatni ko'rsatish`, `Show ${all.length - warn.length} suggestions`)}</Btn>}</Modal>;
}
