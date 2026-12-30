import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Page } from 'playwright-core';
import { describe, expect, test } from 'vitest';
import { button, en, go, join, world } from './browser.ts';

const w = world(), axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
/** Asks the standard accessibility checker what is wrong. Empty is good. */
const faults = async (p: Page, where: string) => { await p.evaluate(axe); return p.evaluate(async (where) => (await (window as any).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] })).violations.map((v: any) => `${where}: ${v.id} on ${v.nodes[0].target} ${v.nodes[0].any[0]?.message ?? ''}`), where); };
const sideways = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const PLACES = ['/', '/find', '/find/options', '/find/board', '/find/invite', '/find/watches', '/requests', '/inbox', '/help', '/print'];
const visit = async (p: Page, path: string) => { await p.evaluate((x) => { location.hash = x; }, path); await p.waitForTimeout(150); await p.getByRole('heading', { level: 1 }).waitFor(); };

test.each([['light', 'normal', 'en', 360], ['dark', 'largest', 'hi', 360], ['contrast', 'large', 'en', 768], ['dark', 'normal', 'en', 1280]] as const)('every screen passes the accessibility checker and fits: %s, %s, %s, %i px', async (theme, size, lang, width) => {
  const d = await w.demo({ case: 'D01' }), p = await w.open({ look: { theme, size, lang }, viewport: { width, height: 800 } }), found: string[] = [];
  const check = async (where: string) => { found.push(...await faults(p, where)); if (await sideways(p) > 0) found.push(`${where}: scrolls sideways by ${await sideways(p)}`); if (!await p.getByTestId('simulation').isVisible()) found.push(`${where}: no simulation label`); };
  for (const x of ['/', '/explore', '/join', '/help']) { await visit(p, x); await check(`before ${x}`); }
  await p.goto(w.url + d.link('asha')); await join(p, lang);
  for (const x of PLACES) { await visit(p, x); await check(x); }
  expect(found).toEqual([]);
}, 90_000);

describe('Everyday use', () => {
  test('F001: one fresh browser finishes a swap from the first page, with the computer as the other rider', async () => {
    const c = await w.open({ viewport: { width: 1280, height: 900 } });
    await c.getByRole('link', { name: en('trySample') }).click(); await c.getByRole('heading', { name: 'Two riders swap' }).waitFor(); expect(await faults(c, 'control')).toEqual([]);
    await c.getByRole('button', { name: 'Start', exact: true }).first().click(); await c.getByLabel('Let the computer play Dev').check(); await c.getByLabel('Approve plans for me').check();
    const [p] = await Promise.all([c.context().waitForEvent('page'), c.getByRole('link', { name: 'Open as Asha' }).click()]); p.setDefaultTimeout(20_000); await join(p);
    await go(p, en('find')); await p.getByLabel(en('MIDDLE'), { exact: true }).check(); await button(p, en('publish')).click(); await p.getByText(en('ACTIVE')).waitFor();
    await go(p, en('requests')); await button(p, en('accept')).click(); await button(p, en('yesAccept')).click(); await button(p, en('imReady')).click(); await button(p, en('moved')).click(); await p.getByRole('heading', { name: en('completedTitle') }).waitFor();
    expect(await faults(p, 'finished')).toEqual([]);
  });
  test('the three-person example changes only when all three agree', async () => {
    const p = await w.open(), all = p.locator('.example [role=status]'), boxes = p.locator('.example input'); const before = await all.innerText();
    for (const n of [0, 1]) await boxes.nth(n).check(); expect(await all.innerText()).toContain('Asha: berth 1'); await boxes.nth(2).check(); expect(await all.innerText()).toContain('Asha: berth 2'); await boxes.nth(1).uncheck(); expect(await all.innerText()).toContain('Asha: berth 1'); expect(before).toContain('0 of 3');
  });
  test('looking up a train asks which stop is meant when a station comes twice', async () => {
    const p = await w.open({ path: '/#/explore' }); await p.getByLabel(en('station')).selectOption('B'); await button(p, en('search')).click(); await p.getByText('2 choices fit').waitFor().catch(async () => { await p.getByLabel(en('boardDate')).selectOption('2027-01-11'); await button(p, en('search')).click(); await p.getByText('2 choices fit').waitFor(); });
    expect(await p.getByRole('grid').count()).toBe(0); await p.locator('.pick').nth(1).click(); await p.getByLabel(en('berthCheck')).fill('72'); await p.getByText('Berth 72 is Side upper, in bay 9.').waitFor();
    await p.locator('button[data-n="1"]').focus(); for (const [k, n] of [['ArrowRight', '2'], ['ArrowDown', '10'], ['ArrowUp', '2'], ['ArrowLeft', '1'], ['ArrowLeft', '1'], ['End', '72'], ['Home', '1']] as const) { await p.keyboard.press(k); expect(await p.evaluate(() => document.activeElement?.getAttribute('data-n')), k).toBe(n); }
    expect(await p.locator('[role=grid] [tabindex="0"]').count()).toBe(1);
  });
  test('it can be installed, but nothing asks for that', async () => {
    const p = await w.open(); await p.evaluate(() => navigator.serviceWorker.ready); const s = await p.context().newCDPSession(p); const { installabilityErrors } = await s.send('Page.getInstallabilityErrors'); expect(installabilityErrors.filter((e) => e.errorId !== 'in-incognito')).toEqual([]);
  });
  test('official links carry nothing about the rider', async () => { const p = await w.open({ path: '/#/help' }); await p.getByText(en('officialTitle')).waitFor(); const links = await p.locator('a[target=_blank]').evaluateAll((a) => a.map((x) => [(x as HTMLAnchorElement).href, (x as HTMLAnchorElement).rel])); expect(links).toHaveLength(3); for (const [href, rel] of links) { expect(new URL(href!).search + new URL(href!).hash).toBe(''); expect(rel).toContain('noreferrer'); } });
  test('a wrong link or code is explained, and a real-looking booking number is refused', async () => {
    const p = await w.open({ path: '/#/join' }); await p.getByLabel(en('demoCode')).fill('1234567890'); await button(p, en('continue')).click(); await p.getByText(en('demoCodeBad')).waitFor();
    const d = await w.demo({ case: 'D01' }); await p.getByLabel(en('demoCode')).fill(`${d.scenario}/${d.riders[0]!.reference}/KEY-WRONG`); await button(p, en('continue')).click(); await p.getByLabel(en('otpCode')).fill('000000'); await button(p, en('openJourney')).click(); await p.getByText(en('otpBad')).waitFor();
    await p.getByLabel(en('otpCode')).fill(/\d{6}/.exec(await p.getByTestId('practice-message').innerText())![0]); await button(p, en('openJourney')).click(); await p.getByText('This is not available.').waitFor(); expect(await p.getByTestId('ticket').count()).toBe(0);
  });
});
