/** Case D08 on the real server: a rider accepts without a connection, and the plan changes meanwhile. */
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { Device, MemoryStore, WORDS, type Send } from '@berthswap/client';
import { buildApp, migrate } from './index.ts';
import { startLocalPostgres } from './local-postgres.ts';

const local = await startLocalPostgres('dev');
const db = new pg.Pool({ connectionString: local.url });
await migrate(db);
const app = buildApp({ db, now: () => new Date() });
const net = { up: true };
const send: Send = async (q) => {
  if (!net.up) throw new Error('no connection');
  const r = await app.inject({ method: q.method, url: `/v1${q.path}`, headers: { ...(q.token && { authorization: `Bearer ${q.token}` }), ...q.headers }, ...(q.body !== undefined && { payload: q.body as object }) });
  return { status: r.statusCode, body: r.body ? r.json() : null, serverTime: Date.parse(String(r.headers['x-server-time'])) };
};
const call = async (token: string | null, method: 'GET' | 'POST', path: string, body?: object) => { const r = await send({ method, path, token, headers: { 'idempotency-key': randomUUID() }, body }); if (r.status >= 400) throw new Error(`${path}: ${JSON.stringify(r.body)}`); return r.body as any; };

console.log('SIMULATION: made-up trains and riders. Not a railway service.\n');
const demo = await call(null, 'POST', '/demo/sessions', { case: 'D08' });
const people: Record<string, { token: string; journeyId: string }> = {};
for (const w of demo.riders as { label: string; reference: string; code: string }[]) {
  const contact = `demo-${w.label}`;
  await call(null, 'POST', '/auth/otp', { scenario: demo.scenario, contact });
  const { code } = await call(null, 'GET', `/demo/otp-inbox?scenario=${demo.scenario}&contact=${contact}`);
  const { token } = await call(null, 'POST', '/auth/verify', { scenario: demo.scenario, contact, code });
  people[w.label] = { token, journeyId: (await call(token, 'POST', '/journey-claims', { reference: w.reference, code: w.code })).journeyId };
}
const { a, b, c } = people as { a: { token: string; journeyId: string }; b: typeof a; c: typeof a };
for (const [p, berths] of [[b, [1]], [a, [2, 3]], [c, [1]]] as const) await call(p.token, 'POST', '/requests', { journeyId: p.journeyId, wish: { berths }, publish: true });

const phone = new Device({ store: new MemoryStore(), send, now: () => Date.now(), newId: () => randomUUID() });
await phone.signIn(a.token);
await phone.sync();
const show = async (step: string) => { const v = await phone.view(), p = v.plans[0] as any, i = v.pending[0]; console.log(`${step}\n   ${v.online ? 'online ' : 'OFFLINE'}  plan version ${p.version}, new berth ${p.view.to.berth}, server has your answer: ${p.myDecision === 'ACCEPTED' ? 'yes' : 'no'}${i ? `\n   your saved choice: ${WORDS[i.label].en}` : ''}\n`); };
const plan = (await phone.view()).plans[0]!;
await show('1. The rider opens the plan.');
net.up = false;
await phone.decide(plan.id, 'accept');
await show('2. The train enters a tunnel. The rider presses Accept.');
const other = (plan as any).view.to.berth === 2 ? c : b;
await (async () => { net.up = true; await call(demo.staff.reviewer, 'POST', `/reviews/${plan.id}/decision`, { version: plan.version, planDigest: plan.digest, decision: 'SUGGEST', reason: 'Demonstration', participants: [a.journeyId, other.journeyId] }); net.up = false; })();
await show('3. Meanwhile a practice reviewer changes the plan. The phone cannot know yet.');
net.up = true;
await phone.sync();
await show('4. The connection returns. The old acceptance is not used for the new plan.');
await phone.decide(plan.id, 'accept');
await show('5. The rider looks at the new plan and accepts it.');
await app.close();
await db.end();
await local.stop();
