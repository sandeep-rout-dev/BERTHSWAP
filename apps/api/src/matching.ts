import { randomUUID } from 'node:crypto';
import { LIVE, compilePreferences, eligibilityOf, parseChart, resourceId, runId as runKey, type BerthKind, type Bundle, type Chart, type MatchInput, type Party, type PartyGoal, type PreferenceForm, type Swap, type SwapRequest } from '@berthswap/domain';
import { ENGINE_VERSION, POLICY, choicesFor, matchBest } from '@berthswap/engine';
import { audit, canonical, emit, later, loadChart, sha, tell, type Run, type Tx, type World } from './core.ts';
import { Refusal } from './errors.ts';

/** What a rider asks for: exact berths, or preferences, or only to help their party. */
export interface Wish extends Pick<PreferenceForm, 'berth' | 'near' | 'location' | 'helper'> { readonly berths?: readonly number[]; readonly forParty?: boolean }
const KINDS: readonly BerthKind[] = ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'];

/** The chart as people are seated now. Tickets stay as they were in their own table. */
export async function seatedChart(tx: Tx, run: Run): Promise<Chart> {
  const original = await loadChart(tx, run.id, run.revision);
  const { rows } = await tx.query('select allocation_id, resource from assignments where run_id=$1', [run.id]);
  const at = new Map(rows.map((r) => [r.allocation_id as string, (r.resource as string).split('/')]));
  const chart = parseChart({ ...original, allocations: original.allocations.map((a) => { const r = at.get(a.id); return r ? { ...a, coachId: r[1]!, berthNumber: Number(r[2]) } : a; }) });
  if (!chart.ok) throw new Error('The stored chart is not valid.');
  return chart.value;
}

export function compileWish(chart: Chart, allocationId: string, wish: Wish): { options: SwapRequest['options']; currentRank: number; neutralHelper: boolean; partyMove?: NonNullable<SwapRequest['partyMove']>; preview: readonly string[]; notes: readonly string[] } {
  const a = chart.allocations.find((x) => x.id === allocationId)!;
  const partyMove = wish.forParty ? { partyMove: { kinds: KINDS } } : {};
  const partyLine = wish.forParty ? ['You are willing to move for no personal gain, but only if it brings your party closer.'] : [];
  if (wish.berths?.length) return {
    options: [{ rank: 0, resources: wish.berths.map((b) => resourceId(runKey(chart.run), a.coachId!, b)) }], currentRank: 1, neutralHelper: false, ...partyMove,
    preview: [`You would accept berth ${wish.berths.join(' or ')} in your own coach, for the rest of your journey.`, ...partyLine], notes: [],
  };
  if (!wish.berth && !wish.near && !wish.location && wish.forParty) return { options: [], currentRank: 1, neutralHelper: false, ...partyMove, preview: partyLine, notes: [] };
  const c = compilePreferences(chart, allocationId, wish);
  if (!c.ok) { const code = c.problems[0]!.code; throw new Refusal(code === 'CANNOT_CHECK' || code === 'EXCLUDED_ALL' || code === 'ALREADY_SUITS' ? code : 'BAD_REQUEST'); }
  return { ...c.value, ...partyMove, preview: [...c.value.preview, ...partyLine] };
}

/** Everything the engine may see. Riders who paused, opted out or lost access are simply absent. */
export async function matchInput(tx: Tx, w: World, run: Run, { extra, skipBusy = false }: { extra?: { allocationId: string; holder: string; wish: Wish }; skipBusy?: boolean } = {}): Promise<{ input: MatchInput; rows: Map<string, { id: string; revision: number }> }> {
  const chart = await seatedChart(tx, run);
  const { rows } = await tx.query("select r.* from requests r join memberships m using (run_id, allocation_id) where r.run_id=$1 and r.state='ACTIVE' and m.revoked_at is null and m.approaches='OPEN' order by r.sequence", [run.id]);
  const declined = Map.groupBy((await tx.query('select allocation_id, resource from declined where run_id=$1', [run.id])).rows, (r) => r.allocation_id as string);
  const busy = new Set<string>();
  if (skipBusy) {
    for (const r of (await tx.query('select distinct m.allocation_id from plan_members m join plans p on p.id=m.plan_id and p.version=m.version where p.run_id=$1 and p.state = any($2)', [run.id, LIVE])).rows) busy.add(r.allocation_id);
    for (const r of (await tx.query('select allocation_id from plan_members where run_id=$1 group by allocation_id having count(distinct plan_id) >= $2', [run.id, run.policy.maxApproaches])).rows) busy.add(r.allocation_id);
  }
  const now = w.now().getTime();
  const used = new Map<string, { id: string; revision: number }>();
  const requests: SwapRequest[] = [];
  const add = (id: string, allocationId: string, holder: string, wish: Wish, sequence: number, revision: number, since: Date | null) => {
    try {
      const { preview: _p, notes: _n, ...c } = compileWish(chart, allocationId, wish);
      const no = new Set((declined.get(allocationId) ?? []).map((d) => d.resource as string));
      const options = c.options.map((o) => ({ ...o, resources: (o.resources ?? []).filter((r) => !no.has(r)) })).filter((o) => o.resources.length);
      if (options.length || c.partyMove) requests.push({ id, allocationId, holder, sequence, revision, expiresAt: run.endsAt.getTime(), ...c, options, waitedMinutes: since ? Math.max(0, (now - since.getTime()) / 60_000) : 0 });
    } catch (e) { if (!(e instanceof Refusal)) throw e; /* After a swap an old wish may already be met: nothing to ask for. */ }
  };
  for (const r of rows) {
    if (busy.has(r.allocation_id) || r.allocation_id === extra?.allocationId) continue;
    used.set(r.allocation_id, { id: r.id, revision: r.revision });
    add(r.id, r.allocation_id, r.holder, r.wish, Number(r.sequence), r.revision, r.eligible_since);
  }
  if (extra) add('preview', extra.allocationId, extra.holder, extra.wish, Number.MAX_SAFE_INTEGER, 1, null);
  const blocks = (await tx.query('select blocker, blocked from blocks where run_id=$1', [run.id])).rows.map((b) => [b.blocker, b.blocked] as const);
  const members = Map.groupBy((await tx.query('select party_id, allocation_id from party_members where run_id=$1 order by allocation_id', [run.id])).rows, (m) => m.party_id as string);
  const parties = (await tx.query('select * from parties where run_id=$1 order by id', [run.id])).rows.filter((p) => (members.get(p.id)?.length ?? 0) > 1)
    .map((p): Party => ({ id: p.id, members: members.get(p.id)!.map((m) => m.allocation_id), goals: p.goals as PartyGoal[], locked: [], allOrNone: p.all_or_none }));
  return { input: { chart, requests, blocks, now, ...(parties.length && { parties }) }, rows: used };
}

export interface PlanBody { readonly swaps: readonly Swap[]; readonly bundle?: Bundle; /** The wishes these swaps were built on, kept so the commit can be checked against them. */ readonly requests: readonly SwapRequest[]; readonly parties: readonly Party[]; readonly engine: string; readonly policy: string }

/** Saves one proposal and tells the people in it. Nobody has agreed to anything yet. */
export async function createPlan(tx: Tx, w: World, run: Run, input: MatchInput, swaps: readonly Swap[], bundle: Bundle | undefined, rows: ReadonlyMap<string, { id: string; revision: number }>, from?: { id: string; version: number }): Promise<{ id: string; version: number; digest: string }> {
  const moves = swaps.flatMap((s) => s.moves);
  const inside = new Set(moves.map((m) => m.allocationId));
  const body: PlanBody = {
    swaps, ...(bundle && { bundle: { ...bundle, swaps: swaps.map((_, i) => i) } }), requests: input.requests.filter((r) => inside.has(r.allocationId)),
    parties: (input.parties ?? []).filter((p) => p.members.some((m) => inside.has(m))), engine: ENGINE_VERSION, policy: POLICY,
  };
  const id = from?.id ?? randomUUID(), version = (from?.version ?? 0) + 1;
  const digest = sha(canonical({ id, version, swaps, review: run.policy.review }));
  const now = w.now();
  await tx.query('insert into plans (id, version, run_id, state, digest, body, run_revision, review, created_at, expires_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [id, version, run.id, 'PROPOSED', digest, body, run.revision, run.policy.review, now, later(now, run.policy.planMinutes)]);
  for (const m of [...moves].sort((a, b) => (a.allocationId < b.allocationId ? -1 : 1))) {
    const r = rows.get(m.allocationId);
    await tx.query('insert into plan_members (plan_id, version, run_id, allocation_id, holder, request_id, request_revision) values ($1,$2,$3,$4,$5,$6,$7)', [id, version, run.id, m.allocationId, m.holder, r?.id ?? null, r?.revision ?? null]);
    await tell(tx, w, run.id, m.holder, 'PLAN_OFFER', id, `offer:${id}:${version}`);
  }
  await audit(tx, w, run.id, 'server', 'PROPOSE', { engine: ENGINE_VERSION, runRevision: run.revision, swaps: swaps.map((s) => s.participants) }, { id, version });
  await emit(tx, w, run.id, moves.map((m) => m.holder), 'PLAN_UPDATED', id);
  return { id, version, digest };
}

/** Looks for the best new proposals among riders who are free, then checks watches. */
export async function matchRound(tx: Tx, w: World, run: Run): Promise<number> {
  if (run.mode !== 'OPEN') return 0;
  const { input, rows } = await matchInput(tx, w, run, { skipBusy: true });
  const r = matchBest(input, { maxLength: run.policy.maxLoop });
  if (!r.ok) return 0;
  const { swaps, bundles } = r.value;
  const packaged = new Set(bundles.flatMap((b) => b.swaps));
  for (const b of bundles) await createPlan(tx, w, run, input, b.swaps.map((i) => swaps[i]!), b, rows);
  for (const [i, s] of swaps.entries()) if (!packaged.has(i)) await createPlan(tx, w, run, input, [s], undefined, rows);
  await checkWatches(tx, w, run);
  return swaps.length;
}

export async function checkWatches(tx: Tx, w: World, run: Run): Promise<void> {
  const { rows } = await tx.query('select w.* from watches w join memberships m using (run_id, allocation_id) where w.run_id=$1 and w.matched_at is null and w.expires_at > $2 and m.revoked_at is null', [run.id, w.now()]);
  for (const x of rows) {
    const { input } = await matchInput(tx, w, run, { extra: { allocationId: x.allocation_id, holder: x.holder, wish: x.wish } });
    if (!choicesFor(input, x.allocation_id, { maxSteps: 50_000 }).options.length) continue;
    await tx.query('update watches set matched_at=$2 where id=$1', [x.id, w.now()]);
    await tell(tx, w, run.id, x.holder, 'WATCH_MATCH', x.id, `watch:${x.id}`);
    await emit(tx, w, run.id, [x.holder], 'WATCH_MATCH', x.id);
  }
}

export const isEligible = (chart: Chart, allocationId: string) => { const e = eligibilityOf(chart, allocationId); return e.ok ? e.value : null; };
