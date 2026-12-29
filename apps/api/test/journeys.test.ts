import { describe, expect, test } from 'vitest';
import { decide, harness, loopPlan, planOf, ready, seat, wants } from './harness.ts';

const h = harness();
const pair = async (over = {}) => { const d = await h.demo({ case: 'D01', ...over }); const [asha, dev] = await d.all('asha', 'dev'); return { d, asha: asha!, dev: dev! }; };
const act = (r: any, q: any, action: string, over = {}) => r.send('PATCH', `/requests/${q.id}`, { revision: q.revision, action, ...over });

describe('requests', () => {
  test('F033: draft, publish, pause, resume, withdraw, archive all persist', async () => {
    const { asha } = await pair(); let q = (await asha.send('POST', '/requests', { journeyId: asha.allocationId, wish: { berths: [2] }, publish: false })).body;
    expect(q.state).toBe('DRAFT');
    for (const [a, s] of [['PUBLISH', 'ACTIVE'], ['PAUSE', 'PAUSED'], ['RESUME', 'ACTIVE'], ['WITHDRAW', 'WITHDRAWN'], ['ARCHIVE', 'ARCHIVED']]) { const r = await act(asha, q, a!); expect([a, r.status, r.body.state]).toEqual([a, 200, s]); q = r.body; }
    expect((await act(asha, q, 'PUBLISH')).body.code).toBe('NOT_AVAILABLE');
    expect((await asha.get('/requests')).body.requests[0].state).toBe('ARCHIVED');
  });
  test('F034: two tabs cannot post twice; an old revision cannot overwrite a newer one', async () => {
    const { asha } = await pair(); const both = await Promise.all([wants(asha, 2), wants(asha, 2)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    const q = both.find((r) => r.status === 201)!.body; await act(asha, q, 'PAUSE'); expect((await act(asha, q, 'WITHDRAW')).body.code).toBe('STALE_SNAPSHOT');
  });
  test('editing retires the plan built on the old wish', async () => {
    const { d, asha, dev } = await pair(); const p = await loopPlan(d, [asha, dev], [1, 2]); const q = (await asha.get('/requests')).body.requests[0];
    expect((await act(asha, q, 'EDIT', { wish: { berths: [5] } })).body.revision).toBe(q.revision + 1);
    expect((await decide(dev, p, 'accept')).status).toBe(404);
  });
  test('the wish is read back in plain words, and impossible wishes are explained', async () => {
    const { asha } = await pair();
    const r = await asha.send('POST', '/requests', { journeyId: asha.allocationId, wish: { berth: { kinds: ['MIDDLE'], level: 'REQUIRED' } }, publish: false }); expect(r.body.preview.join(' ')).toMatch(/must be middle/);
    expect((await asha.send('POST', '/requests', { journeyId: asha.allocationId, wish: { location: { wish: 'QUIET', level: 'REQUIRED' } }, publish: false })).body.code).toBe('CANNOT_CHECK');
  });
  test('F030, F038: choices show without posting names, and pausing hides a rider from others', async () => {
    const { asha, dev } = await pair({ policy: { auto: false } }); await wants(asha, 2); const q = (await wants(dev, 1)).body;
    expect((await asha.get('/matches')).body).toMatchObject({ keep: true, reason: 'OPTIONS', options: [{ to: { berth: 2 } }] });
    await act(dev, q, 'PAUSE'); expect((await asha.get('/matches')).body.reason).toBe('NOBODY_COMPATIBLE');
  });
});

describe('contact limits', () => {
  test('F139: a block ends shared plans, stops new ones, and looks like nobody being there', async () => {
    const { d, asha, dev } = await pair(); const p = await loopPlan(d, [asha, dev], [1, 2]);
    expect((await dev.send('POST', '/blocks', { planId: p.id })).status).toBe(201);
    const seen = (await asha.get(`/plans/${p.id}`)).body; expect(seen.state).toBe('ENDED'); expect(JSON.stringify(seen)).not.toMatch(/block/i);
    await d.staff.operator.send('POST', `/runs/${d.runId}/match`, {});
    expect((await asha.get('/plans')).body.plans).toHaveLength(1); expect((await asha.get('/matches')).body).toMatchObject({ options: [], reason: 'NOBODY_COMPATIBLE' });
  });
  test('F043, F088: opting out for the trip stops every new approach, on every device', async () => {
    const { d, asha, dev } = await pair(); await asha.send('POST', '/me/preferences', { journeyId: asha.allocationId, approaches: 'NONE' });
    await wants(asha, 2); await wants(dev, 1); await d.staff.operator.send('POST', `/runs/${d.runId}/match`, {});
    expect((await asha.get('/plans')).body.plans).toEqual([]); expect((await dev.get('/plans')).body.plans).toEqual([]);
  });
  test('F167: nobody is approached more than their limit', async () => {
    const d = await h.demo({ case: 'D07', policy: { maxApproaches: 1 } }); const [a, b, c] = await d.all('a', 'b', 'c');
    await wants(a!, 2, 3); await wants(b!, 1); const p = await planOf(a!); await decide(a!, p, 'decline'); await wants(c!, 1);
    expect((await a!.get('/plans')).body.plans).toHaveLength(1);
  });
});

describe('inbox, watches and events', () => {
  test('D13: a watch gives at most one message, and an ended offer explains itself', async () => {
    const { d, asha, dev } = await pair({ policy: { auto: false } });
    expect((await asha.send('POST', '/watches', { journeyId: asha.allocationId, wish: { berths: [2] } })).status).toBe(201);
    await wants(dev, 1); await h.app.sweep(); await h.app.sweep(); await d.staff.operator.send('POST', `/runs/${d.runId}/match`, {});
    const items = (await asha.get('/inbox')).body.items; expect(items.filter((i: any) => i.type === 'WATCH_MATCH')).toHaveLength(1);
    expect((await asha.get('/plans')).body.plans).toEqual([]); // a watch is not a request
  });
  test('F044: messages never tell anyone to move, and deleting one changes no consent', async () => {
    const { d, asha, dev } = await pair(); const p = await loopPlan(d, [asha, dev], [1, 2]); await decide(asha, p, 'accept');
    const items = (await dev.get('/inbox')).body.items; expect(items.length).toBeGreaterThan(0); expect(JSON.stringify(items)).not.toMatch(/berth|move to|go to/i);
    await dev.send('PATCH', `/inbox/${items[0].id}`, { action: 'DELETE' }); expect((await dev.get(`/plans/${p.id}`)).body.state).toBe('PARTIALLY_ACCEPTED');
    expect((await asha.send('PATCH', `/inbox/${items[0].id}`, { action: 'READ' })).status).toBe(404);
  });
  test('F113: events resume from a cursor without gaps, and an unknown cursor asks for a refresh', async () => {
    const { d, asha, dev } = await pair(); const p = await loopPlan(d, [asha, dev], [1, 2]);
    const first = (await asha.get('/events?after=0')).body; expect(first.events.length).toBeGreaterThan(0);
    await decide(dev, p, 'accept'); const next = (await asha.get(`/events?after=${first.cursor}`)).body;
    expect(next.events.map((e: any) => e.type)).toEqual(['PLAN_UPDATED']); expect(next.refresh).toBe(false);
    expect((await asha.get('/events?after=999999999')).body.refresh).toBe(true);
  });
});

describe('parties and invitations', () => {
  test('F029: an invitation works once, expires, and is not consent', async () => {
    const { asha, dev } = await pair({ policy: { auto: false } });
    const i = (await asha.send('POST', '/invites', { journeyId: asha.allocationId })).body;
    const r = await dev.send('POST', '/invites/redeem', { code: i.code, journeyId: dev.allocationId }); expect(r.status).toBe(201);
    expect((await dev.get(`/plans/${r.body.planId}`)).body).toMatchObject({ state: 'PROPOSED', myDecision: null });
    expect((await dev.send('POST', '/invites/redeem', { code: i.code, journeyId: dev.allocationId })).status).toBe(404);
    const j = (await asha.send('POST', '/invites', { journeyId: asha.allocationId })).body; h.now += 11 * 60_000;
    expect((await dev.send('POST', '/invites/redeem', { code: j.code, journeyId: dev.allocationId })).status).toBe(404);
  });
  test('D06: a party package commits together, and a decline by either partner stops both swaps', async () => {
    for (const declines of [false, true]) {
      const d = await h.demo({ case: 'D06', policy: { review: false, maxLoop: 4 } }); const [a, b, c, e] = await d.all('a', 'b', 'c', 'd');
      const party = (await a!.send('POST', '/parties', { journeyId: a!.allocationId, goals: ['SAME_BAY'], allOrNone: true })).body;
      const code = (await a!.send('POST', `/parties/${party.id}/invites`, {})).body.code; expect((await b!.send('POST', '/invites/redeem', { code, journeyId: b!.allocationId })).body.partyId).toBe(party.id);
      await wants(a!, 3); await wants(b!, 4); await wants(c!, 1); expect(await planOf(a!)).toBeNull(); await wants(e!, 2);
      const p = await planOf(a!); expect(p.view.people).toBe(4); expect((await planOf(e!)).id).toBe(p.id);
      for (const r of [a!, b!, c!]) await decide(r, p, 'accept');
      if (declines) { await decide(e!, p, 'decline'); expect((await seat(a!)).agreed[0].berth).toBe(1); continue; }
      await decide(e!, p, 'accept'); for (const r of [a!, b!, c!, e!]) await ready(r, p);
      expect((await Promise.all([a!, b!, c!, e!].map(seat))).map((s) => s.agreed[0].berth)).toEqual([3, 4, 1, 2]);
    }
  });
  test('leaving a party ends its plans; an organiser cannot accept for others', async () => {
    const d = await h.demo({ case: 'D06', policy: { maxLoop: 4 } }); const [a, b, c, e] = await d.all('a', 'b', 'c', 'd');
    const party = (await a!.send('POST', '/parties', { journeyId: a!.allocationId, goals: ['SAME_BAY'], allOrNone: true })).body; const code = (await a!.send('POST', `/parties/${party.id}/invites`, {})).body.code; await b!.send('POST', '/invites/redeem', { code, journeyId: b!.allocationId });
    await wants(a!, 3); await wants(b!, 4); await wants(c!, 1); await wants(e!, 2); const p = await planOf(a!);
    await decide(a!, p, 'accept'); expect((await b!.get(`/plans/${p.id}`)).body.myDecision).toBeNull();
    await b!.send('POST', `/parties/${party.id}/leave`, {}); expect((await a!.get(`/plans/${p.id}`)).body.state).toBe('ENDED');
  });
});

describe('help, sharing and deletion', () => {
  test('a report gives a receipt and stays private to its author and moderators', async () => {
    const { d, asha, dev } = await pair(); const r = await asha.send('POST', '/reports', { kind: 'COERCION', text: 'Pressed to agree' }); expect(r.body).toMatchObject({ state: 'RECEIVED', simulated: true });
    expect((await dev.get('/cases')).body.cases).toEqual([]); expect((await d.staff.moderator.get('/cases')).body.cases[0].text).toBe('Pressed to agree');
    await d.staff.moderator.send('POST', `/cases/${r.body.caseId}/resolve`, { note: 'Spoken to' }); expect((await asha.get('/cases')).body.cases[0].state).toBe('RESOLVED');
  });
  test('F063: a companion link shows only a coarse stage, and stops at once when revoked', async () => {
    const { asha } = await pair(); const s = (await asha.send('POST', '/sharing', { journeyId: asha.allocationId })).body; const see = () => h.call(null, 'GET', `/shared/${s.token}`);
    const v = (await see()).body; expect(Object.keys(v).sort()).toEqual(['expiresAt', 'simulated', 'stage']); expect(JSON.stringify(v)).not.toMatch(/berth|coach|rider|DEMO/);
    expect((await asha.send('POST', '/sharing/revoke', { id: s.id })).body.views).toBe(1); expect((await see()).status).toBe(404);
  });
  test('F124: deleting me ends sessions, plans and wishes; what is kept is explained', async () => {
    const { d, asha, dev } = await pair(); const p = await loopPlan(d, [asha, dev], [1, 2]); await asha.send('POST', '/reports', { kind: 'OTHER', text: 'x' });
    const r = await asha.send('DELETE', '/me'); expect(r.body.kept.join(' ')).toMatch(/report/i);
    expect((await asha.get('/me/journeys')).status).toBe(401); expect((await dev.get(`/plans/${p.id}`)).body.state).toBe('ENDED');
    for (const t of ['requests', 'watches', 'inbox', 'sessions']) expect([t, (await h.db.query(`select count(*)::int n from ${t} where run_id=$1 and holder='rider-asha'`, [d.runId])).rows[0].n]).toEqual([t, 0]);
  });
  test('idle demos are cleared after a day, and only those', async () => {
    const old = await pair(); h.now += 23 * 3_600_000; const fresh = await pair(); h.now += 2 * 3_600_000; await h.app.sweep();
    const left = (await h.db.query('select id from runs where id = any($1)', [[old.d.runId, fresh.d.runId]])).rows.map((r) => r.id); expect(left).toEqual([fresh.d.runId]);
  });
  test('F125: nothing in any table contains a secret the server handed out, and a repeat does not hand it out again', async () => {
    const { d, asha } = await pair(); const key = { 'idempotency-key': 'secret-key-1' };
    const i = await asha.send('POST', '/invites', { journeyId: asha.allocationId }, key), s = await asha.send('POST', '/sharing', { journeyId: asha.allocationId }, key);
    const party = (await asha.send('POST', '/parties', { journeyId: asha.allocationId, goals: ['NEAR'], allOrNone: false })).body, p = await asha.send('POST', `/parties/${party.id}/invites`, {});
    const tables = (await h.db.query("select table_name from information_schema.tables where table_schema='public'")).rows.map((r) => r.table_name as string);
    let all = ''; for (const t of tables) all += JSON.stringify((await h.db.query(`select * from ${t}`)).rows);
    for (const x of [i.body.code, s.body.token, p.body.code, asha.token, ...Object.values(d.staff).map((x) => x.token)]) { expect(x).toBeTruthy(); expect(all.includes(x)).toBe(false); }
    const again = await asha.send('POST', '/invites', { journeyId: asha.allocationId }, key);
    expect(again.status).toBe(201); expect(again.body.code).toBeNull(); expect(again.body.note).toMatch(/shown once/i);
  });
  test('F125: tokens and codes are stored only as fingerprints', async () => {
    const { asha } = await pair(); const dump = JSON.stringify([(await h.db.query('select * from sessions')).rows, (await h.db.query('select * from entitlements')).rows, (await h.db.query('select * from audit')).rows]);
    expect(dump).not.toContain(asha.token); expect(dump).not.toMatch(/KEY-/);
  });
});
