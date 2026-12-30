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
describe('Optimize a coach (F184)', () => {
  /** Five riders ask: a pair that looks good, and a circle of four that helps more. */
  async function five() { const d = await w.demo({ case: 'D03', policy: { auto: false, maxLoop: 4 } }), rs = await riders(d, 'a', 'b', 'c', 'd', 'e'); for (const [i, n] of [[0, [2, 3]], [1, [1]], [2, [4]], [3, [5]], [4, [1]]] as const) await want(rs[i]!, ...n); return { d, rs }; }
  const page = async (d: DemoInfo) => { const o = await staff(d, 'operator'); await o.getByRole('link', { name: 'Optimize' }).click(); await button(o, 'Optimize this coach').click(); await o.getByTestId('step-9').waitFor(); return o; };
  test('OPS-06: from looking to changed berths, step by step, with a rider on a phone-sized screen', async () => {
    const { d, rs } = await five(), o = await page(d), step = (n: number) => o.getByTestId(`step-${n}`); expect(await step(4).innerText()).toContain('4 of 5 helped'); expect(await step(4).innerText()).toContain('Swaps of two alone would help 2'); expect(await step(5).innerText()).toContain('agrees'); expect(await step(7).innerText()).toContain('(waiting)'); expect((await rs[0]!.get('/plans')).body.plans).toEqual([]);
    await o.getByText(/Possible, but not chosen/).click(); await o.getByTestId('other').getByRole('button', { name: 'Why not this one?' }).click(); await o.getByText('Fixing this one first would help 2 people instead of 4. It needs the same riders: berth 1.').waitFor(); expect(await o.locator('main').innerText()).not.toMatch(/rider-|alloc-/i);
    await button(o, 'Send as suggestions').click(); await step(7).getByText('0 of 4 riders have agreed').waitFor(); expect(await step(7).innerText()).toContain('(waiting)'); const phone = await w.open({ path: d.link('a'), viewport: { width: 360, height: 740 } }); await join(phone); await go(phone, en('requests')); await phone.getByTestId('circle').getByText(/3 other riders/).waitFor(); await button(phone, en('accept')).click(); await button(phone, en('yesAccept')).click(); await phone.getByText(en('waitOthers')).waitFor();
    const p = await plan(rs[2]!); for (const r of [rs[2]!, rs[3]!, rs[4]!]) await accept(r, p); await step(8).getByText('0 of 1 approved, 1 waiting').waitFor(); expect(await step(7).innerText()).toContain('(done)'); await w.h.person('r', d.staff['reviewer']!).send('POST', `/reviews/${p.id}/decision`, { version: 1, planDigest: p.digest, decision: 'APPROVE', reason: 'ok' }); await step(8).getByText('1 of 1 approved').waitFor(); expect(await step(9).innerText()).toContain('(waiting)');
    for (const r of [rs[2]!, rs[3]!, rs[4]!]) await ready(r, p); await button(phone, en('imReady')).click(); await step(9).getByText('1 of 1 plans have changed berths').waitFor(); await go(phone, en('journey')); await phone.getByTestId('agreed').getByText(en('berthN', { n: 3 })).waitFor();
    await o.reload(); await o.getByRole('link', { name: 'Optimize' }).click(); await step(9).getByText('1 of 1').waitFor(); const x = await staff(d, 'auditor'); await x.getByLabel('Find').fill('optimize_send'); await x.getByText(/^1 of \d+ entries$/).waitFor(); await x.getByLabel('Find').fill('claim'); await x.getByText(/entries$/).waitFor(); expect(await x.getByTestId('audit').innerText()).not.toMatch(/demo-(a|b|c)\b/); expect(await x.getByTestId('audit').innerText()).toContain('a rider');
  });
  test('an answer that is out of date says so and cannot be sent', async () => { const { d, rs } = await five(), o = await page(d), q = (await rs[1]!.get('/requests')).body.requests[0]; await rs[1]!.send('PATCH', `/requests/${q.id}`, { revision: q.revision, action: 'WITHDRAW' }); await o.getByText(/can no longer be sent/).waitFor(); expect(await button(o, 'Send as suggestions').isDisabled()).toBe(true); await button(o, 'Start again from now').click(); await o.getByTestId('step-2').getByText('4 riders are asking').waitFor(); expect(await button(o, 'Send as suggestions').isDisabled()).toBe(false); });
  test('a broken plan is repaired by the reviewer, and everyone is asked again', async () => {
    const { d, rs } = await five(), o = await page(d); await button(o, 'Send as suggestions').click(); await o.getByTestId('step-7').getByText('0 of 4').waitFor(); const p = await plan(rs[0]!); await accept(rs[0]!, p); await rs[3]!.send('POST', `/plans/${p.id}/decisions`, { decision: 'decline', planDigest: p.digest, seenRunRevision: p.runRevision }, { 'if-match': `"${p.version}"` }); await o.getByTestId('step-7').getByText(/1 ended without a change/).waitFor(); w.h.now += 1000;
    const r = await staff(d, 'reviewer'); await r.getByRole('heading', { name: 'A plan that broke' }).waitFor(); await openPlan(r); await button(r, 'Look for a replacement').click(); await r.getByTestId('repair').getByText('Berth 1 to 2: fits their wishes better').waitFor(); await button(r, 'Ask these riders').click(); await r.getByText(/1 new suggestion\(s\) sent/).waitFor(); expect(await plan(rs[0]!)).toMatchObject({ state: 'PROPOSED', myDecision: null }); await r.getByRole('link', { name: /^Queue/ }).click(); await r.getByText('Nothing is waiting').waitFor();
  });
  test('an opened list stays open while the page refreshes', async () => { const { d } = await five(), o = await page(d); await o.getByText(/Possible, but not chosen/).click(); await o.getByTestId('other').waitFor(); await o.waitForTimeout(9000); expect(await o.getByTestId('other').isVisible()).toBe(true); });
  test('says who is helped only for groups of five or more', async () => { const { d } = await five(), few = await w.demo({ case: 'D01', policy: { auto: false } }), [a] = await riders(few, 'asha') as [Rider]; await want(a, 2); for (const [x, text] of [[d, /Several or particular\s+5\s+4/], [few, /Under 5, hidden\s+Hidden/]] as const) { const o = await staff(x, 'operator'); await o.getByRole('link', { name: 'Who is helped' }).click(); await o.getByTestId('outcome').waitFor(); expect(await o.getByTestId('outcome').innerText()).toMatch(text); await o.getByText('Shown once five riders have answered.').waitFor(); } });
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
  const o = await staff(d, 'operator', look); await o.getByTestId('mode').waitFor(); await check(o, 'train'); await o.evaluate(() => { location.hash = '#/optimize'; }); await button(o, 'Optimize this coach').click(); await o.getByTestId('step-9').waitFor(); await check(o, 'optimize'); await o.evaluate(() => { location.hash = '#/outcome'; }); await o.getByRole('heading', { name: 'Who is helped' }).waitFor(); await check(o, 'outcome'); const a = await staff(d, 'auditor', look); await a.getByTestId('audit').waitFor(); await check(a, 'audit'); expect(found).toEqual([]);
});
