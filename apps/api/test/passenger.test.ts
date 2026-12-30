import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { decide, harness, planOf, ready, wants, type Demo, type Rider } from './harness.ts';

const h = harness();
/** A coach of 72 where many people ask, with automatic matching off so that the board has something to show. */
async function busyCoach(n = 14): Promise<{ d: Demo; riders: Rider[] }> {
  const { body } = await h.call(null, 'POST', '/demo/sessions', { seed: 'board', riders: 60, policy: { auto: false } });
  const riders: Rider[] = [];
  for (const e of body.riders) {
    if (riders.length === n) break;
    const token = await h.signIn(body.scenario, `demo-${e.label.toLowerCase().replaceAll(/[^a-z0-9]/g, '')}`);
    const c = await h.call(token, 'POST', '/journey-claims', { reference: e.reference, code: e.code }, { 'idempotency-key': randomUUID() });
    const r = h.person(e.label, token, c.body.journeyId);
    const t = (await r.get(`/journeys/${r.allocationId}/timeline`)).body;
    if (!t.eligibility.eligible) continue;
    const kinds = ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'].filter((k) => k !== t.ticket.kind);
    const x = await r.send('POST', '/requests', { journeyId: r.allocationId, wish: { berth: { kinds, level: 'REQUIRED' } }, publish: true });
    if (x.status === 201) riders.push(r);
  }
  return { d: { runId: body.runId, scenario: body.scenario, staff: Object.fromEntries(Object.entries(body.staff).map(([k, t]) => [k, h.person(k, t as string)])) } as unknown as Demo, riders };
}
const search = (r: Rider, b: object = {}) => r.send('POST', '/board/search', { journeyId: r.allocationId, sort: 'RECENT', ...b });

describe('The board', () => {
  test('shows coarse posts only, never who or which berth', async () => {
    const { riders } = await busyCoach();
    const { status, body } = await search(riders[0]!);
    expect(status).toBe(201);
    expect(body.few).toBe(false);
    expect(body.posts.length).toBeGreaterThan(2);
    for (const p of body.posts) expect(Object.keys(p).sort()).toEqual(['age', 'fits', 'kind', 'part', 'post', 'sameJourney']);
    const all = JSON.stringify(body);
    for (const r of riders) { expect(all).not.toContain(r.allocationId); expect(all).not.toContain(`rider-${r.name}`); }
  });
  test('pages never skip or repeat while requests change underneath', async () => {
    const { riders } = await busyCoach(26);
    const first = (await search(riders[0]!)).body;
    expect(first.more).toBe(true);
    for (const r of riders.slice(1, 9)) { const q = (await r.get('/requests')).body.requests[0]; await r.send('PATCH', `/requests/${q.id}`, { revision: q.revision, action: 'PAUSE' }); }
    const second = (await riders[0]!.get(`/board/${first.snapshot}?page=1`)).body;
    const ids = [...first.posts, ...second.posts].map((p: { post: string }) => p.post);
    expect(new Set(ids).size).toBe(ids.length);
    expect(second.more || ids.length === first.total).toBe(true);
  });
  test('fewer than three posts are never listed, whatever the filter', async () => {
    const { riders } = await busyCoach();
    let few = 0;
    for (const kind of ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER']) for (const part of ['FRONT', 'MIDDLE', 'REAR']) {
      const { body } = await search(riders[1]!, { kind, part });
      if (body.few) { few++; expect(body.posts).toEqual([]); expect(body.total).toBeNull(); } else expect(body.posts.length).toBeGreaterThan(2);
      expect(body.posts.every((p: any) => p.kind === kind && p.part === part)).toBe(true);
    }
    expect(few).toBeGreaterThan(0);
  });
  test('“same journey” means the same start and the same end', async () => {
    const { riders } = await busyCoach(26);
    const trips = new Map<string, string>();
    for (const r of riders) { const t = (await r.get(`/journeys/${r.allocationId}/timeline`)).body.ticket; trips.set(r.name, JSON.stringify([t.from, t.to])); }
    const same = (r: Rider) => riders.filter((x) => x !== r && trips.get(x.name) === trips.get(r.name)).length;
    const me = riders.find((r) => same(r) >= 3 && same(r) < riders.length - 1)!, { body } = await search(me, { sameJourney: true });
    expect(body.total).toBe(same(me)); expect(body.posts.every((p: any) => p.sameJourney)).toBe(true);
  });
  test('someone else cannot open my search, and it ends after five minutes', async () => {
    const { riders } = await busyCoach();
    const { body } = await search(riders[0]!);
    expect((await riders[1]!.get(`/board/${body.snapshot}?page=0`)).status).toBe(404);
    expect((await riders[0]!.get(`/board/${body.snapshot}?page=0`)).status).toBe(200);
    h.now += 5 * 60_000;
    expect((await riders[0]!.get(`/board/${body.snapshot}?page=0`)).status).toBe(404);
  });
  test('asking uses the same rules as every other route', async () => {
    const { riders } = await busyCoach(26);
    let fits = 0, not = 0;
    for (const r of riders.slice(0, 8)) {
      const { body } = await search(r, { sort: 'FIT' });
      if (body.few || await planOf(r)) continue;
      const p = body.posts[0], x = await r.send('POST', '/board/ask', { journeyId: r.allocationId, snapshot: body.snapshot, post: p.post });
      if (p.fits) { fits++; expect(x.status).toBe(201); expect((await r.get(`/plans/${x.body.planId}`)).body).toMatchObject({ state: 'PROPOSED', myDecision: null }); }
      const bad = body.posts.find((q: any) => !q.fits);
      if (bad) { not++; expect((await r.send('POST', '/board/ask', { journeyId: r.allocationId, snapshot: body.snapshot, post: bad.post })).status).toBe(404); }
    }
    expect(fits).toBeGreaterThan(0);
    expect(not).toBeGreaterThan(0);
  });
  test('people who blocked each other, opted out or paused are not on it', async () => {
    const { riders, d } = await busyCoach();
    const before = (await search(riders[0]!)).body.total;
    await riders[1]!.send('POST', '/me/preferences', { journeyId: riders[1]!.allocationId, approaches: 'NONE' });
    const q = (await riders[2]!.get('/requests')).body.requests[0];
    await riders[2]!.send('PATCH', `/requests/${q.id}`, { revision: q.revision, action: 'PAUSE' });
    const holder = (id: string) => h.db.query('select holder from memberships where run_id=$1 and allocation_id=$2', [d.runId, id]).then((r) => r.rows[0].holder);
    await h.db.query('insert into blocks values ($1,$2,$3)', [d.runId, await holder(riders[3]!.allocationId), await holder(riders[0]!.allocationId)]);
    const same = (await search(riders[0]!)).body.total;
    expect(before - same).toBe(3);
  });
});

describe('Choosing one of the possible swaps', () => {
  test('asks the people in it, and only them', async () => {
    const d = await h.demo({ case: 'D01', policy: { auto: false } });
    const [asha, dev] = await d.all('asha', 'dev') as [Rider, Rider];
    await wants(asha, 2); await wants(dev, 1);
    const choice = (await asha.get(`/matches?journey=${asha.allocationId}`)).body.options[0];
    const x = await asha.send('POST', '/matches/ask', { journeyId: asha.allocationId, berth: choice.to.berth });
    expect(x.status).toBe(201);
    expect((await planOf(dev)).id).toBe(x.body.planId);
    expect((await asha.send('POST', '/matches/ask', { journeyId: asha.allocationId, berth: choice.to.berth })).status).toBe(404);
  });
  test('never offers a bigger circle than this demo allows', async () => {
    for (const [maxLoop, status] of [[2, 404], [3, 201]] as const) {
      const d = await h.demo({ case: 'D02', policy: { auto: false, maxLoop } }), [a, b, c] = await d.all('a', 'b', 'c') as [Rider, Rider, Rider];
      await wants(a, 2); await wants(b, 3); await wants(c, 1);
      expect((await a.send('POST', '/matches/ask', { journeyId: a.allocationId, berth: 2 })).status).toBe(status);
    }
  });
  test('refuses a berth that no valid swap reaches, a paused train and another rider’s journey', async () => {
    const d = await h.demo({ case: 'D01', policy: { auto: false } });
    const [asha, dev] = await d.all('asha', 'dev') as [Rider, Rider];
    await wants(asha, 2); await wants(dev, 1);
    expect((await asha.send('POST', '/matches/ask', { journeyId: asha.allocationId, berth: 5 })).status).toBe(404);
    expect((await asha.send('POST', '/matches/ask', { journeyId: dev.allocationId, berth: 2 })).status).toBe(404);
    expect((await asha.get(`/matches?journey=${dev.allocationId}`)).status).toBe(404);
    await d.staff.operator.send('POST', `/runs/${d.runId}/mode`, { mode: 'PAUSED', seenRunRevision: 1, reason: 'test' });
    expect((await asha.send('POST', '/matches/ask', { journeyId: asha.allocationId, berth: 2 })).body.code).toBe('RUN_FROZEN');
  });
});

describe('The handover words', () => {
  test.each([['MOVED', 'COMPLETED'], ['NEEDS_HELP', 'DISPUTED']])('stop working once the handover is over: %s', async (said, state) => {
    const d = await h.demo({ case: 'D01', policy: { review: false } }), [asha, dev] = await d.all('asha', 'dev') as [Rider, Rider];
    await wants(asha, 2); await wants(dev, 1); const p = await planOf(asha);
    for (const r of [asha, dev]) await decide(r, p, 'accept');
    for (const r of [asha, dev]) await ready(r, p);
    expect((await planOf(asha)).handover).toMatchObject({ phrase: expect.any(String), code: expect.stringMatching(/^\d{4}$/) });
    for (const r of [asha, dev]) await r.send('POST', `/plans/${p.id}/handover-reports`, { report: said });
    const after = await planOf(asha);
    expect(after.state).toBe(state); expect(after.handover.myReport).toBe(said); expect(after.handover).not.toHaveProperty('phrase'); expect(after.handover).not.toHaveProperty('code');
  });
});

describe('Watches and alerts', () => {
  test('a rider sees and stops only their own watches', async () => {
    const d = await h.demo({ case: 'D01', policy: { auto: false } });
    const [asha, dev] = await d.all('asha', 'dev') as [Rider, Rider];
    const { body: { id } } = await asha.send('POST', '/watches', { journeyId: asha.allocationId, wish: { berths: [2] } });
    expect((await asha.get('/watches')).body.watches).toMatchObject([{ id, wish: { berths: [2] }, state: 'WATCHING' }]);
    expect((await dev.get('/watches')).body.watches).toEqual([]);
    expect((await dev.send('DELETE', `/watches/${id}`)).status).toBe(404);
    expect((await asha.send('DELETE', `/watches/${id}`)).status).toBe(200);
    expect((await asha.get('/watches')).body.watches).toEqual([]);
  });
  test('alert settings hold on every device of the same rider', async () => {
    const d = await h.demo({ case: 'D01' });
    const phone = await d.rider('asha');
    expect((await phone.get('/me/journeys')).body.journeys[0].alerts).toEqual({ mode: 'ALL', quiet: null });
    const quiet = { from: 22 * 60, to: 7 * 60 };
    expect((await phone.send('POST', '/me/alerts', { journeyId: phone.allocationId, mode: 'DIGEST', quiet })).status).toBe(200);
    const tablet = await d.rider('asha');
    expect((await tablet.get('/me/journeys')).body.journeys[0].alerts).toEqual({ mode: 'DIGEST', quiet });
    expect((await phone.send('POST', '/me/alerts', { journeyId: phone.allocationId, mode: 'ALL', quiet: { from: 0, to: 1440 } })).status).toBe(400);
  });
  test('clearing the inbox leaves every decision as it was', async () => {
    const d = await h.demo({ case: 'D01' });
    const [asha, dev] = await d.all('asha', 'dev') as [Rider, Rider];
    await wants(asha, 2); await wants(dev, 1);
    const before = await planOf(asha);
    expect((await asha.get('/inbox')).body.items.length).toBe(1);
    await asha.send('POST', '/inbox/clear', {});
    expect((await asha.get('/inbox')).body.items).toEqual([]);
    expect((await dev.get('/inbox')).body.items.length).toBe(1);
    expect(await planOf(asha)).toEqual(before);
    expect(before.review).toBe(true);
  });
});
