import {
  bayPosition, berthKind, buildTimeline, eligibilityOf, fail, ok, problem, resourceId, runId, validateParties, validateRequests,
  type Allocation, type BerthKind, type Interval, type MatchInput, type Move, type Party, type ResourceId, type Result, type Swap, type SwapRequest,
} from '@berthswap/domain';
import { gainOver, remaining, windowOf, type Window } from './window.ts';

export interface Rider { readonly allocation: Allocation; readonly request: SwapRequest; readonly resource: ResourceId; readonly kind: BerthKind; readonly span: Interval; readonly coachAt: number; readonly bay: number }
/** `from` would take the berth `to` has now. */
export interface Arc { readonly from: string; readonly to: string; readonly resource: ResourceId; readonly rank: number;
  /** Ranks gained if the whole journey is covered. */
  readonly ranks: number;
  /** Gain on the stretch these two share. In a larger loop it can be less, never more. */
  readonly gain: number;
  /** Allowed only inside a package that brings the taker's party closer. */
  readonly forParty: boolean; readonly source: 'STATED'; readonly requestRevision: number; readonly expiresAt: number }
export interface Graph { readonly input: MatchInput; readonly riders: ReadonlyMap<string, Rider>; readonly arcs: ReadonlyMap<string, ReadonlyMap<string, Arc>>; readonly blocked: ReadonlySet<string>; /** Party of each member, by booking. */ readonly partyOf: ReadonlyMap<string, Party> }

export type ArcVerdict = 'ALLOWED' | 'ONLY_FOR_PARTY' | 'SAME_RIDER' | 'NOT_ELIGIBLE' | 'NO_REQUEST' | 'EXPIRED' | 'DIFFERENT_COACH' | 'DIFFERENT_JOURNEY' | 'BLOCKED' | 'NOT_ACCEPTED' | 'WOULD_BE_WORSE' | 'NO_IMPROVEMENT';

const blockKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const blockSet = (input: MatchInput) => new Set(input.blocks.map(([a, b]) => blockKey(a, b)));

function bestRank(taker: Rider, target: Rider): number | null {
  const ranks = taker.request.options.filter((o) => o.kinds?.includes(target.kind) || o.resources?.includes(target.resource)).map((o) => o.rank);
  return ranks.length ? Math.min(...ranks) : null;
}

/** Same coach, unless the lab allows others and the taker agreed to go that far in the same class. */
function coachAllowed({ chart, lab }: MatchInput, taker: Rider, target: Rider): boolean {
  if (taker.coachAt === target.coachAt) return true;
  return lab?.crossCoach === true && chart.coaches[taker.coachAt]!.travelClass === chart.coaches[target.coachAt]!.travelClass && Math.abs(taker.coachAt - target.coachAt) <= (taker.request.maxCoaches ?? 0);
}

/** Riders with different keys can never swap, so they are handled apart. */
export const groupKey = ({ lab }: MatchInput, r: Rider): string => `${lab?.crossCoach ? '' : r.coachAt}|${lab?.partialJourneys ? '' : `${r.span.board}-${r.span.alight}`}`;

/** The only place that decides whether one rider may take another's berth. */
function judge(input: MatchInput, taker: Rider, target: Rider, blocks: ReadonlySet<string>): { verdict: ArcVerdict; rank: number; window: Window | null } {
  const [a, b] = [taker.allocation, target.allocation];
  const rank = bestRank(taker, target);
  const window = windowOf(input, [taker, target]);
  const verdict: ArcVerdict =
    a.holder === b.holder ? 'SAME_RIDER'
    : !coachAllowed(input, taker, target) ? 'DIFFERENT_COACH'
    : !window ? 'DIFFERENT_JOURNEY'
    : blocks.has(blockKey(a.holder, b.holder)) ? 'BLOCKED'
    : (rank === null || rank > taker.request.currentRank || (rank === taker.request.currentRank && !taker.request.neutralHelper)) && taker.request.partyMove?.kinds.includes(target.kind) ? 'ONLY_FOR_PARTY'
    : rank === null ? 'NOT_ACCEPTED'
    : rank > taker.request.currentRank ? 'WOULD_BE_WORSE'
    : rank === taker.request.currentRank && !taker.request.neutralHelper ? 'NO_IMPROVEMENT'
    : 'ALLOWED';
  return { verdict, rank: rank ?? NaN, window };
}

function readRiders(input: MatchInput): Map<string, Rider> {
  const { chart, now, fromLeg = 0 } = input;
  const byBooking = new Map(chart.allocations.map((a) => [a.id, a]));
  const riders = new Map<string, Rider>();
  for (const request of input.requests) {
    const allocation = byBooking.get(request.allocationId)!;
    const eligible = eligibilityOf(chart, allocation.id);
    const kind = berthKind(chart, allocation.coachId, allocation.berthNumber);
    if (!eligible.ok || !eligible.value.eligible || !kind || !(request.expiresAt > now) || allocation.alight <= fromLeg) continue;
    riders.set(allocation.id, { allocation, request, kind, resource: resourceId(runId(chart.run), allocation.coachId!, allocation.berthNumber!), span: remaining(allocation, fromLeg), coachAt: chart.coaches.findIndex((c) => c.physicalId === allocation.coachId), bay: bayPosition(chart, resourceId(runId(chart.run), allocation.coachId!, allocation.berthNumber!)) ?? 0 });
  }
  return new Map([...riders].sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** Refuses bad input outright. Riders who cannot take part simply do not appear. */
export function buildGraph(input: MatchInput): Result<Graph> {
  const timeline = buildTimeline(input.chart);
  if (!timeline.ok) return timeline;
  const valid = validateRequests(input.chart, input.requests);
  if (!valid.ok) return valid;
  const parties = validateParties(input.chart, input.parties ?? []);
  if (!parties.ok) return parties;
  const partyOf = new Map(parties.value.flatMap((p) => p.members.map((m) => [m, p] as const)));
  const { fromLeg = 0 } = input;
  if (!Number.isInteger(fromLeg) || fromLeg < 0 || fromLeg >= timeline.value.legCount) return fail(problem('BAD_POSITION', 'The train is not on a leg of this route.', 'fromLeg'));
  const riders = readRiders(input);
  const blocks = blockSet(input);
  const groups = Map.groupBy(riders.values(), (r) => groupKey(input, r));
  const arcs = new Map<string, Map<string, Arc>>();
  for (const group of groups.values()) for (const taker of group) {
    const out = new Map<string, Arc>();
    for (const target of group) {
      const { verdict, rank, window } = judge(input, taker, target, blocks);
      const forParty = verdict === 'ONLY_FOR_PARTY';
      if (forParty && !partyOf.has(taker.allocation.id)) continue;
      if (verdict === 'ALLOWED' || forParty) out.set(target.allocation.id, {
        from: taker.allocation.id, to: target.allocation.id, resource: target.resource, rank, ranks: forParty ? 0 : taker.request.currentRank - rank, gain: forParty ? 0 : gainOver(input, taker, taker.request.currentRank - rank, window!), forParty,
        source: 'STATED', requestRevision: taker.request.revision, expiresAt: taker.request.expiresAt,
      });
    }
    arcs.set(taker.allocation.id, out);
  }
  return ok({ input, riders, arcs, blocked: blocks, partyOf });
}

/** For tests and staff tools only: the reason could reveal a block or another rider's wishes. */
export function explainArc(input: MatchInput, from: string, to: string): ArcVerdict {
  const riders = readRiders(input);
  const [a, b] = [riders.get(from), riders.get(to)];
  if (a && b) return judge(input, a, b, blockSet(input)).verdict;
  for (const id of [from, to]) {
    const e = eligibilityOf(input.chart, id);
    if (!e.ok || !e.value.eligible) return 'NOT_ELIGIBLE';
    const request = input.requests.find((r) => r.allocationId === id);
    if (!request) return 'NO_REQUEST';
    if (!(request.expiresAt > input.now)) return 'EXPIRED';
  }
  return 'NOT_ELIGIBLE';
}

export const MAX_LOOP = 4;
const unavailable = () => fail(problem('NOT_AVAILABLE', 'This is not available.'));

/** Two people who may not share any swap: a contact block, or the same rider on two bookings. */
export const mayNotShare = (graph: Graph, a: Rider, b: Rider): boolean =>
  a.allocation.holder === b.allocation.holder || (graph.blocked.size > 0 && graph.blocked.has(blockKey(a.allocation.holder, b.allocation.holder)));

/**
 * Checks one possible loop of two to four riders, each taking the next one's berth.
 * Party members move only as part of a package, so they are refused unless their `party` is given.
 * Invitations, the board and automatic matching all come through here. It never says why it refuses.
 */
export function proposeLoop(graph: Graph, ids: readonly string[], party?: Party): Result<Swap> {
  if (ids.length < 2 || ids.length > MAX_LOOP || new Set(ids).size !== ids.length) return unavailable();
  const lowest = ids.reduce((best, id, i) => (id < ids[best]! ? i : best), 0);
  const participants = [...ids.slice(lowest), ...ids.slice(0, lowest)];
  const riders: Rider[] = [];
  const arcs: Arc[] = [];
  for (const [i, id] of participants.entries()) {
    const rider = graph.riders.get(id);
    const arc = graph.arcs.get(id)?.get(participants[(i + 1) % participants.length]!);
    const theirs = graph.partyOf.get(id);
    if (!rider || !arc || (theirs && theirs !== party) || (arc.forParty && !party) || riders.some((r) => mayNotShare(graph, r, rider))) return unavailable();
    riders.push(rider);
    arcs.push(arc);
  }
  const window = windowOf(graph.input, riders);
  if (!window || (party && !window.whole)) return unavailable();
  const { board, alight } = window;
  const moves = riders.map((r, i): Move => ({
    allocationId: r.allocation.id, holder: r.allocation.holder, from: r.resource, to: arcs[i]!.resource, board, alight,
    gain: gainOver(graph.input, r, arcs[i]!.ranks, window), handovers: r.span.alight > alight ? 2 : 1,
  }));
  if (!party && !moves.some((m) => m.gain > 0)) return unavailable();
  return ok({
    participants, moves, chartRevision: graph.input.chart.sourceRevision,
    requestRevisions: Object.fromEntries(riders.map((r) => [r.allocation.id, r.request.revision])),
    expiresAt: Math.min(...riders.map((r) => r.request.expiresAt)), partial: !window.whole,
  });
}
export const proposePair = (graph: Graph, one: string, other: string): Result<Swap> => proposeLoop(graph, [one, other]);
