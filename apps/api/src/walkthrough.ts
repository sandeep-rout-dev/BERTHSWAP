/** Plays case D01 through the real server: two riders, a reviewer, and every step in between. */
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { buildApp, migrate } from './index.ts';
import { startLocalPostgres } from './local-postgres.ts';

const local = await startLocalPostgres('dev');
const db = new pg.Pool({ connectionString: local.url });
await migrate(db);
const app = buildApp({ db, now: () => new Date() });
const call = async (token: string | null, method: 'GET' | 'POST', path: string, body?: object, headers: object = {}) => {
  const r = await app.inject({ method, url: `/v1${path}`, headers: { ...(token && { authorization: `Bearer ${token}` }), 'idempotency-key': randomUUID(), ...headers }, ...(body && { payload: body }) });
  if (r.statusCode >= 400) throw new Error(`${method} ${path}: ${r.body}`);
  return r.json();
};
console.log('SIMULATION: made-up trains and riders. Not a railway service.\n');
const demo = await call(null, 'POST', '/demo/sessions', { case: 'D01' });
const people: { name: string; token: string; journeyId: string }[] = [];
for (const who of demo.riders as { label: string; reference: string; code: string }[]) {
  const contact = `demo-${who.label}`;
  await call(null, 'POST', '/auth/otp', { scenario: demo.scenario, contact });
  const { code } = await call(null, 'GET', `/demo/otp-inbox?scenario=${demo.scenario}&contact=${contact}`);
  const { token } = await call(null, 'POST', '/auth/verify', { scenario: demo.scenario, contact, code });
  const { journeyId } = await call(token, 'POST', '/journey-claims', { reference: who.reference, code: who.code });
  people.push({ name: who.label, token, journeyId });
}
const seats = async (when: string) => { const now = []; for (const p of people) { const t = await call(p.token, 'GET', `/journeys/${p.journeyId}/timeline`); now.push(`${p.name}: ticket berth ${t.ticket.berth}, agreed berth ${t.agreed[0].berth}`); } console.log(`${when.padEnd(34)}${now.join(' | ')}`); };
const [asha, dev] = people as [(typeof people)[number], (typeof people)[number]];
await seats('Signed in');
for (const [p, berth] of [[asha, 2], [dev, 1]] as const) await call(p.token, 'POST', '/requests', { journeyId: p.journeyId, wish: { berths: [berth] }, publish: true });
const id = (await call(asha.token, 'GET', '/plans')).plans[0].id;
const plan = await call(asha.token, 'GET', `/plans/${id}`);
console.log(`\nAsha sees: ${plan.view.text[0]}\n`);
const match = { 'if-match': `"${plan.version}"` };
for (const p of [asha, dev]) { const r = await call(p.token, 'POST', `/plans/${id}/decisions`, { decision: 'accept', planDigest: plan.digest, seenRunRevision: plan.runRevision }, match); await seats(`${p.name} accepts (${r.state.toLowerCase().replaceAll('_', ' ')})`.slice(0, 33)); }
await call(demo.staff.reviewer, 'POST', `/reviews/${id}/decision`, { version: plan.version, planDigest: plan.digest, decision: 'APPROVE', reason: 'Walkthrough' });
await seats('Practice reviewer approves');
for (const p of [asha, dev]) { await call(p.token, 'POST', `/plans/${id}/readiness`, { planDigest: plan.digest }, match); await seats(`${p.name} is ready`); }
for (const p of [asha, dev]) await call(p.token, 'POST', `/plans/${id}/handover-reports`, { report: 'MOVED' });
console.log(`\nFinal state: ${(await call(asha.token, 'GET', `/plans/${id}`)).state}. Both berths changed together, and both tickets stayed the same.`);
await app.close();
await db.end();
await local.stop();

