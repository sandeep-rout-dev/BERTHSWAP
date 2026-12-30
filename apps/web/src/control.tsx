import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Reply } from '@berthswap/client';
import d01 from '../../../fixtures/D01.json' with { type: 'json' };
import d02 from '../../../fixtures/D02.json' with { type: 'json' };
import d03 from '../../../fixtures/D03.json' with { type: 'json' };
import d06 from '../../../fixtures/D06.json' with { type: 'json' };
import d15 from '../../../fixtures/D15.json' with { type: 'json' };
import { ask, send } from './connection.ts';
import { applyLook, loadLook } from './look.ts';
import { KINDS, writeTicket } from '@berthswap/passenger';
import './styles.css';

/** The practice control room: makes demo trains, hands out rider links and plays the parts nobody else is playing. English only, like the staff tools. */
interface Rider { label: string; reference: string; code: string }
interface Demo { sample: string; scenario: string; runId: string; staff: Record<string, string>; riders: Rider[] }
interface Review { id: string; version: number; digest: string; state: string }
const SAMPLES = [
  ['D01', 'Two riders swap', 'Asha has the lower berth and wants the middle one. Dev has the middle one and wants the lower one.', { case: 'D01' }],
  ['D02', 'Three riders in a circle', 'No two of them can swap directly, but all three can together.', { case: 'D02', policy: { maxLoop: 4 } }],
  ['D06', 'A group and two tied swaps', 'A and B can start a group. A wants berth 3, B wants 4, C wants 1 and D wants 2. Both swaps happen together, or neither does.', { case: 'D06', policy: { maxLoop: 4 } }],
  ['D03', 'For the operator: five riders', 'Let the computer play all five, then open the practice operator and optimize. Matching by itself is off.', { case: 'D03', policy: { auto: false, maxLoop: 4 } }],
  ['D15', 'Nobody compatible', 'Shows what a rider sees when there is no swap for them.', { case: 'D15' }],
  ['BUSY', 'A busy coach', 'Forty made-up riders in one 72-berth coach, for the board and for choices.', { seed: 'control-room', riders: 40, policy: { maxLoop: 4 } }],
] as const;
const CASES = [d01, d02, d03, d06, d15];
const STAFF = [['reviewer', 'checks plans and handles changes that go wrong.'], ['moderator', 'answers reports without seeing who sent them.'], ['operator', 'pauses the train, changes it and optimizes the coach.'], ['auditor', 'reads the record and can change nothing.']] as const;
const KEEP = 'berthswap-control';
const load = (): Demo | null => { try { return JSON.parse(sessionStorage.getItem(KEEP) ?? 'null') as Demo | null; } catch { return null; } };
const link = (d: Demo, r: Rider) => `${location.origin}/#/join/${d.scenario}/${r.reference}/${r.code}`;
const change = (token: string, method: 'POST', path: string, body: object, extra: Record<string, string> = {}) => send({ method, path, token, headers: { 'idempotency-key': crypto.randomUUID(), ...extra }, body });
const read = async <T,>(token: string, path: string) => { const r = await send({ method: 'GET', path, token, headers: {} }); return r.status === 200 ? (r.body as T) : null; };

/** Signs in as one rider and asks for what the case says they want. */
async function enter(d: Demo, r: Rider): Promise<string> {
  const contact = `demo-${crypto.randomUUID().slice(0, 13)}`, at = { scenario: d.scenario, contact }, must = (x: Reply) => { if (x.status >= 300) throw new Error('refused'); return x.body; };
  must(await ask('POST', '/auth/otp', at));
  const { code } = must(await ask('GET', `/demo/otp-inbox?scenario=${d.scenario}&contact=${contact}`)) as { code: string };
  const { token } = must(await ask('POST', '/auth/verify', { ...at, code })) as { token: string };
  const { journeyId } = must(await change(token, 'POST', '/journey-claims', { reference: r.reference, code: r.code })) as { journeyId: string };
  const c = CASES.find((x) => x.id === d.sample), seats = c?.charts[0]?.chart.allocations ?? [], berths = (c?.wants ?? []).filter(([from]) => from === r.label).flatMap(([, to]) => seats.find((a) => a.holder === `rider-${to}`)?.berthNumber ?? []);
  const mine = (await read<{ ticket: { kind: string | null } }>(token, `/journeys/${journeyId}/timeline`))?.ticket.kind;
  // Refused when this rider already has a request or cannot swap, which is fine here.
  await change(token, 'POST', '/requests', { journeyId, publish: true, wish: berths.length ? { berths } : { berth: { kinds: KINDS.filter((k) => k !== mine), level: 'REQUIRED' } } });
  return token;
}
/** Says yes to everything, as a very agreeable rider would. */
async function play(token: string): Promise<void> {
  const list = await read<{ plans: { id: string }[] }>(token, '/plans');
  for (const { id } of list?.plans.slice(-3) ?? []) {
    const p = await read<{ version: number; digest: string; runRevision: number; state: string; myDecision: string | null; ready: boolean; handover?: { myReport: string } }>(token, `/plans/${id}`), match = p ? { 'if-match': `"${p.version}"` } : {};
    if (!p) continue;
    if (['PROPOSED', 'PARTIALLY_ACCEPTED'].includes(p.state) && !p.myDecision) await change(token, 'POST', `/plans/${id}/decisions`, { decision: 'accept', planDigest: p.digest, seenRunRevision: p.runRevision }, match);
    else if (p.state === 'READY_CHECK' && !p.ready) await change(token, 'POST', `/plans/${id}/readiness`, { planDigest: p.digest }, match);
    else if (p.state === 'HANDOVER_PENDING' && p.handover?.myReport === 'UNKNOWN') await change(token, 'POST', `/plans/${id}/handover-reports`, { report: 'MOVED' });
  }
}

/** Makes a demo ticket on this device, for trying the import. It holds the reference but never the personal code. */
async function ticket(d: Demo, r: Rider): Promise<void> {
  const c = CASES.find((x) => x.id === d.sample)?.charts[0]?.chart, a = c?.allocations.find((x) => x.bookingReference === r.reference), file = writeTicket({ scenario: d.scenario, train: c?.run.serviceNumber ?? 'D9001', date: c?.run.originDate ?? '2027-01-10', from: a && c ? c.route[a.board]!.stationName : 'Amberpur', to: a && c ? c.route[a.alight]!.stationName : 'Fernpalli', riders: [{ reference: r.reference, berth: a?.berthNumber ? `F1-${a.berthNumber}` : 'none' }] });
  const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([file as Uint8Array<ArrayBuffer>], { type: 'application/pdf' })); link.download = `demo-ticket-${r.label}.pdf`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

function Control() {
  const [demo, setDemo] = useState<Demo | null>(load), [error, setError] = useState(''), [busy, setBusy] = useState(false), [played, setPlayed] = useState<readonly string[]>([]), [auto, setAuto] = useState(false), [copied, setCopied] = useState(''), [moving, setMoving] = useState(false);
  const tokens = useRef(new Map<string, string>()), autoNow = useRef(auto);
  autoNow.current = auto;
  const make = async (sample: string, input: object) => {
    setBusy(true); setError('');
    try {
      const r = await ask('POST', '/demo/sessions', input);
      if (r.status !== 201) throw new Error('refused');
      const d = { ...(r.body as Omit<Demo, 'sample'>), sample };
      sessionStorage.setItem(KEEP, JSON.stringify(d)); tokens.current.clear(); setPlayed([]); setMoving(false); setDemo(d);
    } catch { setError('The demo could not be made. Check that the server is running, then try again.'); }
    setBusy(false);
  };
  const review = useCallback(async (d: Demo, q: Review) => { await change(d.staff['reviewer']!, 'POST', `/reviews/${q.id}/decision`, { version: q.version, planDigest: q.digest, decision: 'APPROVE', reason: 'Decided in the practice control room' }); }, []);
  const look = useCallback(async (d: Demo) => {
    if (!autoNow.current) return;
    for (const x of (await read<{ queue: Review[] }>(d.staff['reviewer']!, '/reviews'))?.queue ?? []) if (x.state === 'STAFF_REVIEW_PENDING') await review(d, x);
  }, [review]);
  useEffect(() => {
    if (!demo) return;
    let over = false, timer = 0;
    const round = async () => {
      try {
        for (const label of played) { if (over) return; const r = demo.riders.find((x) => x.label === label)!; if (!tokens.current.has(label)) tokens.current.set(label, await enter(demo, r)); await play(tokens.current.get(label)!); }
        await look(demo); setError('');
      } catch { if (!over) setError('Something did not get through. Trying again.'); }
      if (!over) timer = window.setTimeout(round, 2000);
    };
    void round();
    return () => { over = true; clearTimeout(timer); };
  }, [demo, played, look]);
  const shown = demo?.riders.slice(0, 6) ?? [], sample = SAMPLES.find(([id]) => id === demo?.sample), name = (r: Rider) => r.label.charAt(0).toUpperCase() + r.label.slice(1);
  return <><header><strong>Simulation: not a railway service</strong></header><main>
    <h1>Practice control room</h1><p>Make a made-up train, then open it as one of its riders. For two people, send a second rider’s link to another browser or a private window. One browser window is one rider.</p>
    <section className="stack"><h2>1. Choose a sample</h2><div className="pair">{SAMPLES.map(([id, title, about, input]) => <div key={id} className="box"><h3>{title}</h3><p>{about}</p><div><button className={demo ? '' : 'main'} disabled={busy} onClick={() => void make(id, input)}>{demo?.sample === id ? 'Start this again' : 'Start'}</button></div></div>)}</div>{error && <p className="error" role="alert">{error}</p>}</section>
    {demo && <><section className="stack"><h2>2. Open a rider: {sample?.[1]}</h2><ul className="plain">{shown.map((r) => <li key={r.label} className="box" data-testid="rider"><h3>Rider {name(r)}</h3><div className="row">{!played.includes(r.label) && <a className="button main" href={link(demo, r)} target="_blank" rel="noopener">Open as {name(r)}</a>}<button onClick={() => void navigator.clipboard.writeText(link(demo, r)).then(() => setCopied(r.label), () => setError('Copying is not allowed here. Open the link and copy it from there.'))}>{copied === r.label ? 'Copied' : 'Copy link'}</button><button onClick={() => void ticket(demo, r)}>Demo ticket file</button></div><p className="small">Personal code: {r.code}</p><label><input type="checkbox" checked={played.includes(r.label)} onChange={(e) => setPlayed(e.target.checked ? [...played, r.label] : played.filter((x) => x !== r.label))} />Let the computer play {name(r)}</label></li>)}</ul>
      {demo.riders.length > shown.length && <div><button disabled={played.length > 6} onClick={() => setPlayed([...new Set([...played, ...demo.riders.slice(6, 26).map((r) => r.label)])])}>Let the computer play twenty more riders</button></div>}</section>
      <section className="stack"><h2>3. Practice staff</h2><p>In this demo a reviewer checks each plan after everyone has agreed. That is a rule of the demo, not of the railway. Open a role in its own tab, or let the computer approve.</p><label><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />Approve plans for me</label>
        <div className="row"><button onClick={() => void change(demo.staff['operator']!, 'POST', `/runs/${demo.runId}/travel`, { speed: 60 }).then((r) => setMoving(r.status === 200))}>Start the train</button><span role="status">{moving ? 'The train is moving: one second is one minute.' : ''}</span></div>
        <div className="row">{STAFF.map(([role]) => <a key={role} className="button" href={`/staff#/enter/${demo.staff[role]}`} target="_blank" rel="noopener">Open as practice {role}</a>)}</div><ul>{STAFF.map(([role, about]) => <li key={role}><b>{role.charAt(0).toUpperCase() + role.slice(1)}:</b> {about}</li>)}</ul></section></>}
    <p><a href="/">Back to the website</a></p></main></>;
}
applyLook({ ...loadLook(), lang: 'en' }, false);
createRoot(document.getElementById('app')!).render(<Control />);
