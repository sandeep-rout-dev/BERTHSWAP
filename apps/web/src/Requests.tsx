import { useEffect, useState } from 'react';
import { WORDS, type Handover } from '@berthswap/client';
import { device } from './connection.ts';
import { Compare } from './Find.tsx';
import { Seats } from './Journey.tsx';
import { Chat, Circle, Feedback } from './Together.tsx';
import { Confirm, Empty, Title, useApp, type Plan } from './ui.tsx';
import { LIVE_STATES, OPEN_STATES, kindKey, TALK_STATES } from '@berthswap/passenger';
import type { Key } from '@berthswap/passenger';

export function Requests({ id }: { id: string }) {
  const { say, plans, trip, act, tell } = useApp(), all = [...plans].reverse(), live = all.filter((p) => LIVE_STATES.includes(p.state) || p.state === 'DISPUTED'), shown = id ? all.find((p) => p.id === id) : live[0] ?? all[0], stopped = trip?.approaches === 'NONE';
  const approach = async (approaches: 'OPEN' | 'NONE') => { if ((await act('POST', '/me/preferences', { journeyId: trip!.journeyId, approaches })).ok) tell(say('done')); };
  return <><Title>{say('requests')}</Title>
    {stopped && <p className="hint row">{say('stopped')} <button onClick={() => void approach('OPEN')}>{say('allowAgain')}</button></p>}
    {!shown ? <Empty title={say(id ? 'endedTitle' : 'noPlans')}><p>{say(id ? 'endedBody' : 'noPlansNote')}</p><a className="button" href="#/find">{say('find')}</a></Empty> : <PlanCard key={shown.id} p={shown} />}
    {all.length > 1 && <ul className="plain">{all.filter((p) => p !== shown).map((p) => <li key={p.id}><a href={`#/requests/${p.id}`}>{p.view ? `${say('optionLine', { k: say(kindKey(p.view.to.kind)), n: p.view.to.berth })}: ` : ''}{say(`state${p.state}` as Key)}</a></li>)}</ul>}
    {trip && !stopped && <p><button onClick={() => void approach('NONE')}>{say('stopAll')}</button></p>}</>;
}

function PlanCard({ p }: { p: Plan }) {
  const { say, lang, view, go, refresh, act, tell } = useApp(), [asking, setAsking] = useState<'accept' | 'block' | null>(null), [problem, setProblem] = useState('');
  const pending = view.pending.filter((x) => x.planId === p.id).at(-1), waiting = pending && ['NOT_SENT', 'SENDING', 'UNKNOWN'].includes(pending.state), v = p.view;
  // An open question belongs to one version, for as long as it can be answered. Another rider's answer alone does not close it.
  const answerable = OPEN_STATES.includes(p.state);
  useEffect(() => { setAsking(null); }, [p.version, answerable]);
  const why = (code: string) => (code === 'NEEDS_CONNECTION' || code === 'UNKNOWN' ? say('needsConnection') : code === 'EXPIRED' ? say('endedTime') : code === 'CHECKING' ? WORDS.CHECKING[lang] : say('somethingWrong'));
  const run = async (f: () => Promise<{ ok: boolean; why?: string }>) => { setProblem(''); const r = await f(); if (!r.ok) setProblem(why(r.why ?? '')); await refresh(); };
  const decide = (a: 'accept' | 'decline' | 'withdraw') => { setAsking(null); void run(() => device.decide(p.id, a)); };
  const open = OPEN_STATES.includes(p.state), status = pending && (waiting || pending.state === 'REFUSED') ? <p className="hint" role="status" data-testid="pending">{WORDS[pending.label][lang]}</p> : null;
  const block = p.state !== 'ENDED' && <button onClick={() => setAsking('block')}>{say('blockThem')}</button>;
  return <article className="stack">
    <div className="box"><h2>{say(p.state === 'ENDED' ? 'endedTitle' : p.state === 'COMPLETED' ? 'completedTitle' : p.state === 'DISPUTED' ? 'disputedTitle' : p.state === 'HANDOVER_PENDING' ? 'handoverTitle' : p.state === 'READY_CHECK' ? 'readyTitle' : 'planTitle')}</h2>
      {status}{problem && <p className="error" role="alert">{problem}</p>}
      {p.state === 'ENDED' && <><p>{say(p.reason === 'TIME_ENDED' ? 'endedTime' : 'endedBody')}</p><div><a className="button" href="#/find/options">{say('tabOptions')}</a></div></>}
      {v && p.changedFields?.length > 0 && !p.myDecision && open && <p className="hint" role="alert">{say('changedTitle')}</p>}
      {v && LIVE_STATES.includes(p.state) && p.state !== 'HANDOVER_PENDING' && <section className="stack"><h3>{say('compare')}</h3><Compare s={v} review={p.review} minutes={p.minutesLeft} changed={p.changedFields} /><Circle s={v} /></section>}
      {open && !waiting && p.myDecision !== 'ACCEPTED' && <><div className="row"><button className="main" disabled={!p.canAccept} onClick={() => setAsking('accept')}>{say('accept')}</button><button onClick={() => decide('decline')}>{say('keep')}</button><button onClick={() => go('/')}>{say('later')}</button></div><p>{say('noPenalty')}</p>{!p.canAccept && <p className="hint">{say('endedTime')}</p>}</>}
      {waiting && pending.action === 'accept' && <div><button onClick={() => decide('withdraw')}>{say('cancelMine')}</button></div>}
      {!waiting && p.myDecision === 'ACCEPTED' && open && <><p role="status">{say('waitOthers')}</p><div><button onClick={() => decide('withdraw')}>{say('cancelMine')}</button></div></>}
      {['ALL_PASSENGERS_ACCEPTED', 'STAFF_REVIEW_PENDING', 'APPROVED'].includes(p.state) && <><p role="status">{say('waitReview')}</p>{!waiting && <div><button onClick={() => decide('withdraw')}>{say('cancelMine')}</button></div>}</>}
      {p.state === 'READY_CHECK' && <><p>{say('readyBody')}</p>{p.ready ? <p role="status">{say('readyWait')}</p> : <div className="row"><button className="main" onClick={() => void run(() => device.ready(p.id))}>{say('imReady')}</button></div>}{!waiting && <div><button onClick={() => decide('withdraw')}>{say('cancelMine')}</button></div>}</>}
      {p.state === 'HANDOVER_PENDING' && <Card p={p} />}
      {p.state === 'DISPUTED' && <><p><b>{say('disputedBody')}</b></p><Seats /><Reports p={p} /><div><a className="button main" href="#/help">{say('help')}</a></div></>}
      {p.state === 'COMPLETED' && <p>{say('ticketSame')}</p>}
      {(p.state === 'COMPLETED' || p.state === 'DISPUTED') && <Feedback id={p.id} />}
    </div>
    {TALK_STATES.includes(p.state) && <Chat id={p.id} />}
    {block && <p>{block}</p>}
    {asking === 'accept' && <Confirm title={say('sureAccept')} yes={say('yesAccept')} no={say('notNow')} onYes={() => decide('accept')} onClose={() => setAsking(null)}><p>{say('sureAcceptBody', { a: v.from.berth, ak: say(kindKey(v.from.kind)), b: v.to.berth, bk: say(kindKey(v.to.kind)), s: v.startsAt, e: v.endsAt })}</p></Confirm>}
    {asking === 'block' && <Confirm title={say('blockThem')} yes={say('yesBlock')} no={say('notNow')} onYes={() => { setAsking(null); void act('POST', '/blocks', { planId: p.id }).then((r) => { if (r.ok) tell(say('done')); }); }} onClose={() => setAsking(null)}><p>{say('blockSure')}</p></Confirm>}
  </article>;
}
function Reports({ p }: { p: Plan }) {
  const { say, act } = useApp(), said = p.handover?.myReport ?? 'UNKNOWN', send = (report: string) => void act('POST', `/plans/${p.id}/handover-reports`, { report });
  return <>{said !== 'UNKNOWN' && <p role="status">{say(`report${said}` as Key)}</p>}<div className="row">{said !== 'MOVED' && <button className="main" onClick={() => send('MOVED')}>{say('moved')}</button>}{said !== 'NOT_MOVED' && <button onClick={() => send('NOT_MOVED')}>{say('notMoved')}</button>}{said !== 'NEEDS_HELP' && <button className="bad" onClick={() => send('NEEDS_HELP')}>{say('needHelp')}</button>}</div></>;
}
/** Shown only after a fresh answer from the server, and gone as soon as the rider leaves the screen. */
function Card({ p }: { p: Plan }) {
  const { say, view, trip } = useApp(), [h, setH] = useState<Handover | null | 'loading'>('loading'), seat = trip?.agreed[0];
  useEffect(() => { let on = true; void device.handover(p.id).then((x) => { if (on) setH(x); }); return () => { on = false; }; }, [p.id, p.version, view.online]);
  return <>{seat?.berth && !seat.own && seat.kind && <p className="big">{say('handoverMove', { n: seat.berth, k: say(seat.kind), c: seat.coach ?? '?' })}</p>}
    {h === 'loading' ? <p role="status">{say('loading')}</p> : h ? <div className="hint"><p>{say('phrase')}</p><p className="words" data-testid="phrase">{h.phrase}</p><p>{say('phraseCode')}: <b>{h.code}</b></p></div> : <p className="hint">{say('phraseOffline')}</p>}
    <p>{say('phraseNote')}</p><Reports p={p} /><div><a className="button" href="#/">{say('hideCard')}</a></div></>;
}
