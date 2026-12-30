import { randomUUID } from 'node:crypto';
import { LIVE, nextState, type PlanEvent, type PlanState } from '@berthswap/domain';
import { check } from '@berthswap/checker';
import { ENGINE_VERSION, buildGraph, proposeLoop, riderView } from '@berthswap/engine';
import { audit, emit, isUuid, later, mustBeMember, sha, tell, type Run, type Session, type Tx, type World } from './core.ts';
import { Refusal, refuse, type Reply } from './errors.ts';
import { checkWatches, createPlan, matchInput, matchRound, seatedChart, type PlanBody } from './matching.ts';

export interface PlanRow { id: string; version: number; run_id: string; state: PlanState; digest: string; body: PlanBody; run_revision: number; review: boolean; created_at: Date; expires_at: Date; ready_by: Date | null; handover_by: Date | null; superseded: boolean }
export interface MemberRow { allocation_id: string; holder: string; request_id: string | null; request_revision: number | null; decision: string | null; ready_at: Date | null; report: string | null }

/** Newest version of a plan. The run is already locked, so nobody can change it meanwhile. */
export async function loadPlan(tx: Tx, runId: string, id: string): Promise<PlanRow> {
  const { rows: [p] } = isUuid(id) ? await tx.query('select * from plans where run_id=$1 and id=$2 order by version desc limit 1', [runId, id]) : { rows: [] };
  if (!p) throw new Refusal('NOT_AVAILABLE');
  return p;
}
export const membersOf = async (tx: Tx, p: PlanRow): Promise<MemberRow[]> => (await tx.query('select * from plan_members where plan_id=$1 and version=$2 order by allocation_id', [p.id, p.version])).rows;

async function move(tx: Tx, w: World, p: PlanRow, event: PlanEvent, actor: string, detail: object = {}): Promise<PlanRow> {
  const state = nextState(p.state, event);
  if (!state) throw new Error(`A plan in ${p.state} cannot take ${event}.`);
  await tx.query('update plans set state=$3 where id=$1 and version=$2', [p.id, p.version, state]);
  await audit(tx, w, p.run_id, actor, event, { from: p.state, to: state, ...detail }, p);
  return { ...p, state };
}
const announce = async (tx: Tx, w: World, p: PlanRow, members: readonly MemberRow[]) => { await emit(tx, w, p.run_id, members.map((m) => m.holder), 'PLAN_UPDATED', p.id); await emit(tx, w, p.run_id, ['staff'], 'PLAN_UPDATED', p.id); };

/** Ends an open plan for everyone in it. They learn that it ended, never because of whom. */
export async function endPlan(tx: Tx, w: World, run: Run, p: PlanRow, event: 'DECLINE' | 'WITHDRAW' | 'EXPIRE' | 'GO_STALE' | 'REVIEW_REJECT', actor: string, reason: string): Promise<PlanRow> {
  const members = await membersOf(tx, p);
  const done = await move(tx, w, p, event, actor, { reason });
  for (const m of members) await tell(tx, w, run.id, m.holder, 'PLAN_ENDED', p.id, `ended:${p.id}:${p.version}`);
  await announce(tx, w, done, members);
  return done;
}
/** Ends every open plan that touches one of these bookings. */
export async function endPlansOf(tx: Tx, w: World, run: Run, allocations: readonly string[], reason: string, except?: string): Promise<void> {
  const { rows } = await tx.query('select distinct p.* from plans p join plan_members m on m.plan_id=p.id and m.version=p.version where p.run_id=$1 and p.state = any($2) and m.allocation_id = any($3) and not p.superseded order by p.id', [run.id, LIVE, allocations]);
  for (const p of rows as PlanRow[]) if (p.id !== except) await endPlan(tx, w, run, p, 'GO_STALE', 'server', reason);
}
/** This rider will not be offered the same berths again on this trip. */
const remember = async (tx: Tx, run: Run, p: PlanRow, who: readonly string[]) => {
  for (const m of p.body.swaps.flatMap((s) => s.moves)) if (who.includes(m.allocationId)) await tx.query('insert into declined values ($1,$2,$3) on conflict do nothing', [run.id, m.allocationId, m.to]);
};

/** Ends the plan if a deadline has passed. Uses the server's clock, never the device's. */
export async function expireIfDue(tx: Tx, w: World, run: Run, p: PlanRow): Promise<PlanRow> {
  if (!LIVE.includes(p.state)) return p;
  const limit = p.state === 'READY_CHECK' ? p.ready_by! : p.expires_at;
  if (w.now() < limit) return p;
  const members = await membersOf(tx, p);
  await remember(tx, run, p, members.filter((m) => (p.state === 'READY_CHECK' ? !m.ready_at : !m.decision)).map((m) => m.allocation_id));
  return endPlan(tx, w, run, p, 'EXPIRE', 'server', 'deadline');
}

/** Checks shared by every action on a plan. A refusal that must be remembered is returned; the others are thrown. */
async function open(tx: Tx, w: World, s: Session, run: Run, id: string, version: number, digest: string): Promise<{ p: PlanRow; members: MemberRow[]; mine: MemberRow } | Reply> {
  const loaded = await loadPlan(tx, run.id, id);
  const { rows: [ever] } = await tx.query('select allocation_id from plan_members where run_id=$1 and plan_id=$2 and holder=$3 order by version desc limit 1', [run.id, id, s.holder]);
  if (!ever) throw new Refusal('NOT_AVAILABLE');
  await mustBeMember(tx, s, ever.allocation_id);
  if (run.mode === 'FROZEN' && LIVE.includes(loaded.state)) throw new Refusal('RUN_FROZEN');
  if (loaded.version !== version || loaded.digest !== digest) throw new Refusal('PLAN_CHANGED');
  const p = await expireIfDue(tx, w, run, loaded);
  if (p.state === 'EXPIRED') return refuse('EXPIRED');
  const members = await membersOf(tx, p);
  const mine = members.find((m) => m.holder === s.holder);
  if (!mine) throw new Refusal('NOT_AVAILABLE');
  return { p, members, mine };
}
const answer = async (tx: Tx, run: Run, p: PlanRow, messageKey: string, extra: object = {}): Promise<Reply> => {
  const { rows: [e] } = await tx.query('select coalesce(max(seq), 0) as seq from outbox where run_id=$1', [run.id]);
  return { status: 200, body: { state: p.state, version: p.version, committed: ['HANDOVER_PENDING', 'COMPLETED', 'DISPUTED'].includes(p.state), messageKey, eventCursor: Number(e.seq), ...extra } };
};

export async function decide(tx: Tx, w: World, s: Session, run: Run, id: string, version: number, b: { decision: 'accept' | 'decline' | 'withdraw'; planDigest: string; seenRunRevision: number }): Promise<Reply> {
  const o = await open(tx, w, s, run, id, version, b.planDigest);
  if (!('p' in o)) return o;
  let { p } = o;
  const { members, mine } = o;
  if (p.state === 'HANDOVER_PENDING' && b.decision === 'withdraw') {
    p = await dispute(tx, w, run, p, s.actor, mine, 'Asked to stop after the change was agreed.');
    return answer(tx, run, p, 'help_is_open', { assistance: true });
  }
  if (!LIVE.includes(p.state)) throw new Refusal(p.state === 'DISPUTED' ? 'HANDOVER_DISPUTED' : 'NOT_AVAILABLE');
  if (b.decision !== 'accept') {
    await tx.query('update plan_members set decision=$4, decided_at=$5 where plan_id=$1 and version=$2 and allocation_id=$3', [p.id, p.version, mine.allocation_id, b.decision === 'decline' ? 'DECLINED' : 'WITHDRAWN', w.now()]);
    await remember(tx, run, p, [mine.allocation_id]);
    p = await endPlan(tx, w, run, p, b.decision === 'decline' ? 'DECLINE' : 'WITHDRAW', s.actor, 'rider');
    if (run.policy.auto) await matchRound(tx, w, run);
    return answer(tx, run, p, 'you_keep_your_berth');
  }
  if (b.seenRunRevision !== p.run_revision) throw new Refusal('STALE_SNAPSHOT');
  if (mine.decision === 'ACCEPTED') return answer(tx, run, p, 'already_accepted');
  if (p.state !== 'PROPOSED' && p.state !== 'PARTIALLY_ACCEPTED') throw new Refusal('NOT_AVAILABLE');
  await tx.query("update plan_members set decision='ACCEPTED', decided_at=$4 where plan_id=$1 and version=$2 and allocation_id=$3", [p.id, p.version, mine.allocation_id, w.now()]);
  const waiting = members.filter((m) => m.allocation_id !== mine.allocation_id && m.decision !== 'ACCEPTED').length;
  p = await move(tx, w, p, waiting || p.state === 'PROPOSED' ? 'ACCEPT' : 'ACCEPT_LAST', s.actor);
  if (!waiting) {
    p = await move(tx, w, p, p.review ? 'NEEDS_REVIEW' : 'NO_REVIEW', 'server');
    if (p.state === 'APPROVED') p = await openReadiness(tx, w, run, p);
  }
  await announce(tx, w, p, members);
  return answer(tx, run, p, waiting ? 'waiting_for_group' : p.review ? 'waiting_for_review' : 'say_when_ready');
}

async function openReadiness(tx: Tx, w: World, run: Run, p: PlanRow): Promise<PlanRow> {
  const by = later(w.now(), run.policy.readyMinutes);
  await tx.query('update plans set ready_by=$3 where id=$1 and version=$2', [p.id, p.version, by]);
  for (const m of await membersOf(tx, p)) await tell(tx, w, run.id, m.holder, 'READY_CHECK', p.id, `ready:${p.id}:${p.version}`);
  return move(tx, w, { ...p, ready_by: by }, 'OPEN_READINESS', 'server');
}

export async function setReady(tx: Tx, w: World, s: Session, run: Run, id: string, version: number, digest: string): Promise<Reply> {
  const o = await open(tx, w, s, run, id, version, digest);
  if (!('p' in o)) return o;
  if (o.p.state === 'HANDOVER_PENDING' || o.p.state === 'COMPLETED') return answer(tx, run, o.p, 'agreed_in_this_demo');
  if (o.p.state === 'STAFF_REVIEW_PENDING') throw new Refusal('REVIEW_REQUIRED');
  if (o.p.state !== 'READY_CHECK') throw new Refusal('NOT_AVAILABLE');
  await tx.query('update plan_members set ready_at=$4 where plan_id=$1 and version=$2 and allocation_id=$3', [o.p.id, o.p.version, o.mine.allocation_id, w.now()]);
  const members = await membersOf(tx, o.p);
  if (members.some((m) => !m.ready_at)) { await announce(tx, w, o.p, members); return answer(tx, run, o.p, 'waiting_for_group'); }
  return commit(tx, w, run, o.p, members);
}

/**
 * Why this plan could not be carried out as things stand now, or null when it could. Used for the reviewer's check, the approval and the commit alike.
 * Without `consent` it leaves aside who has agreed so far.
 */
export async function whyNot(tx: Tx, w: World, run: Run, plan: PlanRow, members: readonly MemberRow[], { consent = true }: { consent?: boolean } = {}): Promise<string | null> {
  const ids = members.map((m) => m.allocation_id);
  if (plan.run_revision !== run.revision) return 'train changed';
  if (consent && members.some((m) => m.decision !== 'ACCEPTED' || !m.ready_at)) throw new Error('A commit was tried without everyone’s agreement.');
  const { rows: rights } = await tx.query('select allocation_id from memberships where run_id=$1 and allocation_id = any($2) and revoked_at is null order by allocation_id for update', [run.id, ids]);
  if (rights.length !== ids.length) return 'membership';
  for (const m of members) if (m.request_id) {
    const { rows: [r] } = await tx.query('select state, revision from requests where id=$1', [m.request_id]);
    if (r?.state !== 'ACTIVE' || r.revision !== m.request_revision) return 'request';
  }
  const { rows: seats } = await tx.query('select allocation_id, resource from assignments where run_id=$1 and allocation_id = any($2) order by resource for update', [run.id, ids]);
  if (plan.body.swaps.flatMap((x) => x.moves).some((m) => seats.find((x) => x.allocation_id === m.allocationId)?.resource !== m.from)) return 'seating';
  const blocks = (await tx.query('select blocker, blocked from blocks where run_id=$1', [run.id])).rows.map((b) => [b.blocker, b.blocked] as const);
  const chart = { ...(await seatedChart(tx, run)), sourceRevision: plan.body.swaps[0]!.chartRevision };
  const wrong = check({ chart, requests: plan.body.requests, blocks, now: w.now().getTime(), parties: plan.body.parties }, plan.body.swaps, plan.body.bundle ? [plan.body.bundle] : []);
  return wrong.length ? `checker: ${wrong.join()}` : null;
}

/**
 * The only place that changes who sits where. Everything is read again under the lock, a separate checker replays the train,
 * and the database refuses a double booking even if both were wrong. Any failure leaves nothing behind.
 */
async function commit(tx: Tx, w: World, run: Run, plan: PlanRow, members: readonly MemberRow[]): Promise<Reply> {
  const fault = (at: World['fault']) => { if (w.fault === at) { w.fault = null; throw new Error(`Fault injected: ${at}`); } };
  const stale = async (why: string): Promise<Reply> => { await endPlan(tx, w, run, plan, 'GO_STALE', 'server', why); return refuse('STALE_SNAPSHOT'); };
  const ids = members.map((m) => m.allocation_id), moves = plan.body.swaps.flatMap((x) => x.moves);
  if (plan.review && !(await tx.query("select 1 from audit where plan_id=$1 and plan_version=$2 and action='REVIEW_APPROVE'", [plan.id, plan.version])).rowCount) throw new Error('A commit was tried without its review.');
  const why = await whyNot(tx, w, run, plan, members);
  if (why) return stale(why);

  fault('BEFORE_WRITE');
  await tx.query('update assignments a set resource=v.berth, plan_id=$4 from unnest($2::text[], $3::text[]) v(id, berth) where a.run_id=$1 and a.allocation_id=v.id', [run.id, moves.map((m) => m.allocationId), moves.map((m) => m.to), plan.id]);
  await tx.query('set constraints all immediate');
  await tx.query('set constraints all deferred');
  fault('AFTER_WRITE');
  await tx.query("update requests set state='FULFILLED' where run_id=$1 and allocation_id = any($2) and state in ('ACTIVE','PAUSED')", [run.id, ids]);
  let p = await move(tx, w, plan, 'COMMIT', 'server', { engine: ENGINE_VERSION, runRevision: run.revision, checks: 'separate checker passed', moves: moves.map((m) => [m.allocationId, m.from, m.to]) });
  fault('AFTER_AUDIT');
  await endPlansOf(tx, w, run, ids, 'rider already in another change', p.id);
  const by = later(w.now(), run.policy.handoverMinutes);
  await tx.query('update plans set handover_by=$3 where id=$1 and version=$2', [p.id, p.version, by]);
  p = await move(tx, w, { ...p, handover_by: by }, 'BEGIN_HANDOVER', 'server');
  for (const m of members) await tell(tx, w, run.id, m.holder, 'AGREED', p.id, `agreed:${p.id}`);
  await announce(tx, w, p, members);
  if (run.policy.auto) await matchRound(tx, w, run);
  return answer(tx, run, p, 'agreed_in_this_demo');
}

async function dispute(tx: Tx, w: World, run: Run, p: PlanRow, actor: string, m: MemberRow | null, text: string): Promise<PlanRow> {
  const done = await move(tx, w, p, 'PROBLEM', actor);
  await tx.query("insert into cases (id, run_id, holder, kind, text, plan_id, at) values ($1,$2,$3,'HANDOVER',$4,$5,$6)", [randomUUID(), run.id, m?.holder ?? 'server', text, p.id, w.now()]);
  const members = await membersOf(tx, p);
  for (const x of members) await tell(tx, w, run.id, x.holder, 'HELP_OPEN', p.id, `help:${p.id}`);
  await announce(tx, w, done, members);
  return done;
}

export async function report(tx: Tx, w: World, s: Session, run: Run, id: string, said: 'MOVED' | 'NOT_MOVED' | 'NEEDS_HELP'): Promise<Reply> {
  let p = await loadPlan(tx, run.id, id);
  const mine = (await membersOf(tx, p)).find((m) => m.holder === s.holder);
  if (!mine) throw new Refusal('NOT_AVAILABLE');
  await mustBeMember(tx, s, mine.allocation_id);
  if (!['HANDOVER_PENDING', 'DISPUTED', 'COMPLETED'].includes(p.state)) throw new Refusal('NOT_AVAILABLE');
  await tx.query('update plan_members set report=$4, reported_at=$5 where plan_id=$1 and version=$2 and allocation_id=$3', [p.id, p.version, mine.allocation_id, said, w.now()]);
  await audit(tx, w, run.id, s.actor, 'REPORT', { said }, p);
  if (p.state === 'HANDOVER_PENDING') {
    const members = await membersOf(tx, p);
    if (said === 'NEEDS_HELP') p = await dispute(tx, w, run, p, s.actor, mine, 'A rider asked for help during the change.');
    else if (members.every((m) => m.report === 'MOVED')) { p = await move(tx, w, p, 'ALL_MOVED', 'server'); await announce(tx, w, p, members); }
  }
  return answer(tx, run, p, p.state === 'DISPUTED' ? 'help_is_open' : 'thank_you');
}

export async function review(tx: Tx, w: World, s: Session, run: Run, id: string, b: { version: number; planDigest: string; decision: 'APPROVE' | 'REJECT' | 'SUGGEST'; reason: string; participants?: string[] }): Promise<Reply> {
  const loaded = await loadPlan(tx, run.id, id);
  if (run.mode === 'FROZEN') throw new Refusal('RUN_FROZEN');
  if (loaded.version !== b.version || loaded.digest !== b.planDigest) throw new Refusal('PLAN_CHANGED');
  let p = await expireIfDue(tx, w, run, loaded);
  if (p.state === 'EXPIRED') return refuse('EXPIRED');
  if (b.decision === 'SUGGEST' && run.mode !== 'OPEN') throw new Refusal('RUN_FROZEN');
  if (b.decision === 'SUGGEST') return suggest(tx, w, s, run, p, b.participants ?? [], b.reason);
  if (p.state !== 'STAFF_REVIEW_PENDING') throw new Refusal('NOT_AVAILABLE');
  if (b.decision === 'REJECT') { p = await endPlan(tx, w, run, p, 'REVIEW_REJECT', s.actor, b.reason); return answer(tx, run, p, 'rejected'); }
  // A reviewer cannot wave through something the rules refuse.
  if (await whyNot(tx, w, run, p, await membersOf(tx, p), { consent: false })) throw new Refusal('STALE_SNAPSHOT');
  p = await move(tx, w, p, 'REVIEW_APPROVE', s.actor, { reason: b.reason });
  p = await openReadiness(tx, w, run, p);
  await announce(tx, w, p, await membersOf(tx, p));
  return answer(tx, run, p, 'approved');
}

/** Staff may suggest different swaps, but only legal ones. It becomes a new version that everyone must consent to afresh. */
async function suggest(tx: Tx, w: World, s: Session, run: Run, p: PlanRow, participants: string[], reason: string): Promise<Reply> {
  if (!LIVE.includes(p.state)) throw new Refusal('NOT_AVAILABLE');
  const { input, rows } = await matchInput(tx, w, run);
  const g = buildGraph(input);
  const swap = g.ok ? proposeLoop(g.value, participants) : null;
  if (!swap?.ok || participants.length > run.policy.maxLoop) throw new Refusal('NOT_AVAILABLE');
  const old = await membersOf(tx, p);
  await endPlansOf(tx, w, run, participants, 'staff suggested another change', p.id);
  await move(tx, w, p, 'GO_STALE', s.actor, { reason });
  await tx.query('update plans set superseded=true where id=$1 and version=$2', [p.id, p.version]);
  const next = await createPlan(tx, w, run, input, [swap.value], undefined, rows, p);
  await emit(tx, w, run.id, old.map((m) => m.holder), 'PLAN_UPDATED', p.id);
  return { status: 200, body: { state: 'PROPOSED', version: next.version, id: p.id } };
}

const WORDS = ['amber', 'river', 'maple', 'comet', 'lotus', 'cedar', 'coral', 'ember', 'fern', 'indigo', 'jade', 'kite', 'lemon', 'mango', 'nova', 'olive'];
/** What one rider may see of a plan. Others appear only as a number. */
export async function planView(tx: Tx, w: World, s: Session, run: Run, id: string): Promise<Reply> {
  const p = await expireIfDue(tx, w, run, await loadPlan(tx, run.id, id));
  const { rows: seen } = await tx.query('select version, allocation_id from plan_members where run_id=$1 and plan_id=$2 and holder=$3 order by version desc', [run.id, id, s.holder]);
  if (!seen.length) throw new Refusal('NOT_AVAILABLE');
  await mustBeMember(tx, s, seen[0].allocation_id);
  const members = await membersOf(tx, p);
  const mine = members.find((m) => m.holder === s.holder);
  const base = { id: p.id, version: p.version, simulated: true };
  const over = !mine || ['DECLINED', 'WITHDRAWN', 'EXPIRED', 'STALE', 'REJECTED'].includes(p.state);
  if (over) return { status: 200, body: { ...base, state: 'ENDED', reason: p.state === 'EXPIRED' ? 'TIME_ENDED' : 'NO_LONGER_AVAILABLE', message: 'This plan will not go ahead. Your ticket and your berth are as they were.' } };
  const input = { chart: await seatedChart(tx, run), requests: p.body.requests, blocks: [], now: 0, parties: p.body.parties };
  const view = riderView(input, p.body.swaps, mine.allocation_id, p.body.bundle)!;
  let changedFields: string[] = [];
  if (seen.length > 1) {
    const { rows: [before] } = await tx.query('select body from plans where id=$1 and version=$2', [p.id, seen[1].version]);
    const old = riderView(input, (before.body as PlanBody).swaps, mine.allocation_id, before.body.bundle);
    if (old) changedFields = (['from', 'to', 'people', 'changes', 'startsAt', 'endsAt', 'baysToWalk'] as const).filter((k) => JSON.stringify(old[k]) !== JSON.stringify(view[k]));
  }
  const phrase = sha(`${p.id}:${p.version}:${p.digest}`);
  return { status: 200, body: {
    ...base, state: p.state, digest: p.digest, runRevision: p.run_revision, expiresAt: (p.state === 'READY_CHECK' ? p.ready_by! : p.expires_at).toISOString(), myDecision: mine.decision, ready: mine.ready_at !== null,
    waitingForOthers: mine.decision === 'ACCEPTED' && members.some((m) => m !== mine && m.decision !== 'ACCEPTED'), review: p.review, reviewPolicy: p.review ? 'A practice reviewer checks this. It is a demo rule, not a railway requirement.' : 'No review step in this demo.',
    changedFields, view: { ...view, expiresAt: undefined },
    ...(p.state === 'HANDOVER_PENDING' || p.state === 'DISPUTED' || p.state === 'COMPLETED' ? { handover: { ...(p.state === 'HANDOVER_PENDING' && { phrase: `${WORDS[parseInt(phrase[0]!, 16)]} ${WORDS[parseInt(phrase[1]!, 16)]}`, code: String(parseInt(phrase.slice(2, 8), 16) % 10_000).padStart(4, '0') }), myReport: mine.report ?? 'UNKNOWN', by: p.handover_by?.toISOString() ?? null } } : {}),
  } };
}

/** Moves on anything whose time has come. */
export async function sweepRun(tx: Tx, w: World, run: Run): Promise<void> {
  const { rows } = await tx.query('select * from plans where run_id=$1 and not superseded and state = any($2) order by id', [run.id, [...LIVE, 'HANDOVER_PENDING']]);
  for (const p of rows as PlanRow[]) {
    if (p.state === 'HANDOVER_PENDING') { if (w.now() >= p.handover_by!) await dispute(tx, w, run, p, 'server', null, 'Not everyone reported moving in time.'); } else await expireIfDue(tx, w, run, p);
  }
  if (run.policy.auto) await matchRound(tx, w, run); else await checkWatches(tx, w, run);
}
