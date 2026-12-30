import { describe, expect, test } from 'vitest';
import { approve, decide, harness, loopPlan, planOf, ready, wants, type Demo, type Rider } from './harness.ts';

const h = harness();
const pair = async (input: object = {}) => { const d = await h.demo({ case: 'D01', ...input }); const [asha, dev] = await d.all('asha', 'dev') as [Rider, Rider]; return { d, asha, dev }; };
const trio = async () => { const d = await h.demo({ case: 'D02', policy: { maxLoop: 3 } }), r = await d.all('a', 'b', 'c') as [Rider, Rider, Rider]; return { d, r, p: await loopPlan(d, r, [1, 2, 3]) }; };
const desk = async (who: Rider) => (await who.get('/staff/desk')).body.items as any[];
const all = async (riders: Rider[], p: any) => { for (const x of riders) await decide(x, p, 'accept'); };

describe('Who may do what (F074)', () => {
  test('each new staff route answers only its own roles, and looks missing to everybody else', async () => {
    const { d, asha, dev } = await pair(); const p = await loopPlan(d, [asha, dev], [1, 2]); const { operator, reviewer, moderator, auditor } = d.staff;
    const c = (await asha.send('POST', '/reports', { kind: 'OTHER', text: 'x' })).body.caseId;
    const routes: [string, string, object | undefined, Rider[]][] = [
      ['GET', '/staff/desk', undefined, [reviewer, moderator, operator, auditor]], ['POST', `/staff/desk/${p.id}`, { action: 'TAKE' }, [reviewer]], ['POST', `/staff/desk/${c}`, { action: 'TAKE' }, [moderator]],
      ['POST', `/staff/desk/${c}/notes`, { text: 'x' }, [moderator]], ['GET', `/staff/desk/${p.id}/history`, undefined, [reviewer]], ['GET', `/staff/desk/${c}/history`, undefined, [moderator]],
      ['POST', `/staff/plans/${p.id}/view`, { reason: 'check' }, [reviewer]], ['POST', `/staff/plans/${p.id}/dry`, { participants: ['alloc-1', 'alloc-2'] }, [reviewer]],
      ['GET', '/staff/coach', undefined, [reviewer, operator]], ['GET', '/staff/results', undefined, [operator]], ['POST', `/staff/cases/${c}/export`, { reason: 'copy' }, [moderator]],
    ];
    for (const [method, path, body, allowed] of routes) for (const who of [asha, operator, reviewer, moderator, auditor]) {
      const r = method === 'GET' ? await who.get(path) : await who.send('POST', path, body);
      expect([who.name, path, r.status < 300 ? 'yes' : r.status]).toEqual([who.name, path, allowed.includes(who) ? 'yes' : 404]);
    }
  });
  test('staff of one demo cannot reach another', async () => {
    const one = await pair(), two = await pair(); const p = await loopPlan(one.d, [one.asha, one.dev], [1, 2]);
    for (const x of [await two.d.staff.reviewer.send('POST', `/staff/plans/${p.id}/view`, { reason: 'check' }), await two.d.staff.reviewer.send('POST', `/staff/desk/${p.id}/notes`, { text: 'x' }), await two.d.staff.reviewer.get(`/staff/desk/${p.id}/history`)]) expect(x.status).toBe(404);
  });
});

describe('Queues (F076)', () => {
  test('a plan is waiting for review, with its age and deadline, until it is decided', async () => {
    const { d, asha, dev } = await pair(); const p = await loopPlan(d, [asha, dev], [1, 2]);
    expect(await desk(d.staff.reviewer)).toEqual([]);
    await all([asha, dev], p); h.now += 3 * 60_000;
    expect(await desk(d.staff.reviewer)).toMatchObject([{ ref: p.id, kind: 'REVIEW', minutes: 3, minutesLeft: 27, owner: null, notes: 0 }]);
    // Work that is still open cannot be put away.
    expect((await d.staff.reviewer.send('POST', `/staff/desk/${p.id}`, { action: 'DONE' })).status).toBe(404); expect(await desk(d.staff.reviewer)).toHaveLength(1);
    await approve(d, p); expect((await desk(d.staff.reviewer)).filter((x) => x.kind === 'REVIEW')).toEqual([]);
  });
  test('offers about to end, silence after a swap, trouble and a changed train each have their own kind', async () => {
    const { d, asha, dev } = await pair(); let p = await loopPlan(d, [asha, dev], [1, 2]);
    h.now += 26 * 60_000; expect((await desk(d.staff.reviewer)).map((x) => x.kind)).toEqual(['ENDING']);
    await all([asha, dev], p); await approve(d, p); for (const x of [asha, dev]) await ready(x, p);
    await asha.send('POST', `/plans/${p.id}/handover-reports`, { report: 'MOVED' });
    expect(await desk(d.staff.reviewer)).toMatchObject([{ kind: 'NO_REPORT', missing: 1 }]);
    await dev.send('POST', `/plans/${p.id}/handover-reports`, { report: 'NEEDS_HELP' });
    expect((await desk(d.staff.reviewer)).map((x) => x.kind)).toEqual(['TROUBLE']); expect((await desk(d.staff.moderator)).map((x) => x.kind)).toEqual(['TROUBLE']);
    const two = await pair(); p = await loopPlan(two.d, [two.asha, two.dev], [1, 2]);
    await two.d.staff.operator.send('POST', `/runs/${two.d.runId}/changes`, { type: 'RENAME_COACH', coach: 'coach-1', to: 'F2' });
    expect(await desk(two.d.staff.reviewer)).toMatchObject([{ ref: p.id, kind: 'TRAIN_CHANGED' }]);
    await two.d.staff.reviewer.send('POST', `/staff/desk/${p.id}`, { action: 'DONE' }); expect(await desk(two.d.staff.reviewer)).toEqual([]);
  });
  test('a plan that a rider ended by changing their request is nobody’s work', async () => {
    const { d, asha, dev } = await pair(); await loopPlan(d, [asha, dev], [1, 2]); const [q] = (await asha.get('/requests')).body.requests;
    await asha.send('PATCH', `/requests/${q.id}`, { revision: q.revision, action: 'WITHDRAW' }); expect((await planOf(dev)).state).toBe('ENDED'); expect(await desk(d.staff.reviewer)).toEqual([]);
  });
  test('an item can be taken, passed on and annotated; notes stay as written, and nobody takes it from someone else', async () => {
    const { d, asha, dev } = await pair(); const p = await loopPlan(d, [asha, dev], [1, 2]); await all([asha, dev], p); await approve(d, p); for (const x of [asha, dev]) await ready(x, p); await dev.send('POST', `/plans/${p.id}/handover-reports`, { report: 'NEEDS_HELP' });
    const [item] = await desk(d.staff.moderator); const take = (who: Rider, action: string) => who.send('POST', `/staff/desk/${item.ref}`, { action });
    expect((await take(d.staff.moderator, 'TAKE')).status).toBe(200); expect((await desk(d.staff.moderator))[0].owner).toBe('staff-moderator');
    await d.staff.moderator.send('POST', `/staff/desk/${item.ref}/notes`, { text: 'Asked both to stay put' });
    const seen = (await d.staff.moderator.get(`/staff/desk/${item.ref}/history`)).body.entries; expect(seen).toContainEqual(expect.objectContaining({ kind: 'NOTE', by: 'staff-moderator', text: 'Asked both to stay put' }));
    await expect(h.db.query("update desk_notes set text='x' where run_id=$1", [d.runId])).rejects.toThrow(/cannot be changed/);
    await take(d.staff.moderator, 'RELEASE'); expect((await desk(d.staff.moderator))[0].owner).toBeNull();
    await h.db.query("insert into desk (run_id, ref, owner) values ($1,$2,'staff-other') on conflict (run_id, ref) do update set owner='staff-other'", [d.runId, item.ref]);
    expect((await take(d.staff.moderator, 'TAKE')).status).toBe(409);
  });
  test('the history never names a rider', async () => {
    const { d, asha, dev } = await pair(); const p = await loopPlan(d, [asha, dev], [1, 2]); await all([asha, dev], p);
    const text = JSON.stringify((await d.staff.reviewer.get(`/staff/desk/${p.id}/history`)).body); expect(text).toContain('ACCEPT'); expect(text).not.toMatch(/demo-asha|demo-dev|rider-|DEMO-0/);
  });
});

describe('Comparing and deciding (F077, F078)', () => {
  const open = (d: Demo, p: any) => d.staff.reviewer.send('POST', `/staff/plans/${p.id}/view`, { reason: 'review queue' });
  test('shows ticket, now and after for every stretch, with no collision for a good plan', async () => {
    const { d, p } = await trio(); const { body } = await open(d, p);
    expect(body.stops).toHaveLength(5); expect(body.berths).toHaveLength(3); expect(body.problems).toEqual([]);
    for (const b of body.berths) { expect(b.legs).toHaveLength(4); for (const l of b.legs) { expect(l.ticket).toHaveLength(1); expect(l.now).toEqual(l.ticket); expect(l.after).toHaveLength(1); expect(l.after).not.toEqual(l.now); expect(l.collision).toBe(false); } }
    expect(new Set(body.members.map((m: any) => m.label)).size).toBe(3); expect(JSON.stringify(body)).not.toMatch(/rider-|DEMO-0/);
  });
  test('shows someone who gets on later, and marks a collision and its reason', async () => {
    const { d, asha, dev } = await pair(); const p = await loopPlan(d, [asha, dev], [1, 2]); await all([asha, dev], p);
    // Behind the server's back, so that the check has something to find.
    await h.db.query("update assignments set resource=replace(resource, '/2', '/3') where run_id=$1 and allocation_id='alloc-2'", [d.runId]);
    const { body } = await open(d, p); expect(body.problems).toContain('SEATING');
    const r = await approve(d, p); expect(r.status).toBe(409); expect(r.body.code).toBe('STALE_SNAPSHOT'); expect((await desk(d.staff.reviewer))[0].kind).toBe('REVIEW');
    const later = await h.demo({ case: 'D04', policy: { auto: false } }); const coach = (await later.staff.reviewer.get('/staff/coach')).body, two = coach.coaches[0].berths.find((b: any) => b.berth === 2);
    expect(two.legs).toEqual(['TAKEN', 'TAKEN', 'TAKEN', 'TAKEN']); expect(two.changesAt).toEqual([2]);
  });
  test('in a busy coach the comparison agrees with a separate count, stop by stop, and shows who gets on later', async () => {
    const { body: made } = await h.call(null, 'POST', '/demo/sessions', { seed: 'staff', riders: 60, policy: { auto: false } }), person = (k: string) => h.person(k, made.staff[k]);
    for (const [i, e] of made.riders.entries()) {
      const token = await h.signIn(made.scenario, `demo-n${i}`), c = await h.call(token, 'POST', '/journey-claims', { reference: e.reference, code: e.code }, { 'idempotency-key': `claim-key-${i}` }), r = h.person(e.label, token, c.body.journeyId), t = (await r.get(`/journeys/${r.allocationId}/timeline`)).body;
      if (t.eligibility.eligible) await r.send('POST', '/requests', { journeyId: r.allocationId, publish: true, wish: { berth: { kinds: ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'].filter((k) => k !== t.ticket.kind), level: 'REQUIRED' } } });
    }
    await person('operator').send('POST', `/runs/${made.runId}/match`, {});
    const { rows: plans } = await h.db.query('select id, body from plans where run_id=$1', [made.runId]), { rows: seats } = await h.db.query('select a.allocation_id as id, a.resource, lower(a.legs) as board, upper(a.legs) as alight from assignments a where run_id=$1 and not shared', [made.runId]);
    let later = 0; expect(plans.length).toBeGreaterThan(3);
    for (const { id, body } of plans) {
      const v = (await person('reviewer').send('POST', `/staff/plans/${id}/view`, { reason: 'check' })).body, moves = body.swaps.flatMap((x: any) => x.moves), goes = new Map(moves.map((m: any) => [m.allocationId, m.to])), names = new Map(v.members.map((m: any) => [m.journeyId, m.label]));
      const places = [...new Set(moves.flatMap((m: any) => [m.from, m.to]))] as string[]; expect(v.berths.map((b: any) => b.berth).sort((x: number, y: number) => x - y)).toEqual(places.map((p) => Number(p.split('/')[2])).sort((x, y) => x - y));
      for (const b of v.berths) for (const [leg, l] of b.legs.entries()) {
        const at = places.find((p) => Number(p.split('/')[2]) === b.berth)!, here = (where: (s: any) => unknown) => seats.filter((s) => s.board <= leg && leg < s.alight && where(s) === at), label = (s: any) => names.get(s.id) ?? 'Someone else';
        expect(l.now).toEqual(here((s) => s.resource).map(label)); const next = here((s) => goes.get(s.id) ?? s.resource); expect(l.after).toEqual(next.map(label)); expect(l.collision).toBe(false); expect(l.getsOn).toEqual(next.filter((s) => leg > 0 && s.board === leg).map(label)); later += l.getsOn.includes('Someone else') ? 1 : 0;
      }
    }
    expect(later).toBeGreaterThan(0);
    // A reviewer may only rearrange the riders of the plan in front of them.
    const [one, two] = plans, others = two.body.swaps[0].participants; expect((await person('reviewer').send('POST', `/staff/plans/${two.id}/dry`, { participants: others })).body.possible).toBe(true); expect((await person('reviewer').send('POST', `/staff/plans/${one.id}/dry`, { participants: others })).body).toEqual({ possible: false });
    // People who already have a suggestion are not counted again.
    expect((await person('operator').get('/staff/results')).body.asking).toBeLessThan((await person('operator').get('/staff/coach')).body.asking);
  });
  test('two people sent to one berth are marked and cannot be approved', async () => {
    const { d, asha, dev } = await pair(); const p = await loopPlan(d, [asha, dev], [1, 2]); await all([asha, dev], p);
    await h.db.query("update plans set body=jsonb_set(body, '{swaps,0,moves,1,to}', body #> '{swaps,0,moves,0,to}') where id=$1", [p.id]);
    const { body } = await open(d, p); expect(body.berths.some((b: any) => b.legs.every((l: any) => l.collision))).toBe(true); expect(body.problems.length).toBeGreaterThan(0); expect((await approve(d, p)).status).toBe(409);
  });
  test('someone who lost access stops the plan', async () => {
    const { d, asha, dev } = await pair(); const p = await loopPlan(d, [asha, dev], [1, 2]); await all([asha, dev], p); await h.db.query("update memberships set revoked_at=now() where run_id=$1 and allocation_id='alloc-2'", [d.runId]);
    expect((await open(d, p)).body.problems).toEqual(['MEMBERSHIP']); expect((await approve(d, p)).body.code).toBe('STALE_SNAPSHOT');
  });
  test('trying another combination changes nothing; suggesting it starts consent again', async () => {
    const d = await h.demo({ case: 'D08' }), [a, b, c] = await d.all('a', 'b', 'c') as [Rider, Rider, Rider]; await wants(b, 1); await wants(a, 2, 3); await wants(c, 1); const p = await planOf(a); await decide(a, p, 'accept');
    const view = (await open(d, p)).body, other = p.view.to.berth === 2 ? c : b; expect(view.alternatives).toContainEqual(expect.objectContaining({ participants: expect.arrayContaining([a.allocationId, other.allocationId]) }));
    const participants = [a.allocationId, other.allocationId], dry = await d.staff.reviewer.send('POST', `/staff/plans/${p.id}/dry`, { participants }); expect(dry.body).toMatchObject({ possible: true, people: 2 });
    expect((await planOf(a)).version).toBe(1); expect((await d.staff.reviewer.send('POST', `/staff/plans/${p.id}/dry`, { participants: [b.allocationId, c.allocationId] })).body).toEqual({ possible: false });
    await d.staff.operator.send('POST', `/runs/${d.runId}/mode`, { mode: 'PAUSED', seenRunRevision: 1, reason: 'test' });
    const suggest = () => d.staff.reviewer.send('POST', `/reviews/${p.id}/decision`, { version: 1, planDigest: p.digest, decision: 'SUGGEST', reason: 'Shorter walk', participants });
    expect((await suggest()).body.code).toBe('RUN_FROZEN'); await d.staff.operator.send('POST', `/runs/${d.runId}/mode`, { mode: 'OPEN', seenRunRevision: 1, reason: 'test' });
    expect((await suggest()).body.version).toBe(2); expect((await a.get(`/plans/${p.id}`)).body.myDecision).toBeNull();
  });
  test('an old version cannot be approved', async () => { const { d, asha, dev } = await pair(); const p = await loopPlan(d, [asha, dev], [1, 2]); await all([asha, dev], p); expect((await approve(d, p, { version: 2 })).body.code).toBe('PLAN_CHANGED'); expect((await approve(d, p, { planDigest: '0'.repeat(64) })).body.code).toBe('PLAN_CHANGED'); });
});

describe('The coach and the results (F183)', () => {
  test('free, taken and shared berths, open plans and how far consent is', async () => {
    const { d, asha, dev } = await pair(); const p = await loopPlan(d, [asha, dev], [1, 2]); await decide(asha, p, 'accept'); const { body } = await d.staff.operator.get('/staff/coach');
    const berths = body.coaches[0].berths; expect(berths[0].legs).toEqual(['TAKEN', 'TAKEN', 'TAKEN', 'TAKEN']); expect(berths[4].legs).toEqual(['FREE', 'FREE', 'FREE', 'FREE']);
    expect(body.plans).toMatchObject([{ id: p.id, state: 'PARTIALLY_ACCEPTED', agreed: 1, people: 2 }]); expect(body.asking).toBe(2); expect(JSON.stringify(body)).not.toMatch(/alloc-|rider-|DEMO-0/);
  });
  test('a preview of the best choice proposes nothing', async () => {
    const { d, asha, dev } = await pair({ policy: { auto: false } }); await wants(asha, 2); await wants(dev, 1);
    expect((await d.staff.operator.get('/staff/results')).body).toMatchObject({ asking: 2, helped: 2, swaps: [{ people: 2, better: 2 }], proven: true }); expect(await planOf(asha)).toBeNull();
  });
});

describe('Pausing and freezing (F079)', () => {
  test('tickets and reports stay open, nothing new is matched, and resuming needs the present train', async () => {
    const { d, asha, dev } = await pair(); const mode = (m: string, seenRunRevision: number) => d.staff.operator.send('POST', `/runs/${d.runId}/mode`, { mode: m, seenRunRevision, reason: 'test' });
    await mode('FROZEN', 1); expect((await asha.get(`/journeys/${asha.allocationId}/timeline`)).status).toBe(200); expect((await asha.send('POST', '/reports', { kind: 'OTHER', text: 'x' })).status).toBe(201);
    await wants(asha, 2); await wants(dev, 1); expect(await planOf(asha)).toBeNull();
    await d.staff.operator.send('POST', `/runs/${d.runId}/changes`, { type: 'DELAY', fromCall: 1, minutes: 10 }); expect((await mode('OPEN', 1)).body.code).toBe('STALE_SNAPSHOT');
    const now = (await d.staff.operator.get('/staff/desk')).body.run; expect(now).toMatchObject({ mode: 'FROZEN', revision: 2 }); expect((await mode('OPEN', now.revision)).status).toBe(200);
  });
});

describe('Cases (F080)', () => {
  const report = async () => { const x = await pair(); const { caseId, number } = (await x.asha.send('POST', '/reports', { kind: 'COERCION', text: 'Asha here, call 9876543210 or a@b.example about DEMO-000001' })).body; return { ...x, caseId, number }; };
  const close = (d: Demo, id: string, note = 'Spoken to') => d.staff.moderator.send('POST', `/cases/${id}/resolve`, { note });
  test('the rider and the moderator see the same number; the moderator never sees who it is', async () => {
    const { d, asha, number } = await report(); expect(number).toMatch(/^DC-[0-9A-F]{8}$/);
    expect((await asha.get('/cases')).body.cases[0].number).toBe(number); const seen = (await d.staff.moderator.get('/cases')).body.cases[0]; expect(seen.number).toBe(number); expect(JSON.stringify(seen)).not.toMatch(/rider-/);
  });
  test('a closed case can be appealed once, by its own rider, and closed again', async () => {
    const { d, asha, dev, caseId } = await report(); const appeal = (r: Rider) => r.send('POST', `/cases/${caseId}/appeal`, { text: 'It went on' });
    expect((await appeal(asha)).status).toBe(404); await close(d, caseId); expect((await appeal(dev)).status).toBe(404); expect((await appeal(asha)).body.state).toBe('APPEALED');
    expect(await desk(d.staff.moderator)).toMatchObject([{ kind: 'APPEAL' }]); expect((await d.staff.moderator.get('/cases')).body.cases[0].appeal).toBe('It went on');
    await close(d, caseId, 'Looked again'); expect((await asha.get('/cases')).body.cases[0]).toMatchObject({ state: 'RESOLVED', note: 'Looked again', canAppeal: false }); expect((await appeal(asha)).status).toBe(404); expect((await close(d, caseId)).status).toBe(404);
  });
  test('the copy holds what happened and nothing that identifies anyone, and making it is recorded', async () => {
    const { d, caseId } = await report(); await d.staff.moderator.send('POST', `/staff/desk/${caseId}/notes`, { text: 'Rang +91 98765 43210' }); await close(d, caseId, 'Wrote to a@b.example');
    const { body } = await d.staff.moderator.send('POST', `/staff/cases/${caseId}/export`, { reason: 'Handing over' }); const text = JSON.stringify(body);
    expect(text).toContain('[removed]'); expect(text).toContain('RESOLVE_CASE'); expect(text).not.toMatch(/9876|43210|b\.example|DEMO-0|rider-|alloc-|demo-asha/);
    expect(JSON.stringify((await d.staff.auditor.get('/audit')).body)).toContain('Handing over');
  });
  test('D12: staff see three separate reports; closing it never moves anyone back', async () => {
    const { d, r, p } = await trio(); await all(r, p); await approve(d, p); for (const x of r) await ready(x, p); const say = (x: Rider, report: string) => x.send('POST', `/plans/${p.id}/handover-reports`, { report });
    await say(r[0], 'MOVED'); await say(r[1], 'NEEDS_HELP'); const c = (await d.staff.moderator.get('/cases')).body.cases[0]; expect(c.plan).toEqual({ state: 'DISPUTED', reports: ['MOVED', 'NEEDS_HELP', 'UNKNOWN'] });
    const seats = () => h.db.query('select allocation_id, resource from assignments where run_id=$1 order by 1', [d.runId]).then((x) => x.rows); const before = await seats();
    await close(d, c.id, 'Guard helped them'); expect(await seats()).toEqual(before); expect((await r[0].get(`/plans/${p.id}`)).body.state).toBe('DISPUTED'); expect(await desk(d.staff.moderator)).toEqual([]); expect(await desk(d.staff.reviewer)).toEqual([]);
  });
});
