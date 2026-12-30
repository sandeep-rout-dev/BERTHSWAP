import { describe, expect, test } from 'vitest';
import { approve, ask, button, en, go, join, world } from './browser.ts';

const w = world();
const tab = (p: Awaited<ReturnType<typeof w.open>>, name: string) => p.getByRole('navigation', { name: en('find') }).getByRole('link', { name }).click();
async function as(label: string, input: object, viewport = { width: 1280, height: 900 }) { const d = await w.demo(input), p = await w.open({ path: d.link(label), viewport }); await join(p); return { d, p }; }

describe('Five different empty screens (D15)', () => {
  test('nobody compatible, search not finished, out of date, everything excluded, closed', async () => {
    const { p } = await as('a', { case: 'D15' });
    await ask(p, [en('MIDDLE')]); await tab(p, en('tabOptions'));
    await p.getByRole('heading', { name: en('emptyNobodyTitle') }).waitFor(); await p.getByText(en('keepAlways', { n: 1 })).waitFor();
    // The same screen when the server had to stop early.
    await p.route('**/v1/matches*', (r) => r.fulfill({ json: { keep: true, options: [], search: 'NOT_FINISHED', reason: 'NOBODY_COMPATIBLE' } }));
    await button(p, en('searchAgain')).click(); await p.getByRole('heading', { name: en('emptyLimitTitle') }).waitFor(); expect(await p.getByRole('heading', { name: en('emptyNobodyTitle') }).count()).toBe(0);
    await p.unroute('**/v1/matches*'); await p.context().setOffline(true); await button(p, en('searchAgain')).click(); await p.getByRole('heading', { name: en('emptyStaleTitle') }).waitFor();
    await p.context().setOffline(false); await tab(p, en('tabAsk')); await p.getByText(en('ACTIVE')).waitFor(); await button(p, en('doWithdraw')).click();
    // Bay 1 must be near a berth in bay 1, but only a type that my own berth has: nothing else is left.
    await p.getByText(en('smart'), { exact: true }).click(); await p.getByLabel(en('SIDE_UPPER'), { exact: true }).check();
    await p.route('**/v1/requests', (r) => r.request().method() === 'POST' ? r.fulfill({ status: 422, json: { code: 'EXCLUDED_ALL', retry: 'NO', next: 'FIX_INPUT', message: { en: 'x', hi: 'x' } } }) : r.continue());
    await button(p, en('publish')).click(); await p.getByRole('heading', { name: en('emptyExcludedTitle') }).waitFor(); expect(await p.getByLabel(en('SIDE_UPPER'), { exact: true }).isChecked()).toBe(true);
    await p.unroute('**/v1/requests');
  });
  test('a journey that has ended is closed by the server’s clock, whatever the device says', async () => {
    const d = await w.demo({ case: 'D15' }); w.h.now += 47 * 3_600_000; const p = await w.open({ path: d.link('a') }); await join(p); await go(p, en('find')); await button(p, en('publish')).waitFor();
    w.h.now += 2 * 3_600_000; await go(p, en('journey')); await p.getByText(en('journeyClosed')).waitFor(); await go(p, en('find')); await p.getByRole('heading', { name: en('emptyClosedTitle') }).waitFor();
  });
});

describe('Asking', () => {
  test('what the form says is what the server keeps, through edit, pause, resume, withdraw, archive and copy', async () => {
    const { p } = await as('a', { case: 'D15' });
    await go(p, en('find')); await p.getByText(en('smart'), { exact: true }).click(); await p.getByLabel(en('UPPER'), { exact: true }).check();
    await p.getByLabel(en('nearBerth')).fill('7'); await p.getByLabel(en('placeTitle')).selectOption('QUIET');
    const said = await p.locator('form section ul').innerText(); expect(said).toContain('berth 7'); expect(said).toContain('cannot be checked');
    await button(p, en('saveDraft')).click(); await p.getByText(en('DRAFT')).waitFor();
    const kept = () => p.getByTestId('request').locator('ul').innerText(); expect(await kept()).toBe(said);
    await p.reload(); await go(p, en('find')); await p.getByTestId('request').waitFor(); expect(await kept()).toBe(said);
    await button(p, en('doEdit')).click(); await p.getByLabel(en('UPPER'), { exact: true }).uncheck(); await p.getByLabel(en('SIDE_LOWER'), { exact: true }).check(); await button(p, en('saveChanges')).click();
    await p.getByTestId('request').getByText(en('SIDE_LOWER')).waitFor();
    for (const [press, state] of [['doPublish', 'ACTIVE'], ['doPause', 'PAUSED'], ['doResume', 'ACTIVE'], ['doWithdraw', null]] as const) { await p.getByTestId('request').getByRole('button', { name: en(press), exact: true }).click(); if (state) await p.getByRole('heading', { name: en(state) }).waitFor(); }
    await p.getByText(en('oldRequests')).click(); await button(p, en('doArchive')).click(); await p.getByRole('heading', { name: en('ARCHIVED') }).waitFor();
    await button(p, en('doCopy')).click(); await p.getByRole('heading', { name: en('DRAFT') }).waitFor();
  });
  test('the list, the coach map and the details always show the same choice, and asking makes a plan', async () => {
    const { d, p } = await as('a', { case: 'D11', policy: { auto: false, maxLoop: 3 } });
    // Two others would each take my berth, so there are two choices for me.
    const [b, c] = await Promise.all(['b', 'c'].map(async (x) => { const q = await w.open({ path: d.link(x) }); await join(q); await ask(q, [en('LOWER')]); return q; }));
    await ask(p, [en('MIDDLE'), en('UPPER')]); await tab(p, en('tabOptions'));
    const list = p.locator('.pick'); await list.nth(1).waitFor(); const details = p.getByTestId('option-details');
    for (const n of [1, 0]) { await list.nth(n).click(); const berth = /berth (\d+)/.exec(await list.nth(n).innerText())![1]!; await details.getByRole('heading', { name: `berth ${berth}` }).waitFor(); expect(await p.locator('[data-picked][data-n]').getAttribute('data-n')).toBe(berth); }
    const other = /berth (\d+)/.exec(await list.nth(1).innerText())![1]!; await p.locator(`button[data-n="${other}"]`).click(); expect(await list.nth(1).getAttribute('aria-pressed')).toBe('true');
    await button(p, en('askThis')).click(); await p.getByRole('heading', { name: en('compare') }).waitFor(); expect(await p.getByTestId('compare').innerText()).toContain(`Berth ${other}`);
    expect(b && c).toBeTruthy();
  });
  test('two people who already talked can use a code once', async () => {
    const { d, p } = await as('asha', { case: 'D01', policy: { auto: false } }), dev = await w.open({ path: d.link('dev') }); await join(dev);
    await go(p, en('find')); await tab(p, en('tabInvite')); await button(p, en('makeCode')).click(); const code = /INV-\w+/.exec(await p.getByTestId('invite').innerText())![0];
    await go(dev, en('find')); await tab(dev, en('tabInvite')); await dev.getByLabel(en('enterCode')).fill(code.toLowerCase()); await button(dev, en('useCode')).click(); await dev.getByRole('heading', { name: en('compare') }).waitFor();
    await button(dev, en('accept')).waitFor(); // A code agrees to nothing.
    await go(dev, en('find')); await tab(dev, en('tabInvite')); await dev.getByLabel(en('enterCode')).fill(code); await button(dev, en('useCode')).click(); await dev.getByText('This is not available.').waitFor();
  });
});

describe('The board', () => {
  test('keeps its filters and results when the rider comes back, and hides small groups', async () => {
    const d = await w.demo({ seed: 'board', riders: 60, policy: { auto: false } }); let first = '';
    for (const r of d.riders) {
      const token = await w.h.signIn(d.scenario, `demo-${r.code.toLowerCase()}`), c = await w.h.call(token, 'POST', '/journey-claims', { reference: r.reference, code: r.code }, { 'idempotency-key': `claim-${r.code}` }), me = w.h.person(r.label, token, c.body.journeyId), t = (await me.get(`/journeys/${me.allocationId}/timeline`)).body;
      if (!t.eligibility.eligible) continue;
      if (!first) { first = r.label; continue; }
      await me.send('POST', '/requests', { journeyId: me.allocationId, publish: true, wish: { berth: { kinds: ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'].filter((k) => k !== t.ticket.kind), level: 'REQUIRED' } } });
    }
    const p = await w.open({ path: d.link(first), viewport: { width: 1280, height: 900 } }); await join(p); await go(p, en('find')); await tab(p, en('tabBoard'));
    await button(p, en('search')).click(); await p.getByTestId('post').nth(9).waitFor(); await button(p, en('more')).click(); await p.getByTestId('post').nth(10).waitFor(); const n = await p.getByTestId('post').count();
    await go(p, en('help')); await go(p, en('find')); await tab(p, en('tabBoard')); await p.getByTestId('post').first().waitFor(); expect(await p.getByTestId('post').count()).toBe(n);
    let few = false;
    for (const part of ['FRONT', 'MIDDLE', 'REAR']) for (const kind of ['SIDE_LOWER', 'SIDE_UPPER']) { if (few) break; await p.getByLabel(en('filterKind')).selectOption(kind); await p.getByLabel(en('filterPart')).selectOption(part); await button(p, en('search')).click(); await p.locator('[data-testid=post], .empty').first().waitFor(); few = (await p.getByText(en('boardFew')).count()) > 0; if (few) expect(await p.getByTestId('post').count()).toBe(0); }
    expect(few).toBe(true);
    await go(p, en('help')); await go(p, en('find')); await tab(p, en('tabBoard')); await p.getByLabel(en('filterKind')).waitFor(); expect(await p.getByLabel(en('filterKind')).inputValue()).not.toBe('');
  });
});

describe('Messages (D13)', () => {
  test('one message for a watch, a late link explains itself, and deleting changes no decision', async () => {
    const { d, p } = await as('asha', { case: 'D01', policy: { auto: false } });
    await ask(p, [en('MIDDLE')]); await tab(p, en('tabOptions')); await button(p, en('watchForIt')).click(); await p.getByRole('heading', { name: en('WATCHING') }).waitFor();
    const dev = await w.open({ path: d.link('dev') }); await join(dev); await ask(dev, [en('LOWER')]);
    await w.h.app.sweep(); await w.h.app.sweep(); await go(p, en('inbox')); await p.getByText(en('WATCH_MATCH')).waitFor(); expect(await p.getByTestId('message').count()).toBe(1);
    await p.getByTestId('message').getByRole('link', { name: en('open') }).click(); await button(p, en('askThis')).click(); await p.getByRole('heading', { name: en('compare') }).waitFor(); const link = p.url();
    await go(p, en('inbox')); await button(p, en('clearAll')).click(); await p.getByText(en('inboxNone')).waitFor(); await go(p, en('requests')); await button(p, en('accept')).waitFor();
    w.h.now += 31 * 60_000; await w.h.app.sweep(); await p.goto(link); await p.getByRole('heading', { name: en('endedTitle') }).waitFor(); await p.getByText(en('endedTime')).waitFor(); expect(await button(p, en('accept')).count()).toBe(0);
  });
  test('quiet hours and “no alerts” hold back the count but keep the list', async () => {
    const { d, p } = await as('asha', { case: 'D01' }), dev = await w.open({ path: d.link('dev') }); await join(dev); await ask(dev, [en('LOWER')]); await ask(p, [en('MIDDLE')]);
    const badge = p.getByRole('navigation', { name: en('mainMenu') }).getByRole('link', { name: /^Inbox/ }).locator('.badge'); await badge.waitFor();
    await go(p, en('inbox')); await p.getByText(en('alertOFF')).click(); await button(p, en('save')).click(); await badge.waitFor({ state: 'detached' }); expect(await p.getByTestId('message').count()).toBe(1);
  });
});

test('late trouble: someone who cannot move gets help, and nobody is told to give way (D12)', async () => {
  const { d, p } = await as('asha', { case: 'D01' }), dev = await w.open({ path: d.link('dev') }); await join(dev); await ask(p, [en('MIDDLE')]); await ask(dev, [en('LOWER')]);
  for (const q of [p, dev]) { await go(q, en('requests')); await button(q, en('accept')).click(); await button(q, en('yesAccept')).click(); }
  await p.getByText(en('waitReview')).waitFor(); await approve(w, d);
  for (const q of [p, dev]) await button(q, en('imReady')).click();
  await button(p, en('moved')).click(); await button(dev, en('needHelp')).click();
  for (const q of [p, dev]) { await q.getByRole('heading', { name: en('disputedTitle') }).waitFor(); await q.getByText(en('disputedBody')).waitFor(); await q.getByTestId('ticket').waitFor(); expect(await q.getByText(en('completedTitle')).count()).toBe(0); }
});
