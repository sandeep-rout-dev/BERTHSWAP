import { bayPosition, compilePreferences, describeBerth, findLayout, type BerthKind, type Bundle, type MatchInput, type PreferenceForm, type ResourceId, type Swap } from '@berthswap/domain';
import { matchBest, type BestOptions } from './best.ts';
import { buildGraph, proposeLoop } from './graph.ts';
import { loopsThrough } from './groups.ts';

const kindWords: Record<BerthKind, string> = { LOWER: 'lower', MIDDLE: 'middle', UPPER: 'upper', SIDE_LOWER: 'side lower', SIDE_UPPER: 'side upper' };
export interface Place { readonly coach: string; readonly berth: number; readonly kind: string; readonly bay: number }
/** One rider's own view of a proposal. Other people appear only as a number. */
export interface RiderView {
  readonly from: Place; readonly to: Place; readonly people: number; /** People in the rider's own circle. Fewer than `people` when swaps are tied together for a group. */ readonly circle: number; readonly changes: number; readonly gain: number;
  readonly startsAt: string; readonly endsAt: string; readonly baysToWalk: number; readonly bringsPartyCloser: boolean; readonly expiresAt: number;
  readonly text: readonly string[];
}

function place({ chart }: MatchInput, r: ResourceId): Place {
  const [, coachId, number] = r.split('/');
  const coach = chart.coaches.find((c) => c.physicalId === coachId)!;
  const layout = findLayout(coach);
  const b = layout.ok ? describeBerth(layout.value, Number(number)) : null;
  if (!b?.ok) throw new Error('A proposal used an unknown berth.');
  return { coach: coach.displayName, berth: b.value.number, kind: kindWords[b.value.kind], bay: b.value.bay };
}

/** Null when this rider is not part of the proposal. Pass every swap of a package together. */
export function riderView(input: MatchInput, swaps: readonly Swap[], allocationId: string, bundle?: Bundle): RiderView | null {
  const m = swaps.flatMap((s) => s.moves).find((x) => x.allocationId === allocationId);
  if (!m) return null;
  const mine = bundle && input.parties?.find((p) => p.id === bundle.party)?.members.includes(allocationId) ? bundle : undefined;
  const people = (bundle ? swaps : swaps.filter((s) => s.moves.includes(m))).flatMap((s) => s.moves).length;
  const [from, to] = [place(input, m.from), place(input, m.to)];
  const stop = (i: number) => input.chart.route.calls[i]!.stationName;
  const walk = Math.abs(bayPosition(input.chart, m.to)! - bayPosition(input.chart, m.from)!);
  const closer = mine !== undefined && mine.before.level !== mine.after.level;
  const text = [
    `You would move from berth ${from.berth} (${from.kind}) to berth ${to.berth} (${to.kind}) in coach ${to.coach}, from ${stop(m.board)} to ${stop(m.alight)}.`,
    ...(m.handovers === 2 ? [`You would go back to berth ${from.berth} at ${stop(m.alight)}.`] : []),
    m.gain > 0 ? 'This fits your wishes better than your present berth.' : closer ? 'It is not better for you alone.' : 'It is no better for you. You offered to help.',
    ...(closer ? ['It brings your party closer together.'] : []),
    walk ? `The new berth is ${walk} bay${walk > 1 ? 's' : ''} away.` : 'The new berth is in your bay.',
    `${people} people are involved, including you. Everyone must agree, or nothing changes.`,
    'We checked that nobody else holds these berths on this part of the journey, and that nobody ends up with a berth they did not accept.',
    'A practice reviewer also checks it. That is a rule of this demo, not a railway requirement.',
    'Your ticket does not change. You can keep your berth without giving a reason.',
  ];
  return { from, to, people, circle: swaps.find((s) => s.moves.includes(m))!.moves.length, changes: m.handovers, gain: m.gain, startsAt: stop(m.board), endsAt: stop(m.alight), baysToWalk: walk, bringsPartyCloser: closer, expiresAt: Math.min(...swaps.map((s) => s.expiresAt)), text };
}

export interface Choices {
  /** Keeping the present berth is always the first choice. */
  readonly keep: true; readonly options: readonly RiderView[]; readonly search: 'FINISHED' | 'NOT_FINISHED';
  readonly reason: 'OPTIONS' | 'NOBODY_COMPATIBLE' | 'NOT_ASKING' | 'IN_A_PARTY' | 'NOT_AVAILABLE';
}
/** Up to three possible swaps for one rider, each to a different berth. A contact block looks the same as nobody being compatible. */
export function choicesFor(input: MatchInput, allocationId: string, { maxSteps = 400_000 }: { maxSteps?: number } = {}): Choices {
  const none = (reason: Choices['reason'], search: Choices['search'] = 'FINISHED'): Choices => ({ keep: true, options: [], search, reason });
  const g = buildGraph(input);
  if (!g.ok) return none('NOT_AVAILABLE');
  if (g.value.partyOf.has(allocationId)) return none('IN_A_PARTY');
  if (!g.value.riders.has(allocationId)) return none(input.requests.some((r) => r.allocationId === allocationId) ? 'NOT_AVAILABLE' : 'NOT_ASKING');
  const { loops, complete } = loopsThrough(g.value, allocationId, maxSteps);
  const search = complete ? 'FINISHED' : 'NOT_FINISHED';
  const mine = (s: Swap) => s.moves.find((m) => m.allocationId === allocationId)!;
  const byBerth = new Map<ResourceId, Swap>();
  // Fewer people first, because fewer have to agree.
  for (const s of loops) if (!byBerth.has(mine(s).to)) byBerth.set(mine(s).to, s);
  const best = [...byBerth.values()].sort((a, b) => mine(b).gain - mine(a).gain || a.moves.length - b.moves.length || (mine(a).to < mine(b).to ? -1 : 1)).slice(0, 3);
  return best.length ? { keep: true, options: best.map((s) => riderView(input, [s], allocationId)!), search, reason: 'OPTIONS' } : none('NOBODY_COMPATIBLE', search);
}

export type Flexible = 'berth' | 'near';
/** Suggestions must rest on at least this many different berths, so they never point at one or two people. */
export const MIN_ANONYMOUS = 3;
/**
 * Tries only what the rider marked as flexible: one change at a time, then two together.
 * It suggests; it never changes the request. "Nothing found" and "too few people to say safely" look the same.
 */
export function nearMiss(input: MatchInput, allocationId: string, form: PreferenceForm, flexible: readonly Flexible[]): { found: false } | { found: true; change: readonly Flexible[]; text: readonly string[] } {
  const holder = input.chart.allocations.find((a) => a.id === allocationId)?.holder;
  const relaxed = (what: readonly Flexible[]): PreferenceForm => ({
    ...form,
    ...(what.includes('berth') && form.berth && { berth: { ...form.berth, level: 'PREFERRED' as const } }),
    ...(what.includes('near') && form.near && { near: { ...form.near, bays: form.near.bays + 1 } }),
  });
  const reach = (f: PreferenceForm): number => {
    const c = compilePreferences(input.chart, allocationId, f);
    if (!c.ok || holder === undefined) return 0;
    const requests = [...input.requests.filter((r) => r.allocationId !== allocationId), { id: `near-miss-${allocationId}`, allocationId, holder, sequence: 0, revision: 1, expiresAt: Infinity, currentRank: c.value.currentRank, neutralHelper: c.value.neutralHelper, options: c.value.options }];
    const g = buildGraph({ ...input, requests: requests.map((r) => (r.expiresAt === Infinity ? { ...r, expiresAt: input.now + 1 } : r)) });
    return g.ok ? new Set(loopsThrough(g.value, allocationId, 100_000).loops.map((s) => s.moves.find((m) => m.allocationId === allocationId)!.to)).size : 0;
  };
  const usable = [...new Set(flexible)].filter((f) => form[f] && (f === 'near' || form.berth!.level === 'REQUIRED'));
  const tries: Flexible[][] = [...usable.map((f) => [f]), ...(usable.length > 1 ? [usable] : [])];
  const words = { near: 'one more bay', berth: 'other berth types' };
  for (const change of tries) if (reach(relaxed(change)) >= MIN_ANONYMOUS) return { found: true, change, text: [`Allowing ${change.map((c) => words[c]).join(' and ')} would open at least one possible swap.`] };
  return { found: false };
}

export type ForcedChoice = { readonly possible: false } | {
  readonly possible: true; readonly best: { readonly improved: number; readonly totalGain: number }; readonly forced: { readonly improved: number; readonly totalGain: number };
  readonly fewerPeople: number; readonly lessGain: number;
  /** Riders in the forced swap whom the best choice uses elsewhere. */
  readonly competesFor: readonly string[]; readonly proven: boolean;
}
/** Staff only: what choosing this swap would cost everyone else. Names bookings, so it must never reach a passenger. */
export function forcedChoice(input: MatchInput, ids: readonly string[], options: Partial<BestOptions> = {}): ForcedChoice {
  const g = buildGraph(input);
  const swap = g.ok ? proposeLoop(g.value, ids) : null;
  const best = matchBest(input, options);
  const rest = matchBest({ ...input, requests: input.requests.filter((r) => !ids.includes(r.allocationId)) }, options);
  if (!swap?.ok || !best.ok || !rest.ok) return { possible: false };
  const forced = { improved: rest.value.score.improved + swap.value.moves.filter((m) => m.gain > 0).length, totalGain: rest.value.score.totalGain + swap.value.moves.reduce((t, m) => t + m.gain, 0) };
  const { improved, totalGain } = best.value.score;
  const key = swap.value.participants.join();
  const elsewhere = new Set(best.value.swaps.filter((s) => s.participants.join() !== key).flatMap((s) => s.participants));
  return { possible: true, best: { improved, totalGain }, forced, fewerPeople: improved - forced.improved, lessGain: totalGain - forced.totalGain, competesFor: ids.filter((id) => elsewhere.has(id)), proven: best.value.primaryProven && rest.value.primaryProven };
}
