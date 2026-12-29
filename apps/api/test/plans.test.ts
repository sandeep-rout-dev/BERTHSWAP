import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { approve, decide, harness, loopPlan, planOf, ready, seat, wants } from './harness.ts';

const h = harness();
const pair = async () => { const d = await h.demo({ case: 'D01' }); const [asha, dev] = await d.all('asha', 'dev'); const p = await loopPlan(d, [asha!, dev!], [1, 2]); return { d, asha: asha!, dev: dev!, p }; };
const trio = async () => { const d = await h.demo({ case: 'D02', policy: { maxLoop: 4 } }); const r = await d.all('a', 'b', 'c'); const p = await loopPlan(d, r, [1, 2, 3]); return { d, r, p }; };
const toReady = async (d: any, riders: any[], p: any) => { for (const r of riders) expect((await decide(r, p, 'accept')).status).toBe(200); expect((await approve(d, p)).status).toBe(200); };
const berth = async (r: any) => (await seat(r)).agreed.map((s: any) => s.berth);

describe('D01: from request to handover, over HTTP', () => {
  test('nothing changes until every gate has passed; then both change together and tickets do not', async () => {
    const { d, asha, dev, p } = await pair();
    expect(p).toMatchObject({ state: 'PROPOSED', version: 1, view: { from: { berth: 1 }, to: { berth: 2 } } });
    expect((await decide(asha, p, 'accept')).body).toMatchObject({ state: 'PARTIALLY_ACCEPTED', committed: false, messageKey: 'waiting_for_group' });
    expect(await berth(asha)).toEqual([1]);
    expect((await decide(dev, p, 'accept')).body).toMatchObject({ state: 'STAFF_REVIEW_PENDING', committed: false });
    expect(await berth(dev)).toEqual([2]);
    expect((await approve(d, p)).body.state).toBe('READY_CHECK');
    expect((await ready(asha, p)).body.committed).toBe(false);
    expect([await berth(asha), await berth(dev)]).toEqual([[1], [2]]);
    expect((await ready(dev, p)).body).toMatchObject({ state: 'HANDOVER_PENDING', committed: true });
    const [a, b] = [await seat(asha), await seat(dev)];
    expect([a.ticket.berth, a.agreed[0].berth, b.ticket.berth, b.agreed[0].berth]).toEqual([1, 2, 2, 1]);
    const card = (await asha.get(`/plans/${p.id}`)).body;
    expect(card.handover.phrase).toBe((await dev.get(`/plans/${p.id}`)).body.handover.phrase);
    expect((await asha.send('POST', `/plans/${p.id}/handover-reports`, { report: 'MOVED' })).body.state).toBe('HANDOVER_PENDING');
    expect((await dev.send('POST', `/plans/${p.id}/handover-reports`, { report: 'MOVED' })).body.state).toBe('COMPLETED');
  });
  test('without the review policy it goes straight to the readiness check', async () => {
    const d = await h.demo({ case: 'D01', policy: { review: false } }); const [a, b] = await d.all('asha', 'dev'); const p = await loopPlan(d, [a!, b!], [1, 2]);
    await decide(a!, p, 'accept'); expect((await decide(b!, p, 'accept')).body.state).toBe('READY_CHECK');
  });
  test('three-way plans stay off unless the policy turns them on (D-09)', async () => { const d = await h.demo({ case: 'D02' }); const r = await d.all('a', 'b', 'c'); expect(await loopPlan(d, r, [1, 2, 3])).toBeNull(); });
});

describe('consent', () => {
  test('D02: one decline ends the plan for all, changes nothing, and names nobody', async () => {
    const { r, p } = await trio();
    await decide(r[0]!, p, 'accept');
    expect((await decide(r[1]!, p, 'decline')).body.state).toBe('DECLINED');
    const seen = (await r[0]!.get(`/plans/${p.id}`)).body;
    expect(seen.state).toBe('ENDED'); expect(JSON.stringify(seen)).not.toMatch(/declin|rider-b/i);
    expect((await decide(r[2]!, p, 'accept')).body.code).toBe('NOT_AVAILABLE');
    for (const [i, x] of r.entries()) expect(await berth(x)).toEqual([i + 1]);
  });
  test('the same swap is not offered again to someone who declined it, but others still work', async () => {
    const { d, asha, dev, p } = await pair();
    await decide(asha, p, 'decline');
    await d.staff.operator.send('POST', `/runs/${d.runId}/match`, {});
    expect((await planOf(asha)).id).toBe(p.id);
    expect((await dev.get('/plans')).body.plans).toHaveLength(1);
  });
  test('a member may withdraw an acceptance before commit', async () => { const { asha, dev, p } = await pair(); await decide(asha, p, 'accept'); expect((await decide(asha, p, 'withdraw')).body.state).toBe('WITHDRAWN'); expect((await decide(dev, p, 'accept')).status).toBe(404); });
  test('after commit a withdrawal opens help and does not undo anything', async () => {
    const { d, asha, dev, p } = await pair(); await toReady(d, [asha, dev], p); await ready(asha, p); await ready(dev, p);
    expect((await decide(asha, p, 'withdraw')).body).toMatchObject({ state: 'DISPUTED', assistance: true });
    expect(await berth(asha)).toEqual([2]);
  });
  test('acceptance must match the exact version, digest and train revision', async () => {
    const { asha, p } = await pair();
    expect((await decide(asha, p, 'accept', { planDigest: 'x'.repeat(64) })).body.code).toBe('PLAN_CHANGED');
    expect((await decide(asha, { ...p, version: 9 }, 'accept')).body.code).toBe('PLAN_CHANGED');
    expect((await decide(asha, p, 'accept', { seenRunRevision: 0 })).body.code).toBe('STALE_SNAPSHOT');
    expect((await asha.send('POST', `/plans/${p.id}/decisions`, { decision: 'accept', planDigest: p.digest, seenRunRevision: 1 })).status).toBe(400); // no If-Match
    expect((await asha.get(`/plans/${p.id}`)).body.state).toBe('PROPOSED');
  });
  test('an offer expires on the server clock, and cannot be accepted late', async () => {
    const { asha, dev, p } = await pair(); await decide(asha, p, 'accept');
    h.now = Date.parse(p.expiresAt) + 1;
    expect((await decide(dev, p, 'accept')).body.code).toBe('EXPIRED');
    expect((await asha.get(`/plans/${p.id}`)).body.state).toBe('ENDED');
  });
  test('an unfinished readiness check expires', async () => {
    const { d, asha, dev, p } = await pair(); await toReady(d, [asha, dev], p); await ready(asha, p);
    h.now += 6 * 60_000; expect((await ready(dev, p)).body.code).toBe('EXPIRED'); expect(await berth(asha)).toEqual([1]);
  });
  test('D08: a revised plan needs fresh consent from everyone', async () => {
    const d = await h.demo({ case: 'D08' }); const [a, b, c] = await d.all('a', 'b', 'c');
    await wants(b!, 1); await wants(a!, 2, 3); await wants(c!, 1);
    const p = await planOf(a!); await decide(a!, p, 'accept');
    const other = p.view.to.berth === 2 ? c! : b!;
    const s = await d.staff.reviewer.send('POST', `/reviews/${p.id}/decision`, { version: 1, planDigest: p.digest, decision: 'SUGGEST', reason: 'Shorter walk', participants: [a!.allocationId, other.allocationId] });
    expect(s.body).toMatchObject({ state: 'PROPOSED', version: 2 });
    expect((await decide(a!, p, 'accept')).body.code).toBe('PLAN_CHANGED');
    const q = (await a!.get(`/plans/${p.id}`)).body;
    expect(q).toMatchObject({ version: 2, myDecision: null }); expect(q.changedFields).toContain('to');
  });
});

describe('repeats and races', () => {
  test('S06: the same acceptance twice counts once; a different body under the same key is refused', async () => {
    const { asha, p } = await pair(); const key = { 'idempotency-key': randomUUID() };
    const [one, two] = [await decide(asha, p, 'accept', {}, key), await decide(asha, p, 'accept', {}, key)];
    expect(two).toEqual(one);
    expect((await decide(asha, p, 'decline', {}, key)).body.code).toBe('IDEMPOTENCY_CONFLICT');
    expect((await asha.get(`/plans/${p.id}`)).body.state).toBe('PARTIALLY_ACCEPTED');
  });
  test('a key is required, and one person’s key does not clash with another’s', async () => {
    const { asha, dev, p } = await pair(); const key = { 'idempotency-key': 'same-key-123' };
    expect((await h.call(asha.token, 'POST', `/plans/${p.id}/decisions`, { decision: 'accept', planDigest: p.digest, seenRunRevision: 1 }, { 'if-match': '"1"' })).status).toBe(400);
    expect((await decide(asha, p, 'accept', {}, key)).body.state).toBe('PARTIALLY_ACCEPTED');
    expect((await decide(dev, p, 'accept', {}, key)).body.state).toBe('STAFF_REVIEW_PENDING');
  });
  test('ten copies of the last readiness at once commit exactly once', async () => {
    const { d, asha, dev, p } = await pair(); await toReady(d, [asha, dev], p); await ready(asha, p);
    const key = { 'idempotency-key': randomUUID() };
    const all = await Promise.all(Array.from({ length: 10 }, () => ready(dev, p, key)));
    expect(new Set(all.map((x) => JSON.stringify(x))).size).toBe(1);
    expect((await h.db.query("select count(*)::int n from audit where plan_id=$1 and action='COMMIT'", [p.id])).rows[0].n).toBe(1);
  });
  test('D07: two plans need the same rider; whatever the order, at most one commits', async () => {
    let commits = 0;
    for (let round = 0; round < 6; round++) {
      const d = await h.demo({ case: 'D07', policy: { auto: false } }); const [a, b, c] = await d.all('a', 'b', 'c');
      const invite = async (to: any) => { const i = await a!.send('POST', '/invites', { journeyId: a!.allocationId }); return (await to.send('POST', '/invites/redeem', { code: i.body.code, journeyId: to.allocationId })).body.planId as string; };
      const ids = [await invite(b), await invite(c)];
      const [p1, p2] = await Promise.all(ids.map(async (id) => (await a!.get(`/plans/${id}`)).body));
      for (const [p, o] of [[p1, b], [p2, c]] as const) { await decide(a!, p, 'accept'); await decide(o!, p, 'accept'); await approve(d, p); }
      const moves = [() => ready(a!, p1), () => ready(b!, p1), () => ready(a!, p2), () => ready(c!, p2), () => decide(a!, p1, 'withdraw')].sort(() => Math.random() - 0.5);
      await Promise.all(moves.map((m) => m()));
      const states = await Promise.all([p1, p2].map(async (p) => (await h.db.query('select state from plans where id=$1 order by version desc limit 1', [p.id])).rows[0].state));
      const done = states.filter((s) => ['HANDOVER_PENDING', 'COMPLETED', 'DISPUTED'].includes(s)).length;
      expect(done).toBeLessThanOrEqual(1); commits += done;
      const seats = (await Promise.all([a, b, c].map((x) => berth(x)))).flat();
      expect(new Set(seats).size).toBe(3);
    }
    expect(commits).toBeGreaterThan(0);
  }, 60_000);
  test('D07: every order of last readiness, withdrawal and expiry ends legally', async () => {
    type Ev = 'R1' | 'R2' | 'W1' | 'X';
    const orders = (left: Ev[]): Ev[][] => left.length ? left.flatMap((e) => orders(left.filter((x) => x !== e)).map((o) => [e, ...o])) : [[]];
    const all = orders(['R1', 'R2', 'W1', 'X']); expect(all).toHaveLength(24);
    for (const order of all) {
      const d = await h.demo({ case: 'D07', policy: { auto: false } }); const [a, b, c] = (await d.all('a', 'b', 'c')) as [any, any, any];
      const plans: any[] = [];
      for (const o of [b, c]) { const i = await a.send('POST', '/invites', { journeyId: a.allocationId }); const id = (await o.send('POST', '/invites/redeem', { code: i.body.code, journeyId: o.allocationId })).body.planId; const p = (await a.get(`/plans/${id}`)).body; plans.push(p); await decide(a, p, 'accept'); await decide(o, p, 'accept'); await approve(d, p); await ready(a, p); }
      let winner = 0, open = [true, true];
      for (const e of order) {
        if (e === 'R1') { const r = await ready(b, plans[0]); if (open[0]) { expect(r.body.committed).toBe(true); winner = 1; open = [false, false]; } else expect(r.status).toBeGreaterThanOrEqual(400); }
        if (e === 'R2') { const r = await ready(c, plans[1]); if (open[1]) { expect(r.body.committed).toBe(true); winner = 2; open = [false, false]; } else expect(r.status).toBeGreaterThanOrEqual(400); }
        if (e === 'W1') { const r = await decide(a, plans[0], 'withdraw'); if (winner === 1) expect(r.body.assistance ?? r.body.code).toBeTruthy(); open[0] = false; }
        if (e === 'X') { h.now += 6 * 60_000; open = [false, false]; }
      }
      const seats = (await Promise.all([a, b, c].map((x) => berth(x)))).flat();
      expect([order.join(), seats]).toEqual([order.join(), winner === 1 ? [2, 1, 3] : winner === 2 ? [3, 2, 1] : [1, 2, 3]]);
    }
  }, 90_000);
  test('accept, decline and expiry racing leave one clear outcome', async () => {
    for (let i = 0; i < 5; i++) {
      const { asha, dev, p } = await pair();
      await Promise.all([decide(asha, p, 'accept'), decide(dev, p, 'accept'), decide(dev, p, 'decline')]);
      const s = (await h.db.query('select state from plans where id=$1', [p.id])).rows[0].state;
      expect(['DECLINED', 'STAFF_REVIEW_PENDING']).toContain(s);
    }
  });
});

describe('D09: the train changes before commit', () => {
  const change = (d: any, c: object) => d.staff.operator.send('POST', `/runs/${d.runId}/changes`, c);
  test('a rename nobody verified retires the plan, even at the last step', async () => {
    const { d, asha, dev, p } = await pair(); await toReady(d, [asha, dev], p); await ready(asha, p);
    expect((await change(d, { type: 'RENAME_COACH', coach: 'coach-1', to: 'F2' })).status).toBe(200);
    expect((await ready(dev, p)).status).toBe(404); expect(await berth(asha)).toEqual([1]);
  });
  test('a change to another coach leaves an unrelated plan alive, after a refresh', async () => {
    const d = await h.demo({ case: 'D01', extraCoach: true }); const [a, b] = await d.all('asha', 'dev'); const p = await loopPlan(d, [a!, b!], [1, 2]);
    await change(d, { type: 'REMOVE_COACH', coach: 'coach-2' });
    expect((await decide(a!, p, 'accept')).body.code).toBe('STALE_SNAPSHOT');
    const q = (await a!.get(`/plans/${p.id}`)).body; expect(q.version).toBe(1);
    expect((await decide(a!, q, 'accept')).body.state).toBe('PARTIALLY_ACCEPTED');
  });
  test('losing membership ends the plan and blocks the rider', async () => {
    const { d, asha, dev, p } = await pair(); await decide(asha, p, 'accept');
    await d.staff.operator.send('POST', `/runs/${d.runId}/memberships/revoke`, { journeyId: dev.allocationId, reason: 'test' });
    expect((await decide(dev, p, 'accept')).body.code).toBe('MEMBERSHIP_REVOKED');
    expect((await asha.get(`/plans/${p.id}`)).body.state).toBe('ENDED');
  });
  test('freezing stops decisions but not reading, and resuming needs the current revision', async () => {
    const { d, asha, p } = await pair(); const op = d.staff.operator;
    await op.send('POST', `/runs/${d.runId}/mode`, { mode: 'FROZEN', seenRunRevision: 1, reason: 'test' });
    expect((await decide(asha, p, 'accept')).body.code).toBe('RUN_FROZEN'); expect((await seat(asha)).ticket.berth).toBe(1);
    expect((await op.send('POST', `/runs/${d.runId}/mode`, { mode: 'OPEN', seenRunRevision: 0, reason: 'x' })).body.code).toBe('STALE_SNAPSHOT');
    await op.send('POST', `/runs/${d.runId}/mode`, { mode: 'OPEN', seenRunRevision: 1, reason: 'ok' });
    expect((await decide(asha, p, 'accept')).status).toBe(200);
  });
});

describe('D12: a handover goes wrong', () => {
  test('one moved, one cannot, one is silent: disputed, not completed, not reversed', async () => {
    const { d, r, p } = await trio(); await toReady(d, r, p); for (const x of r) await ready(x, p);
    const say = (x: any, report: string) => x.send('POST', `/plans/${p.id}/handover-reports`, { report });
    await say(r[0], 'MOVED'); expect((await say(r[1], 'NEEDS_HELP')).body.state).toBe('DISPUTED');
    expect((await say(r[0], 'MOVED')).body.state).toBe('DISPUTED');
    expect(await Promise.all(r.map(berth))).toEqual([[2], [3], [1]]);
    const staff = await d.staff.reviewer.send('POST', `/staff/plans/${p.id}/view`, { reason: 'incident' });
    expect(staff.body.members.map((m: any) => m.report).sort()).toEqual(['MOVED', 'NEEDS_HELP', 'UNKNOWN']);
    expect((await d.staff.moderator.get('/cases')).body.cases.length).toBeGreaterThan(0);
  });
  test('silence past the deadline is a dispute, never a completion', async () => {
    const { d, asha, dev, p } = await pair(); await toReady(d, [asha, dev], p); await ready(asha, p); await ready(dev, p);
    h.now += 16 * 60_000; await h.app.sweep();
    expect((await h.db.query('select state from plans where id=$1', [p.id])).rows[0].state).toBe('DISPUTED');
  });
});

describe('the last checks before a commit, with each earlier check bypassed', () => {
  /** Everything agreed and approved; Dev's readiness is the only thing missing. `sql` then changes the data behind the server's back. */
  const tampered = async (sql: string) => { const x = await pair(); await toReady(x.d, [x.asha, x.dev], x.p); await ready(x.asha, x.p); const n = await h.db.query(sql, [x.d.runId]); expect(n.rowCount).toBeGreaterThan(0); return x; };
  test.each([
    ['another rider lost access', "update memberships set revoked_at=now() where run_id=$1 and allocation_id='alloc-1'"],
    ['another rider’s request changed', "update requests set revision=revision+1 where run_id=$1 and allocation_id='alloc-1'"],
    ['another rider’s request was withdrawn', "update requests set state='WITHDRAWN' where run_id=$1 and allocation_id='alloc-1'"],
    ['a rider already sits somewhere else', "update assignments set resource=replace(resource, '/1', '/5') where run_id=$1 and allocation_id='alloc-1'"],
    ['a contact block appeared (only the separate checker can see this)', "insert into blocks values ($1, 'rider-dev', 'rider-asha')"],
    ['the train changed', 'update runs set revision=revision+1 where id=$1'],
  ])('stops when %s', async (_n, sql) => {
    const { d, dev, p } = await tampered(sql);
    const r = await ready(dev, p); expect(r.status).toBeGreaterThanOrEqual(400);
    expect((await h.db.query('select count(*)::int n from assignments where run_id=$1 and plan_id is not null', [d.runId])).rows[0].n).toBe(0);
    expect((await h.db.query('select state from plans where id=$1', [p.id])).rows[0].state).toBe('STALE');
  });
  test('a commit ends the same rider’s other plans at once', async () => {
    const d = await h.demo({ case: 'D07', policy: { auto: false, review: false } }); const [a, b, c] = (await d.all('a', 'b', 'c')) as [any, any, any]; const plans: any[] = [];
    for (const o of [b, c]) { const i = await a.send('POST', '/invites', { journeyId: a.allocationId }); const id = (await o.send('POST', '/invites/redeem', { code: i.body.code, journeyId: o.allocationId })).body.planId; plans.push((await a.get(`/plans/${id}`)).body); await decide(a, plans.at(-1), 'accept'); await decide(o, plans.at(-1), 'accept'); }
    await ready(a, plans[0]); await ready(b, plans[0]);
    expect((await c.get(`/plans/${plans[1].id}`)).body.state).toBe('ENDED');
  });
  test('a decision waits for a change already in progress, then sees its result', async () => {
    const { d, asha, p } = await pair(); const other = await h.db.connect();
    await other.query('begin'); await other.query("update runs set mode='FROZEN' where id=$1", [d.runId]);
    const waiting = decide(asha, p, 'accept'); await new Promise((r) => setTimeout(r, 300)); await other.query('commit'); other.release();
    expect((await waiting).body.code).toBe('RUN_FROZEN');
  });
  test('someone who lost access is no longer offered to others', async () => {
    const d = await h.demo({ case: 'D01', policy: { auto: false } }); const [asha, dev] = (await d.all('asha', 'dev')) as [any, any]; await wants(asha, 2); await wants(dev, 1);
    expect((await asha.get('/matches')).body.options).toHaveLength(1);
    await d.staff.operator.send('POST', `/runs/${d.runId}/memberships/revoke`, { journeyId: dev.allocationId, reason: 'test' });
    expect((await asha.get('/matches')).body.reason).toBe('NOBODY_COMPATIBLE');
  });
});

describe('the database itself', () => {
  test('INN-4: refuses a double booking even if the program tries one', async () => {
    const { d, asha } = await pair();
    await expect(h.db.query("update assignments set resource=(select resource from assignments where run_id=$1 and allocation_id<>$2 limit 1) where run_id=$1 and allocation_id=$2", [d.runId, asha.allocationId])).rejects.toMatchObject({ code: '23P01' });
  });
  test('F004: a ticket row cannot be edited or removed', async () => {
    const { d } = await pair();
    await expect(h.db.query('update allocations set berth=9 where run_id=$1', [d.runId])).rejects.toThrow(/cannot be changed/);
    await expect(h.db.query('delete from allocations where run_id=$1', [d.runId])).rejects.toThrow(/cannot be changed/);
    await expect(h.db.query('delete from audit')).rejects.toThrow(/cannot be changed/);
  });
  test('a fault at any point of the commit leaves nothing behind', async () => {
    const { d, asha, dev, p } = await pair(); await toReady(d, [asha, dev], p); await ready(asha, p);
    for (const at of ['BEFORE_WRITE', 'AFTER_WRITE', 'AFTER_AUDIT'] as const) {
      h.app.failNextCommit(at);
      expect((await ready(dev, p)).status).toBe(500);
      expect([await berth(asha), await berth(dev)]).toEqual([[1], [2]]);
      expect((await h.db.query("select count(*)::int n from audit where plan_id=$1 and action='COMMIT'", [p.id])).rows[0].n).toBe(0);
    }
    expect((await ready(dev, p)).body.committed).toBe(true);
  });
  test('state survives a restart', async () => {
    const { asha, dev, p } = await pair(); await decide(asha, p, 'accept');
    const { buildApp } = await import('../src/index.ts'); const again = buildApp({ db: h.db, now: () => new Date(h.now) }); await again.ready();
    const r = await again.inject({ method: 'GET', url: `/v1/plans/${p.id}`, headers: { authorization: `Bearer ${dev.token}` } }); expect(r.json().state).toBe('PARTIALLY_ACCEPTED'); await again.close();
  });
});
test('INV-P12: a decline and the search that follows it leave other people’s plans alone', async () => {
  const d = await h.demo({ case: 'D06', policy: { review: false } }); const [a, b, c, e] = (await d.all('a', 'b', 'c', 'd')) as [any, any, any, any];
  const done = await loopPlan(d, [a, c], [1, 3]); for (const r of [a, c]) await decide(r, done, 'accept'); for (const r of [a, c]) await ready(r, done);
  const open = await loopPlan(d, [b, e], [2, 4]); const row = async () => (await h.db.query('select state, version, digest, handover_by from plans where id=$1', [done.id])).rows; const before = await row();
  await decide(b, open, 'decline');
  expect(await row()).toEqual(before); expect((await Promise.all([a, b, c, e].map(berth))).flat()).toEqual([3, 2, 1, 4]);
});
test('after a swap, matching works from the new berths', async () => {
  const d = await h.demo({ case: 'D03', policy: { review: false } }); const [a, b, c] = await d.all('a', 'b', 'c');
  const p = await loopPlan(d, [a!, b!], [1, 2]); for (const r of [a!, b!]) await decide(r, p, 'accept'); for (const r of [a!, b!]) await ready(r, p);
  expect((await wants(b!, 3)).status).toBe(201); expect((await wants(c!, 1)).status).toBe(201);
  const q = await planOf(c!); expect(q.view).toMatchObject({ from: { berth: 3 }, to: { berth: 1 } });
});
