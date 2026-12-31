import { useEffect, useRef, useState } from 'react';
import type { Shot } from '../../shared/types.ts';
import { engine } from '../engine/engine.ts';
import { newCharacter } from '../film/factory.ts';
import { stageById } from '../film/stages.ts';
import { hasGL } from './draw.ts';

/** Poza rasmi: haqiqiy manekendan olinadi, bir marta chiziladi */
const cache = new Map<string, string>(); const queue: (() => void)[] = []; let on = false; const stage = { ...stageById('limbo').make(), props: [] };
const pump = () => { const f = queue.shift(); if (!f) { on = false; return; } on = true; setTimeout(() => { f(); pump(); }, 8); };
export function PoseThumb({ id, tape }: { id: string; tape: string }) {
  const ref = useRef<HTMLSpanElement>(null); const k = `${id}|${tape}`; const [u, set] = useState(cache.get(k) ?? null); useEffect(() => { const c = cache.get(k); if (c) { set(c); return; } if (!hasGL) return; let live = true; queue.push(() => { if (!live) return; const cv = document.createElement('canvas'); cv.width = 104; cv.height = 128; const ch = { ...newCharacter('P', 1), id: 'pose', tape }; const low = ['lie', 'collapse', 'floorSit', 'crouch', 'kneel'].includes(id); const s = { id: 'pose', duration: 2, actors: [{ characterId: 'pose', keys: [{ id: 'k', t: 0, x: 0, y: 0, z: 0, rot: 0, pose: id }], look: { type: 'none' }, energy: 0 }], camera: { keys: [{ id: 'c', t: 0, pos: [2.3, 1.5, 3.4], target: [0, low ? 0.5 : 0.92, 0], focal: low ? 46 : 42, roll: 0, focus: null }], ease: 'smooth', shake: 0, tstop: 8, followId: null, lookId: null, focusId: null } } as unknown as Shot; try { engine().frame(s, 0.4, { stage, cast: [ch], motion: [], sensorId: 'alexa35', aspect: '4:5', key: 'pose' }, { pass: 'clay', w: 104, h: 128, fast: true }, cv.getContext('2d')!); const url = cv.toDataURL('image/jpeg', 0.85); cache.set(k, url); set(url); } catch { /* kontekst band */ } }); if (!on) pump(); return () => { live = false; }; }, [k, id, tape]); return <span ref={ref} className="pose-t">{u && <img src={u} alt="" />}</span>;
}
