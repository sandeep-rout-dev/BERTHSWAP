import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { View } from '@berthswap/client';
import { device, store } from './connection.ts';
import type { BerthInfo } from './Coach.tsx';
import { Find, freshMemory, type Memory } from './Find.tsx';
import { Journey, Print } from './Journey.tsx';
import { applyLook, loadLook, type Look } from './look.ts';
import { Help, Inbox } from './Other.tsx';
import { isQuiet, minuteNow } from '@berthswap/passenger';
import { Requests } from './Requests.tsx';
import { Shared } from './Travel.tsx';
import { Explore, Join, Welcome } from './Start.tsx';
import { sayIn, type Key } from '@berthswap/passenger';
import { AppContext, Choice, clock, day, type App, type Message, type Plan, type RequestRow, type Trip } from './ui.tsx';
import { LIVE_STATES } from '@berthswap/passenger';
import './styles.css';

const SHARED = 'berthswap-shared', QUIET_MS = 5 * 60_000;
const route = () => location.hash.replace(/^#/, '') || '/';
const others = new BroadcastChannel('berthswap');
const shared = { on: () => localStorage.getItem(SHARED) !== null, touch: () => { if (shared.on()) localStorage.setItem(SHARED, String(Date.now())); }, start: () => localStorage.setItem(SHARED, String(Date.now())), stop: () => localStorage.removeItem(SHARED), due: () => shared.on() && Date.now() - Number(localStorage.getItem(SHARED)) >= QUIET_MS };

function Site() {
  const [look, setLook] = useState<Look>(loadLook), [path, setPath] = useState(route), [view, setView] = useState<View | null>(null), [note, setNote] = useState(''), [left, setLeft] = useState(false), [locked, setLocked] = useState(false), [memory, setMemory] = useState<Memory>(freshMemory), [berths, setBerths] = useState<readonly BerthInfo[] | null>(null), [tries, setTries] = useState(0);
  const main = useRef<HTMLElement>(null), say = useMemo(() => sayIn(look.lang), [look.lang]);
  useEffect(() => applyLook(look), [look]);
  useEffect(() => { const f = () => { setPath(route()); setNote(''); document.body.dataset['moved'] = '1'; }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);

  const show = useCallback(async () => setView(await device.view()), []);
  const refresh = useCallback(async () => { await device.sync(true); await show(); }, [show]);
  const forget = useCallback(() => { shared.stop(); setMemory(freshMemory()); setBerths(null); setNote(''); setLeft(true); location.replace('#/'); }, []);
  const signOut = useCallback(async () => { const done = device.signOut(); await store.keys(); forget(); setView(null); others.postMessage('out'); await Promise.race([done, new Promise((r) => setTimeout(r, 3000))]); await show(); }, [forget, show]);

  // Look for news: often while a plan is open, calmly otherwise, and more slowly each time the connection fails.
  useEffect(() => {
    // Only the newest round plans the next one. Otherwise every hurried change of screen would start one more endless chain.
    let timer = 0, over = false, newest = 0;
    const round = async () => {
      const mine = ++newest;
      if (shared.due()) await signOut();
      await device.sync();
      if (over || mine !== newest) return;
      const v = await device.view();
      setView(v);
      if (mine !== newest) return;
      clearTimeout(timer);
      const busy = v.online && v.plans.some((p) => LIVE_STATES.includes(p.state));
      timer = window.setTimeout(round, document.hidden ? 15_000 : busy ? 2500 : v.nextTryMs);
    };
    // On a shared device the time is checked before anything is shown.
    void (shared.due() ? signOut() : show()).then(round);
    const now = () => { clearTimeout(timer); void round(); }, seen = () => { if (!document.hidden) now(); }, told = () => { forget(); void show(); };
    addEventListener('online', now); addEventListener('offline', now); addEventListener('hashchange', now); document.addEventListener('visibilitychange', seen); others.addEventListener('message', told);
    for (const e of ['pointerdown', 'keydown'] as const) addEventListener(e, shared.touch);
    const lock = window.setInterval(() => { if (shared.due()) void signOut(); }, 10_000);
    // A page brought back by the Back button must look again before showing anything.
    const back = (e: PageTransitionEvent) => { if (e.persisted) location.reload(); };
    addEventListener('pageshow', back);
    return () => { over = true; clearTimeout(timer); clearInterval(lock); removeEventListener('online', now); removeEventListener('offline', now); removeEventListener('hashchange', now); document.removeEventListener('visibilitychange', seen); others.removeEventListener('message', told); removeEventListener('pageshow', back); for (const e of ['pointerdown', 'keydown'] as const) removeEventListener(e, shared.touch); };
  }, [show, signOut, forget, tries]);

  const trip = (view?.journeys[0] as Trip | undefined) ?? null, coach = trip?.agreed[0]?.coach ?? trip?.ticket.coach, tripId = trip?.runId, updated = trip?.updatedAt;
  useEffect(() => {
    if (!tripId || !coach) return;
    let on = true;
    void (async () => {
      const kept = (await store.get('layout')) as { coaches: { name: string; berths?: BerthInfo[] }[] } | undefined, fresh = (await device.read(`/runs/${tripId}/layout`)) as typeof kept | null;
      // Someone may have signed out meanwhile: then nothing is kept.
      if (fresh && (await device.view()).signedIn) await store.set('layout', fresh);
      if (on) setBerths((fresh ?? kept)?.coaches.find((c) => c.name === coach)?.berths ?? null);
    })();
    return () => { on = false; };
  }, [tripId, coach, updated, berths === null && path]);

  const act = useCallback<App['act']>(async (method, url, body, quiet = []) => {
    setNote('');
    const r = await device.act(method, url, body);
    await show();
    if (!r.ok && !quiet.includes(r.why)) setNote(r.why === 'NEEDS_CONNECTION' ? say('needsConnection') : (r.body as { message?: Record<string, string> } | undefined)?.message?.[look.lang] ?? say('somethingWrong'));
    return r;
  }, [say, look.lang, show]);
  const [area, sub = ''] = path.replace(/^\//, '').split('/') as [string, string?], title = say(area === 'find' || area === 'requests' || area === 'inbox' || area === 'help' ? area : 'journey');
  useEffect(() => { document.title = `${title} · BerthSwap (${say('simulation')})`; }, [title, say]);
  if (!view) return <main><p role="status">{say('loading')}</p></main>;

  const inbox = view.inbox as Message[], unread = inbox.filter((m) => !m.read).length, quietNow = !trip || trip.alerts.mode === 'OFF' || isQuiet(trip.alerts.quiet, minuteNow());
  const plans = view.plans as unknown as Plan[], needsMe = plans.filter((p) => (p.state === 'READY_CHECK' && !p.ready) || (p.canAccept && !view.pending.some((x) => x.planId === p.id))).length;
  const app: App = { say, lang: look.lang, view, trip, plans, requests: view.requests as RequestRow[], inbox, closed: trip !== null && Date.parse(trip.endsAt) <= view.serverNow, go: (p) => { location.hash = p; }, refresh, tell: setNote, act, lock: setLocked, signOut };
  const keep = (m: Partial<Memory>) => setMemory((old) => ({ ...old, ...m }));
  const joining = area === 'join', inside = view.signedIn && !joining && area !== 'shared';
  const screen = joining ? <Join key={path} link={path.length > 6 ? path : ''} onIn={(s) => { if (s) shared.start(); else shared.stop(); setLeft(false); setMemory(freshMemory()); location.replace('#/'); setTries(tries + 1); }} />
    : area === 'shared' ? <Shared key={sub} token={sub} /> : area === 'help' ? <Help /> : !view.signedIn ? (area === 'explore' ? <Explore /> : <Welcome left={left} />)
    : area === 'find' ? <Find memory={memory} keep={keep} berths={berths} tab={sub} /> : area === 'requests' ? <Requests id={sub} /> : area === 'inbox' ? <Inbox key={JSON.stringify(trip?.alerts)} /> : area === 'print' ? <Print /> : <Journey berths={berths} />;
  const tabs: [string, Key, number][] = [['', 'journey', 0], ['find', 'find', 0], ['requests', 'requests', needsMe], ['inbox', 'inbox', quietNow ? 0 : unread], ['help', 'help', 0]];
  const set = (x: Partial<Look>) => setLook({ ...look, ...x });
  return <AppContext value={app}><a className="skip" href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}>{say('skip')}</a>
    <div className={inside ? 'shell' : ''}><header><div><b>BerthSwap</b><br /><strong data-testid="simulation">{say('simulation')}</strong></div>
      <div className="trip">{inside && trip && <div><b>{trip.train}</b> · {trip.from} – {trip.to} · {day(trip.ticket.from.date, look.lang)} {clock(trip.ticket.from.departure)}</div>}{inside && <div className="small" role="status" data-testid="connection">{view.online ? say('upToDate') : view.ageMinutes === null ? say('connecting') : view.ageMinutes === 0 ? say('offlineNow') : say('offlineAge', { n: view.ageMinutes })}</div>}</div>
      <details><summary>{say('settings')}</summary><div>
        <Choice legend={say('language')} name="lang" value={look.lang} all={[['en', 'English'], ['hi', 'हिंदी']]} onChange={(lang) => { if (!locked && !document.querySelector('dialog[open]')) set({ lang }); }} />{locked && <p>{say('languageLocked')}</p>}{look.lang === 'hi' && <p className="small">{say('hindiDraft')}</p>}
        <Choice legend={say('textSize')} name="size" value={look.size} all={[['normal', say('sizeNormal')], ['large', say('sizeLarge')], ['largest', say('sizeLargest')]]} onChange={(size) => set({ size })} />
        <Choice legend={say('theme')} name="theme" value={look.theme} all={[['auto', say('themeAuto')], ['light', say('themeLight')], ['dark', say('themeDark')], ['contrast', say('themeContrast')]]} onChange={(theme) => set({ theme })} /></div></details></header>
      {inside && <nav className="bar" aria-label={say('mainMenu')}>{tabs.map(([to, key, n]) => <a key={key} href={`#/${to}`} aria-current={area === to || (to === '' && area === 'print') ? 'page' : undefined}>{say(key)}{n > 0 && <> <span className="badge" aria-label={key === 'inbox' ? say('newMessages', { n }) : say('nextReady')}>{n}</span></>}</a>)}</nav>}
      <main ref={main} id="main" tabIndex={-1}><div className="live" role="status">{note && <p className="hint">{note}</p>}</div>{screen}</main></div></AppContext>;
}

if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => { /* The site works without it, only not offline. */ });
createRoot(document.getElementById('app')!).render(<StrictMode><Site /></StrictMode>);
