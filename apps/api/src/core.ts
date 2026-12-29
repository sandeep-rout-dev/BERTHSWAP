import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import type pg from 'pg';
import type { ChartInput } from '@berthswap/domain';
import { Refusal, refuse, type Reply } from './errors.ts';

export type Tx = pg.PoolClient;
export type Role = 'passenger' | 'reviewer' | 'moderator' | 'operator' | 'auditor';
export interface Session { readonly runId: string; readonly role: Role; readonly actor: string; readonly holder: string | null }
export interface Policy {
  /** A practice reviewer checks each plan. A demo rule, not a railway one. */
  readonly review: boolean;
  readonly maxLoop: 2 | 3 | 4; readonly auto: boolean; readonly maxApproaches: number;
  readonly planMinutes: number; readonly readyMinutes: number; readonly handoverMinutes: number;
}
export const DEFAULT_POLICY: Policy = Object.freeze({ review: true, maxLoop: 2, auto: true, maxApproaches: 5, planMinutes: 30, readyMinutes: 5, handoverMinutes: 15 });
export interface Run { readonly id: string; readonly revision: number; readonly mode: 'OPEN' | 'PAUSED' | 'FROZEN'; readonly policy: Policy; readonly endsAt: Date }
export type FaultPoint = 'BEFORE_WRITE' | 'AFTER_WRITE' | 'AFTER_AUDIT';
export interface World { readonly db: pg.Pool; readonly now: () => Date; /** Tests use this to break a commit on purpose. */ fault: FaultPoint | null }

export const sha = (s: string) => createHash('sha256').update(s).digest('hex');
/** JSON with sorted keys, so equal content always has an equal fingerprint. */
export const canonical = (v: unknown): string => Array.isArray(v) ? `[${v.map(canonical).join()}]` : v && typeof v === 'object' ? `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`).join()}}` : JSON.stringify(v);
export const secret = () => randomBytes(32).toString('base64url');
export const shortCode = (prefix: string) => prefix + Array.from(randomBytes(10), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
export const later = (d: Date, minutes: number) => new Date(d.getTime() + minutes * 60_000);
export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);

export async function migrate(db: pg.Pool): Promise<void> {
  const folder = new URL('../migrations/', import.meta.url);
  const c = await db.connect();
  try {
    await c.query('select pg_advisory_lock(7007)');
    await c.query('create table if not exists migrations (name text primary key)');
    const done = new Set((await c.query('select name from migrations')).rows.map((r) => r.name));
    for (const name of (await readdir(folder)).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(name)) continue;
      await c.query('begin');
      try { await c.query(await readFile(new URL(name, folder), 'utf8')); await c.query('insert into migrations values ($1)', [name]); await c.query('commit'); } catch (e) { await c.query('rollback'); throw e; }
    }
  } finally { await c.query('select pg_advisory_unlock(7007)').catch(() => {}); c.release(); }
}

export async function transaction<T>(db: pg.Pool, work: (tx: Tx) => Promise<T>): Promise<T> {
  const tx = await db.connect();
  let broken: Error | undefined;
  try {
    await tx.query('begin');
    const r = await work(tx);
    await tx.query('commit');
    return r;
  } catch (e) {
    await tx.query('rollback').catch((x: Error) => { broken = x; });
    throw e;
  } finally { tx.release(broken); }
}

/**
 * Locks the run, then works. Every change to a run goes through here, so changes happen one at a time,
 * event numbers follow commit order, and two plans can never race for the same rider or berth.
 */
export async function withRun<T>(w: World, runId: string, work: (tx: Tx, run: Run) => Promise<T>): Promise<T> {
  return transaction(w.db, async (tx) => {
    const { rows: [r] } = await tx.query('select * from runs where id=$1 for update', [runId]);
    if (!r) throw new Refusal('NOT_AVAILABLE');
    await tx.query('update runs set last_active_at=$2 where id=$1', [runId, w.now()]);
    return work(tx, { id: r.id, revision: r.revision, mode: r.mode, policy: r.policy, endsAt: r.ends_at });
  });
}

/**
 * Runs an action at most once per key. A repeat gets the recorded answer; the same key with other content is refused.
 * Refusals that are thrown are not recorded, because they changed nothing.
 */
export async function once(w: World, s: Session, operation: string, key: string, payload: unknown, work: (tx: Tx, run: Run) => Promise<Reply>): Promise<Reply> {
  const hash = sha(canonical(payload));
  return withRun(w, s.runId, async (tx, run) => {
    const id = [run.id, s.actor, operation, key];
    const { rows: [old] } = await tx.query('select payload_hash, status, reply from idempotency where run_id=$1 and principal=$2 and operation=$3 and key=$4', id);
    if (old) return old.payload_hash === hash ? { status: old.status, body: old.reply } : refuse('IDEMPOTENCY_CONFLICT');
    const reply = await work(tx, run);
    await tx.query('insert into idempotency values ($1,$2,$3,$4,$5,$6,$7)', [...id, hash, reply.status, JSON.stringify(reply.remember ?? reply.body)]);
    return reply;
  });
}

export const loadChart = async (tx: Tx, runId: string, revision: number): Promise<ChartInput> => (await tx.query('select chart from run_charts where run_id=$1 and revision=$2', [runId, revision])).rows[0].chart;

export async function audit(tx: Tx, w: World, runId: string, actor: string, action: string, detail: object = {}, plan?: { id: string; version: number }): Promise<void> {
  await tx.query('insert into audit (run_id, at, actor, action, plan_id, plan_version, detail) values ($1,$2,$3,$4,$5,$6,$7)', [runId, w.now(), actor, action, plan?.id ?? null, plan?.version ?? null, detail]);
}
export async function emit(tx: Tx, w: World, runId: string, audience: readonly string[], type: string, ref: string | null): Promise<void> {
  if (audience.length) await tx.query('insert into outbox (run_id, audience, type, ref, at) select $1, a, $3, $4, $5 from unnest($2::text[]) a order by a', [runId, audience, type, ref, w.now()]);
}
/** At most one message per `dedupe` value, however often it is sent. */
export async function tell(tx: Tx, w: World, runId: string, holder: string, type: string, ref: string | null, dedupe: string): Promise<void> {
  await tx.query('insert into inbox (id, run_id, holder, type, ref, dedupe, at) values ($1,$2,$3,$4,$5,$6,$7) on conflict do nothing', [randomUUID(), runId, holder, type, ref, dedupe, w.now()]);
}

/** The signed-in rider's right to act for this booking, checked inside the transaction. */
export async function mustBeMember(tx: Tx, s: Session, allocationId: string): Promise<void> {
  const { rows: [m] } = await tx.query('select holder, revoked_at from memberships where run_id=$1 and allocation_id=$2', [s.runId, allocationId]);
  if (!m || !s.holder || m.holder !== s.holder) throw new Refusal('NOT_AVAILABLE');
  if (m.revoked_at) throw new Refusal('MEMBERSHIP_REVOKED');
}
