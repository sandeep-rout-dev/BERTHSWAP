import { expect, test } from 'vitest';
import { phone, play, row, type Act } from './offline-play.ts';
import { harness, loopPlan, type Rider } from './harness.ts';

const h = harness(), three = ['accept', 'decline', 'withdraw'] as const;
const start = async () => { const d = await h.demo({ case: 'D01' }), [a, b] = (await d.all('asha', 'dev')) as [Rider, Rider], p = await loopPlan(d, [a, b], [1, 2]); return { p, x: await phone(h, a) }; };

test('a yes whose answer was lost, then no, yes and cancel without a signal: the first yes does not stand', async () => {
  const { p, x } = await start(); x.net.mode = 'LOSE_REPLY'; await x.d.decide(p.id, 'accept'); expect((await row(h, p.id, 'asha'))[0].decision).toBe('ACCEPTED');
  x.net.mode = 'OFF'; await x.d.decide(p.id, 'decline'); await x.d.decide(p.id, 'accept'); expect((await x.d.view()).pending[0]!.label, 'never says that nothing was sent').toBe('CHECKING');
  const phone2 = x.reopen(); await phone2.decide(p.id, 'withdraw'); expect((await phone2.view()).pending, 'the cancellation is kept until the server has it').toHaveLength(1);
  x.net.mode = 'GOOD'; await phone2.sync(); expect((await row(h, p.id, 'asha'))[0].decision).not.toBe('ACCEPTED');
});
test('a yes that the server has, but that the phone could not read back, is not forgotten either', async () => {
  const { p, x } = await start(), real = (x.d as any).send; let cut = false; (x.d as any).send = async (q: any) => { if (cut) throw new Error('cut'); const r = await real(q); if (q.body?.decision === 'accept') cut = true; return r; };
  await x.d.decide(p.id, 'accept'); expect((await x.d.view()).pending[0]!.state).toBe('ACKNOWLEDGED'); for (const c of ['decline', 'accept', 'withdraw'] as const) await x.d.decide(p.id, c); cut = false; (x.d as any).send = real; await x.d.sync(); expect((await row(h, p.id, 'asha'))[0].decision).not.toBe('ACCEPTED');
});
test('a yes stuck in the network, tried again when the server is busy, then cancelled: it cannot take effect later', async () => {
  const { p, x } = await start(), real = (x.d as any).send; let late: (() => Promise<any>) | null = null, busy = false;
  (x.d as any).send = async (q: any) => { if (q.body?.decision === 'accept') { if (!late) { late = () => real(q); throw new Error('stuck'); } if (busy) return { status: 429, body: { code: 'RATE_LIMITED' } }; } return real(q); };
  await x.d.decide(p.id, 'accept'); busy = true; await x.d.sync(); await x.d.decide(p.id, 'withdraw'); await late!(); expect((await row(h, p.id, 'asha'))[0].decision).not.toBe('ACCEPTED');
});
test('a yes that never left the phone is still cancelled without telling the server', async () => { const { p, x } = await start(); x.net.mode = 'OFF'; await x.d.decide(p.id, 'accept'); expect((await x.d.view()).pending[0]!.label).toBe('SAVED_NOT_SENT'); await x.d.decide(p.id, 'withdraw'); expect((await x.d.view()).pending).toEqual([]); x.net.mode = 'GOOD'; await x.d.sync(); expect((await row(h, p.id, 'asha'))[0]).toMatchObject({ decision: null, state: 'PROPOSED' }); });
test.each(['LOSE_REPLY', 'OFF', 'GOOD'] as const)('every order of four choices without a signal, after a yes sent while the connection was %s', async (net) => {
  for (const a of three) for (const b of three) for (const c of three) for (const d of three) await play(h, [net, 'accept', 'OFF', a, b, c, d] as Act[]);
}, 120_000);
