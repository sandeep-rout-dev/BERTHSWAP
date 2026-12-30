import { expect, test } from 'vitest';
import { WORDS } from '@berthswap/client';
import { button, en, go, hi, join, world } from './browser.ts';

const w = world();
/** A plan for rider a, with two people who could each be the other half. */
async function changeable() {
  const d = await w.demo({ case: 'D08' }), a = await w.open({ path: d.link('a') }), others = [];
  for (const l of ['b', 'c']) { const r = d.riders.find((x) => x.label === l)!, token = await w.h.signIn(d.scenario, `demo-${l}`), c = await w.h.call(token, 'POST', '/journey-claims', { reference: r.reference, code: r.code }, { 'idempotency-key': `claim-key-${l}` }); others.push(w.h.person(l, token, c.body.journeyId)); }
  await join(a); const [b, c] = others as [(typeof others)[number], (typeof others)[number]];
  await b.send('POST', '/requests', { journeyId: b.allocationId, wish: { berths: [1] }, publish: true });
  await go(a, en('find')); await a.getByText(en('exactTitle')).click(); for (const n of [2, 3]) await a.locator(`button[data-n="${n}"]`).click(); await a.getByText('Chosen: 2, 3').waitFor(); await button(a, en('publish')).click(); await a.getByText(en('ACTIVE')).waitFor();
  await c.send('POST', '/requests', { journeyId: c.allocationId, wish: { berths: [1] }, publish: true });
  await go(a, en('requests')); await a.getByTestId('compare').waitFor();
  const berth = /Berth 1,[^\n]*\tBerth (\d)/.exec(await a.getByTestId('compare').innerText())![1]!;
  const suggest = async () => { const id = (await b.get('/plans')).body.plans.at(-1)?.id ?? (await c.get('/plans')).body.plans.at(-1).id, reviewer = w.h.person('reviewer', d.staff['reviewer']!), p = (await w.h.db.query('select version, digest from plans where id=$1 order by version desc limit 1', [id])).rows[0]; const r = await reviewer.send('POST', `/reviews/${id}/decision`, { version: p.version, planDigest: p.digest, decision: 'SUGGEST', reason: 'Another pair', participants: ['alloc-1', (berth === '2' ? c : b).allocationId] }); expect(r.body).toMatchObject({ version: 2 }); };
  return { a, suggest };
}
test('D08: a changed plan marks what is different and needs a fresh yes', async () => {
  const { a, suggest } = await changeable();
  await button(a, en('accept')).click(); await button(a, en('yesAccept')).click(); await a.getByText(en('waitOthers')).waitFor();
  await suggest(); await a.getByText(en('changedTitle')).waitFor();
  expect(await a.locator('tr[data-changed]').first().innerText()).toContain(en('changedMark')); await button(a, en('accept')).waitFor(); expect(await a.getByText(en('waitOthers')).count()).toBe(0);
});
test('D08: a question left open disappears when the plan changes under it', async () => {
  const { a, suggest } = await changeable(); await button(a, en('accept')).click(); await a.getByRole('dialog').waitFor();
  await suggest(); await a.getByRole('dialog').waitFor({ state: 'detached' }); await a.getByText(en('changedTitle')).waitFor(); expect(await a.getByText(en('waitOthers')).count()).toBe(0);
});
test('a question stays open when only another rider’s answer arrives', async () => {
  const d = await w.demo({ case: 'D01' }), p = await w.open({ path: d.link('asha') }); await join(p); const r = d.riders.find((x) => x.label === 'dev')!, token = await w.h.signIn(d.scenario, 'demo-dev'), c = await w.h.call(token, 'POST', '/journey-claims', { reference: r.reference, code: r.code }, { 'idempotency-key': 'claim-key-dev' }), dev = w.h.person('dev', token, c.body.journeyId);
  await dev.send('POST', '/requests', { journeyId: dev.allocationId, wish: { berths: [1] }, publish: true }); await go(p, en('find')); await p.getByLabel(en('MIDDLE'), { exact: true }).check(); await button(p, en('publish')).click(); await go(p, en('requests')); await button(p, en('accept')).click(); await p.getByRole('dialog').waitFor();
  const { id } = (await dev.get('/plans')).body.plans[0], q = (await dev.get(`/plans/${id}`)).body, seen = p.waitForResponse(async (x) => x.url().endsWith(`/plans/${id}`) && (await x.json()).state === 'PARTIALLY_ACCEPTED');
  await dev.send('POST', `/plans/${id}/decisions`, { decision: 'accept', planDigest: q.digest, seenRunRevision: q.runRevision }, { 'if-match': `"${q.version}"` }); await seen; await p.waitForTimeout(500);
  await button(p, en('yesAccept')).click({ timeout: 2000 }); await p.getByText(en('waitReview')).waitFor();
});
test('D08: a yes saved without a connection is not used for the changed plan', async () => {
  const { a, suggest } = await changeable(); await a.context().setOffline(true); await button(a, en('accept')).click(); await button(a, en('yesAccept')).click(); await a.getByText(WORDS.SAVED_NOT_SENT.en).waitFor();
  await suggest(); await a.context().setOffline(false); await a.getByText(en('changedTitle')).waitFor(); await a.getByText(WORDS.NOT_USED.en).waitFor(); await button(a, en('accept')).waitFor();
});
test('a rider who cannot swap sees why, in either language, and no form', async () => {
  const d = await w.demo({ case: 'S04' }), p = await w.open({ path: d.link('b'), look: { lang: 'hi' } }); await join(p, 'hi'); await p.getByText(hi('PROTECTED_ACCOMMODATION')).waitFor();
  await go(p, hi('find')); await p.getByText(hi('PROTECTED_ACCOMMODATION')).waitFor(); expect(await p.locator('main form').count()).toBe(0); expect(await button(p, hi('publish')).count()).toBe(0);
});
test('stopping suggestions ends the open plan and holds on another device; deleting my data signs me out', async () => {
  const d = await w.demo({ case: 'D01' }), [p, q] = [await w.open({ path: d.link('asha') }), await w.open({ path: d.link('dev') })]; await Promise.all([join(p), join(q)]);
  for (const [x, k] of [[p, 'MIDDLE'], [q, 'LOWER']] as const) { await go(x, en('find')); await x.getByLabel(en(k), { exact: true }).check(); await button(x, en('publish')).click(); await x.getByText(en('ACTIVE')).waitFor(); }
  await go(p, en('requests')); await p.getByTestId('compare').waitFor(); await button(p, en('stopAll')).click(); await p.getByText(en('stopped')).waitFor(); await p.getByRole('heading', { name: en('endedTitle') }).waitFor();
  const other = await w.open({ path: d.link('asha') }); await join(other); await go(other, en('requests')); await other.getByText(en('stopped')).waitFor();
  await go(p, en('help')); await button(p, en('deleteTitle')).click(); await button(p, en('yesDelete')).click(); await p.getByText(en('signedOut')).waitFor(); expect((await w.h.db.query('select 1 from requests where run_id=$1 and holder=$2', [d.scenario, 'rider-asha'])).rowCount).toBe(0);
});
