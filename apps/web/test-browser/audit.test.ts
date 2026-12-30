import { readFile, readdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { describe, expect, test } from 'vitest';
import { ask, button, en, go, join, world } from './browser.ts';

const w = world(), dist = new URL('../dist/', import.meta.url);
const VISIT = ['/', '/find', '/find/options', '/find/board', '/find/invite', '/find/watches', '/find/group', '/requests', '/inbox', '/help', '/print'];
/** Controls that React knows nothing about: a button with no click handler that does not send a form, a link to nowhere, or a field that cannot change. */
const dead = (p: Page) => p.evaluate(() => { const props = (e: Element) => (e as any)[Object.keys(e).find((k) => k.startsWith('__reactProps$')) ?? ''] ?? {}, out: string[] = []; const upHandles = (e: Element | null, name: string): boolean => !!e && (typeof props(e)[name] === 'function' || upHandles(e.parentElement, name)); for (const e of document.querySelectorAll('button')) if (!(typeof props(e)['onClick'] === 'function' || (e.type === 'submit' && e.form && typeof props(e.form)['onSubmit'] === 'function') || (e.closest('[role=grid]') && e.dataset['n']))) out.push(`button ${e.innerText}`); for (const e of document.querySelectorAll('a')) if (!e.getAttribute('href') || e.getAttribute('href') === '#') out.push(`link ${e.innerText}`); for (const e of document.querySelectorAll('input, select, textarea')) if (!upHandles(e, 'onChange')) out.push(`field ${e.id || (e as HTMLInputElement).name}`); return out; });

test('F014: no button, link or field on any screen does nothing', async () => {
  const d = await w.demo({ case: 'D02', policy: { maxLoop: 3 } }), p = await w.open({ path: d.link('a'), viewport: { width: 1280, height: 900 } }), found: string[] = []; await join(p); await ask(p, [en('MIDDLE')]);
  for (const x of VISIT) { await p.evaluate((h) => { location.hash = h; }, x); await p.waitForTimeout(200); for (const s of await p.locator('main details:not([open]) > summary').all()) await s.click(); found.push(...(await dead(p)).map((t) => `${x}: ${t}`)); }
  for (const [role, pages] of [['reviewer', ['', 'coach']], ['moderator', ['']], ['operator', ['', 'coach', 'optimize', 'outcome']], ['auditor', ['']]] as const) { const s = await w.open({ path: `/staff#/enter/${d.staff[role]}` }); await s.getByRole('navigation').waitFor(); for (const x of pages) { await s.evaluate((h) => { location.hash = `#/${h}`; }, x); await s.waitForTimeout(400); found.push(...(await dead(s)).map((t) => `${role} ${x}: ${t}`)); } }
  const c = await w.open({ path: '/control' }); await c.getByRole('heading', { name: 'Two riders swap' }).waitFor(); found.push(...(await dead(c))); expect(found).toEqual([]);
});
test('words from another person are only ever words: nothing in them runs', async () => {
  const d = await w.demo({ case: 'D01' }), evil = '<img src=x onerror="window.__hit=1"><script>window.__hit=1</script>', r = d.riders.find((x) => x.label === 'dev')!, token = await w.h.signIn(d.scenario, 'demo-dev'), c = await w.h.call(token, 'POST', '/journey-claims', { reference: r.reference, code: r.code }, { 'idempotency-key': 'claim-key-dev' }), dev = w.h.person('dev', token, c.body.journeyId); await dev.send('POST', '/requests', { journeyId: dev.allocationId, wish: { berths: [1] }, publish: true });
  const p = await w.open({ path: d.link('asha') }); await join(p); await ask(p, [en('MIDDLE')]); await go(p, en('requests')); await p.getByTestId('chat').getByLabel(en('chatTEXT'), { exact: true }).check(); await p.getByText(en('chatWaiting')).waitFor(); const { id } = (await dev.get('/plans')).body.plans[0]; await dev.send('POST', `/rooms/${id}/join`, { level: 'TEXT' }); expect((await dev.send('POST', `/rooms/${id}/messages`, { text: evil })).status).toBe(201); await p.getByText('onerror=').waitFor();
  await dev.send('POST', '/reports', { kind: 'OTHER', text: evil }); const m = await w.open({ path: `/staff#/enter/${d.staff['moderator']}` }); await m.getByRole('link', { name: 'Open' }).click(); await m.getByText('onerror=').waitFor(); await m.waitForTimeout(500); for (const x of [p, m]) expect(await x.evaluate(() => (window as any).__hit)).toBeUndefined();
});
describe('What the built website contains (PRIV-05)', () => {
  test('no key, no tracker, no address outside, and no staff code for passengers', async () => {
    const files = (await readdir(dist, { recursive: true })).filter((f) => /\.(js|css|html|webmanifest)$/.test(f)); expect(files.length).toBeGreaterThan(6); let all = ''; for (const f of files) all += await readFile(new URL(f.replaceAll('\\', '/'), dist), 'utf8');
    // erail.in is named as the source of the coach drawing. It is never contacted: every browser test fails on any outside request.
    const hosts = new Set([...all.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1]!.toLowerCase())); expect([...hosts].filter((h) => !['www.irctc.co.in', 'enquiry.indianrail.gov.in', 'railmadad.indianrailways.gov.in', 'react.dev', 'www.w3.org', 'erail.in'].includes(h))).toEqual([]);
    expect(all).not.toMatch(/google-analytics|gtag\(|googletagmanager|segment\.io|mixpanel|hotjar|sentry|facebook\.net|local-demo-only|BEGIN [A-Z ]*PRIVATE KEY|sourceMappingURL/i);
  });
});
describe('For the eyes and hands (ACC-01)', () => {
  test('targets are big enough, colours forced by the system still show state, and motion can be off', async () => {
    const d = await w.demo({ case: 'D01' }), p = await w.open({ path: d.link('asha'), viewport: { width: 360, height: 740 }, reducedMotion: 'reduce', forcedColors: 'active' }); await join(p); const small: string[] = [];
    for (const x of VISIT) { await p.evaluate((h) => { location.hash = h; }, x); await p.waitForTimeout(200); small.push(...(await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, main a.button, nav a, input:not([type=radio]):not([type=checkbox]), select, summary')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.width < 24 || r.height < 24); }).map((e) => `${e.tagName} ${e.innerText.slice(0, 20)}`))).map((t) => `${x}: ${t}`)); }
    expect(small).toEqual([]); await go(p, en('journey')); await p.getByRole('gridcell').first().waitFor(); const [mine, plain] = await p.evaluate(() => ['1', '4'].map((n) => { const c = getComputedStyle(document.querySelector(`[data-n="${n}"]`)!); return `${c.borderTopWidth} ${c.borderTopStyle}`; })); expect(mine).not.toBe(plain);
    expect(await p.evaluate(() => [...document.querySelectorAll('*')].some((e) => { const c = getComputedStyle(e); return parseFloat(c.transitionDuration) > 0.01 || c.animationName !== 'none'; }))).toBe(false); expect(await button(p, en('signOut')).isVisible()).toBe(true);
  });
});
