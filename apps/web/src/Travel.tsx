import { useEffect, useState } from 'react';
import { alarmDue, askGuide, readTicket, type DemoTicket, type Sure } from '@berthswap/passenger';
import { ask } from './connection.ts';
import { useFresh } from './Together.tsx';
import { Title, clock, day, moment, useApp } from './ui.tsx';

interface TravelData { stage: 'NOT_STARTED' | 'UNDER_WAY' | 'ENDED'; updatedAt: string; between: [number, number] | null; percent: number; board: number; alight: number; minutesToMyStop: number | null; stops: { name: string; arrive: number | null; halt: number | null; late: number; skipped: boolean }[] }
const at = (m: number | null) => (m === null ? '' : clock({ minute: ((Math.round(m) % 1440) + 1440) % 1440 }));
const ALARM = 'berthswap-alarm';
/** The made-up train, and a reminder that is honest about what it cannot do. */
export function Travel() {
  const { say, lang, trip, closed } = useApp(), { data: t } = useFresh<TravelData>(trip && !closed ? `/journeys/${trip.journeyId}/travel` : null, 3000);
  const [before, setBefore] = useState<number | null>(() => { const n = Number(sessionStorage.getItem(ALARM)); return n > 0 ? n : null; }), [wanted, setWanted] = useState('15'), [denied, setDenied] = useState(false), [ringing, setRinging] = useState(false), data = t === 'loading' ? null : t, mine = data?.stops[data.alight]?.name ?? '';
  const due = alarmDue(before, data);
  const ring = () => { setRinging(true); try { navigator.vibrate?.([300, 150, 300]); } catch { /* Not every device can. */ } if ('Notification' in window && Notification.permission === 'granted') { try { new Notification(say('alarmNow', { s: mine }), { body: say('simulation') }); } catch { /* Shown on the page anyway. */ } } };
  useEffect(() => { if (due) { ring(); setBefore(null); sessionStorage.removeItem(ALARM); } }, [due]);
  const set = async () => { const n = Number(wanted); setBefore(n); sessionStorage.setItem(ALARM, String(n)); if (!('Notification' in window) || (Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission) !== 'granted') setDenied(true); };
  if (!data) return t === 'loading' ? null : <section className="box"><h2>{say('travelTitle')}</h2><p>{say('emptyStaleTitle')}</p></section>;
  const [a, b] = data.between ?? [0, 0], where = data.stage === 'NOT_STARTED' ? say('travelNot') : data.stage === 'ENDED' ? say('travelEnded') : a === b ? say('travelAt', { s: data.stops[a]!.name }) : say('travelBetween', { a: data.stops[a]!.name, b: data.stops[b]!.name, n: data.percent });
  return <section className="box" data-testid="travel"><h2>{say('travelTitle')}</h2>{ringing && <p className="hint row" role="alert"><b>{say('alarmNow', { s: mine })}</b> <button onClick={() => setRinging(false)}>{say('close')}</button></p>}<p><b>{where}</b></p>
    {data.stage === 'UNDER_WAY' && <><progress max={data.alight - data.board} value={Math.max(0, a - data.board + data.percent / 100)} aria-label={say('travelTitle')} /><p>{say('travelLeft', { n: data.minutesToMyStop ?? 0 })}</p></>}
    <details><summary>{say('timeline')}</summary><ul>{data.stops.slice(data.board, data.alight + 1).map((x, i) => <li key={i}>{x.name}{x.arrive !== null && ` · ${say('arrives', { t: at(x.arrive) })}`}{x.halt !== null && x.halt > 0 && ` · ${say('travelHalt', { n: x.halt })}`}{x.late > 0 && <b> · {say('travelLate', { n: x.late })}</b>}{x.skipped && <b> · {say('skippedStop')}</b>}</li>)}</ul></details>
    <p className="small">{say('travelSource', { t: moment(data.updatedAt, lang) })}</p>
    {data.stage !== 'ENDED' && <div className="stack"><h3>{say('alarmTitle')}</h3>{before === null ? <form className="row" onSubmit={(e) => { e.preventDefault(); void set(); }}><div className="field"><label htmlFor="alarm">{say('alarmBefore')}</label><input id="alarm" type="number" min={1} max={600} required value={wanted} onChange={(e) => setWanted(e.target.value)} /></div><button>{say('alarmSet')}</button></form> : <p className="row" role="status">{say('alarmOn', { n: before, s: mine })} <button onClick={() => { setBefore(null); sessionStorage.removeItem(ALARM); }}>{say('alarmOff')}</button></p>}{denied && <p>{say('alarmDenied')}</p>}<div><button onClick={ring}>{say('alarmTry')}</button></div><p className="small">{say('alarmLimits')}</p></div>}</section>;
}

interface Share { preview: { stage: TravelData['stage'] }; link: { id: string; expiresAt: string; openedAt: string[] } | null }
export function Sharing() {
  const { say, lang, trip, act } = useApp(), { data: s, again } = useFresh<Share>('/sharing', 8000), [url, setUrl] = useState('');
  if (s === 'loading' || !s) return null;
  const make = async () => { const r = await act('POST', '/sharing', { journeyId: trip!.journeyId }), token = r.ok ? (r.body as { token: string | null }).token : null; setUrl(token ? `${location.origin}/#/shared/${token}` : ''); await again(); };
  return <section className="box" data-testid="sharing"><h2>{say('shareTitle')}</h2><p>{say('shareWhy')}</p><p>{say('sharePreview', { s: say(`stage_${s.preview.stage}`) })}</p>
    {s.link && <p>{say('shareLive', { d: moment(s.link.expiresAt, lang) })} {s.link.openedAt.length ? say('shareOpened', { n: s.link.openedAt.length, t: moment(s.link.openedAt.at(-1)!, lang) }) : say('shareNever')}</p>}
    {url && s.link && <><p className="hint" data-testid="share-link">{url}</p><p>{say('shareOnce')}</p></>}
    <div className="row"><button onClick={() => void make()}>{say(s.link ? 'shareNew' : 'shareMake')}</button>{url && s.link && <button onClick={() => void navigator.clipboard?.writeText(url)}>{say('shareCopy')}</button>}{s.link && <button className="bad" onClick={() => void act('POST', '/sharing/revoke', { id: s.link!.id }).then(() => { setUrl(''); return again(); })}>{say('shareStop')}</button>}</div></section>;
}
/** What someone at home sees. No sign-in, and nothing but the stage. */
export function Shared({ token }: { token: string }) {
  const { say } = useApp(), [stage, setStage] = useState<TravelData['stage'] | 'GONE' | null>(null);
  useEffect(() => { let over = false, timer = 0; const round = async () => { try { const r = await ask('GET', `/shared/${encodeURIComponent(token)}`); if (!over) setStage(r.status === 200 ? (r.body as { stage: TravelData['stage'] }).stage : 'GONE'); } catch { /* Keep what was shown and try again. */ } if (!over) timer = window.setTimeout(round, 30_000); }; void round(); return () => { over = true; clearTimeout(timer); }; }, [token]);
  return <><Title>{say('sharedTitle')}</Title><p className="big" role="status" data-testid="shared">{stage === null ? say('loading') : stage === 'GONE' ? say('sharedGone') : say(`stage_${stage}`)}</p><p>{say('limit1')}</p></>;
}

export function Guide() {
  const { say, lang, trip } = useApp(), [q, setQ] = useState(''), [asked, setAsked] = useState(''), stops = (trip?.stops ?? []).map((s) => ({ name: s.name, time: clock(s.arrival ?? s.departure) })), a = asked ? askGuide(asked, lang, say, stops) : null;
  return <form className="box" onSubmit={(e) => { e.preventDefault(); setAsked(q); }}><h2>{say('guideTitle')}</h2><p className="small">{say('guideNote')}</p><div className="field"><label htmlFor="guide">{say('guideAsk')}</label><input id="guide" size={36} maxLength={120} value={q} onChange={(e) => setQ(e.target.value)} /></div><div><button disabled={!q.trim()}>{say('guideGo')}</button></div>{asked && <div role="status" data-testid="guide"><p>{a ? a.text : say('guideUnknown')}</p>{a && <p className="small">{say('guideSource', { s: a.source })}</p>}</div>}</form>;
}

/** Reads a demo ticket without sending it anywhere. The personal code is never in the file, so a file alone opens nothing. */
export function Import({ onRead }: { onRead(link: string): void }) {
  const { say, lang } = useApp(), [t, setT] = useState<{ ticket: DemoTicket; sure: Record<string, Sure> } | null>(null), [problem, setProblem] = useState(''), [who, setWho] = useState(''), [code, setCode] = useState('');
  const read = async (f: File | undefined) => { setT(null); setProblem(''); if (!f) return; const r = f.size > 65_536 ? ({ ok: false, why: 'TOO_LARGE' } as const) : readTicket(new Uint8Array(await f.arrayBuffer())); if (!r.ok) return setProblem(say(`import${r.why}`)); setT({ ticket: r.ticket, sure: r.sure }); setWho(r.ticket.riders.length === 1 ? r.ticket.riders[0]!.reference : ''); };
  const line = (name: 'fTrain' | 'fDate' | 'fFrom' | 'fTo', key: 'train' | 'date' | 'from' | 'to', v: string) => <div><dt>{say(name)} ({say(`import${t!.sure[key]!}` as 'importSURE')})</dt><dd>{v}</dd></div>;
  return <section className="box" data-testid="import"><h2>{say('importTitle')}</h2><p>{say('importWhy')}</p><div className="field"><label htmlFor="file">{say('importPick')}</label><input id="file" type="file" accept="application/pdf,.pdf" onChange={(e) => void read(e.target.files?.[0])} /></div>{problem && <p className="error" role="alert">{problem}</p>}
    {t && <div className="stack"><h3>{say('importCheck')}</h3><dl>{line('fTrain', 'train', t.ticket.train)}{line('fDate', 'date', t.sure['date'] === 'SURE' ? day(t.ticket.date, lang) : t.ticket.date)}{line('fFrom', 'from', t.ticket.from)}{line('fTo', 'to', t.ticket.to)}</dl>
      <fieldset><legend>{say(t.ticket.riders.length > 1 ? 'importWho' : 'fReference')}</legend>{t.ticket.riders.map((r) => <label key={r.reference}><input type="radio" name="rider" checked={who === r.reference} onChange={() => setWho(r.reference)} />{r.reference}, {r.berth}</label>)}</fieldset>
      <div className="field"><label htmlFor="own-code">{say('importCode')}</label><input id="own-code" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} /></div><div><button type="button" disabled={!who || !code.trim()} onClick={() => { onRead(`${t.ticket.scenario}/${who}/${code.trim()}`); setT(null); setCode(''); }}>{say('importCheck')}</button></div></div>}</section>;
}
