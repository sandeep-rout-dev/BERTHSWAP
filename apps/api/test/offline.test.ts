import { describe, expect, test } from 'vitest';
import { phone, row } from './offline-play.ts';
import { approve, decide, harness, loopPlan, planOf, ready, wants, type Rider } from './harness.ts';

const h = harness();
describe('on the real server', () => {
  test('D08: accept version 3 offline with a slow clock; version 4 needs a new decision', async () => {
    const d = await h.demo({ case: 'D08' }); const [a, b, c] = (await d.all('a', 'b', 'c')) as [Rider, Rider, Rider];
    await wants(b, 1); await wants(a, 2, 3); await wants(c, 1); const p = await planOf(a); const other = p.view.to.berth === 2 ? c : b, first = other === c ? b : c;
    const suggest = (v: any, o: Rider) => d.staff.reviewer.send('POST', `/reviews/${p.id}/decision`, { version: v.version, planDigest: v.digest, decision: 'SUGGEST', reason: 'x', participants: [a.allocationId, o.allocationId] });
    let v = p; for (const o of [other, first]) { expect((await suggest(v, o)).status).toBe(200); v = (await a.get(`/plans/${p.id}`)).body; }
    expect(v.version).toBe(3);
    const { d: ph, net } = await phone(h, a, -20 * 60_000); net.mode = 'OFF';
    expect(await ph.decide(p.id, 'accept')).toMatchObject({ ok: true });
    expect((await suggest(v, other)).body.version).toBe(4);
    net.mode = 'GOOD'; await ph.sync(); const view = await ph.view();
    expect(view.pending[0]).toMatchObject({ state: 'REFUSED', reason: 'PLAN_CHANGED' }); expect(view.plans[0]).toMatchObject({ version: 4, myDecision: null, canAccept: true }); expect(view.plans[0]!.changedFields).toContain('to');
    expect((await row(h, p.id, 'a')).map((x) => x.decision)).toEqual([null, null, null, null]);
    expect(await ph.decide(p.id, 'accept')).toMatchObject({ ok: true }); expect((await row(h, p.id, 'a')).at(-1)).toMatchObject({ version: 4, decision: 'ACCEPTED' });
  });
  test('an acceptance saved offline that arrives after the deadline changes nothing', async () => {
    const d = await h.demo({ case: 'D01' }); const [a, b] = (await d.all('asha', 'dev')) as [Rider, Rider]; const p = await loopPlan(d, [a, b], [1, 2]); const x = await phone(h, a); x.net.mode = 'OFF'; await x.d.decide(p.id, 'accept');
    h.now = Date.parse(p.expiresAt) + 1000; x.net.mode = 'GOOD'; await x.d.sync(); expect((await x.d.view()).pending[0]).toMatchObject({ state: 'REFUSED', reason: 'EXPIRED' }); expect((await row(h, p.id, 'asha'))[0].decision).toBeNull();
  });
  test('an acceptance stuck in the network cannot take effect after a cancellation or a revision', async () => {
    for (const then of ['withdraw', 'revise'] as const) {
      const d = await h.demo({ case: 'D08' }); const [a, b, c] = (await d.all('a', 'b', 'c')) as [Rider, Rider, Rider]; await wants(b, 1); await wants(a, 2, 3); await wants(c, 1); const p = await planOf(a);
      const x = await phone(h, a); let late: (() => Promise<unknown>) | null = null; const real = (x.d as any).send; (x.d as any).send = async (q: any) => { if (!late && q.body?.decision === 'accept') { late = () => real(q); throw new Error('stuck'); } return real(q); };
      await x.d.decide(p.id, 'accept'); expect((await x.d.view()).pending[0]!.state).toBe('UNKNOWN');
      if (then === 'withdraw') await x.d.decide(p.id, 'withdraw');
      else await d.staff.reviewer.send('POST', `/reviews/${p.id}/decision`, { version: 1, planDigest: p.digest, decision: 'SUGGEST', reason: 'x', participants: [a.allocationId, (p.view.to.berth === 2 ? c : b).allocationId] });
      const r: any = await late!(); expect(r.status).toBeGreaterThanOrEqual(400); expect((await row(h, p.id, 'a')).some((v) => v.decision === 'ACCEPTED')).toBe(false);
    }
  });
  test('two phones for one rider agree in the end', async () => {
    const d = await h.demo({ case: 'D01' }); const [a, b] = (await d.all('asha', 'dev')) as [Rider, Rider]; const p = await loopPlan(d, [a, b], [1, 2]); const one = await phone(h, a), two = await phone(h, a);
    one.net.mode = 'OFF'; await one.d.decide(p.id, 'accept'); await two.d.decide(p.id, 'decline'); one.net.mode = 'GOOD'; await one.d.sync();
    expect((await one.d.view()).pending[0]).toMatchObject({ state: 'REFUSED', reason: 'ENDED' }); expect((await row(h, p.id, 'asha'))[0]).toMatchObject({ decision: 'DECLINED', state: 'DECLINED' });
  });
  test('losing the answer to the last readiness never commits twice and is found out on the next look', async () => {
    const d = await h.demo({ case: 'D01' }); const [a, b] = (await d.all('asha', 'dev')) as [Rider, Rider]; const p = await loopPlan(d, [a, b], [1, 2]); for (const r of [a, b]) await decide(r, p, 'accept'); await approve(d, p); await ready(b, p);
    const x = await phone(h, a); let n = 0; const real = (x.d as any).send; (x.d as any).send = async (q: any) => { if (q.path.endsWith('/readiness')) { n++; await real(q); throw new Error('lost'); } return real(q); };
    expect(await x.d.ready(p.id)).toEqual({ ok: false, why: 'UNKNOWN' }); await x.d.sync(); expect((await x.d.view()).plans[0]!.state).toBe('HANDOVER_PENDING'); expect(n).toBe(1);
    expect((await h.db.query("select count(*)::int n from audit where plan_id=$1 and action='COMMIT'", [p.id])).rows[0].n).toBe(1);
  });
  test('a withdrawal saved offline that arrives after the change was agreed opens help', async () => {
    const d = await h.demo({ case: 'D01', policy: { review: false } }); const [a, b] = (await d.all('asha', 'dev')) as [Rider, Rider]; const p = await loopPlan(d, [a, b], [1, 2]); for (const r of [a, b]) await decide(r, p, 'accept'); await ready(a, p);
    const x = await phone(h, a); x.net.mode = 'OFF'; await x.d.decide(p.id, 'withdraw'); await ready(b, p); x.net.mode = 'GOOD'; await x.d.sync(); expect((await x.d.view()).plans[0]!.state).toBe('DISPUTED');
  });
});
