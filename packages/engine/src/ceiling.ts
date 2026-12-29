import { groupKey, type Graph } from './graph.ts';

/** Goals in order: people improved, then total gain, then fewer extra changes of berth. */
export interface Weights { readonly person: number; readonly gain: number }
/** Weights so large that a later goal can never outweigh an earlier one. Whole numbers, so sums stay exact. */
export function strictWeights(riders: number): Weights {
  const extra = 2 * riders + 1; // more than all possible extra changes together
  return { gain: extra, person: riders * 5 * extra + extra };
}
export const arcWeight = (gain: number, w: Weights): number => (gain > 0 ? w.person + gain * w.gain : -1);

/** Best one-to-one assignment (the Hungarian method). `value` is n × n; NaN means not allowed. Everyone may keep their own berth. */
export function assign(n: number, value: (i: number, j: number) => number): { next: number[]; total: number; give: number[]; take: number[] } {
  const big = 2 ** 50;
  const cost = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = i === j ? 0 : value(i, j); cost[i * n + j] = Number.isNaN(v) ? big / n : -v; }
  const u = new Float64Array(n + 1), v = new Float64Array(n + 1);
  const rowOf = new Int32Array(n + 1), way = new Int32Array(n + 1);
  for (let i = 1; i <= n; i++) {
    rowOf[0] = i;
    let j0 = 0;
    const least = new Float64Array(n + 1).fill(Infinity);
    const done = new Uint8Array(n + 1);
    do {
      done[j0] = 1;
      const row = rowOf[j0]!;
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (done[j]) continue;
        const c = cost[(row - 1) * n + j - 1]! - u[row]! - v[j]!;
        if (c < least[j]!) { least[j] = c; way[j] = j0; }
        if (least[j]! < delta) { delta = least[j]!; j1 = j; }
      }
      for (let j = 0; j <= n; j++) if (done[j]) { u[rowOf[j]!]! += delta; v[j]! -= delta; } else least[j]! -= delta;
      j0 = j1;
    } while (rowOf[j0] !== 0);
    do { const j1 = way[j0]!; rowOf[j0] = rowOf[j1]!; j0 = j1; } while (j0);
  }
  const next = new Array<number>(n).fill(0);
  let total = 0;
  for (let j = 1; j <= n; j++) { const i = rowOf[j]! - 1; next[i] = j - 1; total -= cost[i * n + j - 1]!; }
  return { next, total, give: Array.from({ length: n }, (_, i) => -u[i + 1]!), take: Array.from({ length: n }, (_, j) => -v[j + 1]!) };
}

/** Riders grouped so that only riders in one group could ever exchange. */
export function coachGroups(graph: Graph): string[][] {
  return [...Map.groupBy(graph.riders.values(), (r) => groupKey(graph.input, r)).values()].map((g) => g.map((r) => r.allocation.id));
}

export interface Ceiling {
  /** Nobody can improve more riders than this, however long the loops. Contact blocks inside long loops are ignored, so it may be too high but never too low. */
  readonly improved: number;
  /** Per group: prices that prove it. For every arrow, give[i] + take[j] is at least 1 if the rider gains and at least 0 otherwise. */
  readonly proof: readonly { readonly riders: readonly string[]; readonly give: readonly number[]; readonly take: readonly number[] }[];
}
/** `hopeful` names the parties that might still be brought closer; each of their members may count as improved. */
export function ceilingOf(graph: Graph, hopeful: ReadonlySet<string> = new Set()): Ceiling {
  const counted = new Set([...graph.partyOf].filter(([, p]) => hopeful.has(p.id)).map(([id]) => id));
  let improved = counted.size;
  const proof = coachGroups(graph).map((riders) => {
    const r = assign(riders.length, (i, j) => { const arc = graph.arcs.get(riders[i]!)!.get(riders[j]!); return arc ? Number(arc.gain > 0 && !counted.has(riders[i]!)) : NaN; });
    improved += r.total;
    return { riders, give: r.give, take: r.take };
  });
  return { improved, proof };
}
