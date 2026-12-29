import { describe, expect, test } from 'vitest';
import { approve, decide, harness, loopPlan, planOf, seat, wants } from './harness.ts';

const h = harness();
const pair = async () => { const d = await h.demo({ case: 'D01' }); const [asha, dev] = await d.all('asha', 'dev'); return { d, asha: asha!, dev: dev! }; };

describe('signing in and claiming', () => {
  test('F018: the fourth quick code request is refused; an old or wrong code fails', async () => {
    const d = await h.demo({ case: 'D01' }); const ask = () => h.call(null, 'POST', '/auth/otp', { scenario: d.scenario, contact: 'demo-x' });
    for (let i = 0; i < 3; i++) expect((await ask()).status).toBe(202);
    expect((await ask()).body.code).toBe('RATE_LIMITED');
    const { body } = await h.call(null, 'GET', `/demo/otp-inbox?scenario=${d.scenario}&contact=demo-x`);
    expect((await h.call(null, 'POST', '/auth/verify', { scenario: d.scenario, contact: 'demo-x', code: '000000x' })).status).toBe(400);
    h.now += 6 * 60_000;
    expect((await h.call(null, 'POST', '/auth/verify', { scenario: d.scenario, contact: 'demo-x', code: body.code })).body.code).toBe('NOT_AVAILABLE');
  });
  test('codes cannot be guessed by trying many', async () => {
    const d = await h.demo({ case: 'D01' }); await h.call(null, 'POST', '/auth/otp', { scenario: d.scenario, contact: 'demo-y' });
    const tries = []; for (let i = 0; i < 7; i++) tries.push((await h.call(null, 'POST', '/auth/verify', { scenario: d.scenario, contact: 'demo-y', code: String(100000 + i) })).body.code);
    expect(tries.at(-1)).toBe('RATE_LIMITED');
  });
  test('F019: signing in gives no journey, and a reference without its code gives none either', async () => {
    const d = await h.demo({ case: 'D01' }); const token = await h.signIn(d.scenario, 'demo-z'); const p = h.person('z', token);
    expect((await p.get('/me/journeys')).body.journeys).toEqual([]);
    const a = await p.send('POST', '/journey-claims', { reference: 'DEMO-000001', code: 'KEY-WRONG1' }), b = await p.send('POST', '/journey-claims', { reference: 'DEMO-ZZZZZZ', code: 'KEY-WRONG1' });
    expect(a).toEqual(b); expect(a.body.code).toBe('NOT_AVAILABLE');
    expect((await p.send('POST', '/requests', { journeyId: 'alloc-1', wish: { berths: [2] }, publish: true })).status).toBe(404);
  });
  test('a real-looking booking number is refused and never repeated', async () => { const d = await h.demo({ case: 'D01' }); const p = h.person('q', await h.signIn(d.scenario, 'demo-q')); const r = await p.send('POST', '/journey-claims', { reference: '4512345678', code: 'KEY-WRONG1' }); expect(r.body.code).toBe('NOT_SYNTHETIC'); expect(JSON.stringify(r)).not.toContain('4512345678'); });
});

describe('who may see and do what', () => {
  test('F006, F074: every staff route refuses passengers, and staff roles do not overlap', async () => {
    const { d, asha } = await pair(); const { operator, reviewer, moderator, auditor } = d.staff;
    const routes: [string, string, object | undefined, unknown[]][] = [
      ['POST', `/runs/${d.runId}/match`, {}, [operator]], ['POST', `/runs/${d.runId}/changes`, { type: 'DELAY', fromCall: 1, minutes: 5 }, [operator]], ['POST', `/runs/${d.runId}/mode`, { mode: 'PAUSED', seenRunRevision: 1, reason: 'x' }, [operator]],
      ['GET', '/reviews', undefined, [reviewer]], ['GET', '/cases', undefined, [moderator]], ['GET', '/audit', undefined, [auditor]],
    ];
    for (const [method, path, body, allowed] of routes) for (const who of [asha, operator, reviewer, moderator, auditor]) {
      if (allowed.includes(who)) continue;
      const own = who === asha && path === '/cases';
      const r = method === 'GET' ? await who.get(path) : await who.send('POST', path, body);
      if (own) expect(r.body.cases).toEqual([]); else expect([who.name, path, r.status]).toEqual([who.name, path, 404]);
    }
  });
  test('a reviewer cannot act as a passenger', async () => { const { d, asha, dev } = await pair(); const p = await loopPlan(d, [asha, dev], [1, 2]); expect((await decide(d.staff.reviewer, p, 'accept')).status).toBe(404); });
  test('no token, a bad token and an expired token are refused', async () => {
    const { asha } = await pair();
    expect((await h.call(null, 'GET', '/me/journeys')).status).toBe(401); expect((await h.call('nope', 'GET', '/me/journeys')).status).toBe(401);
    h.now += 13 * 3_600_000; expect((await asha.get('/me/journeys')).status).toBe(401);
  });
  test('one scenario cannot see another, and a missing plan looks the same as someone else’s', async () => {
    const one = await pair(), two = await pair(); const p = await loopPlan(one.d, [one.asha, one.dev], [1, 2]);
    const missing = await two.asha.get('/plans/00000000-0000-4000-8000-000000000000'), theirs = await two.asha.get(`/plans/${p.id}`);
    expect(theirs).toEqual(missing); expect(theirs.status).toBe(404);
    expect(await two.asha.get(`/journeys/${one.dev.allocationId}/timeline`)).toEqual(await two.asha.get('/journeys/alloc-99/timeline'));
    expect((await approve(two.d, p)).status).toBe(404);
  });
  test('F191: passengers never receive another rider’s label, reference, berth list or private wishes', async () => {
    const { d, asha, dev } = await pair(); await wants(asha, 2); await wants(dev, 1); const p = await planOf(asha);
    const seen = JSON.stringify([p, await seat(asha), (await asha.get('/matches')).body, (await asha.get('/events?after=0')).body, (await asha.get('/inbox')).body, (await asha.get(`/runs/${d.runId}/layout`)).body, (await asha.get('/requests')).body]);
    expect(seen).not.toMatch(/rider-dev|DEMO-0|KEY-|alloc-2/);
  });
  test('staff must give a reason to open the full plan, and it is recorded', async () => {
    const { d, asha, dev } = await pair(); const p = await loopPlan(d, [asha, dev], [1, 2]);
    expect((await d.staff.reviewer.send('POST', `/staff/plans/${p.id}/view`, {})).status).toBe(400);
    expect((await d.staff.reviewer.send('POST', `/staff/plans/${p.id}/view`, { reason: 'review queue' })).body.members).toHaveLength(2);
    expect(JSON.stringify((await d.staff.auditor.get('/audit')).body)).toContain('review queue');
  });
  test('bad input is refused with a clear code, and extra fields are not quietly ignored', async () => {
    const { asha } = await pair();
    for (const body of [null, [], 'x', {}, { journeyId: asha.allocationId }, { journeyId: asha.allocationId, wish: { berths: [2] }, publish: true, privateNote: 'knee' }, { journeyId: asha.allocationId, wish: { berths: ['2'] }, publish: true }, { journeyId: asha.allocationId, wish: { berths: Array(99).fill(1) }, publish: true }])
      expect((await asha.send('POST', '/requests', body)).status).toBe(400);
    expect((await h.app.inject({ method: 'POST', url: '/v1/requests', headers: { authorization: `Bearer ${asha.token}`, 'content-type': 'application/json' }, payload: '{' })).statusCode).toBe(400);
    expect((await h.app.inject({ method: 'POST', url: '/v1/requests', headers: { authorization: `Bearer ${asha.token}` }, payload: { x: 'y'.repeat(60_000) } })).statusCode).toBe(413);
    expect((await asha.get("/plans/x' or 1=1--")).status).toBe(404);
  });
  test('answers are never stored by shared caches', async () => { const { asha } = await pair(); const r = await h.app.inject({ method: 'GET', url: '/v1/me/journeys', headers: { authorization: `Bearer ${asha.token}` } }); expect(r.headers['cache-control']).toBe('no-store'); });
  test('F224: health says nothing private', async () => expect((await h.call(null, 'GET', '/health')).body).toEqual({ status: 'ok', database: 'ok', simulated: true }));
});
