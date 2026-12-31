import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { decision, judge, laterRider, threeWay, trap, tunnel, type Row, type Shown, type Side } from '@berthswap/showcase';
import { applyLook, loadLook } from './look.ts';
import './styles.css';

/** The public showcase. Everything is worked out in this browser, by the same engine and checker as the full demo. No server is needed. */
const LEAD: Record<string, [string, string]> = {
  D02: ['Three people who cannot swap in pairs', 'A wants B’s berth, B wants C’s, and C wants A’s. No two of them want each other’s.'], D03: ['The easy answer gets in the way', 'A and B could swap right now. But then a better circle of four is lost.'],
  D04: ['Someone gets on later', 'B leaves halfway, and C has already booked that berth for the rest of the trip.'], D08: ['Yes, said in a tunnel', 'A agrees without a signal, and the plan changes before the message gets out.'],
};
const Seats = ({ rows, stops, label }: { rows: readonly Row[]; stops: readonly string[]; label: string }) => <div className="scroll" tabIndex={0} role="region" aria-label={label}><table><thead><tr><th scope="col">Berth</th>{stops.slice(0, -1).map((s, i) => <th scope="col" key={i}>{s.replace('Station ', '')} to {stops[i + 1]!.replace('Station ', '')}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={r.berth}><th scope="row">{r.berth}</th>{r.legs.map((l, i) => <td key={i} data-clash={l.length > 1 || undefined}>{l.length > 1 ? <b>{l.join(' and ')}: clash</b> : l[0] ?? 'free'}</td>)}</tr>)}</tbody></table></div>;
function Panel({ of, s, stops, after }: { of: string; s: Side; stops: readonly string[]; after: boolean }) {
  return <section className="box" data-testid="side"><h3>{s.title}</h3><p>{s.note}</p><p className="big">{after ? `${s.helped} helped` : 'Before'}</p><Seats rows={after ? s.after : s.before} stops={stops} label={`${of}: ${s.title}, ${after ? 'after' : 'before'}`} />{after && (s.swaps.length ? <ul>{s.swaps.map((x) => <li key={x}>{x}</li>)}</ul> : <p>Nobody swaps. Everyone keeps their berth.</p>)}{after && s.clashes > 0 && <p className="error">Two people in one berth on {s.clashes} parts of the trip.</p>}</section>;
}
function Play({ make }: { make(): Shown | Promise<Shown> }) {
  const [c, setC] = useState<Shown | null>(null), [at, setAt] = useState(0), last = c?.steps ? c.steps.length : 1;
  const again = async () => { setAt(0); setC(await make()); };
  useEffect(() => { void again(); }, []);
  if (!c) return <p role="status">Working it out…</p>;
  const [title, lead] = LEAD[c.id]!;
  return <article className="stack" data-testid={c.id}><h2>{title}</h2><p>{lead}</p><p className="small">{c.wants.join('. ')}.</p>
    <div className="row"><button className="main" disabled={at >= last} onClick={() => setAt(at + 1)}>{c.steps ? 'Next step' : 'Work it out'}</button><button disabled={at === 0} onClick={() => void again()}>Replay this case</button></div>
    {c.sides && <div className="pair" aria-live="polite">{c.sides.map((s) => <Panel key={s.title} of={title} s={s} stops={c.stops} after={at > 0} />)}</div>}
    {c.steps && <ol className="stops" aria-live="polite">{c.steps.slice(0, at).map((s, i) => <li key={i} data-mine={i === at - 1 || undefined}><b>{s.what}</b><br />On the phone: {s.shown}<br /><span className="small">On the server: {s.server}</span></li>)}</ol>}
    {at >= last && <div className="scroll" tabIndex={0} role="region" aria-label={`${title}: expected and actual`}><table data-testid="verdict"><thead><tr><th scope="col">Expected, written by hand beforehand</th><th scope="col">Actual, worked out just now</th><th scope="col">Same?</th></tr></thead><tbody><tr><td>{c.expected.replace(/\br(\d)\b/g, 'berth $1').replace('R1 refuses', 'The normal rule refuses')}</td><td>{c.actual}</td><td><b>{c.matches ? 'Yes' : 'No'}</b></td></tr></tbody></table></div>}</article>;
}
function Certificates() {
  const [text, setText] = useState(''), v = text ? judge(text) : null;
  return <section className="box" data-testid="certificate"><h2>Do not take our word for it</h2><p>Every decision can be saved with its proof and checked by separate code that shares nothing with the engine. Load one, change any number in it, and check again.</p><div className="row"><button onClick={() => setText(JSON.stringify(decision('D03'), null, 1))}>Load the decision for the second case</button><button disabled={!text} onClick={() => setText('')}>Clear</button></div>
    <div className="field"><label htmlFor="certificate">The decision</label><textarea id="certificate" spellCheck={false} rows={8} value={text} onChange={(e) => setText(e.target.value)} /></div>{v && <p role="status" className={v.valid ? 'hint' : 'error'}>{v.valid ? (v.proof === 'PROVED_HERE' ? 'Valid. The file itself proves that nobody could help more people.' : 'Valid. Only a new search could show that it is the best.') : 'Refused. Something in it does not add up.'}</p>}</section>;
}
const HOME = import.meta.env.MODE === 'showcase' ? 'https://github.com/sandeep-rout-dev/BERTHSWAP' : '/';
function Showcase() {
  return <><header><div><b>BerthSwap</b><br /><strong data-testid="simulation">Simulation: not a railway service</strong></div></header><main><h1>Swapping train berths, only if everyone agrees</h1><p>Four small puzzles with made-up riders. Your browser solves each one now, with the same engine as the full demo.</p>
    <Play make={threeWay} /><Play make={trap} /><Play make={laterRider} /><Play make={tunnel} /><Certificates />
    <section className="stack"><h2>What this does not show</h2><ul><li>Real passengers. Every rider, train and wish here is invented.</li><li>Any connection to a railway. A swap here changes no ticket and gives nobody a right to a berth.</li><li>Whether enough people would use it. In tests with made-up trains, one rider in twenty asking was usually too few.</li></ul></section><p><a href={HOME}>{HOME === '/' ? 'Go to the full demo' : 'See the code, the results and the limits'}</a></p></main></>;
}
applyLook({ ...loadLook(), lang: 'en' }, false);
createRoot(document.getElementById('app')!).render(<Showcase />);
