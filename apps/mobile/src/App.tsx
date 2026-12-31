import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AppState, BackHandler, Linking, Pressable, ScrollView, Text, View, useColorScheme } from 'react-native';
import type { View as Data } from '@berthswap/client';
import { LIVE_STATES, isQuiet, minuteNow, sayIn, type Key, type Lang } from '@berthswap/passenger';
import { device, remember, store } from './connection';
import { AppContext, Button, Choice, DARK, Hint, LIGHT, T, clock, day, useApp, type App as Shared, type Message, type Place, type Plan, type RequestRow, type Trip } from './kit';
import { Find, Help, Inbox, Journey, Requests, Ringing, Start, freshMemory, useAlarm, type Berth, type Memory } from './screens';

const QUIET_MS = 5 * 60_000, SIZES = { normal: 1, large: 1.25, largest: 1.6 } as const;
type Size = keyof typeof SIZES;
type Scroller = NonNullable<ComponentRef<typeof ScrollView>>;

export function App() {
  const system = useColorScheme(), [lang, setLang] = useState<Lang>('en'), [size, setSize] = useState<Size>('normal'), [data, setData] = useState<Data | null>(null), [place, setPlace] = useState<Place>('journey'), [detail, setDetail] = useState(''), [note, setNote] = useState(''), [left, setLeft] = useState(false), [memory, setMemory] = useState<Memory>(freshMemory), [berths, setBerths] = useState<readonly Berth[] | null>(null), [link, setLink] = useState(''), [settings, setSettings] = useState(false), [covered, setCovered] = useState(false), [round, setRound] = useState(0);
  const shared = useRef(false), touched = useRef(0), c = system === 'dark' ? DARK : LIGHT, say = useMemo(() => sayIn(lang), [lang]), scroll = useRef<Scroller>(null);
  const show = useCallback(async () => setData(await device.view()), []), refresh = useCallback(async () => { await device.sync(true); await show(); }, [show]);
  const signOut = useCallback(async () => { const done = device.signOut(); await store.keys(); shared.current = false; await remember.set('shared', null); setMemory(freshMemory()); setBerths(null); setDetail(''); setNote(''); setLink(''); setPlace('journey'); setLeft(true); setData(null); await Promise.race([done, new Promise((r) => setTimeout(r, 3000))]); await show(); }, [show]);
  /** The last touch is also written down, so that closing the app does not hide the quiet time. Opening it is not a touch. */
  const overdue = async () => { const at = await remember.get('shared'); shared.current = at !== null; return at !== null && Date.now() - Math.max(Number(at), touched.current) >= QUIET_MS; };
  const touch = () => { const now = Date.now(); if (shared.current && now - touched.current > 10_000) void remember.set('shared', String(now)); touched.current = now; return false; };

  useEffect(() => { void (async () => { const l = await remember.get('lang'), s = await remember.get('size'); if (l === 'hi' || l === 'en') setLang(l); if (s && s in SIZES) setSize(s as Size); })(); }, []);
  useEffect(() => {
    const take = (url: string | null | undefined) => { const m = url && /#?\/join\/(.+)$/.exec(url); if (m) setLink(m[1]!); };
    void Linking.getInitialURL().then(take); const l = Linking.addEventListener('url', (e) => take(e.url)); return () => l.remove();
  }, []);
  // Looks for news: often while a plan is open, calmly otherwise. On a shared phone the time is checked before anything is shown.
  useEffect(() => {
    // Only the newest look plans the next one.
    let over = false, newest = 0, timer: ReturnType<typeof setTimeout>;
    const look = async () => { const mine = ++newest; if (await overdue()) await signOut(); await device.sync(); if (over || mine !== newest) return; const v = await device.view(); setData(v); clearTimeout(timer); timer = setTimeout(look, v.online && v.plans.some((p) => LIVE_STATES.includes(p.state)) ? 2500 : v.nextTryMs); };
    void (async () => { if (await overdue()) await signOut(); else await show(); await look(); })();
    const s = AppState.addEventListener('change', (x) => { setCovered(x !== 'active'); if (x === 'active') void look(); });
    return () => { over = true; clearTimeout(timer); s.remove(); };
  }, [round, show, signOut]);
  const trip = (data?.journeys[0] as Trip | undefined) ?? null, coach = trip?.agreed[0]?.coach ?? trip?.ticket.coach, runId = trip?.runId, updated = trip?.updatedAt;
  useEffect(() => { if (!runId || !coach) return; let on = true; void (async () => { type L = { coaches: { name: string; berths?: Berth[] }[] }; const kept = (await store.get('layout')) as L | undefined, fresh = (await device.read(`/runs/${runId}/layout`)) as L | null; if (fresh && (await device.view()).signedIn) await store.set('layout', fresh); if (on) setBerths((fresh ?? kept)?.coaches.find((x) => x.name === coach)?.berths ?? null); })(); return () => { on = false; }; }, [runId, coach, updated, berths === null && place]);
  const go = useCallback((p: Place, d = '') => { setPlace(p); setDetail(d); setNote(''); setSettings(false); scroll.current?.scrollTo({ y: 0, animated: false }); void device.sync().then(show); }, [show]);
  useEffect(() => { const b = BackHandler.addEventListener('hardwareBackPress', () => { if (place === 'journey') return false; go('journey'); return true; }); return () => b.remove(); }, [place, go]);
  const act = useCallback<Shared['act']>(async (method, path, body, quiet = []) => { setNote(''); const r = await device.act(method, path, body); await show(); if (!r.ok && !quiet.includes(r.why)) setNote(r.why === 'NEEDS_CONNECTION' ? say('needsConnection') : (r.body as { message?: Record<string, string> } | undefined)?.message?.[lang] ?? say('somethingWrong')); return r; }, [say, lang, show]);

  if (!data) return <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', padding: 24 }}><Text style={{ color: c.ink, fontSize: 16 }}>{say('loading')}</Text></View>;
  const value: Shared = { say, lang, c, scale: SIZES[size], data, trip, plans: data.plans as unknown as Plan[], requests: data.requests as RequestRow[], inbox: data.inbox as Message[], closed: trip !== null && Date.parse(trip.endsAt) <= data.serverNow, go, detail, refresh, tell: setNote, act, signOut }, inside = data.signedIn && !link, keep = (m: Partial<Memory>) => setMemory((o) => ({ ...o, ...m }));
  return <SafeAreaProvider><AppContext value={value}><SafeAreaView style={{ flex: 1, backgroundColor: c.deep }} onStartShouldSetResponderCapture={touch}><StatusBar style="light" />
    <View role="banner" style={{ backgroundColor: c.deep, paddingHorizontal: 16, paddingVertical: 8, gap: 2 }}><View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}><Text style={{ color: c.onDeep, fontWeight: '700', fontSize: 14 * SIZES[size], flexShrink: 1 }} testID="simulation">{say('simulation')}</Text><Pressable accessibilityRole="button" accessibilityLabel={say('settings')} aria-expanded={settings} onPress={() => setSettings(!settings)} style={{ minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center' }}><Text style={{ color: c.onDeep, fontSize: 20 }}>Aa</Text></Pressable></View>
      {inside && trip && <Text style={{ color: c.onDeep, fontSize: 14 * SIZES[size] }}>{trip.train} · {trip.from} – {trip.to} · {day(trip.ticket.from.date)} {clock(trip.ticket.from.departure)}</Text>}{inside && <Text testID="connection" accessibilityLiveRegion="polite" style={{ color: c.onDeep, fontSize: 13 * SIZES[size] }}>{data.online ? say('upToDate') : data.ageMinutes === null ? say('connecting') : data.ageMinutes === 0 ? say('offlineNow') : say('offlineAge', { n: data.ageMinutes })}</Text>}</View>
    {inside ? <Inside key={trip?.journeyId ?? ''} {...{ place, note, berths, memory, keep, scroll }}>{settings && <Settings {...{ lang, size }} onLang={(l) => { setLang(l); void remember.set('lang', l); }} onSize={(s) => { setSize(s); void remember.set('size', s); }} />}</Inside>
      : <ScrollView ref={scroll} role="main" keyboardShouldPersistTaps="handled" style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 16 }}>{settings && <Settings {...{ lang, size }} onLang={(l) => { setLang(l); void remember.set('lang', l); }} onSize={(s) => { setSize(s); void remember.set('size', s); }} />}{data.signedIn && <Hint>{say('someoneElse')}</Hint>}<Start link={link} left={left} onIn={(s) => void (async () => { shared.current = s; touched.current = Date.now(); await remember.set('shared', s ? String(Date.now()) : null); setLink(''); setLeft(false); setMemory(freshMemory()); setPlace('journey'); setRound(round + 1); })()} />{data.signedIn && <Button label={say('close')} onPress={() => setLink('')} />}</ScrollView>}
    {covered && <View style={{ position: 'absolute', inset: 0, backgroundColor: c.deep, justifyContent: 'center', alignItems: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Text style={{ color: c.onDeep, fontSize: 24, fontWeight: '700' }}>BerthSwap</Text></View>}
  </SafeAreaView></AppContext></SafeAreaProvider>;
}
function Inside({ place, note, berths, memory, keep, scroll, children }: { place: Place; note: string; berths: readonly Berth[] | null; memory: Memory; keep(m: Partial<Memory>): void; scroll: React.RefObject<Scroller | null>; children: React.ReactNode }) {
  const { say, c, scale, go, inbox, plans, trip, data } = useApp(), alarm = useAlarm(), quiet = !trip || trip.alerts.mode === 'OFF' || isQuiet(trip.alerts.quiet, minuteNow()), need = plans.filter((p) => (p.state === 'READY_CHECK' && !p.ready) || (p.canAccept && !data.pending.some((x) => x.planId === p.id))).length;
  const tabs: [Place, number][] = [['journey', 0], ['find', 0], ['requests', need], ['inbox', quiet ? 0 : inbox.filter((m) => !m.read).length], ['help', 0]];
  return <><ScrollView ref={scroll} role="main" keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 16 }}>{children}<Ringing a={alarm} />{note ? <Hint>{note}</Hint> : null}{place === 'journey' ? <Journey berths={berths} alarm={alarm} /> : place === 'find' ? <Find berths={berths} memory={memory} keep={keep} /> : place === 'requests' ? <Requests /> : place === 'inbox' ? <Inbox keep={keep} /> : <Help />}</ScrollView>
    <View role="navigation"><View accessibilityRole="tablist" accessibilityLabel={say('mainMenu')} style={{ flexDirection: 'row', backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.line }}>{tabs.map(([p, n]) => { const on = p === place; return <Pressable key={p} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={n ? `${say(p as Key)}, ${say('newMessages', { n })}` : say(p as Key)} onPress={() => go(p)} style={{ flex: 1, minHeight: 58, alignItems: 'center', justifyContent: 'center', borderTopWidth: 4, borderTopColor: on ? c.act : 'transparent', paddingHorizontal: 1 }}><Text numberOfLines={1} adjustsFontSizeToFit style={{ color: c.ink, fontWeight: on ? '700' : '400', fontSize: 12 * Math.min(scale, 1.1) }}>{say(p as Key)}</Text>{n > 0 && <Text style={{ backgroundColor: c.mark, color: '#14211c', borderRadius: 10, paddingHorizontal: 7, fontWeight: '700', fontSize: 12, overflow: 'hidden' }}>{n}</Text>}</Pressable>; })}</View></View></>;
}
function Settings({ lang, size, onLang, onSize }: { lang: Lang; size: Size; onLang(l: Lang): void; onSize(s: Size): void }) {
  const { say, c } = useApp();
  return <View style={{ backgroundColor: c.card, borderRadius: 12, borderWidth: 1, borderColor: c.line, padding: 16, gap: 12 }}><Choice legend={say('language')} value={lang} all={[['en', 'English'], ['hi', 'हिंदी']]} onChange={onLang} />{lang === 'hi' && <T small>{say('hindiDraft')}</T>}<Choice legend={say('textSize')} value={size} all={[['normal', say('sizeNormal')], ['large', say('sizeLarge')], ['largest', say('sizeLargest')]]} onChange={onSize} /></View>;
}
