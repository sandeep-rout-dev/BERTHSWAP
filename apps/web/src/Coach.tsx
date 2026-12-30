import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { KINDS, type Kind, type Say } from '@berthswap/passenger';

export interface BerthInfo { number: number; kind: Kind; bay: number }
export interface Marks { ticket?: number | null; agreed?: number | null; picked?: readonly number[] }
const SHORT: Record<Kind, string> = { LOWER: 'L', MIDDLE: 'M', UPPER: 'U', SIDE_LOWER: 'SL', SIDE_UPPER: 'SU' };

/**
 * The coach as a grid: one row per bay. It shows only this rider's own berth and choices, never who sits anywhere.
 * One Tab stop for the whole map; the arrow keys, Home and End move inside it.
 */
export function Coach({ berths, marks, onPick, say, name }: { berths: readonly BerthInfo[]; marks: Marks; onPick?: ((n: number) => void) | undefined; say: Say; name: string }) {
  const bays = [...Map.groupBy(berths, (b) => b.bay)], grid = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(marks.agreed ?? marks.ticket ?? berths[0]?.number ?? 0), [zoom, setZoom] = useState(0);
  const move = (e: KeyboardEvent) => {
    const i = bays.findIndex(([, x]) => x.some((b) => b.number === at)), row = bays[i]?.[1] ?? [], j = row.findIndex((b) => b.number === at);
    const next = { ArrowRight: row[j + 1], ArrowLeft: row[j - 1], ArrowDown: bays[i + 1]?.[1][j], ArrowUp: bays[i - 1]?.[1][j], Home: berths[0], End: berths.at(-1) }[e.key];
    if (!(e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End')) return;
    e.preventDefault();
    if (next) { setAt(next.number); grid.current?.querySelector<HTMLElement>(`[data-n="${next.number}"]`)?.focus(); }
  };
  const told = (b: BerthInfo) => [say('berthN', { n: b.number }), say(b.kind), say('bayN', { n: b.bay }), ...(b.number === marks.ticket ? [say('markTicket')] : []), ...(b.number === marks.agreed && b.number !== marks.ticket ? [say('markAgreed')] : []), ...(marks.picked?.includes(b.number) ? [say('markPicked')] : [])].join(', ');
  const id = useId();
  return <div className="coach">
    <div className="row"><h3 id={id}>{name}</h3><button onClick={() => setZoom(Math.max(0, zoom - 1))} disabled={zoom === 0}>{say('zoomOut')}</button><button onClick={() => setZoom(Math.min(2, zoom + 1))} disabled={zoom === 2}>{say('zoomIn')}</button></div>
    <p className="small">{say('coachHow')} {say('directionUnknown')}</p>
    <div className="scroll"><div role="grid" aria-labelledby={id} ref={grid} data-zoom={zoom} onKeyDown={move}>
      {bays.map(([bay, all]) => <div role="row" key={bay}><span role="rowheader">{say('bayN', { n: bay })}</span>
        {all.map((b) => <div role="gridcell" key={b.number} aria-selected={marks.picked?.includes(b.number) ?? false}><button data-n={b.number} data-side={b.kind.startsWith('SIDE') || undefined} data-ticket={b.number === marks.ticket || undefined} data-agreed={b.number === marks.agreed || undefined} data-picked={marks.picked?.includes(b.number) || undefined}
          tabIndex={b.number === at ? 0 : -1} onFocus={() => setAt(b.number)} onClick={() => onPick?.(b.number)}><b aria-hidden="true">{b.number}</b><small aria-hidden="true">{SHORT[b.kind]}</small><span className="unseen">{told(b)}</span></button></div>)}
      </div>)}
    </div></div>
    <p className="small legend">{KINDS.map((k) => <span key={k}><b>{SHORT[k]}</b> {say(k)}</span>)}{marks.ticket ? <span><i data-ticket /> {say('markTicket')}</span> : null}{marks.agreed ? <span><i data-agreed /> {say('markAgreed')}</span> : null}<span><i data-picked /> {say('markPicked')}</span></p>
  </div>;
}
export function BerthCheck({ berths, say }: { berths: readonly BerthInfo[]; say: Say }) {
  const [n, setN] = useState(''), b = berths.find((x) => x.number === Number(n));
  return <div className="field"><label htmlFor="berth-check">{say('berthCheck')}</label><input id="berth-check" type="number" inputMode="numeric" min={1} value={n} onChange={(e) => setN(e.target.value)} /><output htmlFor="berth-check">{n && (b ? say('berthAnswer', { n: b.number, k: say(b.kind), b: b.bay }) : say('berthUnknown', { n }))}</output></div>;
}
