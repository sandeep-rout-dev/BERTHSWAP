import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { send } from './connection.ts';
import { applyLook, loadLook } from './look.ts';
import './styles.css';

/** The practice staff workspace. Every role here is simulated. English only, and kept apart from the passenger pages. */
type Role = 'reviewer' | 'moderator' | 'operator' | 'auditor';
interface Item { ref: string; kind: string; state: string; minutes: number; minutesLeft: number | null; owner: string | null; notes: number; missing?: number; number?: string; about?: string }
interface Desk { role: Role; run: { id: string; mode: 'OPEN' | 'PAUSED' | 'FROZEN'; revision: number; train: string; originDate: string; coaches: { id: string; name: string }[]; stops: string[] }; items: Item[] }
type Done = { ok: true; body: any } | { ok: false; text: string };
interface Staff { desk: Desk; online: boolean; read<T>(path: string): Promise<T | null>; act(path: string, body: object, headers?: Record<string, string>): Promise<Done> }

const KEEP = 'berthswap-staff';
const KINDS: Record<string, [string, string]> = {
  REVIEW: ['Waiting for review', 'Everyone has accepted. Check the plan and decide.'], ENDING: ['About to end', 'This offer ends in a few minutes. Nothing is needed from you.'], NO_REPORT: ['No word yet', 'Agreed, but not everyone has said whether they moved.'],
  BROKEN: ['A plan that broke', 'It ended before anything changed. You can look for a replacement.'], TROUBLE: ['Someone needs help', 'A change did not go smoothly. Nobody is moved back by the system.'], TRAIN_CHANGED: ['Ended by a train change', 'The train changed, so this plan was stopped.'], REPORT: ['New report', 'A rider asked for help.'], APPEAL: ['Appeal', 'The rider disagrees with how a case was closed.'],
};
const PROBLEMS: Record<string, string> = { TRAIN_CHANGED: 'The train has changed since this plan was made.', MEMBERSHIP: 'Someone in it no longer has access to their journey.', REQUEST: 'Someone changed or withdrew their request.', SEATING: 'Someone is no longer in the berth this plan expects.' };
const REPORTS: Record<string, string> = { MOVED: 'Says they moved', NOT_MOVED: 'Says they have not moved', NEEDS_HELP: 'Asked for help', UNKNOWN: 'No word: unknown' };
const ABOUT: Record<string, string> = { HANDOVER: 'A change that went wrong', COERCION: 'Pressed to agree', HARASSMENT: 'Bothered by someone', SAFETY: 'Does not feel safe', LOST_PROPERTY: 'Lost something', OTHER: 'Something else' };
const REJECT = ['The plan no longer fits the train', 'Too little time before the next stop', 'Someone may have been pressed to agree', 'Another plan serves these riders better'];
const PLAIN: Record<string, string> = {
  PROPOSED: 'Suggested, no answers yet', PARTIALLY_ACCEPTED: 'Some have accepted', ALL_PASSENGERS_ACCEPTED: 'Everyone accepted', STAFF_REVIEW_PENDING: 'Waiting for review', READY_CHECK: 'Approved, waiting for everyone to be ready', HANDOVER_PENDING: 'Agreed, people are moving', DISPUTED: 'Someone needs help', STALE: 'Stopped, no longer valid', EXPIRED: 'Ran out of time', WITHDRAWN: 'Stopped by a rider', DECLINED: 'Stopped by a rider',
  PROPOSE: 'Suggested to the riders', ACCEPT: 'Accepted', ACCEPT_LAST: 'Accepted, the last one', NEEDS_REVIEW: 'Sent for review', NO_REVIEW: 'No review needed', REVIEW_APPROVE: 'Approved', REVIEW_REJECT: 'Rejected', OPEN_READINESS: 'Asked if everyone is ready', READY: 'Ready', COMMIT: 'Berths changed together', BEGIN_HANDOVER: 'People may move', ALL_MOVED: 'Everyone moved', PROBLEM: 'Trouble, help opened', REPORT: 'Reported on the move', DECLINE: 'Kept their berth', WITHDRAW: 'Took back their yes', EXPIRE: 'Time ran out', GO_STALE: 'Stopped, no longer valid',
  OPENED_FULL_PLAN: 'Opened the full plan', REPAIR: 'Sent a replacement', OPTIMIZE: 'Worked out the best choice', OPTIMIZE_SEND: 'Sent the best choice as suggestions', REJECTED: 'Rejected', DESK_TAKE: 'Took it on', DESK_RELEASE: 'Handed it back', DESK_DONE: 'Put it away', RESOLVE_CASE: 'Closed the case', EXPORT_CASE: 'Made a copy without identities', APPEAL: 'Appealed', RECEIVED: 'Open', APPEALED: 'Appealed, open again',
};
const words = (s: string) => { if (PLAIN[s]) return PLAIN[s]; const t = s.toLowerCase().replaceAll('_', ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const route = () => location.hash.replace(/^#\/?/, '').split('/');

/** The link from the control room carries the role's key. It leaves the address bar at once and lives only in this tab. */
function takeKey(): string | null {
  const [area, key] = route();
  if (area === 'enter' && key) { sessionStorage.removeItem(LAST); sessionStorage.setItem(KEEP, key); history.replaceState(null, '', '#/'); }
  return sessionStorage.getItem(KEEP);
}

function useStaff(token: string | null) {
  const [desk, setDesk] = useState<Desk | null>(null), [online, setOnline] = useState(true), [over, setOver] = useState(token === null), keys = useRef(new Map<string, string>());
  const read = useCallback(async <T,>(path: string): Promise<T | null> => { try { const r = await send({ method: 'GET', path, token, headers: {} }); setOnline(true); if (r.status === 401) setOver(true); return r.status === 200 ? (r.body as T) : null; } catch { setOnline(false); return null; } }, [token]);
  const look = useCallback(async () => { const d = await read<Desk>('/staff/desk'); if (d) setDesk(d); }, [read]);
  const act = useCallback(async (path: string, body: object, headers: Record<string, string> = {}): Promise<Done> => {
    // The same action again after a lost answer uses the same key, so it can only happen once.
    const what = `${path} ${JSON.stringify([body, headers])}`, key = keys.current.get(what) ?? crypto.randomUUID();
    keys.current.set(what, key);
    try {
      const r = await send({ method: 'POST', path, token, headers: { 'idempotency-key': key, ...headers }, body });
      keys.current.delete(what); setOnline(true); await look();
      return r.status < 300 ? { ok: true, body: r.body } : { ok: false, text: (r.body as { message?: { en: string } }).message?.en ?? 'That did not work. Nothing was changed.' };
    } catch { setOnline(false); return { ok: false, text: 'No answer came back. It is safe to try again.' }; }
  }, [token, look]);
  useEffect(() => { if (over) return; let timer = 0, stop = false; const round = async () => { await look(); if (!stop) timer = window.setTimeout(round, document.hidden ? 15_000 : 3000); }; void round(); return () => { stop = true; clearTimeout(timer); }; }, [look, over]);
  return { desk, online, over, read, act };
}

const Title = ({ children }: { children: ReactNode }) => { const r = useRef<HTMLHeadingElement>(null); useEffect(() => { if (document.body.dataset['moved']) r.current?.focus(); }, []); return <h1 ref={r} tabIndex={-1}>{children}</h1>; };
const Problem = ({ text }: { text: string }) => (text ? <p className="error" role="alert">{text}</p> : null);
function Reason({ id, label, presets, value, onChange }: { id: string; label: string; presets?: readonly string[]; value: string; onChange(v: string): void }) {
  return <div className="field"><label htmlFor={id}>{label}</label><input id={id} size={40} maxLength={200} value={value} list={presets && `${id}-list`} onChange={(e) => onChange(e.target.value)} />{presets && <datalist id={`${id}-list`}>{presets.map((p) => <option key={p} value={p} />)}</datalist>}</div>;
}
const submit = (f: () => Promise<void> | void) => (e: FormEvent) => { e.preventDefault(); void f(); };

function Queue({ s }: { s: Staff }) {
  const [kind, setKind] = useState(''), [mine, setMine] = useState(false), me = `staff-${s.desk.role}`, all = s.desk.items, shown = all.filter((x) => (!kind || x.kind === kind) && (!mine || x.owner === me));
  return <><Title>Queue</Title>
    <div className="row"><div className="field"><label htmlFor="kind">Show</label><select id="kind" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Everything ({all.length})</option>{[...new Set([...all.map((x) => x.kind), ...(kind ? [kind] : [])])].map((k) => <option key={k} value={k}>{KINDS[k]?.[0]} ({all.filter((x) => x.kind === k).length})</option>)}</select></div><label><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />Only what I am handling</label></div>
    {!shown.length ? <section className="empty"><h2>{all.length ? 'Nothing matches these filters' : 'Nothing is waiting'}</h2><p>{all.length ? 'Change the filters to see the rest.' : 'New items appear here by themselves.'}</p></section>
      : <ul className="plain">{shown.map((x) => <li key={x.ref} className="box" data-testid="item"><h2>{KINDS[x.kind]?.[0] ?? words(x.kind)}{x.number && ` · ${x.number}`}</h2><p>{x.about && x.kind !== 'TROUBLE' ? `${ABOUT[x.about]}. ` : ''}{KINDS[x.kind]?.[1]}{x.missing ? ` Missing: ${x.missing}.` : ''}</p>
        <p className="small">Waiting {x.minutes} min{x.minutesLeft !== null && ` · ${x.minutesLeft} min left`} · {x.owner ? (x.owner === me ? 'You are handling it' : 'Someone else is handling it') : 'Nobody is handling it'} · {x.notes} note{x.notes === 1 ? '' : 's'}</p>
        <div className="row"><a className="button main" href={`#/${s.desk.role === 'reviewer' ? 'plan' : 'case'}/${x.ref}`}>Open</a><Owner s={s} x={x} />{(x.kind === 'TRAIN_CHANGED' || x.kind === 'BROKEN') && <button disabled={!s.online} onClick={() => void s.act(`/staff/desk/${x.ref}`, { action: 'DONE' })}>Seen, put away</button>}</div></li>)}</ul>}</>;
}
function Owner({ s, x }: { s: Staff; x: Item }) {
  const me = `staff-${s.desk.role}`;
  if (x.owner && x.owner !== me) return null;
  return <button disabled={!s.online} onClick={() => void s.act(`/staff/desk/${x.ref}`, { action: x.owner ? 'RELEASE' : 'TAKE' })}>{x.owner ? 'Hand back' : 'I will handle this'}</button>;
}
interface Entry { kind: string; at: string; by: string; text: string; version: number | null; reason: string | null }
function Record({ s, id }: { s: Staff; id: string }) {
  const [all, setAll] = useState<Entry[] | null>(null), [text, setText] = useState(''), [problem, setProblem] = useState(''), { read } = s, sign = JSON.stringify(s.desk.items.find((x) => x.ref === id) ?? null);
  const load = useCallback(async () => { const r = await read<{ entries: Entry[] }>(`/staff/desk/${id}/history`); if (r) setAll(r.entries); }, [read, id]);
  useEffect(() => { void load(); }, [load, sign]);
  return <section className="box"><h2>Notes and history</h2><form className="stack" onSubmit={submit(async () => { const r = await s.act(`/staff/desk/${id}/notes`, { text: text.trim() }); setProblem(r.ok ? '' : r.text); if (r.ok) { setText(''); await load(); } })}><div className="field"><label htmlFor="note">Add a note. No names, numbers or health details. Notes cannot be changed later.</label><input id="note" size={40} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} /></div><div><button disabled={!text.trim() || !s.online}>Add note</button></div></form><Problem text={problem} />
    {!all ? <p role="status">Loading…</p> : <ol className="stops plain" data-testid="history">{all.map((e, i) => <li key={i} data-mine={e.kind === 'NOTE' || undefined}><b>{e.kind === 'NOTE' ? 'Note' : words(e.text)}</b> <span className="small">{time(e.at)}, {e.by}{e.version ? `, version ${e.version}` : ''}</span>{e.kind === 'NOTE' && <p>{e.text}</p>}{e.reason && <p>{e.reason}</p>}</li>)}</ol>}</section>;
}

interface Leg { ticket: string[]; now: string[]; after: string[]; collision: boolean; getsOn: string[] }
interface PlanView { id: string; version: number; digest: string; state: string; expiresAt: string; better: number; stops: string[]; problems: string[]; berths: { berth: number; coach: string; legs: Leg[] }[]; alternatives: { participants: string[]; riders: string[]; people: number }[]; members: { journeyId: string; label: string; from: string; to: string; board: number; alight: number; decision: string | null; ready: boolean; report: string }[] }
interface Dry { possible: boolean; people?: number; better?: number; alsoEnds?: number; moves?: { from: number; to: number }[] }
function PlanPage({ s, id }: { s: Staff; id: string }) {
  const [p, setP] = useState<PlanView | null>(null), [why, setWhy] = useState(''), [leg, setLeg] = useState(0), [reason, setReason] = useState(''), [problem, setProblem] = useState(''), [tried, setTried] = useState<{ key: string; dry: Dry; participants: string[] } | null>(null), item = s.desk.items.find((x) => x.ref === id);
  const open = async () => { const r = await s.act(`/staff/plans/${id}/view`, { reason: why.trim() }); if (r.ok) { setP(r.body as PlanView); setProblem(''); setTried(null); } else setProblem(r.text); };
  const decide = async (decision: 'APPROVE' | 'REJECT' | 'SUGGEST', participants?: string[]) => { const r = await s.act(`/reviews/${id}/decision`, { version: p!.version, planDigest: p!.digest, decision, reason: reason.trim(), ...(participants && { participants }) }); if (r.ok) setReason(''); await open(); setProblem(r.ok ? '' : r.text); };
  if (!p) return <><Title>Open a plan</Title><form className="box" onSubmit={submit(open)}><p>A full plan shows where people sit, so opening it is recorded with your reason.</p><Reason id="why" label="Why are you opening it?" presets={['It is in my queue', 'A rider asked for help', 'Checking an earlier decision']} value={why} onChange={setWhy} /><div><button className="main" disabled={why.trim().length < 3 || !s.online}>Open the plan</button></div></form><Problem text={problem} /></>;
  // The queue is fresher than what was opened. If it moved on, the old view may not be used to decide.
  const moved = item !== undefined && item.state !== p.state, waiting = p.state === 'STAFF_REVIEW_PENDING' && !moved, ready = reason.trim().length > 0 && s.online, stretch = `${p.stops[leg]} to ${p.stops[leg + 1]}`;
  const live = ['PROPOSED', 'PARTIALLY_ACCEPTED', 'STAFF_REVIEW_PENDING', 'READY_CHECK'].includes(p.state), said = ['HANDOVER_PENDING', 'DISPUTED', 'COMPLETED'].includes(p.state);
  return <><Title>Plan, version {p.version}</Title><p data-testid="state"><b>{words(p.state)}</b>{live && `, ends ${time(p.expiresAt)}`}. {p.members.length} riders, {p.better} better off.</p>
    <div className="row"><button onClick={() => void open()} disabled={!s.online}>Look again</button>{item && <Owner s={s} x={item} />}</div>{moved && <p className="hint" role="alert">This plan has moved on. Look again before deciding.</p>}<Problem text={problem} />
    {p.problems.length > 0 && <section className="hint" data-testid="problems"><h2>This plan cannot go ahead</h2><ul>{p.problems.map((x) => <li key={x}>{PROBLEMS[x] ?? `The separate checker refused it: ${words(x)}.`}</li>)}</ul></section>}
    <section className="box"><h2>Who sits where</h2><div className="field"><label htmlFor="leg">Part of the trip</label><input id="leg" type="range" min={0} max={p.stops.length - 2} value={leg} aria-valuetext={stretch} onChange={(e) => setLeg(Number(e.target.value))} /><output htmlFor="leg" data-testid="stretch"><b>{stretch}</b></output></div>
      <div className="scroll" tabIndex={0} role="region" aria-label="Who sits where"><table data-testid="compare"><thead><tr><th scope="col">Berth</th><th scope="col">On the ticket</th><th scope="col">Now, in the demo</th><th scope="col">{said ? 'Agreed' : 'After this plan'}</th><th scope="col">Look out for</th></tr></thead><tbody>{p.berths.map((b) => { const l = b.legs[leg]!, who = (x: string[]) => x.join(' and ') || 'Nobody'; return <tr key={`${b.coach}-${b.berth}`} data-changed={l.collision || undefined}><th scope="row">{b.coach}, {b.berth}</th><td>{who(l.ticket)}</td><td>{who(l.now)}</td><td>{who(l.after)}</td><td>{l.collision && <b>Two people in one berth. </b>}{l.getsOn.length ? `${who(l.getsOn)} gets on at ${p.stops[leg]}` : l.collision ? '' : 'Nothing'}</td></tr>; })}</tbody></table></div></section>
    <section className="box"><h2>Riders</h2><div className="scroll" tabIndex={0} role="region" aria-label="Riders"><table data-testid="riders"><thead><tr><th scope="col">Rider</th><th scope="col">Change</th><th scope="col">Trip</th><th scope="col">Answer</th>{said && <th scope="col">After the change</th>}</tr></thead><tbody>{p.members.map((m) => <tr key={m.label}><th scope="row">{m.label}</th><td>Berth {m.from.split('-').at(-1)} to {m.to.split('-').at(-1)}</td><td>{p.stops[m.board]} to {p.stops[m.alight]}</td><td>{m.decision ? words(m.decision) : 'No answer yet'}{m.ready ? ', ready' : ''}</td>{said && <td>{REPORTS[m.report]}</td>}</tr>)}</tbody></table></div></section>
    {live && <form className="box" onSubmit={(e) => e.preventDefault()}><h2>Decide</h2><p>Approving is a rule of this demo, not of the railway. It applies to version {p.version} only.</p><Reason id="reason" label="Reason, kept in the record" presets={REJECT} value={reason} onChange={setReason} />
      <div className="row"><button className="main" disabled={!waiting || p.problems.length > 0 || !ready} onClick={() => void decide('APPROVE')}>Approve this version</button><button className="bad" disabled={!waiting || !ready} onClick={() => void decide('REJECT')}>Reject it</button></div>{!waiting && !moved && <p className="small">It can be approved once everyone has accepted.</p>}
      <h3>Other combinations</h3>{!p.alternatives.length ? <p>There is no other possible swap for these riders.</p> : <ul className="plain">{p.alternatives.map((a) => { const key = a.participants.join(); return <li key={key} className="row" data-testid="alternative"><span>{a.riders.join(', then ')}</span><button disabled={!s.online} onClick={() => void s.act(`/staff/plans/${id}/dry`, { participants: a.participants }).then((r) => { if (r.ok) setTried({ key, dry: r.body as Dry, participants: a.participants }); else setProblem(r.text); })}>Try it without saving</button></li>; })}</ul>}
      {tried && <div className="hint" role="status" data-testid="dry">{tried.dry.possible ? <><p>Possible. {tried.dry.people} people, {tried.dry.better} better off (this plan: {p.members.length} and {p.better}). {tried.dry.moves!.map((m) => `Berth ${m.from} to ${m.to}`).join(', ')}.{tried.dry.alsoEnds ? ` It would also end ${tried.dry.alsoEnds} other open plan${tried.dry.alsoEnds === 1 ? '' : 's'}.` : ''} Everybody would have to agree again.</p><button disabled={!ready} onClick={() => void decide('SUGGEST', tried.participants)}>Suggest this instead</button></> : <p>No longer possible.</p>}</div>}</form>}
    {['DECLINED', 'WITHDRAWN', 'EXPIRED', 'STALE', 'REJECTED'].includes(p.state) && <Repair s={s} id={id} />}
    {p.state === 'DISPUTED' && <p className="hint">Each rider’s own words stand side by side. Nobody is moved back, and a new change needs a new plan with new answers. A moderator closes the case with a note.</p>}
    <Record s={s} id={id} /></>;
}

interface Shown { people: number; better: number; from: string; to: string; moves: { from: number; to: number; better: boolean }[]; tied: number | null }
/** One swap in berths, never in names. */
const Moves = ({ x }: { x: Shown }) => <><p>{x.people} people, {x.better} better off, {x.from} to {x.to}.{x.tied !== null && ' Tied to another swap for a group: both or neither.'}</p><ul>{x.moves.map((m) => <li key={m.from}>Berth {m.from} to {m.to}: {m.better ? 'fits their wishes better' : 'offered to help'}</li>)}</ul></>;
interface RepairData { possible: boolean; mark?: string; untouched: number; helped?: number; proven?: boolean; swaps?: Shown[] }
/** Looks for something new. The broken plan stays ended, and nobody's earlier yes is used again. */
function Repair({ s, id }: { s: Staff; id: string }) {
  const [r, setR] = useState<RepairData | null>(null), [text, setText] = useState(''), [problem, setProblem] = useState(''), rest = (n: number) => `${n} other open plan${n === 1 ? ' is' : 's are'} not touched.`;
  const look = async () => { setText(''); const x = await s.act(`/staff/plans/${id}/repair`, {}); setProblem(x.ok ? '' : x.text); if (x.ok) setR(x.body as RepairData); }, send = async () => { const x = await s.act(`/staff/plans/${id}/repair/send`, { mark: r!.mark }); setProblem(x.ok ? '' : x.text); if (x.ok) { setR(null); setText(`${(x.body as { plans: number }).plans} new suggestion(s) sent. Everyone in them is asked from the beginning.`); } };
  return <section className="box" data-testid="repair"><h2>Look for a replacement</h2><p>Only riders this plan could still concern are looked at again. Nobody is put into a swap without a new yes of their own.</p><div><button disabled={!s.online} onClick={() => void look()}>Look for a replacement</button></div><Problem text={problem} /><p role="status">{text}</p>
    {r && (r.possible ? <><p><b>{r.helped} would be helped.</b> {r.proven ? 'Proved to be the most possible here.' : 'Best found.'} {rest(r.untouched)}</p><ul className="plain">{r.swaps!.map((x, i) => <li key={i} className="box"><Moves x={x} /></li>)}</ul><div><button className="main" disabled={!s.online || s.desk.run.mode !== 'OPEN'} onClick={() => void send()}>Ask these riders</button></div></> : <p>Nothing is left that would help these riders now. {rest(r.untouched)}</p>)}</section>;
}

interface Case { id: string; number: string; kind: string; text: string; state: string; note: string | null; appeal: string | null; at: string; plan?: { state: string; reports: string[] } }
function CasePage({ s, id }: { s: Staff; id: string }) {
  const [c, setC] = useState<Case | null | 'missing'>(null), [note, setNote] = useState(''), [why, setWhy] = useState(''), [copy, setCopy] = useState(''), [problem, setProblem] = useState(''), { read } = s, item = s.desk.items.find((x) => x.ref === id), sign = item?.state;
  const load = useCallback(async () => { const r = await read<{ cases: Case[] }>('/cases'); if (r) setC(r.cases.find((x) => x.id === id) ?? 'missing'); }, [read, id]);
  useEffect(() => { void load(); }, [load, sign]);
  if (!c) return <><Title>Case</Title><p role="status">Loading…</p></>;
  if (c === 'missing') return <><Title>Case</Title><p>This case is not available.</p></>;
  return <><Title>Case {c.number}</Title><p><b>{words(c.state)}</b>. {ABOUT[c.kind]}. Opened {time(c.at)}. You see what was reported, not who reported it.</p>{item && <div><Owner s={s} x={item} /></div>}
    <section className="box"><h2>What was reported</h2><p>{c.text}</p>{c.appeal && <><h3>Appeal</h3><p>{c.appeal}</p></>}{c.plan && <><h3>The change it is about</h3><p>{words(c.plan.state)}. Reports from the riders:</p><ul>{c.plan.reports.map((r, i) => <li key={i}>{REPORTS[r]}</li>)}</ul></>}{c.note && <><h3>Answer given</h3><p>{c.note}</p></>}</section>
    {c.state !== 'RESOLVED' && <form className="box" onSubmit={submit(async () => { const r = await s.act(`/cases/${id}/resolve`, { note: note.trim() }); setProblem(r.ok ? '' : r.text); if (r.ok) setNote(''); await load(); })}><h2>Close the case</h2><p>The rider sees your answer and can appeal once. Closing moves nobody.</p><div className="field"><label htmlFor="answer">Answer to the rider</label><textarea id="answer" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div><div><button className="main" disabled={!note.trim() || !s.online}>Close with this answer</button></div></form>}<Problem text={problem} />
    <Record s={s} id={id} />
    <form className="box" onSubmit={submit(async () => { const r = await s.act(`/staff/cases/${id}/export`, { reason: why.trim() }); setProblem(r.ok ? '' : r.text); if (r.ok) setCopy(JSON.stringify(r.body, null, 2)); })}><h2>Make a copy without identities</h2><p>The rider’s own words are left out, and numbers, addresses and booking references are removed from notes. Making a copy is recorded.</p><Reason id="copy-why" label="Why do you need it?" value={why} onChange={setWhy} /><div><button disabled={why.trim().length < 3 || !s.online}>Make the copy</button></div>
      {copy && <><div className="scroll" tabIndex={0} role="region" aria-label="The copy"><pre data-testid="copy">{copy}</pre></div><p><a className="button" download={`${c.number}.json`} href={URL.createObjectURL(new Blob([copy], { type: 'application/json' }))}>Save the copy</a></p></>}</form></>;
}

interface CoachData { stops: string[]; asking: number; coaches: { name: string; unsupported?: boolean; provenance?: string; berths: { berth: number; kind: string; bay: number; legs: string[]; changesAt: number[] }[] }[]; plans: { id: string; state: string; people: number; agreed: number }[] }
function CoachPage({ s }: { s: Staff }) {
  const [d, setD] = useState<CoachData | null>(null), [free, setFree] = useState(false), { read } = s, sign = JSON.stringify([s.desk.run.revision, s.desk.items.length]);
  const load = useCallback(async () => { const r = await read<CoachData>('/staff/coach'); if (r) setD(r); }, [read]);
  useEffect(() => { void load(); }, [load, sign]);
  if (!d) return <><Title>Coach</Title><p role="status">{s.online ? 'Loading…' : 'No connection.'}</p></>;
  return <><Title>Coach</Title><p>Made-up bookings. {d.asking} rider{d.asking === 1 ? ' is' : 's are'} asking for a swap.</p>
    <section className="stack"><h2>Open plans</h2>{!d.plans.length ? <p>None.</p> : <ul className="plain">{d.plans.map((p) => <li key={p.id} data-testid="plan-line">{words(p.state)}: {p.agreed} of {p.people} have agreed{s.desk.role === 'reviewer' && <> · <a href={`#/plan/${p.id}`}>Open</a></>}</li>)}</ul>}</section>
    <label><input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} />Only berths that are free somewhere</label><p className="small">A free berth here means only that the made-up chart shows nobody in it. It gives nobody a right to it.</p>
    {d.coaches.map((c) => <section key={c.name} className="box"><h2>Coach {c.name}</h2>{c.unsupported ? <p>No checked layout for this coach, so nothing is shown.</p> : <><p className="small">{c.provenance}.</p><div className="scroll" tabIndex={0} role="region" aria-label={`Coach ${c.name}`}><table><thead><tr><th scope="col">Berth</th>{d.stops.slice(0, -1).map((x, i) => <th scope="col" key={i}>{x} to {d.stops[i + 1]}</th>)}</tr></thead><tbody>{c.berths.filter((b) => !free || b.legs.includes('FREE')).map((b) => <tr key={b.berth}><th scope="row">{b.berth} {words(b.kind)}</th>{b.legs.map((x, i) => <td key={i} data-use={x}>{words(x)}{b.changesAt.includes(i) && x !== 'FREE' && ' (someone new)'}</td>)}</tr>)}</tbody></table></div></>}</section>)}</>;
}

function TrainPage({ s }: { s: Staff }) {
  const { run } = s.desk, [seen, setSeen] = useState(run.revision), [why, setWhy] = useState(''), [problem, setProblem] = useState(''), [done, setDone] = useState(''), [type, setType] = useState('DELAY'), [call, setCall] = useState(1), [minutes, setMinutes] = useState('30'), [coach, setCoach] = useState(run.coaches[0]?.id ?? ''), [to, setTo] = useState(''), [verified, setVerified] = useState(false);
  const say = (r: Done, text: string) => { setProblem(r.ok ? '' : r.text); setDone(r.ok ? text : ''); return r.ok; }, mode = async (m: string, text: string) => { if (say(await s.act(`/runs/${run.id}/mode`, { mode: m, seenRunRevision: seen, reason: why.trim() }), text)) setWhy(''); }, can = why.trim().length > 0 && s.online;
  const change = async () => { say(await s.act(`/runs/${run.id}/changes`, type === 'DELAY' ? { type, fromCall: call, minutes: Number(minutes) } : type === 'SKIP_STOP' ? { type, call } : type === 'REMOVE_COACH' ? { type, coach } : { type, coach, to: to.trim(), verified }), 'The made-up train has changed. Plans it touches were ended.'); };
  return <><Title>Train</Title><p data-testid="mode"><b>{{ OPEN: 'Matching is on', PAUSED: 'New matches are paused', FROZEN: 'Everything is frozen' }[run.mode]}</b>. Train information number {run.revision}.</p><p role="status">{done}</p><Problem text={problem} />
    <section className="box"><h2>Pause or freeze</h2><p>Pausing stops new suggestions. Freezing also stops answers and changes. Tickets, reports and help stay open either way.</p><Reason id="mode-why" label="Reason, kept in the record" value={why} onChange={setWhy} />
      <div className="row"><button disabled={!can || run.mode === 'PAUSED'} onClick={() => void mode('PAUSED', 'New matches are paused.')}>Pause new matches</button><button className="bad" disabled={!can || run.mode === 'FROZEN'} onClick={() => void mode('FROZEN', 'Everything is frozen.')}>Freeze this train</button></div>
      {run.mode !== 'OPEN' && <div className="stack">{seen !== run.revision ? <p className="hint">The train changed while you were away. <button onClick={() => setSeen(run.revision)}>I have looked at the present train</button></p> : null}<div><button className="main" disabled={!can || seen !== run.revision} onClick={() => void mode('OPEN', 'Matching is on again.')}>Start matching again</button></div></div>}</section>
    <form className="box" onSubmit={submit(change)}><h2>Change the made-up train</h2><div className="field"><label htmlFor="type">What happens</label><select id="type" value={type} onChange={(e) => setType(e.target.value)}><option value="DELAY">The train runs late</option><option value="SKIP_STOP">It skips a stop</option><option value="RENAME_COACH">A coach gets another name</option><option value="REMOVE_COACH">A coach is taken off</option></select></div>
      {(type === 'DELAY' || type === 'SKIP_STOP') && <div className="field"><label htmlFor="call">{type === 'DELAY' ? 'From which stop on' : 'Which stop'}</label><select id="call" value={call} onChange={(e) => setCall(Number(e.target.value))}>{run.stops.map((x, i) => <option key={i} value={i}>{i + 1}. {x}</option>)}</select></div>}
      {type === 'DELAY' && <div className="field"><label htmlFor="minutes">Minutes late</label><input id="minutes" type="number" min={1} max={5000} required value={minutes} onChange={(e) => setMinutes(e.target.value)} /></div>}
      {type.endsWith('COACH') && <div className="field"><label htmlFor="coach">Coach</label><select id="coach" value={coach} onChange={(e) => setCoach(e.target.value)}>{run.coaches.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>}
      {type === 'RENAME_COACH' && <><div className="field"><label htmlFor="to">New name</label><input id="to" required maxLength={24} value={to} onChange={(e) => setTo(e.target.value)} /></div><label><input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} />Checked: it is the same coach. Open plans may continue.</label></>}
      <div><button disabled={!s.online}>Make this change</button></div></form></>;
}
interface Optimized { id: string; at: string; sent: boolean; stale: boolean; longest: number; seated: number; berths: number; asking: number; exchanges: number; candidates: Record<'2' | '3' | '4', number> & { complete: boolean }; best: { helped: number; most: number; proven: boolean }; pairsOnly: number; checker: { agrees: boolean; problems: string[] }; fingerprint: string; swaps: Shown[]; others: Shown[]; progress: { plans: number; people: number; agreed: number; waitingReview: number; approved: number; changed: number; ended: number } | null }
interface Why { possible: boolean; tied: boolean; helpedBest?: number; helpedForced?: number; fewerPeople?: number; sharedBerths?: number[]; proven?: boolean }
const LAST = 'berthswap-optimized';
/** Kept outside the page, so that a refresh does not close what the operator has opened. */
function Because({ y, left, off, ask }: { y: Why | undefined; left: boolean; off: boolean; ask(): void }) {
  return !y ? <div><button disabled={off} onClick={ask}>{left ? 'Why not this one?' : 'Is it really needed?'}</button></div> : <p className="hint" role="status">{!y.possible ? 'It exists only together with another swap for a group, so it cannot be weighed alone.' : y.fewerPeople ? `Fixing this one first would help ${y.helpedForced} people instead of ${y.helpedBest}.${y.sharedBerths!.length ? ` It needs the same riders: berth${y.sharedBerths!.length === 1 ? '' : 's'} ${y.sharedBerths!.join(', ')}.` : ''}` : `Fixing this one still helps ${y.helpedForced} people, the same as the best choice.`}{y.possible && !y.proven && ' Best found, not proved.'}</p>;
}
function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: ReactNode }) {
  return <li className="box" data-testid={`step-${n}`} data-mine={done || undefined}><h2>{n}. {title} <span className="small">{done ? '(done)' : '(waiting)'}</span></h2>{children}</li>;
}
/** The specification's nine steps, in order. The first six only look. Nothing is asked of anybody until the operator sends. */
function OptimizePage({ s }: { s: Staff }) {
  const [o, setO] = useState<Optimized | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), [why, setWhy] = useState<Record<string, Why>>({}), { read } = s, id = o?.id;
  const load = useCallback(async (x: string) => { const r = await read<Optimized>(`/staff/optimize/${x}`); if (r) setO(r); }, [read]);
  useEffect(() => { const last = sessionStorage.getItem(LAST); if (last) void load(last); }, [load]);
  useEffect(() => { if (!id) return; const t = window.setInterval(() => void load(id), 4000); return () => clearInterval(t); }, [id, load]);
  const run = async () => { setBusy(true); setWhy({}); const r = await s.act('/staff/optimize', {}); setProblem(r.ok ? '' : r.text); if (r.ok) { setO(r.body as Optimized); sessionStorage.setItem(LAST, (r.body as Optimized).id); } setBusy(false); }, send = async () => { const r = await s.act(`/staff/optimize/${id}/send`, {}); setProblem(r.ok ? '' : r.text); await load(id!); };
  const ask = async (list: 'SWAPS' | 'OTHERS', index: number) => { const r = await s.act(`/staff/optimize/${id}/explain`, { list, index }); setProblem(r.ok ? '' : r.text); if (r.ok) setWhy((w) => ({ ...w, [`${list}${index}`]: r.body as Why })); };
  const g = o?.progress, because = (list: 'SWAPS' | 'OTHERS', i: number) => <Because y={why[`${list}${i}`]} left={list === 'OTHERS'} off={!s.online} ask={() => void ask(list, i)} />;
  return <><Title>Optimize a coach</Title><p>Finds the choice of swaps that helps the most people, checks it a second way, and explains it. Riders decide afterwards.</p><div><button className={o && !o.stale ? '' : 'main'} disabled={busy || !s.online} onClick={() => void run()}>{busy ? 'Working…' : o ? 'Start again from now' : 'Optimize this coach'}</button></div><Problem text={problem} />
    {o?.stale && <p className="hint" role="alert">Something has changed since this was worked out, so it can no longer be sent. Start again from now.</p>}
    {o && <ol className="plain">
      <Step n={1} title="Who sits where" done><p>{o.seated} riders are seated in {o.berths} berths. Worked out at {time(o.at)}.</p></Step>
      <Step n={2} title="Who could exchange with whom" done><p>{o.asking} riders are asking and free. {o.exchanges} single exchanges would suit someone.</p></Step>
      <Step n={3} title="Every possible circle" done><p>Of two: {o.candidates[2]}. Of three: {o.candidates[3]}. Of four: {o.candidates[4]}. This demo allows up to {o.longest} people. {o.candidates.complete ? 'The list is complete.' : 'The list stopped at a limit.'}</p></Step>
      <Step n={4} title="The best choice" done><p className="big">{o.best.helped} of {o.asking} helped</p><p>{o.best.proven ? 'Proved: under these rules nobody could help more people.' : `Best found. At most ${o.best.most} could be helped.`} Swaps of two alone would help {o.pairsOnly}.</p></Step>
      <Step n={5} title="Checked a second way" done><p>{o.checker.agrees ? 'A separate checker replayed the whole journey and agrees.' : `The separate checker disagrees, so this cannot be sent: ${o.checker.problems.join(', ')}.`} <span className="small">Fingerprint {o.fingerprint}</span></p></Step>
      <Step n={6} title="What it means, and what was left out" done>{!o.swaps.length ? <p>No swap helps anybody right now. Everyone keeps their berth.</p> : <><h3>Chosen</h3><ul className="plain">{o.swaps.map((x, i) => <li key={i} className="box" data-testid="chosen"><Moves x={x} />{because('SWAPS', i)}</li>)}</ul></>}{o.others.length > 0 && <details><summary>Possible, but not chosen ({o.others.length} shown)</summary><ul className="plain">{o.others.map((x, i) => <li key={i} className="box" data-testid="other"><Moves x={x} />{because('OTHERS', i)}</li>)}</ul></details>}</Step>
      <Step n={7} title="Ask the riders" done={!!g && g.agreed === g.people}>{g ? <p>{g.agreed} of {g.people} riders have agreed, in {g.plans} plan{g.plans === 1 ? '' : 's'}.{g.ended > 0 && ` ${g.ended} ended without a change. The reviewer can look for a replacement.`}</p> : <><p>Sending makes one suggestion for each swap. Each rider sees only their own part and may say no.</p><div><button className="main" disabled={!s.online || o.stale || !o.swaps.length || !o.checker.agrees || s.desk.run.mode !== 'OPEN'} onClick={() => void send()}>Send as suggestions</button></div></>}</Step>
      <Step n={8} title="Practice review" done={!!g && g.approved === g.plans}><p>{g ? `${g.approved} of ${g.plans} approved, ${g.waitingReview} waiting for the reviewer.` : 'A practice reviewer checks each plan after everyone has agreed. A demo rule, not a railway one.'}</p></Step>
      <Step n={9} title="Change the berths together" done={!!g && g.changed === g.plans}><p>{g ? `${g.changed} of ${g.plans} plans have changed berths.` : 'Only when every check has passed and everyone is ready. All berths in a plan change at once, or none does.'}</p></Step></ol>}</>;
}
interface Results { byWish: { group: string; asked: number | null; helped: number | null }[]; feedback: Record<string, number> | null }
/** Who is helped, by what they asked for, and how finished swaps went. Small groups are hidden. */
function OutcomePage({ s }: { s: Staff }) {
  const [r, setR] = useState<Results | null>(null), { read } = s, load = useCallback(async () => { const x = await read<Results>('/staff/results'); if (x) setR(x); }, [read]);
  useEffect(() => { void load(); }, [load]);
  return <><Title>Who is helped</Title><p>If the best choice were made now. Groups under five are hidden, so that nobody can be picked out.</p><div><button disabled={!s.online} onClick={() => void load()}>Work it out again</button></div>{!r ? <p role="status">{s.online ? 'Loading…' : 'No connection.'}</p> : <>{!r.byWish.length ? <p>Nobody is asking right now.</p> : <div className="scroll" tabIndex={0} role="region" aria-label="By wish"><table data-testid="outcome"><thead><tr><th scope="col">Asked for</th><th scope="col">Asked</th><th scope="col">Helped</th></tr></thead><tbody>{r.byWish.map((g) => <tr key={g.group}><th scope="row">{words(g.group)}</th><td>{g.asked ?? 'Under 5, hidden'}</td><td>{g.helped ?? 'Hidden'}</td></tr>)}</tbody></table></div>}<section className="box"><h2>How finished swaps went</h2><p>{r.feedback ? `Well: ${r.feedback['GOOD'] ?? 0}. Partly: ${r.feedback['MIXED'] ?? 0}. Badly: ${r.feedback['BAD'] ?? 0}.` : 'Shown once five riders have answered.'}</p></section></>}</>;
}
interface AuditRow { seq: string; at: string; actor: string; action: string; plan_id: string | null; plan_version: number | null; detail: object }
function AuditPage({ s }: { s: Staff }) {
  const [all, setAll] = useState<AuditRow[] | null>(null), [find, setFind] = useState(''), { read } = s, load = useCallback(async () => { const r = await read<{ entries: AuditRow[] }>('/audit'); if (r) setAll(r.entries); }, [read]);
  useEffect(() => { void load(); }, [load]);
  const shown = all?.filter((x) => JSON.stringify(x).toLowerCase().includes(find.trim().toLowerCase())) ?? [];
  return <><Title>Audit record</Title><p>Read only. Entries cannot be changed by anyone. The first 1,000 are listed.</p><div className="row"><div className="field"><label htmlFor="find">Find</label><input id="find" value={find} onChange={(e) => setFind(e.target.value)} /></div><button disabled={!s.online} onClick={() => void load()}>Refresh</button></div>
    {!all ? <p role="status">Loading…</p> : <><p role="status">{shown.length} of {all.length} entries</p><div className="scroll" tabIndex={0} role="region" aria-label="Audit record"><table data-testid="audit"><thead><tr><th scope="col">Time</th><th scope="col">By</th><th scope="col">What</th><th scope="col">Plan</th><th scope="col">Details</th></tr></thead><tbody>{shown.map((x) => <tr key={x.seq}><td>{time(x.at)}</td><td>{x.actor.startsWith('demo-') ? 'a rider' : x.actor}</td><td>{words(x.action)}</td><td>{x.plan_id ? `${x.plan_id.slice(0, 8)}, version ${x.plan_version}` : ''}</td><td><code>{JSON.stringify(x.detail)}</code></td></tr>)}</tbody></table></div></>}</>;
}

const PAGES: Record<Role, [string, string][]> = { reviewer: [['', 'Queue'], ['coach', 'Coach']], moderator: [['', 'Queue']], operator: [['', 'Train'], ['coach', 'Coach'], ['optimize', 'Optimize'], ['outcome', 'Who is helped']], auditor: [['', 'Audit record']] };
function Workspace() {
  const [token, setToken] = useState(takeKey), [path, setPath] = useState(route), s = useStaff(token);
  useEffect(() => { const f = () => { document.body.dataset['moved'] = '1'; if (route()[0] === 'enter') { takeKey(); location.reload(); return; } setPath(route()); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const [area = '', id = ''] = path, { desk } = s;
  useEffect(() => { document.title = `Practice ${desk?.role ?? 'staff'} (simulation)`; }, [desk?.role]);
  if (s.over) return <><header><strong data-testid="simulation">Simulation: not a railway service</strong></header><main><Title>Practice staff workspace</Title><p>Open this from the practice control room, which hands out a link for each role. A passenger page never leads here.</p><p><a className="button main" href="/control">Practice control room</a></p></main></>;
  if (!desk) return <><header><strong data-testid="simulation">Simulation: not a railway service</strong></header><main><Title>Practice staff workspace</Title><p role="status">{s.online ? 'Loading…' : 'No connection. Trying again.'}</p></main></>;
  const staff: Staff = { desk, online: s.online, read: s.read, act: s.act }, { role, run } = desk;
  const page = role === 'reviewer' && area === 'plan' ? <PlanPage key={id} s={staff} id={id} /> : role === 'moderator' && area === 'case' ? <CasePage key={id} s={staff} id={id} /> : area === 'coach' && (role === 'reviewer' || role === 'operator') ? <CoachPage s={staff} /> : role === 'operator' ? (area === 'optimize' ? <OptimizePage s={staff} /> : area === 'outcome' ? <OutcomePage s={staff} /> : <TrainPage s={staff} />) : role === 'auditor' ? <AuditPage s={staff} /> : <Queue s={staff} />;
  const at = PAGES[role].some(([x]) => x === area) ? area : '';
  return <div className="shell"><header><div><b>Practice {role}</b><br /><strong data-testid="simulation">Simulation: not a railway service. A made-up role, not railway staff.</strong></div><div className="trip"><div><b>{run.train}</b> · {run.originDate} · {{ OPEN: 'Matching is on', PAUSED: 'New matches paused', FROZEN: 'Frozen' }[run.mode]}</div><div className="small" role="status" data-testid="connection">{s.online ? 'Up to date' : 'No connection. This may be out of date, and decisions wait.'}</div></div><button onClick={() => { sessionStorage.removeItem(KEEP); sessionStorage.removeItem(LAST); setToken(null); location.replace('/staff'); }}>Close workspace</button></header>
    <nav className="bar" aria-label="Main menu">{PAGES[role].map(([to, name]) => <a key={to} href={`#/${to}`} aria-current={at === to ? 'page' : undefined}>{name}{name === 'Queue' && desk.items.length > 0 && <> <span className="badge" aria-label={`${desk.items.length} waiting`}>{desk.items.length}</span></>}</a>)}</nav><main>{page}</main></div>;
}
applyLook({ ...loadLook(), lang: 'en' }, false);
createRoot(document.getElementById('app')!).render(<Workspace />);
