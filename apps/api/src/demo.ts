import { randomUUID } from 'node:crypto';
import { DEMO_REFERENCE, buildTimeline, initialAssignments, parseChart, type ChartInput } from '@berthswap/domain';
import { CASES, DEFAULT_PARAMS, generateWorld } from '@berthswap/simulator';
import { DEFAULT_POLICY, audit, later, secret, sha, shortCode, transaction, type Policy, type Role, type World } from './core.ts';
import { Refusal, refuse, type Reply } from './errors.ts';

const SESSION_HOURS = 12, DEMO_HOURS = 48;

/** Creates an isolated demo train. Whoever creates it receives the staff links and the riders' demo codes, once. */
export async function createDemo(w: World, b: { seed?: string; riders?: number; case?: string; extraCoach?: boolean; policy?: Partial<Policy> }): Promise<Reply> {
  let chart: ChartInput;
  if (b.case) {
    const c = CASES.find((x) => x.id === b.case);
    if (!c) throw new Refusal('NOT_AVAILABLE');
    chart = structuredClone(c.charts[0]!.chart);
    if (b.extraCoach) chart.coaches = [...chart.coaches, { ...chart.coaches[0]!, physicalId: 'coach-2', displayName: 'F9' }];
  } else {
    const world = generateWorld({ ...DEFAULT_PARAMS, seed: b.seed ?? randomUUID(), riders: b.riders ?? 40 });
    if (!world.ok) throw new Refusal('BAD_REQUEST');
    chart = world.value.chart;
  }
  const parsed = parseChart(chart);
  const timeline = parsed.ok ? buildTimeline(parsed.value) : parsed;
  if (!parsed.ok || !timeline.ok) throw new Refusal('NOT_AVAILABLE');
  const id = randomUUID(), now = w.now();
  const riders = chart.allocations.map((a) => ({ label: a.holder.slice(6), reference: a.bookingReference, code: shortCode('KEY-'), id: a.id }));
  const staff = Object.fromEntries((['operator', 'reviewer', 'moderator', 'auditor'] as const).map((r) => [r, secret()]));
  await transaction(w.db, async (tx) => {
    await tx.query('insert into runs (id, seed, revision, policy, created_at, last_active_at, ends_at) values ($1,$2,$3,$4,$5,$5,$6)', [id, b.case ?? b.seed ?? 'random', chart.sourceRevision, { ...DEFAULT_POLICY, ...b.policy }, now, later(now, DEMO_HOURS * 60)]);
    await tx.query('insert into run_charts values ($1,$2,$3)', [id, chart.sourceRevision, chart]);
    for (const a of chart.allocations) await tx.query('insert into allocations values ($1,$2,$3,$4,$5,$6,int4range($7,$8),$9)', [id, a.id, a.holder, a.bookingReference, a.coachId, a.berthNumber, a.board, a.alight, a.status]);
    const seats = initialAssignments(timeline.value);
    for (const a of chart.allocations) {
      const mine = seats.filter((s) => s.allocationId === a.id);
      if (mine.length) await tx.query('insert into assignments (run_id, allocation_id, holder, resource, legs, shared) values ($1,$2,$3,$4,int4range($5,$6),$7)', [id, a.id, a.holder, mine[0]!.resource, a.board, a.alight, a.status === 'RAC']);
    }
    for (const r of riders) await tx.query('insert into entitlements values ($1,$2,$3)', [id, r.id, sha(r.code)]);
    for (const [role, token] of Object.entries(staff)) await tx.query('insert into sessions values ($1,$2,$3,$4,null,$5)', [sha(token), id, role as Role, `staff-${role}`, later(now, SESSION_HOURS * 60)]);
    await audit(tx, w, id, 'server', 'CREATE_DEMO', { case: b.case ?? null, riders: riders.length });
  });
  return { status: 201, body: { simulated: true, scenario: id, runId: id, staff, riders: riders.map(({ label, reference, code }) => ({ label, reference, code })) } };
}

export async function sendCode(w: World, b: { scenario: string; contact: string }): Promise<Reply> {
  const code = String(Math.floor(100_000 + (parseInt(sha(secret()).slice(0, 8), 16) % 900_000)));
  await w.db.query('insert into otps (run_id, contact, code, expires_at) select id, $2, $3, $4 from runs where id=$1 on conflict (run_id, contact) do update set code=excluded.code, expires_at=excluded.expires_at, tries=0', [b.scenario, b.contact, code, later(w.now(), 5)]);
  return { status: 202, body: { simulated: true, note: 'The code is in the practice inbox. Nothing was sent to a real phone.' } };
}
export async function readCode(w: World, scenario: string, contact: string): Promise<Reply> {
  const { rows: [r] } = await w.db.query('select code from otps where run_id=$1 and contact=$2 and expires_at > $3', [scenario, contact, w.now()]);
  return r ? { status: 200, body: { simulated: true, code: r.code } } : refuse('NOT_AVAILABLE');
}
export async function verifyCode(w: World, b: { scenario: string; contact: string; code: string }): Promise<Reply> {
  return transaction(w.db, async (tx) => {
    const { rows: [r] } = await tx.query('update otps set tries=tries+1 where run_id=$1 and contact=$2 returning code, expires_at, tries', [b.scenario, b.contact]);
    if (!r) return refuse('NOT_AVAILABLE');
    if (r.tries > 5) return refuse('RATE_LIMITED');
    if (r.code !== b.code || r.expires_at <= w.now()) return refuse('NOT_AVAILABLE');
    await tx.query('delete from otps where run_id=$1 and contact=$2', [b.scenario, b.contact]);
    const token = secret(), expires = later(w.now(), SESSION_HOURS * 60);
    await tx.query("insert into sessions values ($1,$2,'passenger',$3,null,$4)", [sha(token), b.scenario, `${b.contact}:${randomUUID()}`, expires]);
    return { status: 201, body: { token, expiresAt: expires.toISOString(), simulated: true } };
  });
}
export const looksSynthetic = (reference: string) => DEMO_REFERENCE.test(reference);
