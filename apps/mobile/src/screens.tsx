import { useEffect, useState } from 'react';
import { Linking, Share, Vibration, View } from 'react-native';
import { WORDS, type Handover } from '@berthswap/client';
import { KINDS, LIVE_STATES, OPEN_STATES, TALK_STATES, alarmDue, askCard, askGuide, circleLines, compareRows, describeWish, freshForm, isQuiet, kindKey, minuteNow, sayIn, toForm, toWish, type Form, type Key, type Kind, type Swap, type Wish } from '@berthswap/passenger';
import { ask, device, newId } from './connection';
import { Box, Button, Choice, Confirm, Field, H, Hint, Row, T, Tick, clock, moment, useApp, useFresh, type Plan, type RequestRow, type Seat, type Stop } from './kit';

export interface Berth { number: number; kind: Kind; bay: number }
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// --- Signing in ---
const codeIn = (s: string) => { const m = /(?:^|\/)([0-9a-f-]{36})\/([\w-]{1,40})\/([\w-]{1,40})\/?$/.exec(s.trim()); return m ? { scenario: m[1]!, reference: m[2]!, code: m[3]! } : null; };
export function Start({ link, left, onIn }: { link: string; left: boolean; onIn(shared: boolean): void }) {
  const { say, lang } = useApp(), [text, setText] = useState(link), [who, setWho] = useState<{ scenario: string; contact: string } | null>(null), [message, setMessage] = useState(''), [code, setCode] = useState(''), [shared, setShared] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (link) { setText(link); setWho(null); } }, [link]);
  const problem = (b: unknown) => (b as { message?: Record<string, string> } | null)?.message?.[lang] ?? say('somethingWrong'), work = async (f: () => Promise<void>) => { setBusy(true); setError(''); try { await f(); } catch { setError(say('needsConnection')); } setBusy(false); };
  const sendCode = async (to: { scenario: string; contact: string }) => { const r = await ask('POST', '/auth/otp', to); if (r.status !== 202) return setError(problem(r.body)); const i = await ask('GET', `/demo/otp-inbox?scenario=${to.scenario}&contact=${to.contact}`); if (i.status !== 200) return setError(problem(i.body)); setMessage((i.body as { code: string }).code); setWho(to); };
  const open = async () => {
    const c = codeIn(text)!, v = await ask('POST', '/auth/verify', { ...who, code: code.trim() });
    if (v.status !== 201) return setError(v.status === 404 || v.status === 400 ? say('otpBad') : problem(v.body));
    await device.signIn((v.body as { token: string }).token);
    const claim = await device.act('POST', '/journey-claims', { reference: c.reference, code: c.code });
    if (!claim.ok) { await device.signOut(); setWho(null); return setError(claim.why === 'NEEDS_CONNECTION' ? say('needsConnection') : problem(claim.body)); }
    setText(''); onIn(shared);
  };
  return <>{left && <Hint>{say('signedOut')}</Hint>}<H level={1}>{say('welcomeTitle')}</H><T>{say('welcomeLead')}</T>
    {!who ? <Box><H>{say('signInTitle')}</H><Field label={say('demoCode')} value={text} onChange={setText} /><T small>{say('demoCodeHint')} {say('limit1')}</T><Button main off={busy} label={say('continue')} onPress={() => void work(async () => { const c = codeIn(text); if (!c) return setError(say('demoCodeBad')); await sendCode({ scenario: c.scenario, contact: `demo-${newId().slice(0, 13)}` }); })} /></Box>
      : <Box><T>{say('otpIntro')}</T><Hint id="practice-message">{say('otpInbox', { n: message })}</Hint><Field number most={6} label={say('otpCode')} value={code} onChange={setCode} /><Tick label={say('sharedPhone')} on={shared} onPress={() => setShared(!shared)} /><Button main off={busy} label={say('openJourney')} onPress={() => void work(open)} /><Button off={busy} label={say('otpAgain')} onPress={() => void work(() => sendCode(who))} /></Box>}
    {error ? <T bad live>{error}</T> : null}
    <H>{say('limitsTitle')}</H>{(['limit1', 'limit2', 'limit3', 'limit4'] as const).map((k) => <T key={k}>• {say(k)}</T>)}</>;
}

// --- Journey ---
function SeatCard({ title, s, note, id }: { title: string; s: Seat; note: string; id: string }) { const { say } = useApp(); return <Box id={id}><H>{title}</H><T big>{s.berth ? say('berthN', { n: s.berth }) : say('noBerth')}</T>{s.berth ? <T>{s.kind && say(s.kind)}{s.bay ? `, ${say('bayN', { n: s.bay })}` : ''}, {say('coachN', { c: s.coach ?? '?' })}</T> : null}<T small>{note}</T></Box>; }
export function Seats() { const { say, trip } = useApp(), a = trip?.agreed[0]; return trip ? <><SeatCard id="ticket" title={say('onTicket')} s={trip.ticket} note={say('ticketSame')} /><SeatCard id="agreed" title={say('agreedHere')} s={a ?? trip.ticket} note={!a || a.own ? say('agreedSame') : say('agreedOther')} /></> : null; }
/** One row per bay, the side berths apart. It shows only this rider's own berths and choices. */
export function Coach({ berths, picked = [], onPick }: { berths: readonly Berth[]; picked?: readonly number[]; onPick?(n: number): void }) {
  const { say, trip, c, scale } = useApp(), ticket = trip?.ticket.berth, agreed = trip?.agreed[0]?.berth, bays = [...new Set(berths.map((b) => b.bay))];
  const one = (b: Berth) => { const marks = [...(b.number === ticket ? [say('markTicket')] : []), ...(b.number === agreed && agreed !== ticket ? [say('markAgreed')] : []), ...(picked.includes(b.number) ? [say('markPicked')] : [])], on = picked.includes(b.number); return <Button key={b.number} label={`${b.number}${b.number === ticket ? ' ★' : b.number === agreed ? ' ●' : on ? ' ✓' : ''}`} selected={on || b.number === agreed} onPress={() => onPick?.(b.number)} style={{ minWidth: 50 * Math.min(scale, 1.3), paddingHorizontal: 6, alignItems: 'center', ...(on && { backgroundColor: c.hint }) }} told={[say('berthN', { n: b.number }), say(b.kind), say('bayN', { n: b.bay }), ...marks].join(', ')} />; };
  return <View style={{ gap: 10 }}><T small>★ {say('markTicket')}   ● {say('markAgreed')}   ✓ {say('markPicked')}. {say('directionUnknown')}</T>{bays.map((bay) => { const all = berths.filter((b) => b.bay === bay); return <View key={bay} style={{ gap: 4 }}><T small>{say('bayN', { n: bay })}</T>{KINDS.filter((k) => all.some((b) => b.kind === k)).map((k) => <Row key={k}><T small style={{ width: 92 * scale }}>{say(k)}</T>{all.filter((b) => b.kind === k).map(one)}</Row>)}</View>; })}</View>;
}
interface Travelling { stage: 'NOT_STARTED' | 'UNDER_WAY' | 'ENDED'; updatedAt: string; between: [number, number] | null; percent: number; board: number; alight: number; minutesToMyStop: number | null; stops: { name: string; late: number }[] }
/** The reminder lives above the tabs, so it still works while the rider looks at something else. */
export function useAlarm() {
  const { trip, closed } = useApp(), [before, setBefore] = useState<number | null>(null), [ringing, setRinging] = useState(false), { data } = useFresh<Travelling>(trip && !closed ? `/journeys/${trip.journeyId}/travel` : null, 3000), now = data === 'loading' ? null : data, due = alarmDue(before, now);
  const ring = () => { setRinging(true); Vibration.vibrate([0, 400, 200, 400]); };
  useEffect(() => { if (due) { ring(); setBefore(null); } }, [due]);
  return { now, before, setBefore, ringing, stop: () => { setRinging(false); Vibration.cancel(); }, ring };
}
export type Alarm = ReturnType<typeof useAlarm>;
export function Ringing({ a }: { a: Alarm }) { const { say } = useApp(); return a.ringing ? <Hint id="ringing"><T bold live>{say('alarmNow', { s: a.now?.stops[a.now.alight]?.name ?? '' })}</T><Button label={say('close')} onPress={a.stop} /></Hint> : null; }
export function Journey({ berths, alarm }: { berths: readonly Berth[] | null; alarm: Alarm }) {
  const { say, trip, plans, closed, go, signOut } = useApp(), [map, setMap] = useState(false), [minutes, setMinutes] = useState('15'), t = alarm.now;
  if (!trip) return <><H level={1}>{say('journey')}</H><T live>{say('loading')}</T></>;
  const live = plans.filter((p) => LIVE_STATES.includes(p.state)), urgent = live.some((p) => p.state === 'READY_CHECK' || p.state === 'HANDOVER_PENDING'), from = trip.stops.findIndex((s) => same(s, trip.ticket.from)), to = trip.stops.findIndex((s) => same(s, trip.ticket.to)), [a, b] = t?.between ?? [0, 0], mine = t?.stops[t.alight]?.name ?? '';
  const stop = (s: Stop, i: number) => <View key={i} style={{ borderLeftWidth: 4, borderLeftColor: i >= from && i <= to ? '#4aa588' : '#9aa8a1', paddingLeft: 12 }}><T bold>{s.name} ({s.code}){i === from ? ` · ${say('youBoard')}` : i === to ? ` · ${say('youLeave')}` : ''}</T><T small>{s.date.slice(8)}.{s.date.slice(5, 7)}.{s.arrival ? ` · ${say('arrives', { t: clock(s.arrival) })}` : ''}{s.departure ? ` · ${say('departs', { t: clock(s.departure) })}` : ''}{s.skipped ? ` · ${say('skippedStop')}` : ''}</T></View>;
  return <><H level={1}>{say('journey')}</H>{closed && <Hint>{say('journeyClosed')}</Hint>}<T>{say(trip.eligibility.state)}</T><Seats />
    <Box><T small>{say('nextChange')}</T>{live.length ? <Button label={say(urgent ? 'nextReady' : 'nextOffer')} onPress={() => go('requests')} /> : <T>{say('nextNone')}</T>}<T small>{say('mustReturn')}</T><T>{say('returnNo')}</T><T small>{say('lastUpdate')}: {moment(trip.updatedAt)}</T></Box>
    {t && <Box id="travel"><H>{say('travelTitle')}</H><T bold>{t.stage === 'NOT_STARTED' ? say('travelNot') : t.stage === 'ENDED' ? say('travelEnded') : a === b ? say('travelAt', { s: t.stops[a]!.name }) : say('travelBetween', { a: t.stops[a]!.name, b: t.stops[b]!.name, n: t.percent })}</T>{t.stage === 'UNDER_WAY' && <T>{say('travelLeft', { n: t.minutesToMyStop ?? 0 })}{t.stops[t.alight]!.late > 0 ? ` · ${say('travelLate', { n: t.stops[t.alight]!.late })}` : ''}</T>}<T small>{say('travelSource', { t: moment(t.updatedAt) })}</T>
      {t.stage !== 'ENDED' && <><H level={3}>{say('alarmTitle')}</H>{alarm.before === null ? <><Field number most={3} label={say('alarmBefore')} value={minutes} onChange={setMinutes} /><Button label={say('alarmSet')} off={!(Number(minutes) > 0)} onPress={() => alarm.setBefore(Number(minutes))} /></> : <><T live>{say('alarmOn', { n: alarm.before, s: mine })}</T><Button label={say('alarmOff')} onPress={() => alarm.setBefore(null)} /></>}<Button label={say('alarmTry')} onPress={alarm.ring} /><T small>{say('alarmLimits')}</T></>}</Box>}
    <H>{say('timeline')}</H>{trip.stops.map(stop)}
    <Button label={say('coachMap')} onPress={() => setMap(!map)} />{map && (berths ? <Coach berths={berths} /> : <T>{say('noLayout')}</T>)}
    <Sharing /><Button label={say('signOut')} onPress={() => void signOut()} /></>;
}
function Sharing() {
  const { say, trip, act } = useApp(), { data: s, again } = useFresh<{ preview: { stage: string }; link: { id: string; expiresAt: string; openedAt: string[] } | null }>('/sharing', 8000);
  if (s === 'loading' || !s) return null;
  // The website shows the shared page, because the person at home needs no app.
  const make = async () => { const r = await act('POST', '/sharing', { journeyId: trip!.journeyId }); await again(); const token = r.ok ? (r.body as { token: string | null }).token : null; if (token) await Share.share({ message: `http://127.0.0.1:4310/#/shared/${token}` }).catch(() => {}); };
  return <Box id="sharing"><H>{say('shareTitle')}</H><T>{say('shareWhy')}</T><T>{say('sharePreview', { s: say(`stage_${s.preview.stage}` as Key) })}</T>{s.link && <T>{say('shareLive', { d: moment(s.link.expiresAt) })} {s.link.openedAt.length ? say('shareOpened', { n: s.link.openedAt.length, t: moment(s.link.openedAt.at(-1)!) }) : say('shareNever')}</T>}<Button label={say(s.link ? 'shareNew' : 'shareMake')} onPress={() => void make()} />{s.link && <Button bad label={say('shareStop')} onPress={() => void act('POST', '/sharing/revoke', { id: s.link!.id }).then(again)} />}</Box>;
}

// --- Find ---
type Tab = 'ask' | 'options' | 'board' | 'invite' | 'watches' | 'group';
export interface Memory { form: Form; tab: Tab }
export const freshMemory = (): Memory => ({ form: freshForm(), tab: 'ask' });
const Lines = ({ wish }: { wish: Wish }) => { const { say } = useApp(); return <>{describeWish(wish, say).map((l) => <T key={l}>• {l}</T>)}</>; };
export function Find({ berths, memory, keep }: { berths: readonly Berth[] | null; memory: Memory; keep(m: Partial<Memory>): void }) {
  const { say, trip, closed } = useApp(), tabs = [['ask', 'tabAsk'], ['options', 'tabOptions'], ['board', 'tabBoard'], ['invite', 'tabInvite'], ['watches', 'tabWatch'], ['group', 'tabGroup']] as const, t = memory.tab;
  if (!trip) return <><H level={1}>{say('find')}</H><T live>{say('loading')}</T></>;
  if (closed) return <><H level={1}>{say('find')}</H><H>{say('emptyClosedTitle')}</H><T>{say('journeyClosed')}</T></>;
  if (!trip.eligibility.eligible) return <><H level={1}>{say('find')}</H><Hint>{say(trip.eligibility.state)}</Hint></>;
  return <><H level={1}>{say('find')}</H><Row>{tabs.map(([v, k]) => <Button key={v} label={say(k)} selected={t === v} onPress={() => keep({ tab: v })} />)}</Row>{t === 'ask' ? <Ask berths={berths} f={memory.form} keep={keep} /> : t === 'options' ? <Options keep={keep} /> : t === 'board' ? <Board /> : t === 'invite' ? <Invite /> : t === 'watches' ? <Watches /> : <Group />}</>;
}
function Ask({ berths, f, keep }: { berths: readonly Berth[] | null; f: Form; keep(m: Partial<Memory>): void }) {
  const { say, trip, requests, act, tell } = useApp(), [map, setMap] = useState(false), seat = trip!.agreed[0] ?? trip!.ticket, current = requests.filter((r) => r.journeyId === trip!.journeyId && ['DRAFT', 'ACTIVE', 'PAUSED'].includes(r.state)), live = current.find((r) => r.state !== 'DRAFT'), set = (x: Partial<Form>) => keep({ form: { ...f, problem: '', ...x } }), wish = toWish(f), ready = describeWish(wish, say).length > 0, levels = (['REQUIRED', 'PREFERRED', 'IRRELEVANT'] as const).map((l) => [l, say(l)] as const);
  const save = async (publish: boolean) => { const r = f.editing ? await act('PATCH', `/requests/${f.editing.id}`, { revision: f.editing.revision, action: 'EDIT', wish }, ['EXCLUDED_ALL']) : await act('POST', '/requests', { journeyId: trip!.journeyId, wish, publish }, ['EXCLUDED_ALL']); if (r.ok) { keep({ form: freshForm() }); tell(say('done')); } else if (r.why === 'EXCLUDED_ALL') keep({ form: { ...f, problem: r.why } }); };
  const step = (r: RequestRow, action: string, key: Key) => <Button key={action} label={say(key)} onPress={() => void act('PATCH', `/requests/${r.id}`, { revision: r.revision, action })} />;
  return <>{current.map((r) => <Box key={r.id} id="request"><H>{say(r.state)}</H><Lines wish={r.wish} /><Row>{r.state === 'DRAFT' ? step(r, 'PUBLISH', 'doPublish') : r.state === 'ACTIVE' ? step(r, 'PAUSE', 'doPause') : step(r, 'RESUME', 'doResume')}{step(r, 'WITHDRAW', 'doWithdraw')}<Button label={say('doEdit')} onPress={() => keep({ form: toForm(r.wish, { id: r.id, revision: r.revision }) })} /></Row></Box>)}
    {(!live || f.editing) && <Box>{seat.berth && seat.kind ? <T>{say('youHave', { n: seat.berth, k: say(seat.kind) })} {say('whenRest')}</T> : null}{f.editing && <Hint>{say('editWarning')}</Hint>}<Choice legend={say('mode')} value={f.mode} all={[['quick', say('quick')], ['smart', say('smart')]]} onChange={(mode) => set({ mode })} />
      <T bold>{say('acceptKinds')}</T>{KINDS.map((k) => <Tick key={k} label={say(k)} on={f.kinds.includes(k)} onPress={() => set({ exact: [], kinds: KINDS.filter((x) => (x === k ? !f.kinds.includes(k) : f.kinds.includes(x))) })} />)}
      {f.mode === 'smart' && <><Choice legend={say('level')} value={f.level} all={levels} onChange={(level) => set({ level })} /><Field number label={say('nearBerth')} value={f.near} onChange={(near) => set({ near, exact: [] })} /><Field number label={say('nearBays')} value={f.bays} onChange={(bays) => set({ bays })} /><Tick label={say('helperBox')} on={f.helper} onPress={() => set({ helper: !f.helper })} /></>}
      {berths && <Button label={say('exactTitle')} onPress={() => setMap(!map)} />}{map && berths && <Coach berths={berths} picked={f.exact} onPick={(n) => { if (n !== seat.berth) set({ kinds: [], exact: f.exact.includes(n) ? f.exact.filter((x) => x !== n) : [...f.exact, n].sort((a, b) => a - b).slice(0, 20) }); }} />}
      <H>{say('previewTitle')}</H>{ready ? <Lines wish={wish} /> : <T>{say('previewNothing')}</T>}<T small>{say('privateNote')}</T>{f.problem ? <Hint><T bold>{say('emptyExcludedTitle')}</T><T>{say('emptyExcluded')}</T></Hint> : null}
      {f.editing ? <><Button main off={!ready} label={say('saveChanges')} onPress={() => void save(true)} /><Button label={say('close')} onPress={() => keep({ form: freshForm() })} /></> : <><Button main off={!ready} label={say('publish')} onPress={() => void save(true)} /><Button off={!ready} label={say('saveDraft')} onPress={() => void save(false)} /></>}</Box>}</>;
}
function Options({ keep }: { keep(m: Partial<Memory>): void }) {
  const { say, trip, plans, requests, act, go } = useApp(), { data: c, again } = useFresh<{ options: Swap[]; search: string }>(`/matches?journey=${trip!.journeyId}`, 15_000), active = requests.find((r) => r.state === 'ACTIVE'), open = plans.find((p) => LIVE_STATES.includes(p.state)), seat = trip!.agreed[0] ?? trip!.ticket;
  if (c === 'loading') return <T live>{say('loading')}</T>;
  if (!c) return <Box><H>{say('emptyStaleTitle')}</H><T>{say('emptyStale')}</T><Button label={say('searchAgain')} onPress={() => void again()} /></Box>;
  if (!active) return <Box><H>{say('noRequest')}</H><Button main label={say('askFirst')} onPress={() => keep({ tab: 'ask' })} /></Box>;
  const note = seat.berth ? <T>{say('keepAlways', { n: seat.berth })}</T> : null, watch = <Button label={say('watchForIt')} onPress={() => void act('POST', '/watches', { journeyId: trip!.journeyId, wish: active.wish }).then((r) => { if (r.ok) keep({ tab: 'watches' }); })} />;
  if (!c.options.length) { const limit = c.search === 'NOT_FINISHED'; return <Box><H>{say(limit ? 'emptyLimitTitle' : 'emptyNobodyTitle')}</H><T>{say(limit ? 'emptyLimit' : 'emptyNobody')}</T>{watch}<Button label={say('searchAgain')} onPress={() => void again()} />{note}<Card /></Box>; }
  return <>{open && <Hint><T>{say('alreadyAsked')}</T><Button label={say('openIt')} onPress={() => go('requests', open.id)} /></Hint>}<T>{say(c.search === 'FINISHED' ? 'searchFinished' : 'limitSome')}</T>{note}{c.options.map((o) => <Box key={o.to.berth} id="option"><H>{say('optionLine', { k: say(kindKey(o.to.kind)), n: o.to.berth })}</H><Compare s={o} /><T small>{say('askNote')}</T>{!open && <Button main label={say('askThis')} onPress={() => void act('POST', '/matches/ask', { journeyId: trip!.journeyId, berth: o.to.berth }).then((r) => { if (r.ok) go('requests', (r.body as { planId: string }).planId); })} />}</Box>)}</>;
}
function Card() {
  const { say, lang, trip, requests } = useApp(), [shown, setShown] = useState(false), [other, setOther] = useState(false), s = trip!.agreed[0] ?? trip!.ticket, w = requests.find((r) => r.state === 'ACTIVE')?.wish, kinds = w?.berth?.kinds.length ? w.berth.kinds : KINDS.filter((k) => k !== s.kind);
  return s.berth && s.kind ? <><H level={3}>{say('cardTitle')}</H><T>{say('cardWhy')}</T>{shown && <Box id="ask-card">{askCard({ berth: s.berth, kind: s.kind }, kinds, sayIn(other ? (lang === 'en' ? 'hi' : 'en') : lang)).map((l, i) => <T key={l} big={i === 0}>{l}</T>)}</Box>}<Button label={say(shown ? 'close' : 'cardTitle')} onPress={() => setShown(!shown)} />{shown && <Button label={say('cardOther')} onPress={() => setOther(!other)} />}</> : null;
}
interface Post { post: string; kind: Kind; part: 'FRONT' | 'MIDDLE' | 'REAR'; sameJourney: boolean; age: 'NEW' | 'EARLIER'; fits: boolean }
function Board() {
  const { say, trip, act, go, plans } = useApp(), [b, setB] = useState<{ snapshot: string; few: boolean; total: number | null; more: boolean; posts: Post[]; page: number } | null>(null), [kind, setKind] = useState<Kind | ''>(''), open = plans.some((p) => LIVE_STATES.includes(p.state));
  const more = async () => { const r = (await device.read(`/board/${b!.snapshot}?page=${b!.page + 1}`)) as typeof b; setB(r ? { ...b!, more: r.more, page: b!.page + 1, posts: [...b!.posts, ...r.posts] } : null); };
  return <><T>{say('boardIntro')}</T><Box><Choice<Kind | ''> legend={say('filterKind')} value={kind} all={[['', say('any')], ...KINDS.map((k) => [k, say(k)] as const)]} onChange={(k) => { setKind(k); setB(null); }} /><Button main label={say('search')} onPress={() => void act('POST', '/board/search', { journeyId: trip!.journeyId, sort: 'FIT', ...(kind && { kind }) }).then((r) => { if (r.ok) setB({ ...(r.body as NonNullable<typeof b>), page: 0 }); })} /></Box>
    {b && (b.few ? <T live>{say('boardFew')}</T> : <><T live>{say('boardCount', { n: b.total! })}</T>{b.posts.map((x) => <Box key={x.post} id="post"><T bold>{say(x.kind)}, {say(`part${x.part}`)}</T><T>{say(x.fits ? 'postFits' : 'postNot')}. {say(x.sameJourney ? 'journeySame' : 'journeyOther')}. {say(`age${x.age}`)}.</T>{x.fits && !open && <Button label={say('askPost')} onPress={() => void act('POST', '/board/ask', { journeyId: trip!.journeyId, snapshot: b.snapshot, post: x.post }).then((r) => { if (r.ok) go('requests', (r.body as { planId: string }).planId); })} />}</Box>)}{b.more && <Button label={say('more')} onPress={() => void more()} />}</>)}</>;
}
function Invite() {
  const { say, trip, act, go } = useApp(), [mine, setMine] = useState<{ code: string | null; expiresAt: string } | null>(null), [code, setCode] = useState('');
  return <><T>{say('inviteIntro')}</T><Box><Button label={say('makeCode')} onPress={() => void act('POST', '/invites', { journeyId: trip!.journeyId }).then((r) => { if (r.ok) setMine(r.body as { code: string; expiresAt: string }); })} />{mine?.code ? <><T big id="invite">{say('codeIs', { c: mine.code })}</T><T>{say('codeOnce', { t: moment(mine.expiresAt) })}</T></> : null}</Box><Box><Field label={say('enterCode')} value={code} onChange={setCode} /><Button main off={!code.trim()} label={say('useCode')} onPress={() => void act('POST', '/invites/redeem', { code: code.trim().toUpperCase(), journeyId: trip!.journeyId }).then((r) => { if (r.ok) go('requests', (r.body as { planId?: string }).planId ?? ''); })} /></Box></>;
}
function Watches() {
  const { say, act } = useApp(), { data, again } = useFresh<{ watches: { id: string; wish: Wish; state: 'WATCHING' | 'FOUND' | 'ENDED'; expiresAt: string }[] }>('/watches', 8000);
  return <><T>{say('watchIntro')}</T>{data === 'loading' ? <T live>{say('loading')}</T> : !data ? <T>{say('emptyStaleTitle')}</T> : !data.watches.length ? <T bold>{say('watchNone')}</T> : data.watches.map((w) => <Box key={w.id} id="watch"><H>{say(w.state)}</H><Lines wish={w.wish} /><T small>{say('watchUntil', { d: moment(w.expiresAt) })}</T><Button label={say('watchStop')} onPress={() => void act('DELETE', `/watches/${w.id}`).then(again)} /></Box>)}</>;
}

// --- Together ---
type Who = 'YOU' | number;
type Level = 'OFF' | 'PRESETS' | 'TEXT';
interface Room { open: Level; mine: Level; muted: boolean; messages: { id: string; from: Who; preset?: string; text?: string; note?: string }[]; polls: { id: string; question: string; options: { text: string; votes: number }[]; mine: number | null }[] }
const PRESETS = ['HELLO', 'READY_NOW', 'NEED_FIVE', 'WHERE', 'AT_MY_BERTH', 'YES_FINE', 'NO_SORRY', 'THANKS', 'HELP_LUGGAGE', 'WAIT_STOP'] as const;
function Chat({ id, party = false }: { id: string; party?: boolean }) {
  const { say, act, tell } = useApp(), { data: r, again } = useFresh<Room>(`/rooms/${id}`), [text, setText] = useState(''), [quick, setQuick] = useState(false), [q, setQ] = useState(''), [o, setO] = useState(['', '']), [poll, setPoll] = useState(false), [picked, setPicked] = useState<Level | null>(null), name = (w: Who) => (w === 'YOU' ? say('you') : say('riderN', { n: w }));
  if (r === 'loading' || !r) return null;
  const post = async (path: string, b: object) => { const x = await act('POST', path, b); await again(); return x.ok; }, say_ = (b: object) => post(`/rooms/${id}/messages`, b), set = (b: object) => post(`/rooms/${id}/join`, { level: r.mine, ...b });
  return <Box id="chat"><H>{say(party ? 'groupChat' : 'chatTitle')}</H><T small>{say('chatWhy')} {say('chatRules')}</T>{!party && <Choice<Level> legend={say('chatLevel')} value={picked ?? r.mine} all={(['OFF', 'PRESETS', 'TEXT'] as const).map((l) => [l, say(`chat${l}`)] as const)} onChange={(level) => { setPicked(level); void set({ level }).then(() => setPicked(null)); }} />}
    {r.open === 'OFF' ? r.mine !== 'OFF' && <T live>{say('chatWaiting')}</T> : <>{!r.messages.length && <T>{say('chatNone')}</T>}{r.messages.map((m) => <View key={m.id} testID="chat-message" style={{ borderLeftWidth: 4, borderLeftColor: m.from === 'YOU' ? '#4aa588' : '#9aa8a1', paddingLeft: 12, gap: 4 }}><T bold>{name(m.from)}</T><T>{m.preset ? say(`p_${m.preset}` as Key) : m.text ?? m.note}</T>{m.note && <T small>{say('noteMark')}</T>}{m.from !== 'YOU' && <Button label={say('chatReport')} onPress={() => void act('POST', `/rooms/${id}/report`, { message: m.id }).then((x) => { if (x.ok) tell(say('reported', { c: (x.body as { number: string }).number })); })} />}</View>)}
      <Button label={say('quickOnes')} onPress={() => setQuick(!quick)} />{quick && PRESETS.map((p) => <Button key={p} label={say(`p_${p}`)} onPress={() => { setQuick(false); void say_({ preset: p }); }} />)}{r.open === 'TEXT' ? <><Field label={say('chatWrite')} value={text} onChange={setText} /><Button main off={!text.trim()} label={say('chatSend')} onPress={() => void say_({ text: text.trim() }).then((ok) => { if (ok) setText(''); })} /></> : <T small>{say('chatPresetsOnly')}</T>}<T small>{say('chatOriginal')}</T></>}
    {(party || r.mine !== 'OFF') && <Tick label={say('chatMute')} on={r.muted} onPress={() => void set({ muted: !r.muted })} />}
    {party && <><H level={3}>{say('pollTitle')}</H><T small>{say('pollNote')}</T>{r.polls.map((p) => <View key={p.id} testID="poll"><T bold>{p.question}</T>{p.options.map((x, i) => <Tick key={i} round label={say('pollVotes', { t: x.text, n: x.votes })} on={p.mine === i} onPress={() => void post(`/polls/${p.id}/vote`, { option: i })} />)}</View>)}<Button label={say('pollStart')} onPress={() => setPoll(!poll)} />{poll && <><Field most={100} label={say('pollQuestion')} value={q} onChange={setQ} />{o.map((x, i) => <Field key={i} most={60} label={say('pollOption', { n: i + 1 })} value={x} onChange={(v) => setO(o.map((y, k) => (k === i ? v : y)))} />)}<Button main off={!q.trim() || o.some((x) => !x.trim())} label={say('chatSend')} onPress={() => void post(`/parties/${id}/polls`, { question: q.trim(), options: o.map((x) => x.trim()) }).then((ok) => { if (ok) { setQ(''); setO(['', '']); setPoll(false); } })} /></>}</>}</Box>;
}
const GOALS = ['SAME_BAY', 'NEAR', 'SAME_COACH'] as const;
interface Party { id: string; goals: (typeof GOALS)[number][]; allOrNone: boolean; apart: string | null; worst: number | null; members: { who: Who; coach: string | null; berth: number | null; kind: Kind | null }[] }
function Group() {
  const { say, trip, act, requests } = useApp(), { data, again } = useFresh<{ parties: Party[] }>('/parties'), [goals, setGoals] = useState<readonly (typeof GOALS)[number][]>(['SAME_BAY', 'NEAR']), [all, setAll] = useState(false), [code, setCode] = useState(''), [invite, setInvite] = useState('');
  if (data === 'loading') return <T live>{say('loading')}</T>;
  if (!data) return <Hint>{say('emptyStale')}</Hint>;
  const p = data.parties[0], live = requests.find((r) => ['ACTIVE', 'PAUSED'].includes(r.state));
  if (!p) return <><T>{say('groupNone')} {say('groupWhy')}</T><Hint>{say('groupCost')}</Hint><T small>{say('groupSees')} {say('childNote')}</T><Box><T bold>{say('goalTitle')}</T>{GOALS.map((g) => <Tick key={g} label={say(`goal_${g}`)} on={goals.includes(g)} onPress={() => setGoals(GOALS.filter((x) => (x === g ? !goals.includes(g) : goals.includes(x))))} />)}<Tick label={say('goalAll')} on={all} onPress={() => setAll(!all)} /><Button main off={!goals.length} label={say('groupStart')} onPress={() => void act('POST', '/parties', { journeyId: trip!.journeyId, goals, allOrNone: all }).then(again)} /></Box><Box><Field label={say('enterCode')} value={code} onChange={setCode} /><Button off={!code.trim()} label={say('groupJoin')} onPress={() => void act('POST', '/invites/redeem', { code: code.trim().toUpperCase(), journeyId: trip!.journeyId }).then(again)} /></Box></>;
  const help = () => { const wish = { ...live?.wish, forParty: true }; void (live ? act('PATCH', `/requests/${live.id}`, { revision: live.revision, action: 'EDIT', wish }) : act('POST', '/requests', { journeyId: trip!.journeyId, wish, publish: true })); };
  return <><Box id="group"><H>{say('groupMembers')}</H>{p.members.map((m) => <T key={m.who}>• {m.who === 'YOU' ? say('you') : say('riderN', { n: m.who })}: {m.berth ? `${say('coachN', { c: m.coach ?? '?' })}, ${say('berthN', { n: m.berth })}${m.kind ? `, ${say(m.kind)}` : ''}` : say('noBerth')}</T>)}<T bold>{p.apart ? say(`apart_${p.apart}` as Key, { n: p.worst ?? 0 }) : say('groupAlone')}</T>{live?.wish.forParty ? <T live>{say('groupAsking')}</T> : p.members.length > 1 && p.apart !== 'SAME_BAY' ? <Button main label={say('groupAsk')} onPress={help} /> : null}{invite ? <T big id="group-code">{say('codeIs', { c: invite })}</T> : null}<Button label={say('groupInvite')} onPress={() => void act('POST', `/parties/${p.id}/invites`, {}).then((r) => { if (r.ok) setInvite((r.body as { code: string | null }).code ?? ''); })} /><Button bad label={say('groupLeave')} onPress={() => void act('POST', `/parties/${p.id}/leave`, {}).then(again)} /></Box><Chat id={p.id} party /></>;
}

// --- Requests ---
/** Two cards instead of a table, because a table does not fit a phone with large letters. */
function Compare({ s, p }: { s: Swap; p?: Plan }) {
  const { say } = useApp();
  return <View testID="compare" style={{ gap: 10 }}>{compareRows(s, say, p ? { review: p.review, minutes: p.minutesLeft, changed: p.changedFields } : {}).map((r) => <View key={r.name} style={{ gap: 2 }}><T small>{r.name}{r.changed ? ` (${say('changedMark')})` : ''}</T>{r.keep === r.swap ? <T>{r.swap}</T> : <><T>{say('keepColumn')}: {r.keep}</T><T bold>{say('swapColumn')}: {r.swap}</T></>}</View>)}</View>;
}
export function Requests() {
  const { say, plans, trip, act, detail, go } = useApp(), all = [...plans].reverse(), shown = (detail && all.find((p) => p.id === detail)) || (detail ? undefined : all.find((p) => TALK_STATES.includes(p.state)) ?? all[0]), off = trip?.approaches === 'NONE', approach = (approaches: string) => void act('POST', '/me/preferences', { journeyId: trip!.journeyId, approaches });
  return <><H level={1}>{say('requests')}</H>{off && <Hint><T>{say('stopped')}</T><Button label={say('allowAgain')} onPress={() => approach('OPEN')} /></Hint>}{!shown ? <Box><H>{say(detail ? 'endedTitle' : 'noPlans')}</H><T>{say(detail ? 'endedBody' : 'noPlansNote')}</T></Box> : <PlanView key={shown.id} p={shown} />}{all.filter((p) => p !== shown).map((p) => <Button key={p.id} label={say(`state${p.state}` as Key)} onPress={() => go('requests', p.id)} />)}{trip && !off && <Button label={say('stopAll')} onPress={() => approach('NONE')} />}</>;
}
function PlanView({ p }: { p: Plan }) {
  const { say, lang, data, go, refresh, act, tell } = useApp(), [asking, setAsking] = useState<'accept' | 'block' | null>(null), [problem, setProblem] = useState(''), [thanked, setThanked] = useState(false), pending = data.pending.filter((x) => x.planId === p.id).at(-1), waiting = pending && ['NOT_SENT', 'SENDING', 'UNKNOWN'].includes(pending.state), open = OPEN_STATES.includes(p.state), v = p.view;
  // An open question belongs to one version, for as long as it can be answered.
  useEffect(() => { setAsking(null); }, [p.version, open]);
  const run = async (f: () => Promise<{ ok: boolean; why?: string }>) => { setProblem(''); const r = await f(); if (!r.ok) setProblem(r.why === 'EXPIRED' ? say('endedTime') : r.why === 'CHECKING' ? WORDS.CHECKING[lang] : r.why === 'NEEDS_CONNECTION' || r.why === 'UNKNOWN' ? say('needsConnection') : say('somethingWrong')); await refresh(); }, decide = (a: 'accept' | 'decline' | 'withdraw') => { setAsking(null); void run(() => device.decide(p.id, a)); };
  const titles: Record<string, Key> = { ENDED: 'endedTitle', COMPLETED: 'completedTitle', DISPUTED: 'disputedTitle', HANDOVER_PENDING: 'handoverTitle', READY_CHECK: 'readyTitle' }, back = <Button label={say('cancelMine')} onPress={() => decide('withdraw')} />;
  return <><Box><H>{say(titles[p.state] ?? 'planTitle')}</H>{pending && (waiting || pending.state === 'REFUSED') && <Hint id="pending">{WORDS[pending.label][lang]}</Hint>}{problem ? <T bad live>{problem}</T> : null}
      {p.state === 'ENDED' && <T>{say(p.reason === 'TIME_ENDED' ? 'endedTime' : 'endedBody')}</T>}{v && open && p.changedFields?.length > 0 && !p.myDecision && <Hint>{say('changedTitle')}</Hint>}
      {v && LIVE_STATES.includes(p.state) && p.state !== 'HANDOVER_PENDING' && <><Compare s={v} p={p} /><H level={3}>{say('circleTitle')}</H><View testID="circle">{circleLines(v, say).map((l) => <T key={l}>• {l}</T>)}</View></>}
      {open && !waiting && p.myDecision !== 'ACCEPTED' && <><Button main off={!p.canAccept} label={say('accept')} onPress={() => setAsking('accept')} /><Button label={say('keep')} onPress={() => decide('decline')} /><Button label={say('later')} onPress={() => go('journey')} /><T>{say(p.canAccept ? 'noPenalty' : 'endedTime')}</T></>}{waiting && pending.action === 'accept' && back}
      {!waiting && p.myDecision === 'ACCEPTED' && open && <><T live>{say('waitOthers')}</T>{back}</>}{['ALL_PASSENGERS_ACCEPTED', 'STAFF_REVIEW_PENDING', 'APPROVED'].includes(p.state) && <><T live>{say('waitReview')}</T>{!waiting && back}</>}
      {p.state === 'READY_CHECK' && <><T>{say('readyBody')}</T>{p.ready ? <T live>{say('readyWait')}</T> : <Button main label={say('imReady')} onPress={() => void run(() => device.ready(p.id))} />}{!waiting && back}</>}
      {p.state === 'HANDOVER_PENDING' && <HandoverCard p={p} />}{p.state === 'DISPUTED' && <><T bold>{say('disputedBody')}</T><Seats /><Reports p={p} /><Button main label={say('help')} onPress={() => go('help')} /></>}
      {(p.state === 'COMPLETED' || p.state === 'DISPUTED') && (thanked ? <T live>{say('feedbackThanks')}</T> : <View testID="feedback" style={{ gap: 8 }}><T bold>{say('feedbackTitle')}</T><Row>{(['GOOD', 'MIXED', 'BAD'] as const).map((a) => <Button key={a} label={say(`fb${a}`)} onPress={() => void act('POST', `/plans/${p.id}/feedback`, { answer: a }).then((r) => { if (r.ok) setThanked(true); })} />)}</Row></View>)}</Box>
    {TALK_STATES.includes(p.state) && <Chat id={p.id} />}{p.state !== 'ENDED' && <Button label={say('blockThem')} onPress={() => setAsking('block')} />}
    {asking === 'accept' && <Confirm title={say('sureAccept')} text={say('sureAcceptBody', { a: v.from.berth, ak: say(kindKey(v.from.kind)), b: v.to.berth, bk: say(kindKey(v.to.kind)), s: v.startsAt, e: v.endsAt })} yes={say('yesAccept')} no={say('notNow')} onYes={() => decide('accept')} onClose={() => setAsking(null)} />}
    {asking === 'block' && <Confirm title={say('blockThem')} text={say('blockSure')} yes={say('yesBlock')} no={say('notNow')} onClose={() => setAsking(null)} onYes={() => { setAsking(null); void act('POST', '/blocks', { planId: p.id }).then((r) => { if (r.ok) tell(say('done')); }); }} />}</>;
}
function Reports({ p }: { p: Plan }) { const { say, act } = useApp(), said = p.handover?.myReport ?? 'UNKNOWN', send = (report: string) => void act('POST', `/plans/${p.id}/handover-reports`, { report }); return <>{said !== 'UNKNOWN' && <T live>{say(`report${said}` as Key)}</T>}{said !== 'MOVED' && <Button main label={say('moved')} onPress={() => send('MOVED')} />}{said !== 'NOT_MOVED' && <Button label={say('notMoved')} onPress={() => send('NOT_MOVED')} />}{said !== 'NEEDS_HELP' && <Button bad label={say('needHelp')} onPress={() => send('NEEDS_HELP')} />}</>; }
/** Only after a fresh answer from the server. The words are never kept on the phone. */
function HandoverCard({ p }: { p: Plan }) {
  const { say, data, trip, go } = useApp(), [h, setH] = useState<Handover | null | 'loading'>('loading'), s = trip?.agreed[0];
  useEffect(() => { let on = true; void device.handover(p.id).then((x) => { if (on) setH(x); }); return () => { on = false; }; }, [p.id, p.version, data.online]);
  return <>{s?.berth && !s.own && s.kind ? <T big>{say('handoverMove', { n: s.berth, k: say(s.kind), c: s.coach ?? '?' })}</T> : null}{h === 'loading' ? <T live>{say('loading')}</T> : h ? <Hint><T>{say('phrase')}</T><T big id="phrase">{h.phrase}</T><T>{say('phraseCode')}: {h.code}</T></Hint> : <Hint>{say('phraseOffline')}</Hint>}<T>{say('phraseNote')}</T><Reports p={p} /><Button label={say('hideCard')} onPress={() => go('journey')} /></>;
}

// --- Inbox and help ---
export function Inbox({ keep }: { keep(m: Partial<Memory>): void }) {
  const { say, inbox, act, go, trip, plans } = useApp(), open = (t: Key, ref: string | null) => { if (t === 'WATCH_MATCH') { keep({ tab: 'options' }); go('find'); } else if (t === 'CHAT' && !plans.some((p) => p.id === ref)) { keep({ tab: 'group' }); go('find'); } else go('requests', ref ?? ''); };
  return <><H level={1}>{say('inbox')}</H>{isQuiet(trip?.alerts.quiet ?? null, minuteNow()) && <Hint>{say('quietNow')}</Hint>}{!inbox.length ? <T bold>{say('inboxNone')}</T> : <>{inbox.map((m) => <Box key={m.id} id="message"><T bold={!m.read}>{m.read ? '' : `${say('unread')}: `}{say(m.type)}</T><T small>{moment(m.at)}</T><Row><Button label={say('open')} onPress={() => { if (!m.read) void act('PATCH', `/inbox/${m.id}`, { action: 'READ' }); open(m.type, m.ref); }} /><Button label={say('remove')} onPress={() => void act('PATCH', `/inbox/${m.id}`, { action: 'DELETE' })} /></Row></Box>)}<Button label={say('clearAll')} onPress={() => void act('POST', '/inbox/clear', {})} /><T small>{say('messagesOnly')}</T></>}
    {trip && <Choice legend={say('alertsTitle')} value={trip.alerts.mode as 'ALL'} all={(['ALL', 'DIGEST', 'OFF'] as const).map((m) => [m as 'ALL', say(`alert${m}`)] as const)} onChange={(mode) => void act('POST', '/me/alerts', { journeyId: trip.journeyId, mode, quiet: trip.alerts.quiet })} />}<T small>{say('alertsNote')}</T></>;
}
const REASONS = ['COERCION', 'HARASSMENT', 'SAFETY', 'LOST_PROPERTY', 'OTHER'] as const;
const OFFICIAL = [['offIRCTC', 'https://www.irctc.co.in/'], ['offNTES', 'https://enquiry.indianrail.gov.in/'], ['offMadad', 'https://railmadad.indianrailways.gov.in/']] as const;
interface Case { id: string; number: string; kind: string; text: string; state: Key; note: string | null; canAppeal: boolean }
export function Help() {
  const { say, lang, data, trip, signOut, refresh, act } = useApp(), [kind, setKind] = useState<(typeof REASONS)[number]>('COERCION'), [text, setText] = useState(''), [appeal, setAppeal] = useState(''), [q, setQ] = useState(''), [asked, setAsked] = useState(''), [sure, setSure] = useState(false), { data: cases, again } = useFresh<{ cases: Case[] }>(data.signedIn ? '/cases' : null, 6000), found = asked ? askGuide(asked, lang, say, (trip?.stops ?? []).map((s) => ({ name: s.name, time: clock(s.arrival ?? s.departure) }))) : null;
  return <><H level={1}>{say('help')}</H><Hint><T bold>{say('danger')}</T></Hint>
    {data.signedIn && <><Button bad label={say('leaveNow')} onPress={() => void signOut()} /><T small>{say('leaveNote')}</T>
      <Box><H>{say('reportTitle')}</H><Choice<typeof kind> legend={say('reportKind')} value={kind} all={REASONS.map((k) => [k, say(k)] as const)} onChange={setKind} /><Field long most={500} label={say('reportText')} value={text} onChange={setText} /><T small>{say('reportPrivate')}</T><Button main off={!text.trim()} label={say('sendReport')} onPress={() => { const t = text.trim(); setText(''); void device.help({ kind, text: t }).then(refresh).then(again); }} /></Box>
      <H>{say('myReports')}</H>{data.help.map((h) => <Box key={h.id} id="report"><T bold>{say(h.state)}</T><T>{h.text}</T></Box>)}{cases !== 'loading' && cases?.cases.map((c) => <Box key={c.id} id="report"><T bold>{say('caseNo', { c: c.number })}: {say(c.state)}</T><T>{c.kind === 'HANDOVER' ? say('disputedTitle') : c.text}</T>{c.note ? <T>{say('answerNote', { t: c.note })}</T> : null}{c.canAppeal && <><Field label={say('appealText')} value={appeal} onChange={setAppeal} /><Button off={!appeal.trim()} label={say('appealSend')} onPress={() => void act('POST', `/cases/${c.id}/appeal`, { text: appeal.trim() }).then(again)} /></>}</Box>)}</>}
    <Box><H>{say('guideTitle')}</H><T small>{say('guideNote')}</T><Field label={say('guideAsk')} value={q} onChange={setQ} /><Button off={!q.trim()} label={say('guideGo')} onPress={() => setAsked(q)} />{asked ? <View testID="guide"><T live>{found ? found.text : say('guideUnknown')}</T>{found ? <T small>{say('guideSource', { s: found.source })}</T> : null}</View> : null}</Box>
    <H>{say('officialTitle')}</H><T>{say('officialNote')}</T>{OFFICIAL.map(([k, url]) => <Button key={k} label={say(k)} onPress={() => void Linking.openURL(url)} />)}
    {data.signedIn && <><H>{say('deleteTitle')}</H><T>{say('deleteBody')} {say('deleteKept')}</T><Button bad label={say('deleteTitle')} onPress={() => setSure(true)} /></>}
    {sure && <Confirm title={say('deleteTitle')} text={say('deleteBody')} yes={say('yesDelete')} no={say('notNow')} onClose={() => setSure(false)} onYes={() => { setSure(false); void device.act('DELETE', '/me').then((r) => { if (r.ok) void signOut(); }); }} />}</>;
}
