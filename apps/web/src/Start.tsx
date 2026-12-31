import { useEffect, useState } from 'react';
import { LAYOUTS } from '@berthswap/domain';
import { BOARDINGS, STATIONS, findBoardings, type Boarding } from '@berthswap/passenger';
import { BerthCheck, Coach } from './Coach.tsx';
import { ask, device } from './connection.ts';
import { Import } from './Travel.tsx';
import { Title, day, useApp } from './ui.tsx';

const THREE = [{ who: 'Asha', a: 1, b: 2 }, { who: 'Dev', a: 2, b: 3 }, { who: 'Meera', a: 3, b: 1 }] as const;
function Example() {
  const { say } = useApp(), [yes, setYes] = useState<readonly string[]>([]), all = yes.length === 3;
  return <section className="box example" aria-labelledby="example"><h2 id="example">{say('exampleTitle')}</h2><p>{say('exampleIntro')}</p>
    <div className="pair">
      <ul className="plain">{THREE.map(({ who, a, b }) => <li key={who}><p>{say('exampleRider', { who, a, b })}</p><label><input type="checkbox" checked={yes.includes(who)} onChange={(e) => setYes(e.target.checked ? [...yes, who] : yes.filter((x) => x !== who))} />{say('exampleAgrees', { who })}</label></li>)}</ul>
      <div className="stack" role="status"><p className={all ? 'hint' : ''}><b>{all ? say('exampleAll') : say('exampleNothing', { n: yes.length })}</b></p><ul className="plain">{THREE.map(({ who, a, b }) => <li key={who} className="big">{say('exampleNow', { who, n: all ? b : a })}</li>)}</ul></div>
    </div></section>;
}
export function Welcome({ left }: { left: boolean }) {
  const { say } = useApp();
  return <>
    {left && <p className="hint" role="status">{say('signedOut')}</p>}
    <Title>{say('welcomeTitle')}</Title><p>{say('welcomeLead')}</p>
    <div className="row"><a className="button main" href="/control">{say('trySample')}</a><a className="button" href="#/join">{say('haveCode')}</a><a className="button" href="#/explore">{say('explore')}</a><a className="button" href="/replay">{say('showcase')}</a></div>
    <Example />
    <section className="stack"><h2>{say('limitsTitle')}</h2><ul><li>{say('limit1')}</li><li>{say('limit2')}</li><li>{say('limit3')}</li><li>{say('limit4')}</li></ul><p className="small">{say('installNote')}</p></section>
  </>;
}

const readCode = (s: string) => { const m = /(?:^|\/)([0-9a-f-]{36})\/([\w-]{1,40})\/([\w-]{1,40})\/?$/.exec(s.trim()); return m ? { scenario: m[1]!, reference: m[2]!, code: m[3]! } : null; };
/** From a demo link to a signed-in rider. The link leaves the address bar at once, so going back does not bring it up again. */
export function Join({ link, onIn }: { link: string; onIn(shared: boolean): void }) {
  const { say, view, tell, lang } = useApp();
  const [text, setText] = useState(link), [who, setWho] = useState<{ scenario: string; contact: string } | null>(null), [message, setMessage] = useState(''), [code, setCode] = useState(''), [shared, setShared] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (link) history.replaceState(null, '', '#/join'); }, [link]);
  const work = async (f: () => Promise<void>) => { setBusy(true); setError(''); try { await f(); } catch { setError(say('needsConnection')); } setBusy(false); };
  const problem = (body: unknown) => (body as { message?: Record<string, string> } | null)?.message?.[lang] ?? say('somethingWrong');
  const sendCode = async (to: { scenario: string; contact: string }) => {
    const r = await ask('POST', '/auth/otp', to);
    if (r.status !== 202) return setError(problem(r.body));
    const inbox = await ask('GET', `/demo/otp-inbox?scenario=${to.scenario}&contact=${to.contact}`);
    if (inbox.status !== 200) return setError(problem(inbox.body));
    setMessage((inbox.body as { code: string }).code); setWho(to); setCode('');
  };
  const start = () => work(async () => { const c = readCode(text); if (!c) return setError(say('demoCodeBad')); await sendCode({ scenario: c.scenario, contact: `demo-${crypto.randomUUID().slice(0, 13)}` }); });
  const open = () => work(async () => {
    const c = readCode(text)!, v = await ask('POST', '/auth/verify', { ...who, code: code.trim() });
    if (v.status !== 201) return setError(v.status === 404 || v.status === 400 ? say('otpBad') : problem(v.body));
    await device.signIn((v.body as { token: string }).token);
    const claim = await device.act('POST', '/journey-claims', { reference: c.reference, code: c.code });
    if (!claim.ok) { await device.signOut(); setWho(null); return setError(claim.why === 'NEEDS_CONNECTION' ? say('needsConnection') : problem(claim.body)); }
    tell(''); onIn(shared);
  });
  return <><Title>{say('signInTitle')}</Title>
    {view.signedIn && <p className="hint">{say('someoneElse')}</p>}
    {!who ? <form className="box" onSubmit={(e) => { e.preventDefault(); void start(); }}><div className="field"><label htmlFor="demo">{say('demoCode')}</label><input id="demo" size={36} value={text} autoComplete="off" spellCheck={false} aria-describedby="demo-hint" onChange={(e) => setText(e.target.value)} /><p id="demo-hint" className="small">{say('demoCodeHint')} {say('limit1')}</p></div><button className="main" disabled={busy}>{say('continue')}</button></form>
      : <form className="box" onSubmit={(e) => { e.preventDefault(); void open(); }}><p>{say('otpIntro')}</p><p className="hint" data-testid="practice-message" role="status">{say('otpInbox', { n: message })}</p>
        <div className="field"><label htmlFor="otp">{say('otpCode')}</label><input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} size={8} value={code} onChange={(e) => setCode(e.target.value)} /></div>
        <label><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />{say('sharedPhone')}</label>
        <div className="row"><button className="main" disabled={busy}>{say('openJourney')}</button><button type="button" disabled={busy} onClick={() => void work(() => sendCode(who))}>{say('otpAgain')}</button></div></form>}
    {error && <p className="error" role="alert">{error}</p>}
    {!who && <Import onRead={(link) => { setText(link); setError(''); }} />}
  </>;
}

const DATES = [...new Set(BOARDINGS.map((b) => b.boardDate))].sort();
export function Explore() {
  const { say, lang } = useApp(), [code, setCode] = useState(STATIONS[0]![0]), [date, setDate] = useState(DATES[0]!), [found, setFound] = useState<Boarding[] | null>(null), [chosen, setChosen] = useState<Boarding | null>(null), [berth, setBerth] = useState<number[]>([]);
  const layout = LAYOUTS.find((l) => l.id === '3A-LHB-72')!;
  const line = (b: Boarding) => <><span>{say('boarding', { t: b.train, s: b.station, c: b.code, d: `${day(b.boardDate, lang)}, ${b.departure}`, k: b.stop, m: b.stops })}</span><span className="small">{b.daysEarlier ? say('startedEarlier', { d: day(b.originDate, lang), n: b.daysEarlier }) : say('startedSame')} {say('towards', { s: b.towards })}.</span></>;
  return <><Title>{say('exploreTitle')}</Title><p>{say('exploreNote')}</p>
    <form className="box" onSubmit={(e) => { e.preventDefault(); const x = findBoardings(code, date); setFound(x); setChosen(x.length === 1 ? x[0]! : null); }}>
      <div className="field"><label htmlFor="station">{say('station')}</label><select id="station" value={code} onChange={(e) => setCode(e.target.value)}>{STATIONS.map(([c, n]) => <option key={c} value={c}>{n} ({c})</option>)}</select></div>
      <div className="field"><label htmlFor="date">{say('boardDate')}</label><select id="date" value={date} onChange={(e) => setDate(e.target.value)}>{DATES.map((d) => <option key={d} value={d}>{day(d, lang)}</option>)}</select></div>
      <button className="main">{say('search')}</button></form>
    {found && <section className="stack"><p role="status">{found.length === 0 ? say('foundNone') : found.length === 1 ? say('foundOne') : say('foundMany', { n: found.length })}</p>{found.map((b) => <button key={b.id} className="pick" aria-pressed={chosen?.id === b.id} onClick={() => setChosen(b)}>{line(b)}</button>)}</section>}
    {chosen && <section className="box"><p className="small">{layout.name}. {layout.provenance.label}.</p><BerthCheck berths={layout.berths} say={say} /><Coach berths={layout.berths} marks={{ picked: berth }} onPick={(n) => setBerth([n])} say={say} name={say('coachMap')} /></section>}
    <p className="row"><a className="button" href="#/">{say('back')}</a></p></>;
}
