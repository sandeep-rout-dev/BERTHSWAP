import { createServer, request, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, inject, test } from 'vitest';
import { WORDS } from '@berthswap/client';
import { approve, button, en, faults, go, hi, join, sideways, world, type DemoInfo } from '../../web/test-browser/browser.ts';

const w = world(), dist = `${inject('phoneDist')}/`;
let server: Server, base = '';
/** Offers the phone app's test build and passes its calls on to the real server, as the USB cable does for a phone. */
beforeAll(async () => {
  server = createServer((q, s) => {
    if (q.url!.startsWith('/v1')) { const o = request(w.url + q.url, { method: q.method, headers: q.headers }, (r) => { s.writeHead(r.statusCode!, r.headers); r.pipe(s); }); o.on('error', () => s.destroy()); q.pipe(o); return; }
    const path = q.url!.split('?')[0]!, name = path === '/' ? 'index.html' : path.slice(1);
    readFile(dist + name).then((b) => { s.writeHead(200, { 'content-type': name.endsWith('.js') ? 'text/javascript' : name.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); s.end(b); }, () => { s.writeHead(404); s.end(); });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => { server.closeAllConnections(); server.close(); });
const PHONE = { width: 360, height: 740 };
const phone = async (d: DemoInfo | null, l = '', o: object = {}) => w.open({ base, path: d ? d.link(l) : '/', viewport: PHONE, ...o });
const enter = async (p: Page, say = en, shared = false) => { await button(p, say('continue')).click(); await p.getByLabel(say('otpCode')).fill(/\d{6}/.exec(await p.getByTestId('practice-message').innerText())![0]); if (shared) await p.getByRole('checkbox', { name: say('sharedPhone') }).click(); await button(p, say('openJourney')).click(); await p.getByTestId('ticket').waitFor(); };
const tab = (p: Page, name: string) => p.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
const press = (p: Page, name: string) => button(p, name).click();
const want = async (p: Page, kind: string, say = en) => { await tab(p, say('find')); await p.getByRole('checkbox', { name: kind, exact: true }).click(); await press(p, say('publish')); await p.getByText(say('ACTIVE')).waitFor(); };
const hindi = async (p: Page) => { await press(p, en('settings')); await p.getByRole('radio', { name: 'हिंदी' }).click(); await p.getByRole('button', { name: hi('settings') }).click(); };
const kept = (p: Page) => p.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));

test('the same task on a phone: a rider in the app and a rider on the website finish D01 together', async () => {
  const d = await w.demo({ case: 'D01' }), a = await phone(d, 'asha'), web = await w.open({ path: d.link('dev') }); await enter(a); await join(web); expect(await a.getByTestId('simulation').innerText()).toBe(en('simulation'));
  await want(a, en('MIDDLE')); await go(web, en('find')); await web.getByLabel(en('LOWER'), { exact: true }).check(); await button(web, en('publish')).click(); await web.getByText(en('ACTIVE')).waitFor();
  await tab(a, en('requests')); await a.getByTestId('compare').waitFor(); expect(await a.getByTestId('compare').innerText()).toContain('Berth 2, Middle, Coach F1'); await press(a, en('accept')); await a.getByText(en('sureAccept')).waitFor(); await press(a, en('yesAccept')); await a.getByText(en('waitOthers')).waitFor(); await tab(a, en('journey')); expect(await a.getByTestId('agreed').innerText()).toContain('Berth 1');
  await go(web, en('requests')); await button(web, en('accept')).click(); await button(web, en('yesAccept')).click(); await web.getByText(en('waitReview')).waitFor(); await approve(w, d); await tab(a, en('requests')); await press(a, en('imReady')); await button(web, en('imReady')).click();
  await a.getByTestId('phrase').waitFor(); await web.getByTestId('phrase').waitFor(); expect(await a.getByTestId('phrase').innerText()).toBe(await web.getByTestId('phrase').innerText()); expect(await kept(a)).not.toContain(await a.getByTestId('phrase').innerText());
  await press(a, en('moved')); await button(web, en('moved')).click(); await a.getByText(en('completedTitle')).waitFor(); await tab(a, en('journey')); expect(await a.getByTestId('agreed').innerText()).toContain('Berth 2'); expect(await a.getByTestId('ticket').innerText()).toContain('Berth 1');
});
describe('Without a connection', () => {
  test('a yes is saved, never shown as agreed, and not used for a plan that ended meanwhile', async () => {
    const d = await w.demo({ case: 'D01' }), a = await phone(d, 'asha'), b = await phone(d, 'dev'); await enter(a); await enter(b); await want(a, en('MIDDLE')); await want(b, en('LOWER')); await tab(a, en('requests')); await button(a, en('accept')).waitFor(); await a.context().setOffline(true); await press(a, en('accept')); await press(a, en('yesAccept')); await a.getByText(WORDS.SAVED_NOT_SENT.en).waitFor();
    await tab(b, en('requests')); await press(b, en('keep')); await b.getByText(en('endedTitle')).waitFor(); await a.context().setOffline(false); await a.getByText(WORDS.NOT_USED.en).waitFor({ timeout: 40_000 }); await a.getByText(en('endedTitle')).waitFor();
  });
});
describe('A shared phone', () => {
  test('signing out leaves nothing behind, also after closing the app for five quiet minutes', async () => {
    const d = await w.demo({ case: 'D01' }), p = await phone(d, 'asha'); await enter(p, en, true); await want(p, en('MIDDLE')); expect(await kept(p)).toContain('alloc-1');
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.endsWith('look:shared')) localStorage.setItem(k, String(Date.now() - 5 * 60_000 - 1)); }); await p.addInitScript(() => { new MutationObserver(() => { if (document.querySelector('[data-testid=ticket]')) document.documentElement.dataset['seen'] = '1'; }).observe(document, { childList: true, subtree: true }); });
    await p.goto('about:blank'); await p.goto(base); await p.getByText(en('signedOut')).waitFor(); expect(await p.evaluate(() => document.documentElement.dataset['seen'])).toBeUndefined(); for (const x of ['alloc-1', 'DEMO-', d.scenario, 'KEY-']) expect(await kept(p)).not.toContain(x);
    await p.goto('about:blank'); await p.goto(base + d.link('dev')); await enter(p); await tab(p, en('find')); expect(await p.getByRole('checkbox', { name: en('MIDDLE'), exact: true }).getAttribute('aria-checked')).toBe('false'); await tab(p, en('journey')); await press(p, en('signOut')); await p.getByText(en('signedOut')).waitFor(); expect(await kept(p)).not.toContain('alloc-');
  });
});
test('circles, chat in two languages and the train work on the phone too', async () => {
  const d = await w.demo({ case: 'D02', policy: { maxLoop: 4 } }), [a, b, c] = await Promise.all(['a', 'b', 'c'].map(async (l) => { const p = await phone(d, l); await enter(p); return p; })) as [Page, Page, Page];
  for (const [p, n] of [[a, 2], [b, 3], [c, 1]] as const) { await tab(p, en('find')); await press(p, en('exactTitle')); await p.getByRole('button', { name: new RegExp(`^Berth ${n},`) }).click(); await press(p, en('publish')); await p.getByText(en('ACTIVE')).waitFor(); }
  await hindi(b); for (const p of [a, c]) await tab(p, en('requests')); await tab(b, hi('requests')); expect(await a.getByTestId('circle').innerText()).toContain('2 other riders in the same circle'); for (const p of [a, c]) await p.getByRole('radio', { name: en('chatTEXT') }).click(); await b.getByRole('radio', { name: hi('chatTEXT') }).click();
  await button(a, en('quickOnes')).click(); await press(a, en('p_THANKS')); await b.getByTestId('chat-message').getByText(hi('p_THANKS')).waitFor(); await a.getByLabel(en('chatWrite')).fill('my insta'); await press(a, en('chatSend')); await a.getByText(/Nothing was sent/).waitFor();
  await tab(c, en('journey')); await c.getByLabel(en('alarmBefore')).fill('60'); await press(c, en('alarmSet')); await tab(c, en('help')); await w.h.person('o', d.staff['operator']!).send('POST', `/runs/${d.scenario}/travel`, { speed: 60 }); w.h.now += 190_000; await c.getByTestId('ringing').getByText(en('alarmNow', { s: 'Station E' })).waitFor(); await press(c, en('close')); await c.getByTestId('ringing').waitFor({ state: 'detached' });
});
test('a group, a report and the guide work on the phone', async () => {
  const d = await w.demo({ case: 'D01', policy: { auto: false } }), a = await phone(d, 'asha'), b = await phone(d, 'dev'); await enter(a); await enter(b); for (const p of [a, b]) { await tab(p, en('find')); await press(p, en('tabGroup')); } await press(a, en('groupStart')); await press(a, en('groupInvite')); const code = /INV-\w+/.exec(await a.getByTestId('group-code').innerText())![0]; await b.getByLabel(en('enterCode')).fill(code); await press(b, en('groupJoin')); await b.getByTestId('group').getByText(/Rider 1: Coach F1, Berth 1/).waitFor(); await b.getByLabel(en('chatWrite')).fill('Tea?'); await press(b, en('chatSend')); await a.getByTestId('chat-message').getByText('Tea?').waitFor();
  await tab(a, en('help')); await a.getByLabel(en('reportText')).fill('Too loud'); await press(a, en('sendReport')); await a.getByTestId('report').getByText(/DC-\w{8}: Received/).waitFor(); await a.getByLabel(en('guideAsk')).fill('Is this official?'); await press(a, en('guideGo')); await a.getByTestId('guide').getByText(/simulation/).waitFor();
});
test.each([['light', 'sizeNormal', 'en', 360], ['dark', 'sizeLargest', 'hi', 360], ['light', 'sizeLarge', 'en', 800]] as const)('every phone screen passes the accessibility checker and fits: %s, %s, %s, %i px', async (colorScheme, size, lang, width) => {
  const d = await w.demo({ case: 'D01' }), say = lang === 'hi' ? hi : en, p = await phone(d, 'asha', { colorScheme, viewport: { width, height: 800 } }), found: string[] = []; if (lang === 'hi') await hindi(p); await press(p, say('settings')); await p.getByRole('radio', { name: say(size), exact: true }).click(); await press(p, say('settings'));
  const check = async (x: string) => { await p.waitForTimeout(300); found.push(...await faults(p, x)); if (await sideways(p) > 0) found.push(`${x}: sideways ${await sideways(p)}`); if (!await p.getByTestId('simulation').isVisible()) found.push(`${x}: no label`); }; await check('start'); await enter(p, say); await press(p, say('coachMap')); await check('journey');
  await tab(p, say('find')); for (const t of ['tabAsk', 'tabOptions', 'tabBoard', 'tabInvite', 'tabWatch', 'tabGroup'] as const) { await press(p, say(t)); await check(t); } for (const t of ['requests', 'inbox', 'help'] as const) { await tab(p, say(t)); await check(t); } expect(found).toEqual([]);
});
