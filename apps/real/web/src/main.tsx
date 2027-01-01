import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../web/src/styles.css';
import './extra.css';
import { applyLook, loadLook, type Look } from '../../../web/src/look.ts';
import { Coach } from './Coach.tsx';
import { Book, Report } from './Handover.tsx';
import { sayIn, type Say, type Word } from './words.ts';
import { CLASSES, KINDS, Refused, api, date, kind, time, usual, type About, type Me, type Person, type Plan, type Trip } from './api.ts';
import { Help, Wake } from './Extras.tsx';
import { Legal } from './Legal.tsx';

type Do = (work: () => Promise<unknown>, said?: string) => Promise<boolean>;
const Field = ({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) => <div className="field"><label htmlFor={id}>{label}</label>{children}{hint && <span className="small" id={`${id}-hint`}>{hint}</span>}</div>;

function SignIn({ act, done, about }: { act: Do; done(): void; about: About | null }) {
  const [email, setEmail] = useState(''), [code, setCode] = useState(''), [sent, setSent] = useState(false), [agree, setAgree] = useState(false), [alerts, setAlerts] = useState(false), [invite, setInvite] = useState(''), [reading, setReading] = useState(false);
  const ask = (e: FormEvent) => { e.preventDefault(); void act(() => api('POST', '/code', { email })).then((ok) => ok && setSent(true)); };
  const enter = (e: FormEvent) => { e.preventDefault(); void act(() => api('POST', '/session', { email, code: code.trim(), agree, alerts, ...(invite.trim() && { invite }) })).then((ok) => ok && done()); };
  // Shown from here, so that nothing already typed is lost.
  if (reading) return <Legal contact={about?.contact ?? ''} back={() => setReading(false)} />;
  return <><h1>Want a different berth? Ask, without walking around the train</h1>
    <ol><li>Add your trip from your ticket.</li><li>Say which berth you would like.</li><li>We privately ask the other person if they are interested. If it takes three or four people, we ask them all.</li><li>Nobody moves until everyone says yes.</li></ol>
    {!sent ? <form className="box" onSubmit={ask}><h2>Sign in</h2><Field id="email" label="Your e-mail address" hint="We send a code. We keep the address only if you ask for e-mails."><input id="email" type="email" autoComplete="email" required maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} aria-describedby="email-hint" /></Field><div className="row"><button className="main">Send me a code</button></div></form>
      : <form className="box" onSubmit={enter}><h2>Enter the code</h2><Field id="code" label={`The six digits sent to ${email}`}><input id="code" inputMode="numeric" autoComplete="one-time-code" required pattern="\s*\d{6}\s*" value={code} onChange={(e) => setCode(e.target.value)} /></Field>
        {about?.invited && <Field id="invite" label="Invitation code" hint="Only the first time. This is a private trial."><input id="invite" autoComplete="off" maxLength={40} value={invite} onChange={(e) => setInvite(e.target.value)} aria-describedby="invite-hint" /></Field>}
        <label><input type="checkbox" checked={alerts} onChange={(e) => setAlerts(e.target.checked)} />E-mail me when someone asks me or a swap changes. We then keep my address, locked, until I turn this off.</label>
        <label><input type="checkbox" required checked={agree} onChange={(e) => setAgree(e.target.checked)} />I am 18 or older. I understand that this is not a railway service, that nothing here changes my ticket, and that the TTE decides on the train.</label><p><button type="button" onClick={() => setReading(true)}>Read the privacy notes and terms</button></p><div className="row"><button className="main">Sign in</button><button type="button" onClick={() => setSent(false)}>Use another address</button></div></form>}</>;
}

interface Wish { mode: string; wantKinds: string[]; wantCoach: string; wantNear: string }
const wishOf = (t?: Trip): Wish => ({ mode: t?.mode ?? 'LOOKING', wantKinds: t?.wantKinds ?? [], wantCoach: t?.wantCoach ?? '', wantNear: t?.wantNear ? String(t.wantNear) : '' });
const sendWish = (w: Wish) => (w.mode === 'LOOKING' ? { mode: w.mode, wantKinds: w.wantKinds, wantCoach: w.wantCoach.trim().toUpperCase() || null, wantNear: w.wantNear ? Number(w.wantNear) : null } : { mode: w.mode, wantKinds: [], wantCoach: null, wantNear: null });
function WishFields({ w, set, travelClass }: { w: Wish; set(w: Wish): void; travelClass: string }) {
  return <><fieldset><legend>What would you like?</legend>{[['LOOKING', 'I want a different berth'], ['ASK_ME', 'I am happy with mine, but others may ask me'], ['PAUSED', 'Do not show me or ask me']].map(([v, l]) => <label key={v}><input type="radio" name="mode" checked={w.mode === v} onChange={() => set({ ...w, mode: v! })} />{l}</label>)}</fieldset>
    {w.mode === 'LOOKING' && <><fieldset><legend>Berth types you would accept</legend><div className="pills">{Object.entries(KINDS).map(([k, l]) => <label key={k}><input type="checkbox" checked={w.wantKinds.includes(k)} onChange={(e) => set({ ...w, wantKinds: e.target.checked ? [...w.wantKinds, k] : w.wantKinds.filter((x) => x !== k) })} />{l}</label>)}</div></fieldset>
      <Field id="wantCoach" label="Only in this coach (optional)" hint="For example, your family’s coach. Leave empty for any coach."><input id="wantCoach" size={5} pattern="[A-Za-z]{1,2}[0-9]{1,2}" value={w.wantCoach} onChange={(e) => set({ ...w, wantCoach: e.target.value, ...(!e.target.value && { wantNear: '' }) })} aria-describedby="wantCoach-hint" /></Field>
      {w.wantCoach && (travelClass === 'SL' || travelClass === '3A') && <Field id="wantNear" label="In the same bay as berth number (optional)" hint="For example, your mother’s berth."><input id="wantNear" type="number" min={1} max={80} value={w.wantNear} onChange={(e) => set({ ...w, wantNear: e.target.value })} aria-describedby="wantNear-hint" /></Field>}</>}</>;
}

function AddTrip({ today, act, close }: { today: string; act: Do; close(): void }) {
  const [t, setT] = useState({ pnr: '', train: '', day: today, board: '', alight: '', class: 'SL', coach: '', berth: '', kind: '' }), [w, setW] = useState(wishOf());
  const put = (k: keyof typeof t) => (e: { target: { value: string } }) => setT((old) => { const next = { ...old, [k]: e.target.value }; if (k === 'berth' || k === 'class') { const guess = usual(next.class, Number(next.berth)); if (guess) next.kind = guess; } return next; });
  const up = (s: string) => s.trim().toUpperCase(), send = (e: FormEvent) => { e.preventDefault(); void act(() => api('POST', '/trips', { ...t, pnr: t.pnr.replace(/\D/g, ''), train: t.train.trim(), board: up(t.board), alight: up(t.alight), coach: up(t.coach), berth: Number(t.berth), ...sendWish(w) }), 'Your trip is added.').then((ok) => ok && close()); };
  return <form className="stack" onSubmit={send}><h1>Add your trip</h1><p>Copy these from your ticket. Only confirmed berths can be swapped, not RAC or waiting list.</p>
    <section className="box"><h2>Your ticket</h2><div className="pair">
      <Field id="pnr" label="PNR number" hint="10 digits. It helps stop false entries. We keep only a scrambled form of it, and never show it to anyone. The railway has not checked it."><input id="pnr" inputMode="numeric" autoComplete="off" required pattern="\s*\d{3}[\s\-]?\d{7}\s*" value={t.pnr} onChange={put('pnr')} aria-describedby="pnr-hint" /></Field>
      <Field id="train" label="Train number" hint="5 digits"><input id="train" inputMode="numeric" required pattern="\s*\d{5}\s*" value={t.train} onChange={put('train')} aria-describedby="train-hint" /></Field>
      <Field id="day" label="Date you get on"><input id="day" type="date" required min={today} value={t.day} onChange={put('day')} /></Field>
      <Field id="board" label="From (station code)" hint="For example BBS"><input id="board" required pattern="\s*[A-Za-z]{1,5}\s*" value={t.board} onChange={put('board')} aria-describedby="board-hint" /></Field>
      <Field id="alight" label="To (station code)" hint="For example NDLS"><input id="alight" required pattern="\s*[A-Za-z]{1,5}\s*" value={t.alight} onChange={put('alight')} aria-describedby="alight-hint" /></Field>
      <Field id="class" label="Class"><select id="class" value={t.class} onChange={put('class')}>{Object.entries(CLASSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field id="coach" label="Coach" hint="For example S4 or B2"><input id="coach" required pattern="\s*[A-Za-z]{1,2}[0-9]{1,2}\s*" value={t.coach} onChange={put('coach')} aria-describedby="coach-hint" /></Field>
      <Field id="berth" label="Berth number"><input id="berth" type="number" required min={1} max={99} value={t.berth} onChange={put('berth')} /></Field>
      <Field id="kind" label="Berth type" hint="As printed on the ticket"><select id="kind" required value={t.kind} onChange={put('kind')} aria-describedby="kind-hint"><option value="">Choose</option>{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field></div></section>
    <section className="box"><WishFields w={w} set={setW} travelClass={t.class} /></section>
    <div className="row"><button className="main">Add trip</button><button type="button" onClick={close}>Back</button></div></form>;
}

const ENDED: Record<string, string> = { DECLINED: 'Someone said no.', CANCELLED: 'Someone cancelled.', LEFT: 'Someone left the trip.', CHANGED: 'Someone changed what they want.', NO_ANSWER: 'Not everyone answered in time.', NO_LONGER: 'Someone agreed to another swap.' };
function PlanBox({ p, t, act, report }: { p: Plan; t: Trip; act: Do; report(plan: string): void }) {
  const go = (path: string, body?: unknown, said?: string) => void act(() => api('POST', `/plans/${p.id}/${path}`, body), said), mine = `${t.coach}, berth ${t.berth}, ${kind(t.kind)}`, theirs = `${p.get.coach}, ${kind(p.get.kind)}`;
  if (p.state === 'ENDED') return <li className="box" data-testid="plan"><h3>Ended: keep your own berth</h3><p>{ENDED[p.reason ?? ''] ?? ''} Your berth is {mine}.</p></li>;
  if (p.state === 'AGREED') return <li className="box card" data-testid="plan"><h3>Everyone agreed</h3><p className="big">On the train, go to coach {p.get.coach}, berth {p.get.berth}</p><p>{kind(p.get.kind)}. {p.people === 2 ? 'That person comes to your berth.' : `Someone else in the circle of ${p.people} comes to your berth.`}</p>
    <ul><li>Meet first, and look at each other’s berths before anyone moves luggage.</li><li>Your ticket is unchanged. Tell the TTE about the swap, and follow what the TTE says.</li><li>If the other person is not there or does not agree any more, go back to your own berth: {mine}.</li></ul>
    {p.myOutcome ? <p role="status">{p.myOutcome === 'DONE' ? 'You said: the swap worked.' : 'You said: it did not work. Use your own berth.'}</p> : <div className="row"><button className="main" onClick={() => go('outcome', { done: true })}>We have swapped</button><button onClick={() => go('outcome', { done: false })}>It did not work</button></div>}
    <div className="row">{p.myOutcome !== 'DONE' && <button className="bad" onClick={() => { if (confirm('Cancel the swap for everyone in it?')) go('cancel', undefined, 'Cancelled. Keep your own berth.'); }}>Cancel the swap</button>}<button onClick={() => report(p.id)}>Report a problem</button></div></li>;
  return <li className="box" data-testid="plan"><h3>{p.iAsked ? 'You asked' : p.myAnswer ? 'Waiting for others' : 'Are you interested?'}</h3><p className="big">{theirs}</p><p>instead of your {mine}.</p><p>{p.people === 2 ? 'One other person is asked.' : `This is a circle of ${p.people} people. Everyone must say yes.`} {p.yes} of {p.people} said yes. Answer by {time(p.expiresAt)}. The berth number appears once everyone agrees.</p>
    <div className="row">{!p.myAnswer && <><button className="main" onClick={() => go('answer', { yes: true }, 'You said yes.')}>Yes, I would swap</button><button onClick={() => go('answer', { yes: false }, 'You said no. Keep your berth.')}>No, thank you</button></>}{p.myAnswer && <button onClick={() => go('cancel', undefined, 'You took it back.')}>Take it back</button>}{!p.iAsked && <button onClick={() => { if (confirm('End this and never match you with these people again?')) go('block', undefined, 'Done. You will not be matched again.'); }}>Block</button>}</div></li>;
}

function TripView({ t, me, act, back, report }: { t: Trip; me: Me; act: Do; back(): void; report(plan: string | null): void }) {
  const [people, setPeople] = useState<Person[] | null>(null), [w, setW] = useState(wishOf(t)), [edit, setEdit] = useState(false), plans = me.plans.filter((p) => p.trip === t.id), live = plans.filter((p) => p.state !== 'ENDED'), stamp = JSON.stringify(plans);
  useEffect(() => { let on = true; api<{ people: Person[] }>('GET', `/trips/${t.id}/people`).then((x) => { if (on) setPeople(x.people); }, () => {}); return () => { on = false; }; }, [t.id, stamp, me]);
  return <><h1 tabIndex={-1}>Train {t.train}, {date(t.day)}</h1><p>{t.board} to {t.alight}, {CLASSES[t.class]}. Your berth: <b>{t.coach}, {t.berth}, {kind(t.kind)}</b></p>
    {live.length > 0 && <section className="stack"><h2>{live.some((p) => p.state === 'AGREED') ? 'Your swap' : 'Questions'}</h2><ul className="plain">{live.map((p) => <PlanBox key={p.id} {...{ p, t, act, report }} />)}</ul></section>}
    {!t.agreed && <section className="stack"><h2>Ask someone</h2>{t.mode === 'LOOKING' && <p>We look for matches by ourselves and ask people for you. You can also ask one person here.</p>}{people === null ? <p role="status">Looking…</p> : !people.length ? <div className="empty"><h3>Nobody else on your exact trip yet</h3><p>Same train, date, stations and class. Share this site with others on your train, or ask people near you politely. You can close this page: your wish stays.</p></div>
      : <ul className="plain">{people.map((x) => <li key={x.ref} className="box" data-testid="person"><div className="row"><b className="big">{x.coach}, {kind(x.kind)}</b>{x.asked ? <span>Already asked</span> : <button onClick={() => void act(() => api('POST', `/trips/${t.id}/ask`, { ref: x.ref }), 'Asked. We will show the answer here.')} aria-label={`Ask the person in ${x.coach}, ${kind(x.kind)}`}>Ask if interested</button>}</div></li>)}</ul>}</section>}
    {!t.agreed && <section className="stack"><h2>What you want</h2>{!edit ? <><p>{t.mode === 'LOOKING' ? `Looking for: ${[t.wantKinds.map(kind).join(' or ') || 'any type', t.wantCoach && `in coach ${t.wantCoach}`, t.wantNear && `near berth ${t.wantNear}`].filter(Boolean).join(', ')}.` : t.mode === 'ASK_ME' ? 'You are happy with your berth. Others may ask you.' : 'You are hidden. Nobody can ask you.'}</p><div className="row"><button onClick={() => { setW(wishOf(t)); setEdit(true); }}>Change</button></div></>
      : <form className="box" onSubmit={(e) => { e.preventDefault(); void act(() => api('PATCH', `/trips/${t.id}`, sendWish(w)), 'Saved.').then((ok) => ok && setEdit(false)); }}><WishFields w={w} set={setW} travelClass={t.class} />{live.length > 0 && <p className="hint">Saving ends the questions that are open now.</p>}<div className="row"><button className="main">Save</button><button type="button" onClick={() => setEdit(false)}>Do not change</button></div></form>}</section>}
    <Wake trip={t} />
    {plans.some((p) => p.state === 'ENDED') && <details><summary>Ended questions</summary><ul className="plain">{plans.filter((p) => p.state === 'ENDED').map((p) => <PlanBox key={p.id} {...{ p, t, act, report }} />)}</ul></details>}
    <div className="row"><button onClick={back}>All my trips</button><button className="bad" onClick={() => { if (confirm(t.agreed ? 'This also cancels your agreed swap. Remove the trip?' : 'Remove this trip?')) void act(() => api('DELETE', `/trips/${t.id}`), 'Trip removed.').then((ok) => ok && back()); }}>Remove this trip</button></div></>;
}

/** Swapping berths, and the help that belongs to an account. English only for now: nobody has reviewed Hindi for giving consent. */
function Account({ help }: { help: boolean }) {
  const [me, setMe] = useState<Me | null | undefined>(undefined), [at, setAt] = useState<{ place: 'trips' | 'add' | 'trip' | 'legal'; id?: string }>({ place: 'trips' }), [note, setNote] = useState<{ text: string; bad: boolean } | null>(null), [stale, setStale] = useState(false), [about, setAbout] = useState<About | null>(null), [plan, setPlan] = useState<string | null>(null), busy = useRef(false);
  const load = useCallback(async () => { try { setMe(await api<Me>('GET', '/me')); setStale(false); } catch (e) { if (e instanceof Refused && (e.code === 'SIGN_IN' || e.code === 'ACCOUNT_CLOSED')) { setMe(null); if (e.code === 'ACCOUNT_CLOSED') setNote({ text: e.message, bad: true }); } else setStale(true); } }, []);
  useEffect(() => { api<About>('GET', '/about').then(setAbout, () => {}); }, []);
  useEffect(() => { void load(); const x = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 10_000), seen = () => { if (document.visibilityState === 'visible') void load(); }; document.addEventListener('visibilitychange', seen); return () => { clearInterval(x); document.removeEventListener('visibilitychange', seen); }; }, [load]);
  const act: Do = async (work, said) => { if (busy.current) return false; busy.current = true; setNote(null); try { await work(); if (said) setNote({ text: said, bad: false }); return true; } catch (e) { setNote({ text: e instanceof Error ? e.message : 'Something went wrong.', bad: true }); return false; } finally { busy.current = false; await load(); } };
  const to = (next: typeof at) => { setNote(null); setAt(next); scrollTo(0, 0); }, trip = me?.trips.find((t) => t.id === at.id), waiting = (id: string) => me!.plans.filter((p) => p.trip === id && p.state === 'ASKING' && !p.myAnswer).length;
  const leave = () => { setPlan(null); setAt({ place: 'trips' }); location.hash = '#/swap'; };
  return <><div className="live" role="status">{note && <p className={note.bad ? 'hint error' : 'hint'}>{note.text}</p>}{stale && <p className="hint">No connection. This page may be out of date.</p>}</div>
      {at.place === 'legal' ? <Legal contact={about?.contact ?? ''} back={() => setAt({ place: 'trips' })} /> : help ? <Help legal={() => to({ place: 'legal' })} me={me ?? null} act={act} plan={plan} back={leave} /> : me === undefined ? <><h1>BerthSwap</h1><p>Opening…</p></> : me === null ? <SignIn act={act} about={about} done={() => to({ place: 'trips' })} /> : at.place === 'add' ? <AddTrip today={me.today} act={act} close={() => setAt({ place: 'trips' })} /> : at.place === 'trip' && trip ? <TripView key={trip.id} t={trip} me={me} act={act} back={() => setAt({ place: 'trips' })} report={(p) => { setPlan(p); setNote(null); location.hash = '#/help'; }} />
        : <><h1>My trips</h1>{!me.trips.length ? <div className="empty"><h2>No trips yet</h2><p>Add one from your ticket.</p></div> : <ul className="plain">{me.trips.map((t) => <li key={t.id}><button className="pick" onClick={() => to({ place: 'trip', id: t.id })}><b>Train {t.train}, {date(t.day)}</b><span>{t.board} to {t.alight}. {t.coach}, berth {t.berth}</span><span>{t.agreed ? 'Swap agreed' : waiting(t.id) ? <span className="badge">{waiting(t.id)} waiting for your answer</span> : t.mode === 'LOOKING' ? 'Looking for a swap' : t.mode === 'ASK_ME' ? 'Others may ask you' : 'Hidden'}</span></button></li>)}</ul>}<div className="row"><button className="main" onClick={() => to({ place: 'add' })}>Add a trip</button><button onClick={() => void act(() => api('DELETE', '/session'), 'Signed out.')}>Sign out</button></div></>}</>;
}
const PLACES = [['', 'navCoach'], ['swap', 'navSwap'], ['report', 'navReport'], ['book', 'navBook'], ['help', 'navHelp']] as const satisfies readonly (readonly [string, Word])[], placeOf = () => { const x = location.hash.replace(/^#\/?/, ''); return PLACES.some(([p]) => p === x) ? x : ''; };
function Settings({ look, set, say }: { look: Look; set(l: Look): void; say: Say }) {
  const pick = <K extends keyof Look>(name: K, legend: string, all: readonly (readonly [Look[K], string])[]) => <fieldset><legend>{legend}</legend><div className="pills">{all.map(([v, l]) => <label key={v}><input type="radio" name={name} checked={look[name] === v} onChange={() => set({ ...look, [name]: v })} />{l}</label>)}</div></fieldset>;
  return <details><summary>{say('settings')}</summary><div>{pick('lang', say('language'), [['en', 'English'], ['hi', 'हिंदी']])}{pick('size', say('size'), [['normal', say('normal')], ['large', say('large')], ['largest', say('largest')]])}{pick('theme', say('colours'), [['auto', say('auto')], ['light', say('light')], ['dark', say('dark')], ['contrast', say('contrast')]])}{look.lang === 'hi' && <p className="small">{say('draft')}</p>}</div></details>;
}
function App() {
  const [look, setLook] = useState(loadLook), [place, setPlace] = useState(placeOf), say = sayIn(look.lang), english = place === 'swap' || place === 'help';
  useEffect(() => { applyLook(look); }, [look]);
  useEffect(() => { const moved = () => { setPlace(placeOf()); scrollTo(0, 0); }; addEventListener('hashchange', moved); return () => removeEventListener('hashchange', moved); }, []);
  useEffect(() => { document.title = `${say(PLACES.find(([p]) => p === place)![1])} · BerthSwap`; }, [place, look.lang]);
  return <div className="shell"><header><div className="trip"><b>BerthSwap</b><br /><strong data-testid="label">{say('brandNote')}</strong></div><Settings look={look} set={setLook} say={say} /></header>
    <nav className="bar" aria-label={say('menu')}>{PLACES.map(([p, w]) => <a key={p} href={`#/${p}`} aria-current={p === place ? 'page' : undefined}>{say(w)}</a>)}</nav>
    <main>{english && look.lang === 'hi' && <p className="hint">{say('englishOnly')}</p>}{english ? <div className="stack" lang="en"><Account help={place === 'help'} /></div> : place === 'report' ? <Report say={say} /> : place === 'book' ? <Book say={say} /> : <Coach say={say} />}</main></div>;
}
createRoot(document.getElementById('app')!).render(<App />);
if ('serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => { /* It still works, only not without a connection. */ }); });
