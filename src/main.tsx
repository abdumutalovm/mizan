import '@fontsource-variable/archivo/standard.css';
import '@fontsource-variable/martian-mono/standard.css';
import './styles/base.css';
import './styles/studio.css';
import { Component, lazy, StrictMode, Suspense, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { T, useLang } from './lib/i18n.ts';

const Landing = lazy(() => import('./pages/Landing.tsx')); const Studio = lazy(() => import('./pages/Studio.tsx'));
export const ROUTES = ['ssenariy', 'obrazlar', 'sahna', 'storibord', 'olish', 'montaj', 'rang', 'qollanma'] as const; export type Route = (typeof ROUTES)[number];
const read = (): Route | null => { const h = location.hash.slice(1); return (ROUTES as readonly string[]).includes(h) ? (h as Route) : null; };

class Guard extends Component<{ children: ReactNode }, { error: Error | null }> { state = { error: null as Error | null }; static getDerivedStateFromError(error: Error) { return { error }; } componentDidCatch(e: Error, i: ErrorInfo) { console.error('[mizan]', e, i.componentStack); } render() { const e = this.state.error; return e ? <main className="crash"><h1>{T("Sahifada xato yuz berdi", 'Something broke on this page')}</h1><p>{T("Loyihangiz brauzerda saqlangan, hech narsa yo'qolmadi.", 'Your project is stored in the browser; nothing is lost.')}</p><pre>{e.message}</pre><button type="button" className="btn paper" onClick={() => location.reload()}>{T('Qayta ochish', 'Reload')}</button></main> : this.props.children; } }
function App() { const lang = useLang((s) => s.lang); const [r, set] = useState(read); useEffect(() => { const f = () => { set(read()); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []); useEffect(() => { document.documentElement.lang = lang; }, [lang]); return <Guard><Suspense fallback={<div className="boot" />}>{r ? <Studio route={r} key={lang} /> : <Landing key={lang} />}</Suspense></Guard>; }
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
