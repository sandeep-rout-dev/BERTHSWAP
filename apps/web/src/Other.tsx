import { useCallback, useEffect, useState } from 'react';
import { device } from './connection.ts';
import { Guide } from './Travel.tsx';
import { Choice, Confirm, Empty, Title, moment, useApp } from './ui.tsx';
import type { Key } from '@berthswap/passenger';
import { isQuiet, minuteNow } from '@berthswap/passenger';

const hhmm = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`, minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

export function Inbox() {
  const { say, lang, inbox, trip, act, tell, plans } = useApp(), a = trip?.alerts ?? { mode: 'ALL' as const, quiet: null }, [mode, setMode] = useState(a.mode), [quiet, setQuiet] = useState(a.quiet !== null), [from, setFrom] = useState(hhmm(a.quiet?.from ?? 1320)), [to, setTo] = useState(hhmm(a.quiet?.to ?? 420));
  const unread = inbox.filter((m) => !m.read).length, target = (m: { type: Key; ref: string | null }) => (m.type === 'WATCH_MATCH' ? '#/find/options' : m.type === 'CHAT' && !plans.some((p) => p.id === m.ref) ? '#/find/group' : `#/requests/${m.ref ?? ''}`);
  return <><Title>{say('inbox')}</Title>
    {isQuiet(a.quiet, minuteNow()) && <p className="hint">{say('quietNow')}</p>}
    {a.mode === 'DIGEST' && unread > 0 && <p><b>{say('digestLine', { n: unread })}</b></p>}
    {!inbox.length ? <Empty title={say('inboxNone')} /> : <><ul className="plain">{inbox.map((m) => <li key={m.id} className="box" data-testid="message"><p>{!m.read && <span className="badge">{say('unread')}</span>} {say(m.type)}</p><p className="small">{moment(m.at, lang)}</p><div className="row"><a className="button" href={target(m)} onClick={() => { if (!m.read) void act('PATCH', `/inbox/${m.id}`, { action: 'READ' }); }}>{say('open')}</a>{!m.read && <button onClick={() => void act('PATCH', `/inbox/${m.id}`, { action: 'READ' })}>{say('markRead')}</button>}<button onClick={() => void act('PATCH', `/inbox/${m.id}`, { action: 'DELETE' })}>{say('remove')}</button></div></li>)}</ul><div className="row"><button onClick={() => void act('POST', '/inbox/clear', {})}>{say('clearAll')}</button><span className="small">{say('messagesOnly')}</span></div></>}
    {trip && <form className="box" onSubmit={(e) => { e.preventDefault(); void act('POST', '/me/alerts', { journeyId: trip.journeyId, mode, quiet: quiet ? { from: minutes(from), to: minutes(to) } : null }).then((r) => { if (r.ok) tell(say('done')); }); }}><h2>{say('alertsTitle')}</h2>
      <Choice<typeof mode> legend={say('alertsTitle')} name="alerts" value={mode} all={(['ALL', 'DIGEST', 'OFF'] as const).map((m) => [m, say(`alert${m}`)] as const)} onChange={setMode} />
      <label><input type="checkbox" checked={quiet} onChange={(e) => setQuiet(e.target.checked)} />{say('quietBox')}</label>{quiet && <div className="row"><div className="field"><label htmlFor="q-from">{say('quietFrom')}</label><input id="q-from" type="time" required value={from} onChange={(e) => setFrom(e.target.value)} /></div><div className="field"><label htmlFor="q-to">{say('quietTo')}</label><input id="q-to" type="time" required value={to} onChange={(e) => setTo(e.target.value)} /></div></div>}
      <p className="small">{say('alertsNote')}</p><div><button className="main">{say('save')}</button></div></form>}</>;
}

function Appeal({ id, done }: { id: string; done(): Promise<void> }) {
  const { say, act } = useApp(), [text, setText] = useState('');
  return <details><summary>{say('appealTitle')}</summary><form className="stack" onSubmit={(e) => { e.preventDefault(); void act('POST', `/cases/${id}/appeal`, { text: text.trim() }).then(done); }}><div className="field"><label htmlFor={`a-${id}`}>{say('appealText')}</label><textarea id={`a-${id}`} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} /></div><p className="small">{say('appealOnce')}</p><div><button disabled={!text.trim()}>{say('appealSend')}</button></div></form></details>;
}
interface Case { id: string; kind: string; text: string; state: 'RECEIVED' | 'RESOLVED' | 'APPEALED'; note: string | null; number: string; canAppeal: boolean }
const REASONS = ['COERCION', 'HARASSMENT', 'SAFETY', 'LOST_PROPERTY', 'OTHER'] as const;
/** Plain addresses only: nothing about the rider is ever added to them. */
const OFFICIAL = [['offIRCTC', 'https://www.irctc.co.in/'], ['offNTES', 'https://enquiry.indianrail.gov.in/'], ['offMadad', 'https://railmadad.indianrailways.gov.in/']] as const;
export function Help() {
  const { say, view, signOut, refresh, tell } = useApp(), [kind, setKind] = useState<(typeof REASONS)[number]>('COERCION'), [text, setText] = useState(''), [cases, setCases] = useState<Case[]>([]), [sure, setSure] = useState(false), [problem, setProblem] = useState('');
  const n = view.help.length, load = useCallback(async () => { const r = (await device.read('/cases')) as { cases: Case[] } | null; if (r) setCases(r.cases); }, []);
  useEffect(() => { if (view.signedIn) void load(); }, [load, n, view.signedIn, view.online]);
  return <><Title>{say('help')}</Title><p className="hint"><b>{say('danger')}</b></p>
    {view.signedIn && <>
      <div className="row"><button className="bad" onClick={() => void signOut()}>{say('leaveNow')}</button><span className="small">{say('leaveNote')}</span></div>
      <form className="box" onSubmit={(e) => { e.preventDefault(); void device.help({ kind, text: text.trim() }).then(refresh).then(load); setText(''); }}><h2>{say('reportTitle')}</h2><Choice<typeof kind> legend={say('reportKind')} name="reason" value={kind} all={REASONS.map((k) => [k, say(k)] as const)} onChange={setKind} /><div className="field"><label htmlFor="what">{say('reportText')}</label><textarea id="what" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} /></div><p className="small">{say('reportPrivate')}</p><div><button className="main" disabled={!text.trim()}>{say('sendReport')}</button></div></form>
      <section className="stack"><h2>{say('myReports')}</h2>{!n && !cases.length && <p>{say('noReports')}</p>}<ul className="plain">{view.help.map((h) => <li key={h.id} className="box" data-testid="report"><b>{say(h.state)}</b><p>{h.text}</p>{h.state === 'REFUSED' && <div><button onClick={() => void device.dismissHelp(h.id).then(refresh)}>{say('remove')}</button></div>}</li>)}{cases.map((c) => <li key={c.id} className="box" data-testid="report"><b>{say('caseNo', { c: c.number })}: {say(c.state)}</b><p>{c.kind === 'HANDOVER' ? say('disputedTitle') : c.text}</p>{c.note && <p>{say('answerNote', { t: c.note })}</p>}{c.canAppeal && <Appeal id={c.id} done={load} />}</li>)}</ul></section></>}
    <Guide />
    <section className="stack"><h2>{say('officialTitle')}</h2><p>{say('officialNote')}</p><ul>{OFFICIAL.map(([key, url]) => <li key={key}><a href={url} target="_blank" rel="noopener noreferrer">{say(key)}</a></li>)}</ul></section>
    {view.signedIn && <section className="stack"><h2>{say('deleteTitle')}</h2><p>{say('deleteBody')} {say('deleteKept')}</p>{problem && <p className="error" role="alert">{problem}</p>}<div><button className="bad" onClick={() => setSure(true)}>{say('deleteTitle')}</button></div></section>}
    {sure && <Confirm title={say('deleteTitle')} yes={say('yesDelete')} no={say('notNow')} onClose={() => setSure(false)} onYes={() => { setSure(false); void device.act('DELETE', '/me').then((r) => { if (r.ok) { tell(''); void signOut(); } else setProblem(say('needsConnection')); }); }}><p>{say('deleteBody')}</p></Confirm>}</>;
}
