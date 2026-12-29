import { ok, type MatchInput, type Result, type Swap } from '@berthswap/domain';
import { buildGraph, proposePair, type Graph } from './graph.ts';

interface Pair { readonly swap: Swap; readonly ranks: readonly [number, number]; readonly arrivals: readonly [number, number] }
/** Compares lists of numbers left to right; lower comes first. */
const compare = (a: readonly number[], b: readonly number[]): number => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! - b[i]!; return 0; };
const improvedIn = (s: Swap) => s.moves.filter((m) => m.gain > 0).length;
const gainOf = (s: Swap) => s.moves.reduce((n, m) => n + m.gain, 0);

function allPairs(graph: Graph): Pair[] {
  const pairs: Pair[] = [];
  for (const [a, out] of graph.arcs) for (const [b, arc] of out) {
    if (a > b) continue;
    const swap = proposePair(graph, a, b);
    if (!swap.ok) continue;
    const arrivals = [graph.riders.get(a)!.request.sequence, graph.riders.get(b)!.request.sequence].sort((x, y) => x - y) as [number, number];
    pairs.push({ swap: swap.value, ranks: [arc.rank, graph.arcs.get(b)!.get(a)!.rank], arrivals });
  }
  return pairs;
}

/** Takes pairs in the given order, skipping any rider already used. */
function takeInOrder(pairs: Pair[], order: (p: Pair) => readonly number[]): Swap[] {
  const used = new Set<string>();
  const keyed = pairs.map((p) => ({ p, key: order(p) }));
  keyed.sort((x, y) => compare(x.key, y.key) || (x.p.swap.participants.join() < y.p.swap.participants.join() ? -1 : 1));
  return keyed.flatMap(({ p: { swap } }) => {
    if (swap.moves.some((m) => used.has(m.holder))) return [];
    swap.moves.forEach((m) => used.add(m.holder));
    return [swap];
  });
}

/** Four simple ways to choose pairs. They exist to be compared against; none claims to be best. */
export const METHODS = {
  NO_SWAP: () => [],
  /** As each request arrives, it takes whoever has waited longest. */
  FIRST_COME: (pairs) => takeInOrder(pairs, ({ arrivals: [earlier, later] }) => [later, earlier]),
  /** Most people improved, then the largest total gain. */
  GREEDY: (pairs) => takeInOrder(pairs, ({ swap, arrivals }) => [-improvedIn(swap), -gainOf(swap), ...arrivals]),
  /** Pairs in which both riders get their highest choices. */
  RANKED: (pairs) => takeInOrder(pairs, ({ ranks, arrivals }) => [Math.max(...ranks), ranks[0] + ranks[1], ...arrivals]),
} as const satisfies Record<string, (pairs: Pair[]) => Swap[]>;
export type MethodName = keyof typeof METHODS;

export interface MatchResult { readonly method: MethodName; readonly swaps: readonly Swap[]; readonly improved: number; readonly totalGain: number; readonly pairsConsidered: number }

export function matchWith(method: MethodName, input: MatchInput): Result<MatchResult> {
  const graph = buildGraph(input);
  if (!graph.ok) return graph;
  const pairs = allPairs(graph.value);
  const swaps = METHODS[method](pairs).sort((a: Swap, b: Swap) => (a.participants[0]! < b.participants[0]! ? -1 : 1));
  return ok({ method, swaps, improved: swaps.reduce((n: number, s: Swap) => n + improvedIn(s), 0), totalGain: swaps.reduce((n: number, s: Swap) => n + gainOf(s), 0), pairsConsidered: pairs.length });
}
