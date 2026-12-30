import { describe, expect, test } from 'vitest';
import { writeTicket } from '@berthswap/passenger';
import { approve, ask, button, en, faults, go, hi, join, sideways, world, type DemoInfo } from './browser.ts';

const w = world();
type P = Awaited<ReturnType<typeof w.open>>;
const tab = (p: P, name: string) => p.getByRole('navigation', { name: en('find') }).getByRole('link', { name }).click();
const enter = async (d: DemoInfo, l: string, o: object = {}) => { const p = await w.open({ path: d.link(l), ...o }); await join(p); return p; };
const exact = async (p: P, n: number) => { await go(p, en('find')); await p.getByText(en('exactTitle')).click(); await p.locator(`button[data-n="${n}"]`).click(); await button(p, en('publish')).click(); await p.getByText(en('ACTIVE')).waitFor(); };
const accept = async (p: P) => { await go(p, en('requests')); await button(p, en('accept')).click(); await button(p, en('yesAccept')).click(); };
const allow = (p: P, level: string) => p.getByTestId('chat').getByLabel(level, { exact: true }).check();
const start = (d: DemoInfo) => w.h.person('o', d.staff['operator']!).send('POST', `/runs/${d.scenario}/travel`, { speed: 60 });

test('D02: three riders swap in a circle; the picture and the list say the same, and one no would stop it', async () => {
  const d = await w.demo({ case: 'D02', policy: { maxLoop: 4 } }), [a, b, c] = await Promise.all(['a', 'b', 'c'].map((l) => enter(d, l))) as [P, P, P]; await exact(a, 2); await exact(b, 3); await exact(c, 1);
  await go(a, en('requests')); const lines = await a.getByTestId('circle').innerText(); expect(lines).toContain('You give berth 1 to one rider.'); expect(lines).toContain('You get berth 2 from another rider.'); expect(lines).toContain('2 other riders'); expect(await a.locator('.circle').getAttribute('aria-hidden')).toBe('true'); expect(await a.locator('.circle g').count()).toBe(3);
  for (const p of [a, b, c]) await accept(p); await c.getByText(en('waitReview')).waitFor(); await approve(w, d); for (const p of [a, b, c]) await button(p, en('imReady')).click(); for (const p of [a, b, c]) await button(p, en('moved')).click(); await a.getByRole('heading', { name: en('completedTitle') }).waitFor();
  await a.getByTestId('feedback').getByRole('button', { name: en('fbGOOD') }).click(); await a.getByText(en('feedbackThanks')).waitFor(); await go(a, en('journey')); expect(await a.getByTestId('agreed').innerText()).toContain('Berth 2');
});

describe('Chat', () => {
  test('opens only when both allow it, shows ready-made messages in the reader’s language, refuses a phone number, and agrees to nothing', async () => {
    const d = await w.demo({ case: 'D01' }), a = await enter(d, 'asha'), b = await w.open({ path: d.link('dev'), look: { lang: 'hi' } }); await join(b, 'hi'); await ask(a, [en('MIDDLE')]); await go(b, hi('find')); await b.getByLabel(hi('LOWER'), { exact: true }).check(); await button(b, hi('publish')).click(); await b.getByText(hi('ACTIVE')).waitFor();
    await go(a, en('requests')); await allow(a, en('chatTEXT')); await a.getByText(en('chatWaiting')).waitFor(); expect(await a.getByLabel(en('chatWrite')).count()).toBe(0);
    await go(b, hi('requests')); await allow(b, hi('chatTEXT')); await a.getByText(en('quickOnes')).click(); await button(a, en('p_YES_FINE')).click(); await b.getByTestId('chat-message').getByText(hi('p_YES_FINE')).waitFor();
    await a.getByLabel(en('chatWrite')).fill('call 98765 43210'); await button(a, en('chatSend')).click(); await a.getByText(/Nothing was sent/).waitFor(); expect(await a.getByLabel(en('chatWrite')).inputValue()).toContain('98765'); await a.getByLabel(en('chatWrite')).fill('I accept <b>now</b>'); await button(a, en('chatSend')).click(); await b.getByText('I accept <b>now</b>').waitFor();
    await button(b, hi('accept')).waitFor(); await button(a, en('accept')).waitFor(); await b.getByTestId('chat-message').last().getByRole('button', { name: hi('chatReport') }).click(); await b.getByText(/DC-\w{8}/).waitFor(); expect(await b.locator('main').innerText()).not.toMatch(/asha/i);
    await allow(b, hi('chatOFF')); await a.getByText(en('chatWaiting')).waitFor(); expect(await a.getByTestId('chat-message').count()).toBe(0);
  });
});

test('D06: a group votes and talks, then two tied swaps happen together', async () => {
  const d = await w.demo({ case: 'D06', policy: { maxLoop: 4 } }), names = d.riders.map((r) => r.label); expect(names.length).toBe(4); const [a, b, x, y] = await Promise.all(names.map((l) => enter(d, l))) as [P, P, P, P];
  await go(a, en('find')); await tab(a, en('tabGroup')); await a.getByLabel(en('goal_NEAR')).uncheck(); await a.getByLabel(en('goalAll')).check(); await button(a, en('groupStart')).click(); await button(a, en('groupInvite')).click(); const code = /INV-\w+/.exec(await a.getByTestId('group-code').innerText())![0];
  await go(b, en('find')); await tab(b, en('tabGroup')); await b.getByLabel(en('enterCode')).fill(code); await button(b, en('groupJoin')).click(); const g = b.getByTestId('group'); await g.waitFor(); expect(await g.innerText()).toMatch(/You: Coach.*\n.*Rider 1: Coach/s);
  await b.getByTestId('chat').getByText(en('pollStart')).first().click(); await b.getByLabel(en('pollQuestion')).fill('Is a side berth fine?'); await b.getByLabel(en('pollOption', { n: 1 })).fill('Yes'); await b.getByLabel(en('pollOption', { n: 2 })).fill('No'); await b.getByTestId('chat').getByRole('button', { name: en('pollStart') }).click(); await a.getByTestId('poll').getByLabel(/^Yes/).check(); await b.getByText('Yes: 1 vote').waitFor();
  await a.getByLabel(/^Note about the general coach/).fill('Space near the front'); await button(a, en('noteSend')).click(); await b.getByTestId('chat-message').getByText(en('noteMark')).waitFor(); expect((await w.h.db.query('select 1 from plans where run_id=$1', [d.scenario])).rowCount).toBe(0);
  await exact(a, 3); await exact(b, 4); await exact(x, 1); expect((await w.h.db.query('select 1 from plans where run_id=$1', [d.scenario])).rowCount).toBe(0); await exact(y, 2); const all = [a, b, x, y]; await go(a, en('requests')); await a.getByTestId('circle').getByText(/tied to other swaps with 2 more people/).waitFor(); expect(await a.locator('.circle g').count()).toBe(2);
  for (const p of all) await accept(p); await y.getByText(en('waitReview')).waitFor(); await approve(w, d); for (const p of all.slice(0, 3)) await button(p, en('imReady')).click(); await go(a, en('journey')); expect(await a.getByTestId('agreed').innerText()).toContain('Berth 1'); await button(y, en('imReady')).click();
  for (const [p, n] of [[a, 3], [b, 4], [x, 1], [y, 2]] as const) { await go(p, en('journey')); await p.getByTestId('agreed').getByText(en('berthN', { n })).waitFor(); }
  await go(a, en('find')); await tab(a, en('tabGroup'));
  await go(b, en('find')); await tab(b, en('tabGroup')); await b.getByTestId('group').waitFor(); await button(a, en('groupLeave')).click(); await a.getByText(en('groupNone')).waitFor(); await b.getByText(en('groupAlone')).waitFor(); expect(await a.getByTestId('chat').count()).toBe(0);
});

describe('The trip', () => {
  test('shows where the train is, reminds before the stop even when notifications are refused, and says what it cannot do', async () => {
    const d = await w.demo({ case: 'D01' }), p = await enter(d, 'asha', { permissions: [] }); const t = p.getByTestId('travel'); await t.getByText(en('travelNot')).waitFor(); await t.getByText(/made-up timetable/).waitFor(); await t.getByText(en('alarmLimits')).waitFor();
    await t.getByLabel(en('alarmBefore')).fill('60'); await button(p, en('alarmSet')).click(); await t.getByText(en('alarmDenied')).waitFor(); await start(d); w.h.now += 30_000; await t.getByText(/Between Station A and Station B/).waitFor(); expect(await t.getByRole('alert').count()).toBe(0);
    w.h.now += 160_000; await t.getByRole('alert').getByText(en('alarmNow', { s: 'Station E' })).waitFor(); w.h.now += 120_000; await t.getByText(en('travelEnded')).waitFor(); await go(p, en('help')); await go(p, en('journey')); await p.getByTestId('travel').waitFor(); expect(await p.getByTestId('travel').getByRole('alert').count()).toBe(0);
  });
  test('someone at home sees one word about the trip, and a new link ends the old one', async () => {
    const d = await w.demo({ case: 'D01' }), p = await enter(d, 'asha'), s = p.getByTestId('sharing'); await s.getByText(/They would see now: The trip has not started/).waitFor(); await button(p, en('shareMake')).click(); const one = await p.getByTestId('share-link').innerText();
    const home = await w.open({ path: new URL(one).pathname + new URL(one).hash }); await home.getByText(en('stage_NOT_STARTED')).waitFor(); expect(await home.locator('body').innerText()).not.toMatch(/D9001|Station|berth \d|F1/i); expect(await home.getByRole('navigation').count()).toBe(0); await s.getByText(/Opened \d time/).waitFor();
    await button(p, en('shareNew')).click(); await home.reload(); await home.getByText(en('sharedGone')).waitFor(); await button(p, en('shareStop')).click(); await button(p, en('shareMake')).waitFor();
  });
});

describe('Help for the first person', () => {
  test('a polite card in either language when nobody matches; the guide knows its limits', async () => {
    const d = await w.demo({ case: 'D15' }), p = await enter(d, 'a'); await ask(p, [en('MIDDLE')]); await tab(p, en('tabOptions')); await button(p, en('cardTitle')).click(); expect(await p.getByTestId('ask-card').innerText()).toContain('I would like: Middle'); await button(p, en('cardOther')).click(); expect(await p.getByTestId('ask-card').innerText()).toContain(hi('MIDDLE')); expect(await p.getByTestId('ask-card').getAttribute('lang')).toBe('hi');
    await go(p, en('help')); const q = async (x: string) => { await p.getByLabel(en('guideAsk')).fill(x); await button(p, en('guideGo')).click(); return p.getByTestId('guide').innerText(); }; expect(await q('When do we reach Station C?')).toContain('Station C at 12:00'); expect(await q('Which platform is it?')).toContain('does not know');
  });
  test('a demo ticket file is read here and never sent; it still needs the personal code; a real one is refused', async () => {
    const d = await w.demo({ case: 'D01' }), p = await w.open({ path: '/#/join' }), sent: string[] = []; p.on('request', (r) => { if (r.method() !== 'GET') sent.push(r.postData() ?? ''); }); const file = (b: Uint8Array | string) => p.getByLabel(en('importPick')).setInputFiles({ name: 't.pdf', mimeType: 'application/pdf', buffer: Buffer.from(b as string) });
    await file('%PDF-1.4\n(ELECTRONIC RESERVATION SLIP) Tj (PNR 4512345678) Tj\n%%EOF'); await p.getByText(en('importNOT_DEMO')).waitFor(); await file('hello'); await p.getByText(en('importNOT_PDF')).waitFor();
    await file(writeTicket({ scenario: d.scenario, train: 'D9001', date: '2027-01-10', from: 'Station A', to: 'Station E', riders: d.riders.map((r, i) => ({ reference: r.reference, berth: `F1-${i + 1}` })) })); const box = p.getByTestId('import'); await box.getByText('D9001').waitFor(); expect(await box.getByRole('button', { name: en('importCheck') }).isDisabled()).toBe(true); expect(sent).toEqual([]);
    await box.getByLabel(new RegExp(d.riders[0]!.reference)).check(); expect(await box.getByRole('button', { name: en('importCheck') }).isDisabled()).toBe(true); await box.getByLabel(en('importCode')).fill(d.riders[0]!.code); await box.getByRole('button', { name: en('importCheck') }).click(); await join(p); expect(await p.getByTestId('ticket').innerText()).toContain('Berth 1'); expect(sent.join()).not.toMatch(/%PDF|Rider:/);
  });
});

test.each([['light', 'normal', 1280], ['dark', 'largest', 360], ['contrast', 'large', 768]])('the new screens pass the accessibility checker and fit: %s, %s, %i px', async (theme, size, width) => {
  const d = await w.demo({ case: 'D02', policy: { maxLoop: 4 } }), rs = []; for (const l of ['b', 'c']) { const e = d.riders.find((x) => x.label === l)!, token = await w.h.signIn(d.scenario, `demo-${l}`), c = await w.h.call(token, 'POST', '/journey-claims', { reference: e.reference, code: e.code }, { 'idempotency-key': `claim-key-${l}` }); rs.push(w.h.person(l, token, c.body.journeyId)); }
  const p = await enter(d, 'a', { look: { theme, size }, viewport: { width, height: 850 } }), found: string[] = [], check = async (x: string) => { await p.waitForTimeout(300); found.push(...await faults(p, x)); if (await sideways(p) > 0) found.push(`${x}: sideways ${await sideways(p)}`); };
  await p.getByTestId('travel').waitFor(); await p.getByTestId('sharing').waitFor(); await check('journey'); await exact(p, 2); for (const [r, n] of [[rs[0]!, 3], [rs[1]!, 1]] as const) await r.send('POST', '/requests', { journeyId: r.allocationId, wish: { berths: [n] }, publish: true });
  await go(p, en('requests')); await p.getByTestId('circle').waitFor(); await allow(p, en('chatTEXT')); await p.getByText(en('chatWaiting')).waitFor(); const id = (await rs[0]!.get('/plans')).body.plans[0].id; for (const r of rs) await r.send('POST', `/rooms/${id}/join`, { level: 'TEXT' }); await rs[0]!.send('POST', `/rooms/${id}/messages`, { text: 'नमस्ते' }); await p.getByTestId('chat-message').waitFor(); await check('plan with chat');
  await go(p, en('find')); await tab(p, en('tabGroup')); await button(p, en('groupStart')).waitFor(); await check('no group'); await button(p, en('groupStart')).click(); await p.getByTestId('group').waitFor(); await p.getByText(en('pollStart')).first().click(); await check('group'); await go(p, en('help')); await check('help'); expect(found).toEqual([]);
});
