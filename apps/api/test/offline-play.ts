import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { Device, MemoryStore, type Send } from '@berthswap/client';
import { planOf, wants, type H, type Rider } from './harness.ts';

export type Net = 'GOOD' | 'OFF' | 'LOSE_REPLY' | 'TWICE';
/** A phone talking to the real server through a connection the test controls. `skew` is how wrong the phone's clock is. */
export async function phone(h: H, r: Rider, skew = 0) {
  const net = { mode: 'GOOD' as Net };
  const send: Send = async (q) => {
    if (net.mode === 'OFF') throw new Error('offline');
    const go = () => h.app.inject({ method: q.method, url: `/v1${q.path}`, headers: { ...(q.token && { authorization: `Bearer ${q.token}` }), ...q.headers }, ...(q.body !== undefined && { payload: q.body as object }) });
    if (net.mode === 'TWICE') await go();
    const x = await go();
    if (net.mode === 'LOSE_REPLY' && q.method !== 'GET') throw new Error('reply lost');
    return { status: x.statusCode, body: x.body ? x.json() : null, serverTime: Date.parse(String(x.headers['x-server-time'])) };
  };
  const store = new MemoryStore();
  const make = () => new Device({ store, send, now: () => h.now + skew, newId: () => randomUUID() });
  const d = make(); await d.signIn(r.token); await d.sync();
  return { d, net, reopen: make };
}
export const row = async (h: H, id: string, who: string) => (await h.db.query('select m.decision, p.version, p.state from plan_members m join plans p on p.id=m.plan_id and p.version=m.version where p.id=$1 and m.holder=$2 order by p.version', [id, `rider-${who}`])).rows;

export type Act = 'accept' | 'withdraw' | 'decline' | 'sync' | 'revise' | 'expire' | 'reopen' | Net;
/**
 * Runs a list of events against the real server and checks what must always be true.
 * `mine` is what the rider last asked for, for the version they were looking at.
 */
export async function play(h: H, acts: Act[]) {
  const d = await h.demo({ case: 'D08', policy: { auto: false } }); const [a, b, c] = (await d.all('a', 'b', 'c')) as [Rider, Rider, Rider];
  await wants(a, 2, 3); await wants(b, 1); await wants(c, 1); await d.staff.operator.send('POST', `/runs/${d.runId}/match`, {});
  const p = await planOf(a); let next = p.view.to.berth === 2 ? c : b; const x = await phone(h, a, 5 * 60_000); let ph = x.d;
  const pressed = new Set<number>(); let cancelled = false; const story: string[] = [];
  const check = async (final: boolean) => {
    const rows = await row(h, p.id, 'a'), view = await ph.view(), where = `${acts.join(' ')} | ${story.join(' ')}`;
    for (const r of rows) if (r.decision === 'ACCEPTED') expect([where, 'accepted only what was pressed', pressed.has(r.version)]).toEqual([where, 'accepted only what was pressed', true]);
    for (const i of view.pending) if (i.action === 'accept' && i.state === 'ACKNOWLEDGED') expect([where, 'claimed only what the server has', rows.find((r) => r.version === i.version)?.decision]).toEqual([where, 'claimed only what the server has', expect.stringMatching(/ACCEPTED|WITHDRAWN/)]);
    if (final) {
      expect([where, 'nothing left in doubt', view.pending.filter((i) => ['NOT_SENT', 'SENDING', 'UNKNOWN'].includes(i.state)).length]).toEqual([where, 'nothing left in doubt', 0]);
      const last = rows.at(-1)!; if (cancelled && last.decision === 'ACCEPTED' && !['EXPIRED', 'STALE', 'DECLINED', 'WITHDRAWN', 'REJECTED'].includes(last.state)) expect([where, 'a cancelled acceptance does not stand']).toEqual([]);
    }
  };
  for (const act of acts) {
    story.push(act);
    if (act === 'GOOD' || act === 'OFF' || act === 'LOSE_REPLY' || act === 'TWICE') x.net.mode = act;
    else if (act === 'sync') await ph.sync();
    else if (act === 'reopen') ph = x.reopen();
    else if (act === 'expire') h.now += 31 * 60_000;
    else if (act === 'revise') { const now = (await a.get(`/plans/${p.id}`)).body; if (now.state !== 'ENDED') { const r = await d.staff.reviewer.send('POST', `/reviews/${p.id}/decision`, { version: now.version, planDigest: now.digest, decision: 'SUGGEST', reason: 'x', participants: [a.allocationId, next.allocationId] }); if (r.status === 200) next = next === b ? c : b; } }
    else { const seen = (await ph.view()).plans.find((q) => q.id === p.id); const r = await ph.decide(p.id, act); if (r.ok && act === 'accept') { pressed.add(seen!.version); cancelled = false; } if (r.ok && act !== 'accept') cancelled = true; }
    await check(false);
  }
  x.net.mode = 'GOOD'; await ph.sync(); await ph.sync(); story.push('(back online)'); await check(true);
}

export const orders = <T,>(l: T[]): T[][] => (l.length ? l.flatMap((e, i) => orders(l.filter((_, k) => k !== i)).map((o) => [e, ...o])) : [[]]);
export const FIVE: Act[] = ['accept', 'withdraw', 'revise', 'sync', 'expire'];
