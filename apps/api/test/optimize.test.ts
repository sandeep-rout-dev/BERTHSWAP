import { describe, expect, test } from 'vitest';
import { approve, decide, harness, planOf, ready, wants, type Demo, type Rider } from './harness.ts';

const h = harness();
const op = (d: Demo) => d.staff.operator;
const run = async (d: Demo) => (await op(d).send('POST', '/staff/optimize', {})).body;
const manual = (c: string, more: object = {}) => h.demo({ case: c, policy: { auto: false, maxLoop: 4, ...more } });
/** D03: a pair that looks good, and a circle of four that helps more people. */
async function d03() { const d = await manual('D03'), [a, b, c, e, f] = await d.all('a', 'b', 'c', 'd', 'e') as [Rider, Rider, Rider, Rider, Rider]; await wants(a, 2, 3); await wants(b, 1); await wants(c, 4); await wants(e, 5); await wants(f, 1); return { d, all: [a, b, c, e, f] as const }; }
const count = async (d: Demo) => (await h.db.query('select count(*)::int as n from plans where run_id=$1', [d.runId])).rows[0].n as number;

describe('Optimize a coach (F184)', () => {
  test('goes through every step, proves the best set, passes the separate checker, and asks nobody', async () => {
    const { d } = await d03(), r = await run(d);
    expect(r).toMatchObject({ simulated: true, sent: false, stale: false, seated: 5, berths: 8, asking: 5, candidates: { 2: 1, 3: 0, 4: 1, complete: true }, best: { helped: 4, most: 4, proven: true }, checker: { agrees: true, problems: [] }, pairsOnly: 2 });
    expect(r.exchanges).toBe(6); expect(r.swaps).toHaveLength(1); expect(r.swaps[0]).toMatchObject({ people: 4, better: 4, tied: null }); expect(r.swaps[0].moves.map((m: any) => [m.from, m.to]).sort()).toEqual([[1, 3], [3, 4], [4, 5], [5, 1]]); expect(r.others).toMatchObject([{ people: 2, better: 2 }]);
    expect(await count(d)).toBe(0); expect(JSON.stringify(r)).not.toMatch(/rider-|alloc-|DEMO-0/);
  });
  test('sending asks the riders; the steps then follow consent, review and the change', async () => {
    const { d, all: [a, b, c, e, f] } = await d03(), { id } = await run(d), look = async () => (await op(d).get(`/staff/optimize/${id}`)).body.progress, circle = [a, c, e, f];
    expect(await look()).toBeNull(); const sent = await op(d).send('POST', `/staff/optimize/${id}/send`, {}); expect(sent.body).toEqual({ plans: 1 }); expect(await look()).toEqual({ plans: 1, people: 4, agreed: 0, waitingReview: 0, approved: 0, changed: 0, ended: 0 });
    const p = await planOf(a); for (const r of circle.slice(0, 3)) await decide(r, p, 'accept'); expect(await look()).toMatchObject({ agreed: 3, waitingReview: 0, changed: 0 }); await decide(f, p, 'accept'); expect(await look()).toMatchObject({ agreed: 4, waitingReview: 1 });
    await approve(d, p); expect(await look()).toMatchObject({ approved: 1, waitingReview: 0, changed: 0 }); for (const r of circle) await ready(r, p); expect(await look()).toMatchObject({ approved: 1, changed: 1 }); expect(await planOf(b)).toBeNull();
    expect((await op(d).send('POST', `/staff/optimize/${id}/send`, {})).status).toBe(409); expect(await count(d)).toBe(1);
  });
  test('an answer that no longer fits cannot be sent', async () => {
    const changes: ((d: Demo, all: readonly Rider[]) => Promise<unknown>)[] = [
      (_d, [, b]) => b!.get('/requests').then((x) => b!.send('PATCH', `/requests/${x.body.requests[0].id}`, { revision: x.body.requests[0].revision, action: 'PAUSE' })),
      (_d, [a]) => a!.send('POST', '/me/preferences', { journeyId: a!.allocationId, approaches: 'NONE' }),
      (d) => op(d).send('POST', `/runs/${d.runId}/changes`, { type: 'DELAY', fromCall: 1, minutes: 5 }),
      (d) => h.db.query("insert into blocks values ($1,'rider-a','rider-d')", [d.runId]),
    ];
    for (const change of changes) { const { d, all } = await d03(), { id } = await run(d); await change(d, all); expect((await op(d).get(`/staff/optimize/${id}`)).body.stale).toBe(true); expect((await op(d).send('POST', `/staff/optimize/${id}/send`, {})).body.code).toBe('STALE_SNAPSHOT'); expect(await count(d)).toBe(0); }
    const { d } = await d03(), { id } = await run(d); h.now += 10 * 60_000; expect((await op(d).get(`/staff/optimize/${id}`)).body.stale).toBe(false);
    await op(d).send('POST', `/runs/${d.runId}/mode`, { mode: 'PAUSED', seenRunRevision: 1, reason: 'x' }); expect((await op(d).send('POST', `/staff/optimize/${id}/send`, {})).body.code).toBe('RUN_FROZEN');
  });
  test('an answer is sent once, even if its offers ran out, and never if the saved copy was altered', async () => {
    const one = await d03(), { id } = await run(one.d); await op(one.d).send('POST', `/staff/optimize/${id}/send`, {}); h.now += 31 * 60_000; await h.app.sweep(); expect((await planOf(one.all[0])).state).toBe('ENDED'); expect((await op(one.d).send('POST', `/staff/optimize/${id}/send`, {})).body.code).toBe('STALE_SNAPSHOT'); expect(await count(one.d)).toBe(1);
    const two = await d03(), x = await run(two.d); await h.db.query("update optimizations set body=jsonb_set(body, '{certificate,score,improved}', '5') where id=$1", [x.id]); expect((await op(two.d).send('POST', `/staff/optimize/${x.id}/send`, {})).status).toBe(404); expect(await count(two.d)).toBe(0);
  });
  test('respects the longest circle this demo allows, and says so when nothing helps', async () => {
    const d = await manual('D02', { maxLoop: 2 }), [a, b, c] = await d.all('a', 'b', 'c') as [Rider, Rider, Rider]; await wants(a, 2); await wants(b, 3); await wants(c, 1);
    const r = await run(d); expect(r).toMatchObject({ longest: 2, best: { helped: 0, proven: true }, swaps: [], candidates: { 2: 0, 3: 0, 4: 0 } }); expect((await op(d).send('POST', `/staff/optimize/${r.id}/send`, {})).status).toBe(404);
  });
  test('swaps for a group are shown as tied together and sent as one plan', async () => {
    const d = await manual('D06'), [a, b, c, e] = await d.all('a', 'b', 'c', 'd') as [Rider, Rider, Rider, Rider], { body: { id: party } } = await a.send('POST', '/parties', { journeyId: a.allocationId, goals: ['SAME_BAY'], allOrNone: true }), { body: { code } } = await a.send('POST', `/parties/${party}/invites`, {}); await b.send('POST', '/invites/redeem', { code, journeyId: b.allocationId });
    await wants(a, 3); await wants(b, 4); await wants(c, 1); await wants(e, 2); const r = await run(d); expect(r.swaps.map((x: any) => x.tied)).toEqual([0, 0]); expect((await op(d).send('POST', `/staff/optimize/${r.id}/send`, {})).body).toEqual({ plans: 1 }); expect((await planOf(a)).view.people).toBe(4);
    expect((await op(d).send('POST', `/staff/optimize/${r.id}/explain`, { list: 'SWAPS', index: 0 })).body).toMatchObject({ possible: false, tied: true });
  });
  test('only the operator, and only of this demo', async () => {
    const one = await d03(), two = await d03(), { id } = await run(one.d); for (const who of [one.all[0], one.d.staff.reviewer, one.d.staff.moderator, one.d.staff.auditor]) { expect((await who.send('POST', '/staff/optimize', {})).status).toBe(404); expect((await who.get(`/staff/optimize/${id}`)).status).toBe(404); expect((await who.send('POST', `/staff/optimize/${id}/send`, {})).status).toBe(404); } expect((await op(two.d).get(`/staff/optimize/${id}`)).status).toBe(404); expect((await op(two.d).send('POST', `/staff/optimize/${id}/send`, {})).status).toBe(404);
    expect(JSON.stringify((await one.d.staff.auditor.get('/audit')).body)).toContain('OPTIMIZE');
  });
});

describe('Why this choice (F089)', () => {
  test('forcing the swap that was left out shows what it would cost', async () => {
    const { d } = await d03(), { id } = await run(d), why = async (list: string, index: number) => (await op(d).send('POST', `/staff/optimize/${id}/explain`, { list, index }));
    expect((await why('OTHERS', 0)).body).toEqual({ possible: true, tied: false, helpedBest: 4, helpedForced: 2, fewerPeople: 2, sharedBerths: [1], proven: true }); expect((await why('SWAPS', 0)).body).toMatchObject({ possible: true, fewerPeople: 0 }); expect((await why('OTHERS', 9)).status).toBe(404); expect(await count(d)).toBe(0);
  });
});

describe('Repairing a broken plan (F183, 7.7)', () => {
  const repair = (d: Demo, id: string) => d.staff.reviewer.send('POST', `/staff/plans/${id}/repair`, {}), send = (d: Demo, id: string, mark: string) => d.staff.reviewer.send('POST', `/staff/plans/${id}/repair/send`, { mark });
  /** The circle of four was sent, and one of them said no. */
  async function broken() { const x = await d03(), { id } = await run(x.d); await op(x.d).send('POST', `/staff/optimize/${id}/send`, {}); const p = await planOf(x.all[0]); await decide(x.all[0], p, 'accept'); await decide(x.all[3], p, 'decline'); return { ...x, p }; }
  test('finds what is still possible for the riders who are left, and asks each of them afresh', async () => {
    const { d, all: [a, b], p } = await broken(); expect((await d.staff.reviewer.get('/staff/desk')).body.items).toMatchObject([{ ref: p.id, kind: 'BROKEN' }]);
    const r = (await repair(d, p.id)).body; h.now += 1000; expect(r).toMatchObject({ possible: true, swaps: [{ people: 2, better: 2 }], untouched: 0 }); expect(await count(d)).toBe(1); expect(JSON.stringify(r)).not.toMatch(/rider-|alloc-/);
    expect((await send(d, p.id, r.mark)).body).toEqual({ plans: 1 }); const q = await planOf(a); expect(q.id).not.toBe(p.id); expect(q).toMatchObject({ state: 'PROPOSED', myDecision: null }); expect((await planOf(b)).id).toBe(q.id); expect((await a.get(`/plans/${p.id}`)).body.state).toBe('ENDED');
    expect((await send(d, p.id, r.mark)).status).toBe(409); expect((await d.staff.reviewer.get('/staff/desk')).body.items).toEqual([]); expect(JSON.stringify((await d.staff.reviewer.get(`/staff/desk/${p.id}/history`)).body)).toContain('REPAIR');
  });
  test('looks beyond direct neighbours, but not at riders with no connection', async () => {
    // The pair breaks. The circle that is left reaches someone who shares no exchange with either of them.
    const { d, all: [a, b] } = await d03(); await a.send('POST', '/matches/ask', { journeyId: a.allocationId, berth: 2 }); const p = await planOf(a); await decide(b, p, 'decline'); expect((await repair(d, p.id)).body).toMatchObject({ possible: true, helped: 4, swaps: [{ people: 4 }] });
    // Two pairs that have nothing to do with each other. When one breaks, the other is not proposed as its repair.
    const x = await manual('D06'), [w, y, u, v] = await x.all('a', 'b', 'c', 'd') as [Rider, Rider, Rider, Rider]; await wants(w, 2); await wants(y, 1); await wants(u, 4); await wants(v, 3); await w.send('POST', '/matches/ask', { journeyId: w.allocationId, berth: 2 }); const q = await planOf(w); await decide(y, q, 'decline'); expect((await repair(x, q.id)).body).toEqual({ possible: false, reason: 'NOTHING_LEFT', untouched: 0 });
  });
  test('never offers someone the berth they just refused, and leaves unrelated plans alone', async () => {
    const d = await h.demo({ seed: 'repair', riders: 60, policy: { auto: false, maxLoop: 3 } }) as Demo & { riders?: never }, { rows } = await h.db.query('select id, berth from allocations where run_id=$1 order by id', [d.runId]); expect(rows.length).toBeGreaterThan(20);
    const people: Rider[] = []; for (const { id } of rows) { const token = await h.signIn(d.scenario, `demo-${id}`); const holder = (await h.db.query('select holder from allocations where run_id=$1 and id=$2', [d.runId, id])).rows[0].holder; await h.db.query('insert into memberships (run_id, allocation_id, holder) values ($1,$2,$3) on conflict do nothing', [d.runId, id, holder]); await h.db.query("update sessions set holder=$2 where run_id=$1 and actor like $3", [d.runId, holder, `demo-${id}:%`]); const r = h.person(id, token, id), t = (await r.get(`/journeys/${id}/timeline`)).body; if (t.eligibility.eligible && (await r.send('POST', '/requests', { journeyId: id, publish: true, wish: { berth: { kinds: ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'].filter((k) => k !== t.ticket.kind), level: 'REQUIRED' } } })).status === 201) people.push(r); }
    const { id, others } = await run(d), gains = others.map((x: any) => x.better); expect(others).toHaveLength(8); expect(gains).toEqual([...gains].sort((x, y) => y - x)); expect(gains[0]).toBe(3); await op(d).send('POST', `/staff/optimize/${id}/send`, {}); const plans = () => h.db.query("select id, version, state, digest from plans where run_id=$1 order by created_at, id", [d.runId]).then((x) => x.rows), before = await plans(); expect(before.length).toBeGreaterThan(3);
    const who = (await h.db.query('select allocation_id from plan_members where plan_id=$1 order by 1', [before[0].id])).rows.map((x) => x.allocation_id), no = people.find((r) => r.name === who[0])!, p = (await no.get(`/plans/${before[0].id}`)).body; await decide(no, p, 'decline');
    const r = (await repair(d, p.id)).body; expect(r.untouched).toBe(before.length - 1); if (r.possible) { await send(d, p.id, r.mark); const q = await planOf(no); if (q.id !== p.id && q.view) expect(q.view.to.berth).not.toBe(p.view.to.berth); } expect((await plans()).filter((x) => x.id !== p.id && before.some((y) => y.id === x.id))).toEqual(before.filter((x) => x.id !== p.id));
  }, 90_000);
  test('says so when nothing is left, refuses a repair that is out of date, and never touches a plan that is open or agreed', async () => {
    const d = await manual('D01'), [a, b] = await d.all('asha', 'dev') as [Rider, Rider]; await wants(a, 2); await wants(b, 1); const o = await run(d); await op(d).send('POST', `/staff/optimize/${o.id}/send`, {}); const p = await planOf(a); expect((await repair(d, p.id)).status).toBe(404); await decide(b, p, 'decline'); expect((await repair(d, p.id)).body).toEqual({ possible: false, reason: 'NOTHING_LEFT', untouched: 0 });
    await d.staff.reviewer.send('POST', `/staff/desk/${p.id}`, { action: 'DONE' }); expect((await d.staff.reviewer.get('/staff/desk')).body.items).toEqual([]);
    // The same swap is still possible, but it rests on a request that was changed since the reviewer looked.
    const z = await broken(), seen = (await repair(z.d, z.p.id)).body, was = (await z.all[1].get('/requests')).body.requests[0]; await z.all[1].send('PATCH', `/requests/${was.id}`, { revision: was.revision, action: 'EDIT', wish: { berths: [1, 6] } }); expect((await repair(z.d, z.p.id)).body.possible).toBe(true); expect((await send(z.d, z.p.id, seen.mark)).body.code).toBe('STALE_SNAPSHOT');
    const x = await broken(), r = (await repair(x.d, x.p.id)).body, q = (await x.all[1].get('/requests')).body.requests[0]; await x.all[1].send('PATCH', `/requests/${q.id}`, { revision: q.revision, action: 'PAUSE' }); expect((await send(x.d, x.p.id, r.mark)).body.code).toBe('STALE_SNAPSHOT'); expect((await x.d.staff.operator.send('POST', `/staff/plans/${x.p.id}/repair`, {})).status).toBe(404);
  });
});
