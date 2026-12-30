import type { Page } from 'playwright-core';
import { describe, expect, test } from 'vitest';
import type { Rider } from '../../api/test/harness.ts';
import { button, en, faults, go, join, sideways, world, type DemoInfo } from './browser.ts';

const w = world();
const staff = (d: DemoInfo, role: string, options: object = {}) => w.open({ path: `/staff#/enter/${d.staff[role]}`, viewport: { width: 1280, height: 900 }, ...options });
/** Signs riders in without a screen, so that these tests are about the staff. */
async function riders(d: DemoInfo, ...labels: string[]): Promise<Rider[]> {
  const all = []; for (const l of labels) { const e = d.riders.find((x) => x.label === l)!, token = await w.h.signIn(d.scenario, `demo-${l}`), c = await w.h.call(token, 'POST', '/journey-claims', { reference: e.reference, code: e.code }, { 'idempotency-key': `claim-key-${l}` }); all.push(w.h.person(l, token, c.body.journeyId)); } return all;
}
const want = (r: Rider, ...berths: number[]) => r.send('POST', '/requests', { journeyId: r.allocationId, wish: { berths }, publish: true });
const plan = async (r: Rider) => { const { plans } = (await r.get('/plans')).body; return (await r.get(`/plans/${plans.at(-1).id}`)).body; };
const accept = (r: Rider, p: any) => r.send('POST', `/plans/${p.id}/decisions`, { decision: 'accept', planDigest: p.digest, seenRunRevision: p.runRevision }, { 'if-match': `"${p.version}"` });
const ready = (r: Rider, p: any) => r.send('POST', `/plans/${p.id}/readiness`, { planDigest: p.digest }, { 'if-match': `"${p.version}"` });
async function waiting() { const d = await w.demo({ case: 'D01' }), rs = await riders(d, 'asha', 'dev'); await want(rs[0]!, 2); await want(rs[1]!, 1); const p = await plan(rs[0]!); for (const r of rs) await accept(r, p); return { d, rs, p }; }
async function openPlan(s: Page) { await s.getByTestId('item').first().getByRole('link', { name: 'Open' }).click(); await s.getByLabel('Why are you opening it?').fill('It is in my queue'); await button(s, 'Open the plan').click(); await s.getByTestId('state').waitFor(); }

describe('The reviewer', () => {
  test('takes a plan from the queue, looks stop by stop, approves it, and both riders can go on', async () => {
    const { d, rs, p } = await waiting(), s = await staff(d, 'reviewer');
    await s.getByRole('heading', { name: 'Waiting for review' }).waitFor(); expect(s.url()).not.toContain(d.staff['reviewer']!); await button(s, 'I will handle this').click(); await s.getByText('You are handling it').waitFor();
    await openPlan(s); const cells = () => s.getByTestId('compare').innerText(); expect(await cells()).toContain('Rider A'); expect(await s.getByTestId('stretch').innerText()).toBe('Station A to Station B');
    await s.getByLabel('Part of the trip').focus(); await s.keyboard.press('ArrowRight'); expect(await s.getByTestId('stretch').innerText()).toBe('Station B to Station C');
    expect(await button(s, 'Approve this version').isDisabled()).toBe(true); await s.getByLabel('Reason, kept in the record').fill('Fits everyone'); await button(s, 'Approve this version').click();
    await s.getByText('Approved, waiting for everyone to be ready').first().waitFor(); expect((await plan(rs[0]!)).state).toBe('READY_CHECK'); await s.getByTestId('history').getByText('Fits everyone').waitFor(); expect(await s.locator('body').innerText()).not.toMatch(/asha|rider-dev|DEMO-0/i);
    for (const r of rs) await ready(r, p); await s.getByText('This plan has moved on.').waitFor();
  });
  test('cannot approve what the rules refuse, and sees why', async () => {
    const { d } = await waiting(); await w.h.db.query("update assignments set resource=replace(resource, '/2', '/3') where run_id=$1 and allocation_id='alloc-2'", [d.scenario]);
    const s = await staff(d, 'reviewer'); await openPlan(s); await s.getByTestId('problems').getByText('no longer in the berth this plan expects').waitFor(); await s.getByLabel('Reason, kept in the record').fill('x'); expect(await button(s, 'Approve this version').isDisabled()).toBe(true); expect(await button(s, 'Reject it').isDisabled()).toBe(false);
    await button(s, 'Reject it').click(); await s.getByText('Rejected').first().waitFor();
  });
  test('moving along the trip changes what is shown, and a clash is spelled out', async () => {
    const { d } = await waiting(), s = await staff(d, 'reviewer');
    await s.route('**/view', async (r) => { const x = await r.fetch(), body = await x.json(); Object.assign(body.berths[0].legs[2], { after: ['Rider A', 'Someone else'], collision: true, getsOn: ['Someone else'] }); await r.fulfill({ response: x, json: body }); });
    await openPlan(s); const text = () => s.getByTestId('compare').innerText(); expect(await text()).not.toContain('Two people'); await s.getByLabel('Part of the trip').focus(); for (let i = 0; i < 2; i++) await s.keyboard.press('ArrowRight');
    expect(await text()).toContain('Two people in one berth. Someone else gets on at Station C'); await s.keyboard.press('ArrowRight'); expect(await text()).not.toContain('Two people');
  });
  test('tries another combination, suggests it, and everyone has to agree again', async () => {
    const d = await w.demo({ case: 'D08' }), [a, b, c] = await riders(d, 'a', 'b', 'c') as [Rider, Rider, Rider]; await want(b, 1); await want(a, 2, 3); await want(c, 1); const p = await plan(a); for (const r of [a, p.view.to.berth === 2 ? b : c]) await accept(r, p);
    const s = await staff(d, 'reviewer'); await openPlan(s); await button(s, 'Try it without saving').first().click(); await s.getByTestId('dry').getByText('Everybody would have to agree again').waitFor(); expect((await plan(a)).version).toBe(1);
    await s.getByLabel('Reason, kept in the record').fill('Shorter walk'); await button(s, 'Suggest this instead').click(); await s.getByRole('heading', { name: 'Plan, version 2' }).waitFor(); expect(await plan(a)).toMatchObject({ version: 2, myDecision: null });
  });
  test('without a connection it says so and decisions wait', async () => {
    const { d } = await waiting(), s = await staff(d, 'reviewer'); await openPlan(s); await s.getByLabel('Reason, kept in the record').fill('ok'); await s.context().setOffline(true); await s.getByText(/No connection/).waitFor(); expect(await button(s, 'Approve this version').isDisabled()).toBe(true); await s.context().setOffline(false); await s.getByText('Up to date').waitFor(); expect(await button(s, 'Approve this version').isDisabled()).toBe(false);
  });
});

test('D12: help is asked for, a moderator answers, the rider appeals, and nobody is moved back', async () => {
  const { d, rs, p } = await waiting(); await w.h.person('r', d.staff['reviewer']!).send('POST', `/reviews/${p.id}/decision`, { version: 1, planDigest: p.digest, decision: 'APPROVE', reason: 'ok' }); for (const r of rs) await ready(r, p);
  const phone = await w.open({ path: d.link('dev') }); await join(phone); await go(phone, en('requests')); await button(phone, en('needHelp')).click(); await phone.getByRole('heading', { name: en('disputedTitle') }).waitFor();
  const r = await staff(d, 'reviewer'); await r.getByRole('heading', { name: 'Someone needs help' }).waitFor(); await openPlan(r); const said = await r.getByTestId('riders').innerText(); expect(said).toContain('Asked for help'); expect(said).toContain('No word: unknown'); expect(await button(r, 'Approve this version').count()).toBe(0);
  const m = await staff(d, 'moderator'); await m.getByTestId('item').getByRole('link', { name: 'Open' }).click(); await m.getByText('Asked for help', { exact: true }).waitFor(); expect(await m.locator('main').innerText()).not.toMatch(/asha|rider-|alloc-/i);
  await m.getByLabel('Answer to the rider').fill('A guard is coming'); await button(m, 'Close with this answer').click(); await m.getByText('Resolved').first().waitFor();
  await go(phone, en('help')); await phone.getByText('A guard is coming').waitFor(); const number = /DC-\w{8}/.exec(await phone.getByTestId('report').innerText())![0]; expect(await m.getByRole('heading', { level: 1 }).innerText()).toContain(number);
  await phone.getByText(en('appealTitle')).click(); await phone.getByLabel(en('appealText')).fill('Nobody came'); await button(phone, en('appealSend')).click(); await phone.getByText(en('APPEALED')).waitFor();
  await m.getByRole('heading', { name: 'Appeal' }).waitFor(); await m.getByLabel(/^Add a note/).fill('Rang 98765 43210'); await button(m, 'Add note').click(); await m.getByLabel('Why do you need it?').fill('Handing over'); await button(m, 'Make the copy').click(); const copy = await m.getByTestId('copy').innerText(); expect(copy).toContain('[removed]'); expect(copy).not.toMatch(/43210|Nobody came/);
  await go(phone, en('journey')); expect(await phone.getByTestId('agreed').innerText()).toContain(en('berthN', { n: 1 })); expect(await phone.getByTestId('ticket').innerText()).toContain(en('berthN', { n: 2 }));
});

test('the operator freezes the train, riders keep their tickets, and starting again needs the present train', async () => {
  const d = await w.demo({ case: 'D01' }), o = await staff(d, 'operator'), phone = await w.open({ path: d.link('asha') }); await join(phone);
  await o.getByLabel('Reason, kept in the record').fill('Coach swap'); await button(o, 'Freeze this train').click(); await o.getByText('Everything is frozen').first().waitFor(); await phone.reload(); await phone.getByTestId('ticket').waitFor();
  await o.getByLabel('Minutes late').fill('15'); await button(o, 'Make this change').click(); await o.getByText('The train changed while you were away.').waitFor(); await o.getByLabel('Reason, kept in the record').fill('Ready'); expect(await button(o, 'Start matching again').isDisabled()).toBe(true);
  await button(o, 'I have looked at the present train').click(); await button(o, 'Start matching again').click(); await o.getByText('Matching is on').first().waitFor();
});
test('the operator previews the best choice before anyone is asked; the auditor finds it in the record', async () => {
  const d = await w.demo({ case: 'D01', policy: { auto: false } }), [a, b] = await riders(d, 'asha', 'dev') as [Rider, Rider]; await want(a, 2); await want(b, 1); const o = await staff(d, 'operator'); await o.getByRole('link', { name: 'Best choice' }).click(); await o.getByText('2 of 2 helped').waitFor(); await o.getByText('Proved').waitFor(); expect((await a.get('/plans')).body.plans).toEqual([]);
  await button(o, 'Send these as suggestions').click(); await o.getByText('1 suggestion(s) sent').waitFor(); expect((await plan(a)).state).toBe('PROPOSED'); await o.getByRole('link', { name: 'Coach', exact: true }).click(); await o.getByTestId('plan-line').getByText('0 of 2 have agreed').waitFor();
  const x = await staff(d, 'auditor'); await x.getByLabel('Find').fill('propose'); await x.getByText(/^1 of \d+ entries$/).waitFor(); await x.getByLabel('Find').fill('claim'); await x.getByText(/^2 of \d+ entries$/).waitFor(); expect(await x.getByTestId('audit').innerText()).toContain('a rider'); expect(await x.getByTestId('audit').innerText()).not.toMatch(/demo-(asha|dev)/); expect(await x.locator('main form').count()).toBe(0);
});
test('F006: a passenger cannot become staff, a role cannot become another, and closing the workspace forgets the key', async () => {
  const d = await w.demo({ case: 'D01' }), phone = await w.open({ path: d.link('asha') }); await join(phone); await phone.goto(`${w.url}/staff#/plan/x`); await phone.getByText('A passenger page never leads here.').waitFor();
  const token = await w.h.signIn(d.scenario, 'demo-thief'); await phone.goto('about:blank'); await phone.goto(`${w.url}/staff#/enter/${token}`); await phone.waitForTimeout(1000); expect(await phone.getByRole('navigation').count()).toBe(0);
  const a = await staff(d, 'auditor'); await a.getByTestId('audit').waitFor(); await a.evaluate(() => { location.hash = '#/coach'; }); await a.getByRole('heading', { name: 'Audit record' }).waitFor(); await button(a, 'Close workspace').click(); await a.getByText('Open this from the practice control room').waitFor(); await a.goBack().catch(() => {}); expect(await a.getByTestId('audit').count()).toBe(0); expect(await a.evaluate(() => JSON.stringify([{ ...sessionStorage }, { ...localStorage }, location.href]))).not.toContain(d.staff['auditor']!);
  const passenger = (await w.h.app.inject({ method: 'GET', url: '/' })).body; for (const [, f] of passenger.matchAll(/"(\/assets\/[^"]+\.js)"/g)) expect((await w.h.app.inject({ method: 'GET', url: f! })).body).not.toMatch(/staff\/desk|reviews/);
});
test.each([['light', 'normal', 1280], ['dark', 'largest', 360], ['contrast', 'large', 768]])('every staff screen passes the accessibility checker, fits, and says it is simulated: %s, %s, %i px', async (theme, size, width) => {
  const { d, rs } = await waiting(); await rs[0]!.send('POST', '/reports', { kind: 'SAFETY', text: 'Too crowded' }); const found: string[] = [], look = { look: { theme, size }, viewport: { width, height: 850 } };
  const check = async (p: Page, where: string) => { await p.waitForTimeout(250); found.push(...await faults(p, where)); if (await sideways(p) > 0) found.push(`${where}: sideways ${await sideways(p)}`); if (!/simulation: not a railway service.*not railway staff/i.test(await p.getByTestId('simulation').innerText())) found.push(`${where}: no label`); };
  const r = await staff(d, 'reviewer', look); await r.getByTestId('item').waitFor(); await check(r, 'queue'); await openPlan(r); await check(r, 'plan'); await r.evaluate(() => { location.hash = '#/coach'; }); await r.getByRole('heading', { name: 'Coach', exact: true }).waitFor(); await check(r, 'coach');
  const m = await staff(d, 'moderator', look); await m.getByTestId('item').getByRole('link', { name: 'Open' }).click(); await m.getByText('Too crowded').waitFor(); await check(m, 'case');
  const o = await staff(d, 'operator', look); await o.getByTestId('mode').waitFor(); await check(o, 'train'); await o.evaluate(() => { location.hash = '#/results'; }); await o.getByTestId('results').waitFor(); await check(o, 'results'); const a = await staff(d, 'auditor', look); await a.getByTestId('audit').waitFor(); await check(a, 'audit'); expect(found).toEqual([]);
});
