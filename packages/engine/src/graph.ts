import {
  berthKind, buildTimeline, eligibilityOf, fail, ok, problem, resourceId, runId, validateRequests,
  type Allocation, type BerthKind, type MatchInput, type Move, type ResourceId, type Result, type Swap, type SwapRequest,
} from '@berthswap/domain';

export interface Rider { readonly allocation: Allocation; readonly request: SwapRequest; readonly resource: ResourceId; readonly kind: BerthKind }
/** `from` would take the berth `to` has now. */
export interface Arc { readonly from: string; readonly to: string; readonly resource: ResourceId; readonly rank: number; readonly gain: number; readonly source: 'STATED'; readonly requestRevision: number; readonly expiresAt: number }
export interface Graph { readonly input: MatchInput; readonly riders: ReadonlyMap<string, Rider>; readonly arcs: ReadonlyMap<string, ReadonlyMap<string, Arc>>; readonly blocked: ReadonlySet<string> }

export type ArcVerdict = 'ALLOWED' | 'SAME_RIDER' | 'NOT_ELIGIBLE' | 'NO_REQUEST' | 'EXPIRED' | 'DIFFERENT_COACH' | 'DIFFERENT_JOURNEY' | 'BLOCKED' | 'NOT_ACCEPTED' | 'WOULD_BE_WORSE' | 'NO_IMPROVEMENT';

const blockKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const blockSet = (input: MatchInput) => new Set(input.blocks.map(([a, b]) => blockKey(a, b)));

function bestRank(taker: Rider, target: Rider): number | null {
  const ranks = taker.request.options.filter((o) => o.kinds?.includes(target.kind) || o.resources?.includes(target.resource)).map((o) => o.rank);
  return ranks.length ? Math.min(...ranks) : null;
}

/** The only place that decides whether one rider may take another's berth. */
function judge(taker: Rider, target: Rider, blocks: ReadonlySet<string>): { verdict: ArcVerdict; rank: number } {
  const [a, b] = [taker.allocation, target.allocation];
  const rank = bestRank(taker, target);
  const verdict: ArcVerdict =
    a.holder === b.holder ? 'SAME_RIDER'
    : a.coachId !== b.coachId ? 'DIFFERENT_COACH'
    : a.board !== b.board || a.alight !== b.alight ? 'DIFFERENT_JOURNEY'
    : blocks.has(blockKey(a.holder, b.holder)) ? 'BLOCKED'
    : rank === null ? 'NOT_ACCEPTED'
    : rank > taker.request.currentRank ? 'WOULD_BE_WORSE'
    : rank === taker.request.currentRank && !taker.request.neutralHelper ? 'NO_IMPROVEMENT'
    : 'ALLOWED';
  return { verdict, rank: rank ?? NaN };
}

function readRiders(input: MatchInput): Map<string, Rider> {
  const { chart, now } = input;
  const byBooking = new Map(chart.allocations.map((a) => [a.id, a]));
  const riders = new Map<string, Rider>();
  for (const request of input.requests) {
    const allocation = byBooking.get(request.allocationId)!;
    const eligible = eligibilityOf(chart, allocation.id);
    const kind = berthKind(chart, allocation.coachId, allocation.berthNumber);
    if (!eligible.ok || !eligible.value.eligible || !kind || !(request.expiresAt > now)) continue;
    riders.set(allocation.id, { allocation, request, kind, resource: resourceId(runId(chart.run), allocation.coachId!, allocation.berthNumber!) });
  }
  return new Map([...riders].sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** Refuses bad input outright. Riders who cannot take part simply do not appear. */
export function buildGraph(input: MatchInput): Result<Graph> {
  const timeline = buildTimeline(input.chart);
  if (!timeline.ok) return timeline;
  const valid = validateRequests(input.chart, input.requests);
  if (!valid.ok) return valid;
  const riders = readRiders(input);
  const blocks = blockSet(input);
  // Only riders in the same coach with the same journey can match, so compare within those groups.
  const groups = Map.groupBy(riders.values(), ({ allocation: a }) => `${a.coachId}|${a.board}|${a.alight}`);
  const arcs = new Map<string, Map<string, Arc>>();
  for (const group of groups.values()) for (const taker of group) {
    const out = new Map<string, Arc>();
    for (const target of group) {
      const { verdict, rank } = judge(taker, target, blocks);
      if (verdict === 'ALLOWED') out.set(target.allocation.id, {
        from: taker.allocation.id, to: target.allocation.id, resource: target.resource, rank, gain: taker.request.currentRank - rank,
        source: 'STATED', requestRevision: taker.request.revision, expiresAt: taker.request.expiresAt,
      });
    }
    arcs.set(taker.allocation.id, out);
  }
  return ok({ input, riders, arcs, blocked: blocks });
}

/** For tests and staff tools only: the reason could reveal a block or another rider's wishes. */
export function explainArc(input: MatchInput, from: string, to: string): ArcVerdict {
  const riders = readRiders(input);
  const [a, b] = [riders.get(from), riders.get(to)];
  if (a && b) return judge(a, b, blockSet(input)).verdict;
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
  a.allocation.holder === b.allocation.holder || graph.blocked.has(blockKey(a.allocation.holder, b.allocation.holder));

/**
 * Checks one possible loop of two to four riders, each taking the next one's berth.
 * Invitations, the board and automatic matching all come through here. It never says why it refuses.
 */
export function proposeLoop(graph: Graph, ids: readonly string[]): Result<Swap> {
  if (ids.length < 2 || ids.length > MAX_LOOP || new Set(ids).size !== ids.length) return unavailable();
  const lowest = ids.reduce((best, id, i) => (id < ids[best]! ? i : best), 0);
  const participants = [...ids.slice(lowest), ...ids.slice(0, lowest)];
  const moves: Move[] = [];
  const riders: Rider[] = [];
  for (const [i, id] of participants.entries()) {
    const rider = graph.riders.get(id);
    const arc = graph.arcs.get(id)?.get(participants[(i + 1) % participants.length]!);
    if (!rider || !arc || riders.some((r) => mayNotShare(graph, r, rider))) return unavailable();
    riders.push(rider);
    const { holder, board, alight } = rider.allocation;
    moves.push({ allocationId: id, holder, from: rider.resource, to: arc.resource, board, alight, gain: arc.gain });
  }
  if (!moves.some((m) => m.gain > 0)) return unavailable();
  return ok({
    participants, moves, chartRevision: graph.input.chart.sourceRevision,
    requestRevisions: Object.fromEntries(riders.map((r) => [r.allocation.id, r.request.revision])),
    expiresAt: Math.min(...riders.map((r) => r.request.expiresAt)),
  });
}
export const proposePair = (graph: Graph, one: string, other: string): Result<Swap> => proposeLoop(graph, [one, other]);
