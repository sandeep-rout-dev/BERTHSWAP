import type { Page } from 'playwright-core';
import { describe, expect, test } from 'vitest';
import { WORDS } from '@berthswap/client';
import { ask, button, en, go, hi, join, world } from './browser.ts';

const w = world();
const everything = (p: Page) => p.evaluate(async () => {
  const db = await new Promise<IDBDatabase>((yes) => { const r = indexedDB.open('berthswap', 1); r.onsuccess = () => yes(r.result); });
  const all = await new Promise<unknown[]>((yes) => { const r = db.transaction('all').objectStore('all').getAll(); r.onsuccess = () => yes(r.result); });
  const kept = await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((x) => x.url)));
  return JSON.stringify([all, { ...localStorage }, { ...sessionStorage }, kept, location.href]);
});
/** Two riders with a suggestion waiting for them. */
async function offer() {
  const d = await w.demo({ case: 'D01' }), asha = await w.open({ path: d.link('asha') }), dev = await w.open({ path: d.link('dev') });
  await Promise.all([join(asha), join(dev)]);
  await ask(asha, [en('MIDDLE')]); await ask(dev, [en('LOWER')]);
  await go(asha, en('requests')); await asha.getByRole('heading', { name: en('compare') }).waitFor();
  return { d, asha, dev };
}

describe('One phone, two people', () => {
  test('after signing out, nothing of the first rider is left, even with the Back button', async () => {
    const d = await w.demo({ case: 'D01' }), p = await w.open({ path: d.link('asha') });
    await button(p, en('continue')).waitFor(); expect(p.url()).not.toContain(d.riders[0]!.code);
    await join(p); await ask(p, [en('MIDDLE')]); await go(p, en('journey'));
    expect(await everything(p)).toContain('alloc-1');
    await button(p, en('signOut')).click();
    await p.getByText(en('signedOut')).waitFor();
    const left = await everything(p);
    for (const secret of ['alloc-1', d.riders[0]!.reference, d.riders[0]!.code, d.scenario]) expect(left).not.toContain(secret);
    for (let i = 0; i < 5; i++) { await p.goBack({ timeout: 3000 }).catch(() => {}); if (!p.url().startsWith(w.url)) break; expect(p.url()).not.toContain(d.riders[0]!.code); expect(await p.locator('body').innerText()).not.toMatch(/F1|D9001|Station A/); }
    // The second rider starts clean.
    await p.goto(w.url + d.link('dev')); await join(p);
    await go(p, en('find')); expect(await p.getByLabel(en('MIDDLE'), { exact: true }).isChecked()).toBe(false); expect(await p.getByTestId('request').count()).toBe(0);
  });
  test('signing out works without a connection, and in every tab', async () => {
    const d = await w.demo({ case: 'D01' }), p = await w.open({ path: d.link('asha') });
    await join(p); const second = await p.context().newPage(); await second.goto(w.url); await second.getByTestId('ticket').waitFor();
    await p.context().setOffline(true); await button(p, en('signOut')).click(); await p.getByText(en('signedOut')).waitFor();
    await second.getByText(en('signedOut')).waitFor(); expect(await everything(p)).not.toContain('alloc-1');
  });
  test('a shared device signs out after five quiet minutes, also when it was closed meanwhile', async () => {
    const d = await w.demo({ case: 'D01' }), p = await w.open({ path: d.link('asha') });
    await join(p, 'en', { shared: true });
    await p.evaluate(() => localStorage.setItem('berthswap-shared', String(Date.now() - 5 * 60_000 - 1)));
    // Notes whether the journey appears even for a moment.
    await p.addInitScript(() => { new MutationObserver(() => { if (document.querySelector('[data-testid=ticket]')) document.documentElement.dataset['seen'] = '1'; }).observe(document, { childList: true, subtree: true }); });
    await p.reload(); await p.getByText(en('signedOut')).waitFor(); expect(await p.evaluate(() => document.documentElement.dataset['seen'])).toBeUndefined(); expect(await everything(p)).not.toContain('alloc-1');
  });
  test('the printout says when it is out of date and holds nothing that signs in', async () => {
    const d = await w.demo({ case: 'D01' }), p = await w.open({ path: d.link('asha') });
    await join(p); await p.getByRole('link', { name: en('printOpen') }).click(); await p.getByTestId('valid').waitFor(); await p.emulateMedia({ media: 'print' });
    const paper = await p.locator('main').innerText();
    expect(paper).toContain(en('simulation')); expect(paper).toContain(en('printNot')); expect(paper).toMatch(/Out of date after \d/);
    for (const x of [d.riders[0]!.reference, d.riders[0]!.code, d.scenario]) expect(paper).not.toContain(x);
    expect(await p.getByRole('navigation').isVisible()).toBe(false);
  });
});

describe('Without a connection', () => {
  test('a yes is saved, never shown as agreed, and not used for a plan that ended meanwhile', async () => {
    const { asha, dev } = await offer();
    await asha.context().setOffline(true);
    await button(asha, en('accept')).click(); await button(asha, en('yesAccept')).click();
    await asha.getByText(WORDS.SAVED_NOT_SENT.en).waitFor(); expect(await asha.getByText(en('waitOthers')).count()).toBe(0);
    await go(dev, en('requests')); await button(dev, en('keep')).click(); await dev.getByRole('heading', { name: en('endedTitle') }).waitFor();
    await asha.context().setOffline(false);
    await asha.getByRole('heading', { name: en('endedTitle') }).waitFor(); await asha.getByText(WORDS.NOT_USED.en).waitFor();
    expect(await asha.locator('main').innerText()).not.toMatch(/dev|declined/i);
  });
  test('the site opens again with its age shown, and a call for help waits on the device', async () => {
    const d = await w.demo({ case: 'D01' }), p = await w.open({ path: d.link('asha') });
    await join(p); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(async () => (await caches.keys()).length > 0 && (await caches.match('/')) !== undefined);
    await p.getByRole('gridcell').first().waitFor(); await p.context().setOffline(true); await p.reload();
    await p.getByTestId('ticket').waitFor(); expect(await p.getByTestId('connection').innerText()).toMatch(/No connection/);
    await p.getByRole('gridcell').first().waitFor();
    await go(p, en('help')); await p.getByLabel(en('reportText')).fill('I feel pressed'); await button(p, en('sendReport')).click(); await p.getByText(en('SAVED')).waitFor();
    await p.context().setOffline(false); await p.getByText(en('RECEIVED')).waitFor(); expect(await p.getByText(en('SAVED')).count()).toBe(0);
    expect(await everything(p)).not.toContain('/v1');
  });
  test('hurrying from screen to screen does not start more and more checks for news', async () => {
    const d = await w.demo({ case: 'D01' }), p = await w.open({ path: d.link('asha') }); await join(p); await p.route('**/v1/events*', async (r) => { await new Promise((x) => setTimeout(x, 400)); await r.continue(); });
    for (let i = 0; i < 12; i++) { await go(p, i % 2 ? en('journey') : en('help')); await p.waitForTimeout(60); } await p.waitForTimeout(1500);
    let asked = 0; p.on('request', (r) => { if (r.url().includes('/events')) asked++; }); await p.waitForTimeout(17_000); expect(asked).toBeLessThanOrEqual(2);
  });
  test('a coach map that has not arrived is not called a coach without a layout', async () => {
    const d = await w.demo({ case: 'D01' }), p = await w.open(); await p.route('**/v1/runs/*/layout', (r) => r.abort()); await p.goto(w.url + d.link('asha')); await join(p); await p.getByText(en('mapWaiting')).waitFor(); expect(await p.getByText(en('noLayout')).count()).toBe(0); await p.unroute('**/v1/runs/*/layout'); await go(p, en('help')); await go(p, en('journey')); await p.getByRole('gridcell').first().waitFor();
  });
  test('a server that never answers counts as no connection, and nothing hangs', async () => {
    const d = await w.demo({ case: 'D01' }), p = await w.open({ path: d.link('asha') }); await join(p); await p.route('**/v1/**', () => {}); await go(p, en('help'));
    await p.getByText(/No connection/).waitFor({ timeout: 45_000 }); await go(p, en('journey')); await p.getByTestId('ticket').waitFor(); await p.unrouteAll({ behavior: 'ignoreErrors' });
  });
  test('the wording of an open question keeps its language', async () => {
    const { asha } = await offer(); await button(asha, en('accept')).click();
    const box = asha.getByRole('dialog'); await box.waitFor(); const before = await box.innerText();
    await asha.evaluate((label) => [...document.querySelectorAll('label')].find((l) => l.textContent === label)?.click(), 'हिंदी');
    expect(await box.innerText()).toBe(before); expect(await asha.evaluate(() => document.documentElement.lang)).toBe('en');
    await asha.keyboard.press('Escape'); await box.waitFor({ state: 'detached' });
    await asha.getByText(en('settings')).click(); await asha.getByText('हिंदी', { exact: true }).click(); await button(asha, hi('accept')).waitFor();
  });
});
