import { useCallback, useEffect, useState } from 'react';
import { device } from './connection.ts';
import { Coach, type BerthInfo } from './Coach.tsx';
import { Choice, Empty, LIVE_STATES, Title, kindKey, moment, useApp, type RequestRow, type Swap } from './ui.tsx';
import { KINDS, PLACES, describeWish, type Kind, type Place, type Wish } from './text.ts';

type Level = 'REQUIRED' | 'PREFERRED' | 'IRRELEVANT';
export interface Form { mode: 'quick' | 'smart'; kinds: Kind[]; level: Level; near: string; bays: string; nearLevel: Level; place: Place | ''; placeLevel: Level; helper: boolean; exact: number[]; editing: { id: string; revision: number } | null; problem: string }
export interface Filters { kind: Kind | ''; part: '' | 'FRONT' | 'MIDDLE' | 'REAR'; same: boolean; sort: 'FIT' | 'RECENT' }
/** Kept while the rider moves around, and forgotten when they sign out. */
export interface Memory { form: Form; filters: Filters; board: Board | null; option: number }
export const freshMemory = (): Memory => ({ form: { mode: 'quick', kinds: [], level: 'REQUIRED', near: '', bays: '1', nearLevel: 'PREFERRED', place: '', placeLevel: 'PREFERRED', helper: false, exact: [], editing: null, problem: '' }, filters: { kind: '', part: '', same: false, sort: 'FIT' }, board: null, option: 0 });
interface Post { post: string; kind: Kind; part: 'FRONT' | 'MIDDLE' | 'REAR'; sameJourney: boolean; age: 'NEW' | 'EARLIER'; fits: boolean }
interface Board { snapshot: string; total: number | null; few: boolean; more: boolean; posts: Post[]; page: number }
interface Props { memory: Memory; keep(m: Partial<Memory>): void; berths: readonly BerthInfo[] | null; tab: string }

export function toWish(f: Form): Wish {
  if (f.exact.length) return { berths: f.exact };
  const smart = f.mode === 'smart', near = Number(f.near), bays = Number(f.bays);
  return {
    ...(f.kinds.length && { berth: { kinds: f.kinds, level: smart ? f.level : 'REQUIRED' as const } }),
    ...(smart && Number.isInteger(near) && near > 0 && { near: { berth: near, bays: Number.isInteger(bays) && bays >= 0 ? bays : 1, level: f.nearLevel } }),
    ...(smart && f.place && { location: { wish: f.place, level: f.placeLevel } }), ...(smart && f.helper && { helper: true }),
  };
}
const toForm = (w: Wish, editing: Form['editing']): Form => ({ ...freshMemory().form, mode: w.near || w.location || w.helper || (w.berth && w.berth.level !== 'REQUIRED') ? 'smart' : 'quick', kinds: [...(w.berth?.kinds ?? [])], level: w.berth?.level ?? 'REQUIRED', near: w.near ? String(w.near.berth) : '', bays: String(w.near?.bays ?? 1), nearLevel: w.near?.level ?? 'PREFERRED', place: w.location?.wish ?? '', placeLevel: w.location?.level ?? 'PREFERRED', helper: w.helper ?? false, exact: [...(w.berths ?? [])], editing });

export function Find(p: Props) {
  const { say, trip, closed } = useApp(), tabs = [['', 'tabAsk'], ['options', 'tabOptions'], ['board', 'tabBoard'], ['invite', 'tabInvite'], ['watches', 'tabWatch']] as const;
  if (!trip) return <><Title>{say('find')}</Title><p role="status">{say('loading')}</p></>;
  const body = closed ? <Empty title={say('emptyClosedTitle')}><p>{say('journeyClosed')}</p><a className="button" href="#/">{say('journey')}</a></Empty>
    : !trip.eligibility.eligible ? <p className="hint">{say(trip.eligibility.state)}</p>
    : p.tab === 'options' ? <Options {...p} /> : p.tab === 'board' ? <BoardTab {...p} /> : p.tab === 'invite' ? <Invite /> : p.tab === 'watches' ? <Watches /> : <Ask {...p} />;
  return <><Title>{say('find')}</Title><nav className="tabs" aria-label={say('find')}>{tabs.map(([t, key]) => <a key={t} href={`#/find${t && `/${t}`}`} aria-current={p.tab === t ? 'page' : undefined}>{say(key)}</a>)}</nav>{body}</>;
}

function Lines({ wish }: { wish: Wish }) { const { say } = useApp(); return <ul>{describeWish(wish, say).map((x) => <li key={x}>{x}</li>)}</ul>; }
function Ask({ memory: { form: f }, keep, berths }: Props) {
  const { say, trip, requests, act, go, tell } = useApp(), mine = requests.filter((r) => r.journeyId === trip!.journeyId), current = mine.filter((r) => ['DRAFT', 'ACTIVE', 'PAUSED'].includes(r.state)), old = mine.filter((r) => !current.includes(r)).reverse();
  const live = current.find((r) => r.state !== 'DRAFT'), set = (x: Partial<Form>) => keep({ form: { ...f, problem: '', ...x } }), wish = toWish(f), lines = describeWish(wish, say), seat = trip!.agreed[0] ?? trip!.ticket;
  const levels = (['REQUIRED', 'PREFERRED', 'IRRELEVANT'] as const).map((l) => [l, say(l)] as const);
  const save = async (publish: boolean) => {
    const r = f.editing ? await act('PATCH', `/requests/${f.editing.id}`, { revision: f.editing.revision, action: 'EDIT', wish }, ['EXCLUDED_ALL']) : await act('POST', '/requests', { journeyId: trip!.journeyId, wish, publish }, ['EXCLUDED_ALL']);
    if (r.ok) { keep({ form: freshMemory().form, option: 0 }); tell(say('done')); } else if (r.why === 'EXCLUDED_ALL') keep({ form: { ...f, problem: r.why } });
  };
  const step = async (r: RequestRow, action: string) => { if ((await act('PATCH', `/requests/${r.id}`, { revision: r.revision, action })).ok) tell(say('done')); };
  const steps = { DRAFT: [['PUBLISH', 'doPublish'], ['WITHDRAW', 'doWithdraw']], ACTIVE: [['PAUSE', 'doPause'], ['WITHDRAW', 'doWithdraw']], PAUSED: [['RESUME', 'doResume'], ['WITHDRAW', 'doWithdraw']] } as const;
  return <>
    {current.map((r) => <section key={r.id} className="box" data-testid="request"><h2>{say(r.state)}</h2><Lines wish={r.wish} /><div className="row">{steps[r.state as 'DRAFT'].map(([a, key]) => <button key={a} onClick={() => void step(r, a)}>{say(key)}</button>)}<button onClick={() => { keep({ form: toForm(r.wish, { id: r.id, revision: r.revision }) }); document.getElementById('ask-form')?.scrollIntoView(); }}>{say('doEdit')}</button>{r.state === 'ACTIVE' && <button className="main" onClick={() => go('/find/options')}>{say('tabOptions')}</button>}</div></section>)}
    {(!live || f.editing) && <form id="ask-form" className="box" onSubmit={(e) => { e.preventDefault(); void save(true); }}>
      {seat.berth && seat.kind && <p>{say('youHave', { n: seat.berth, k: say(seat.kind) })} {say('whenRest')}</p>}
      {f.editing && <p className="hint">{say('editWarning')}</p>}
      <Choice legend={say('mode')} name="mode" value={f.mode} all={[['quick', say('quick')], ['smart', say('smart')]]} onChange={(mode) => set({ mode })} />
      <fieldset><legend>{say('acceptKinds')}</legend><div className="pills">{KINDS.map((k) => <label key={k}><input type="checkbox" checked={f.kinds.includes(k)} onChange={(e) => set({ exact: [], kinds: KINDS.filter((x) => (x === k ? e.target.checked : f.kinds.includes(x))) })} />{say(k)}</label>)}</div></fieldset>
      {f.mode === 'smart' && <>
        <Choice legend={say('level')} name="level" value={f.level} all={levels} onChange={(level) => set({ level })} />
        <fieldset className="stack"><legend>{say('nearTitle')}</legend><div className="field"><label htmlFor="near">{say('nearBerth')}</label><input id="near" type="number" min={1} value={f.near} onChange={(e) => set({ exact: [], near: e.target.value })} /></div><div className="field"><label htmlFor="bays">{say('nearBays')}</label><input id="bays" type="number" min={0} max={30} value={f.bays} onChange={(e) => set({ bays: e.target.value })} /></div><Choice legend={say('level')} name="near-level" value={f.nearLevel} all={levels} onChange={(nearLevel) => set({ nearLevel })} /></fieldset>
        <fieldset className="stack"><legend>{say('placeTitle')}</legend><div className="field"><label htmlFor="place">{say('placeTitle')}</label><select id="place" value={f.place} onChange={(e) => set({ exact: [], place: e.target.value as Place | '' })}><option value="">{say('placeNone')}</option>{PLACES.map((x) => <option key={x} value={x}>{say(x)}</option>)}</select></div>{f.place && <Choice legend={say('level')} name="place-level" value={f.placeLevel} all={levels} onChange={(placeLevel) => set({ placeLevel })} />}</fieldset>
        <label><input type="checkbox" checked={f.helper} onChange={(e) => set({ helper: e.target.checked })} />{say('helperBox')}</label></>}
      {berths && <details><summary>{say('exactTitle')}</summary>{f.exact.length > 0 && <p className="row">{say('exactNow', { list: f.exact.join(', ') })}<button type="button" onClick={() => set({ exact: [] })}>{say('exactClear')}</button></p>}<div onClick={(e) => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); }}><Coach berths={berths} marks={{ ticket: trip!.ticket.berth, agreed: seat.berth, picked: f.exact }} say={say} name={say('coachMap')} onPick={(n) => { if (n !== seat.berth) set({ kinds: [], exact: f.exact.includes(n) ? f.exact.filter((x) => x !== n) : [...f.exact, n].sort((a, b) => a - b).slice(0, 20) }); }} /></div></details>}
      <section className="stack" aria-live="polite"><h2>{say('previewTitle')}</h2>{lines.length ? <Lines wish={wish} /> : <p>{say('previewNothing')}</p>}<p className="small">{say('privateNote')}</p></section>
      {f.problem && <Empty title={say('emptyExcludedTitle')}><p role="alert">{say('emptyExcluded')}</p><button type="button" onClick={() => { set({}); document.querySelector<HTMLElement>('#ask-form input')?.focus(); }}>{say('reviewSettings')}</button></Empty>}
      <div className="row">{f.editing ? <><button className="main" disabled={!lines.length}>{say('saveChanges')}</button><button type="button" onClick={() => keep({ form: freshMemory().form })}>{say('close')}</button></> : <><button className="main" disabled={!lines.length}>{say('publish')}</button><button type="button" disabled={!lines.length} onClick={() => void save(false)}>{say('saveDraft')}</button></>}</div>
    </form>}
    {old.length > 0 && <details><summary>{say('oldRequests')} ({old.length})</summary><div className="stack">{old.map((r) => <section key={r.id} className="box"><h3>{say(r.state)}</h3><Lines wish={r.wish} /><div className="row"><button onClick={() => void act('POST', '/requests', { journeyId: trip!.journeyId, wish: r.wish, publish: false }).then((x) => { if (x.ok) tell(say('done')); })}>{say('doCopy')}</button>{r.state !== 'ARCHIVED' && <button onClick={() => void step(r, 'ARCHIVE')}>{say('doArchive')}</button>}</div></section>)}</div></details>}
  </>;
}

interface Choices { options: Swap[]; search: 'FINISHED' | 'NOT_FINISHED'; reason: string }
function Options({ berths, memory, keep }: Props) {
  const { say, trip, plans, requests, act, go, view } = useApp(), [c, setC] = useState<Choices | null | 'loading'>('loading');
  const load = useCallback(async () => { setC('loading'); setC((await device.read(`/matches?journey=${trip!.journeyId}`)) as Choices | null); }, [trip!.journeyId]);
  const sign = JSON.stringify([requests, plans.map((p) => [p.id, p.state]), view.online]);
  useEffect(() => { void load(); }, [load, sign]);
  const seat = trip!.agreed[0] ?? trip!.ticket, active = requests.find((r) => r.state === 'ACTIVE' && r.journeyId === trip!.journeyId), open = plans.find((p) => LIVE_STATES.includes(p.state)), again = <button onClick={() => void load()}>{say('searchAgain')}</button>;
  const watch = active && <button onClick={() => void act('POST', '/watches', { journeyId: trip!.journeyId, wish: active.wish }).then((r) => { if (r.ok) go('/find/watches'); })}>{say('watchForIt')}</button>;
  const keepNote = seat.berth ? <p>{say('keepAlways', { n: seat.berth })}</p> : null;
  if (c === 'loading') return <p role="status">{say('loading')}</p>;
  if (!c) return <Empty title={say('emptyStaleTitle')}><p>{say('emptyStale')}</p>{again}</Empty>;
  if (!active || c.reason === 'NOT_ASKING') return <Empty title={say('noRequest')}><a className="button main" href="#/find">{say('askFirst')}</a></Empty>;
  if (!c.options.length) return c.search === 'NOT_FINISHED' ? <Empty title={say('emptyLimitTitle')}><p>{say('emptyLimit')}</p><div className="row">{again}{watch}</div>{keepNote}</Empty> : <Empty title={say('emptyNobodyTitle')}><p>{say('emptyNobody')}</p><div className="row">{watch}{again}</div>{keepNote}</Empty>;
  const i = Math.min(memory.option, c.options.length - 1), o = c.options[i]!;
  return <>{open && <p className="hint row">{say('alreadyAsked')} <a href={`#/requests/${open.id}`}>{say('openIt')}</a></p>}<p>{say(c.search === 'FINISHED' ? 'searchFinished' : 'limitSome')}</p>{keepNote}
    <div className="three">
      <div className="stack">{c.options.map((x, n) => <button key={x.to.berth} className="pick" aria-pressed={n === i} onClick={() => keep({ option: n })}><b>{say('optionLine', { k: say(kindKey(x.to.kind)), n: x.to.berth })}</b><span className="small">{say('optionPeople', { n: x.people })}. {x.baysToWalk ? say('baysAway', { n: x.baysToWalk }) : say('sameBay')}.</span></button>)}</div>
      {berths && <div className="box"><Coach berths={berths} marks={{ ticket: trip!.ticket.berth, agreed: seat.berth, picked: [o.to.berth] }} say={say} name={say('coachMap')} onPick={(b) => { const n = c.options.findIndex((x) => x.to.berth === b); if (n >= 0) keep({ option: n }); }} /></div>}
      <section className="box" data-testid="option-details"><h2>{say('optionLine', { k: say(kindKey(o.to.kind)), n: o.to.berth })}</h2><Compare s={o} /><p className="small">{say('askNote')}</p>{!open && <button className="main" onClick={() => void act('POST', '/matches/ask', { journeyId: trip!.journeyId, berth: o.to.berth }).then((r) => { if (r.ok) go(`/requests/${(r.body as { planId: string }).planId}`); else void load(); })}>{say('askThis')}</button>}</section>
    </div></>;
}
/** Keeping the berth is always the first column. */
export function Compare({ s, review, minutes, changed = [] }: { s: Swap; review?: boolean; minutes?: number | null; changed?: readonly string[] }) {
  const { say } = useApp(), berth = (x: Swap['from']) => `${say('berthN', { n: x.berth })}, ${say(kindKey(x.kind))}, ${say('coachN', { c: x.coach })}`, stretch = say('fromTo', { a: s.startsAt, b: s.endsAt });
  const rows: [string, string, string, string[]][] = [
    [say('rowBerth'), berth(s.from), berth(s.to), ['from', 'to']], [say('rowFor'), stretch, stretch, ['startsAt', 'endsAt']], [say('rowMoves'), '0', String(s.changes), ['changes']],
    [say('rowWalk'), say('nothing'), s.baysToWalk ? say('baysAway', { n: s.baysToWalk }) : say('sameBay'), ['baysToWalk']], [say('rowPeople'), say('onlyYou'), say('rowPeopleValue', { n: s.people - 1 }), ['people']],
    [say('rowFit'), say('noChange'), s.gain > 0 ? say('fitBetter') : s.bringsPartyCloser ? say('fitParty') : say('fitSame'), []],
    ...(review !== undefined ? [[say('rowReview'), say('nothing'), say(review ? 'reviewYes' : 'reviewNo'), []] as [string, string, string, string[]]] : []), ...(minutes != null ? [[say('rowEnds'), say('nothing'), say('minutesLeft', { n: minutes }), []] as [string, string, string, string[]]] : []),
  ];
  return <table data-testid="compare"><thead><tr><td></td><th scope="col">{say('keepColumn')}</th><th scope="col">{say('swapColumn')}</th></tr></thead><tbody>{rows.map(([name, a, b, fields]) => { const mark = fields.some((f) => changed.includes(f)); return <tr key={name} data-changed={mark || undefined}><th scope="row">{name}{mark && ` (${say('changedMark')})`}</th><td>{a}</td><td>{b}</td></tr>; })}</tbody></table>;
}

function BoardTab({ memory: { filters: q, board: b }, keep }: Props) {
  const { say, trip, act, go, plans, requests, view } = useApp(), set = (x: Partial<Filters>) => keep({ filters: { ...q, ...x }, board: null }), open = plans.some((p) => LIVE_STATES.includes(p.state)), asking = requests.some((r) => r.state === 'ACTIVE' && r.journeyId === trip!.journeyId);
  const search = async () => { const r = await act('POST', '/board/search', { journeyId: trip!.journeyId, sort: q.sort, ...(q.kind && { kind: q.kind }), ...(q.part && { part: q.part }), ...(q.same && { sameJourney: true }) }); if (r.ok) keep({ board: { ...(r.body as Board), page: 0 } }); };
  const more = async () => { const r = (await device.read(`/board/${b!.snapshot}?page=${b!.page + 1}`)) as Board | null; if (r) keep({ board: { ...b!, more: r.more, page: b!.page + 1, posts: [...b!.posts, ...r.posts] } }); else keep({ board: null }); };
  return <><p>{say('boardIntro')}</p><form className="box" onSubmit={(e) => { e.preventDefault(); void search(); }}><div className="pair">
    <div className="field"><label htmlFor="f-kind">{say('filterKind')}</label><select id="f-kind" value={q.kind} onChange={(e) => set({ kind: e.target.value as Kind | '' })}><option value="">{say('any')}</option>{KINDS.map((k) => <option key={k} value={k}>{say(k)}</option>)}</select></div>
    <div className="field"><label htmlFor="f-part">{say('filterPart')}</label><select id="f-part" value={q.part} onChange={(e) => set({ part: e.target.value as Filters['part'] })}><option value="">{say('any')}</option>{(['FRONT', 'MIDDLE', 'REAR'] as const).map((k) => <option key={k} value={k}>{say(`part${k}`)}</option>)}</select></div>
    <div className="field"><label htmlFor="f-sort">{say('sortBy')}</label><select id="f-sort" value={q.sort} onChange={(e) => set({ sort: e.target.value as Filters['sort'] })}>{(['FIT', 'RECENT'] as const).map((k) => <option key={k} value={k}>{say(`sort${k}`)}</option>)}</select></div>
    <label><input type="checkbox" checked={q.same} onChange={(e) => set({ same: e.target.checked })} />{say('filterSame')}</label></div><button className="main">{say('search')}</button></form>
    {!asking && <p className="hint row">{say('noRequest')} <a href="#/find">{say('askFirst')}</a></p>}
    {!view.online && <p className="hint">{say('emptyStale')}</p>}
    {b && (b.few ? <Empty title={say('emptyNobodyTitle')}><p>{say('boardFew')}</p></Empty> : <section className="stack"><p role="status">{say('boardCount', { n: b.total! })}</p><ul className="plain">{b.posts.map((x) => <li key={x.post} className="box" data-testid="post"><h3>{say(x.kind)}, {say(`part${x.part}`)}</h3><p>{say(x.fits ? 'postFits' : 'postNot')}. {say(x.sameJourney ? 'journeySame' : 'journeyOther')}. {say(`age${x.age}`)}.</p>{x.fits && !open && <div><button onClick={() => void act('POST', '/board/ask', { journeyId: trip!.journeyId, snapshot: b.snapshot, post: x.post }).then((r) => { if (r.ok) go(`/requests/${(r.body as { planId: string }).planId}`); })}>{say('askPost')}</button></div>}</li>)}</ul>{b.more && <button onClick={() => void more()}>{say('more')}</button>}</section>)}</>;
}
function Invite() {
  const { say, lang, trip, act, go } = useApp(), [mine, setMine] = useState<{ code: string | null; expiresAt: string } | null>(null), [code, setCode] = useState('');
  return <><p>{say('inviteIntro')}</p><div className="pair">
    <section className="box"><h2>{say('makeCode')}</h2>{mine?.code && <div role="status"><p className="big" data-testid="invite">{say('codeIs', { c: mine.code })}</p><p>{say('codeOnce', { t: moment(mine.expiresAt, lang) })}</p></div>}<div><button onClick={() => void act('POST', '/invites', { journeyId: trip!.journeyId }).then((r) => { if (r.ok) setMine(r.body as { code: string; expiresAt: string }); })}>{say('makeCode')}</button></div></section>
    <form className="box" onSubmit={(e) => { e.preventDefault(); void act('POST', '/invites/redeem', { code: code.trim().toUpperCase(), journeyId: trip!.journeyId }).then((r) => { const b = r.body as { planId?: string }; if (r.ok) go(b.planId ? `/requests/${b.planId}` : '/requests'); }); }}><div className="field"><label htmlFor="code">{say('enterCode')}</label><input id="code" value={code} autoComplete="off" onChange={(e) => setCode(e.target.value)} /></div><div><button className="main" disabled={!code.trim()}>{say('useCode')}</button></div></form></div></>;
}
interface WatchRow { id: string; wish: Wish; state: 'WATCHING' | 'FOUND' | 'ENDED'; expiresAt: string }
function Watches() {
  const { say, lang, trip, act, requests, view } = useApp(), [all, setAll] = useState<WatchRow[] | null | 'loading'>('loading'), active = requests.find((r) => ['ACTIVE', 'PAUSED'].includes(r.state));
  const load = useCallback(async () => setAll(((await device.read('/watches')) as { watches: WatchRow[] } | null)?.watches ?? null), []), n = view.inbox.length;
  useEffect(() => { void load(); }, [load, n]);
  return <><p>{say('watchIntro')}</p>{all === 'loading' ? <p role="status">{say('loading')}</p> : !all ? <Empty title={say('emptyStaleTitle')}><button onClick={() => void load()}>{say('refresh')}</button></Empty> : !all.length ? <Empty title={say('watchNone')} /> : <ul className="plain">{all.map((w) => <li key={w.id} className="box" data-testid="watch"><h2>{say(w.state)}</h2><Lines wish={w.wish} /><p className="small">{say('watchUntil', { d: moment(w.expiresAt, lang) })}</p><div className="row">{w.state === 'FOUND' && <a className="button main" href="#/find/options">{say('tabOptions')}</a>}<button onClick={() => void act('DELETE', `/watches/${w.id}`).then(load)}>{say('watchStop')}</button></div></li>)}</ul>}
    {active ? <div><button onClick={() => void act('POST', '/watches', { journeyId: trip!.journeyId, wish: active.wish }).then(load)}>{say('watchOwn')}</button></div> : <a href="#/find">{say('askFirst')}</a>}</>;
}
