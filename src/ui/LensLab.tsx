import { useState } from 'react';
import { T } from '../lib/i18n.ts';

/** Yuz bir xil kattalikda qoladi, linza va masofa birga o'zgaradi. Kadrlar Mizan dvigatelida oldindan render qilingan. */
const F = [16, 20, 24, 28, 35, 42, 50, 60, 75, 90, 110, 135];
export default function LensLab() {
  const [i, set] = useState(4); const f = F[i]!, d = (3.357 * f) / 65; const X = 34, k = 38, cam = X + d * k; const half = Math.min(1.2, 12.2 / f) * 1; const say = f <= 24 ? T("Fon keng ochiladi, obraz makon ichida yolg'iz.", 'The background opens up; the character is alone inside the space.') : f <= 50 ? T("Ko'zga tabiiy ko'rinadi. Suhbat uchun xavfsiz tanlov.", 'Looks natural to the eye. A safe choice for conversation.') : T("Fon siqilib yaqinlashadi, diqqat faqat yuzda.", 'The background is pulled close; attention stays on the face.');
  return <figure className="lab"><div className="lab-f">{F.map((x, j) => <img key={x} src={`media/lens-${x}.webp`} width={1200} height={502} loading="lazy" decoding="async" alt={j === i ? T(`Bir xil yuz, ${x} mm linza`, `The same face on a ${x} mm lens`) : ''} style={{ opacity: j === i ? 1 : 0 }} />)}</div>
    <figcaption><label><span>{T('Fokus masofasi', 'Focal length')}</span><output className="num">{f} mm</output><input type="range" min={0} max={F.length - 1} step={1} value={i} onChange={(e) => set(Number(e.target.value))} aria-valuetext={`${f} mm`} /></label>
      <svg viewBox="0 0 330 74" role="img" aria-label={T(`Kamera obrazdan ${d.toFixed(1)} metr narida`, `Camera ${d.toFixed(1)} metres from the actor`)}><path d={`M${cam} 37 L${X - 30} ${37 - half * (cam - X + 30)} V${37 + half * (cam - X + 30)} Z`} className="cone" /><line x1="4" x2="4" y1="4" y2="70" className="wall" /><circle cx={X} cy="37" r="6" className="act" /><g transform={`translate(${cam} 37)`}><rect x="0" y="-6" width="15" height="12" rx="1.5" className="cam" /><path d="M0 0l-6-5v10z" className="cam" /></g><text x={Math.min(cam + 21, 288)} y="41">{d.toFixed(1)} m</text></svg><p>{say}</p></figcaption></figure>;
}
