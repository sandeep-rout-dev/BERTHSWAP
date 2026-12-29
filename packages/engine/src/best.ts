import { ok, type MatchInput, type Result, type Swap } from '@berthswap/domain';
import { arcWeight, assign, ceilingOf, strictWeights, type Ceiling, type Weights } from './ceiling.ts';
import { buildGraph, proposeLoop, type Graph } from './graph.ts';
import { DEFAULT_LIMITS, POLICY, components, findLoops, type LoopLimits, type LoopSearch } from './loops.ts';
import { pack, type PackBudget } from './pack.ts';
import { gainOver, windowOf } from './window.ts';

export interface BestOptions extends LoopLimits {
  /** Breaks exact ties. Recorded in the result so it can be replayed. */
  readonly seed: string;
  readonly rounds: number;
  /** Search steps allowed per group of riders and goal. */
  readonly maxSteps: number;
}
export const DEFAULT_BEST: BestOptions = Object.freeze({ ...DEFAULT_LIMITS, seed: 'berthswap', rounds: 200, maxSteps: 3_000_000 });

export interface BestResult {
  readonly swaps: readonly Swap[];
  /** `moves` counts changes of berth, including going back. */
  readonly score: { readonly improved: number; readonly totalGain: number; readonly moves: number };
  /** No set of loops up to the length limit can improve more riders than this. */
  readonly bound: number;
  /** No set of loops of any length can improve more riders than this. */
  readonly ceiling: number;
  readonly ceilingProof: Ceiling['proof'];
  /** The number of riders improved is proved to be the most possible at this loop length. */
  readonly primaryProven: boolean;
  /** Total gain and extra changes of berth are proved best too. */
  readonly fullyProven: boolean;
  readonly exit: 'PROVEN' | 'LOOP_LIMIT' | 'STEP_LIMIT' | 'TIME_LIMIT';
  readonly seed: string; readonly maxLength: number;
  readonly search: Omit<LoopSearch, 'loops'>;
  readonly steps: number;
}

/** `idle` counts changes of berth beyond one for each rider who gains. */
interface Loop { readonly ids: readonly string[]; readonly people: number; readonly gain: number; readonly idle: number }
type Goals = readonly [people: number, gain: number, idle: number];
const better = (a: Goals, b: Goals) => (a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] < b[2]);
const goalsOf = (loops: readonly Loop[]): Goals => loops.reduce<Goals>(([p, g, i], l) => [p + l.people, g + l.gain, i + l.idle], [0, 0, 0]);

function tieOrder(seed: string, key: string): number {
  let h = 2166136261;
  for (const text of [seed, '|', key]) for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function describe(graph: Graph, ids: readonly string[]): Loop {
  const riders = ids.map((id) => graph.riders.get(id)!);
  const window = windowOf(graph.input, riders)!;
  let [people, gain, handovers] = [0, 0, 0];
  for (const [i, r] of riders.entries()) {
    const g = gainOver(graph.input, r, graph.arcs.get(ids[i]!)!.get(ids[(i + 1) % ids.length]!)!.ranks, window);
    gain += g;
    if (g > 0) people++;
    handovers += r.span.alight > window.alight ? 2 : 1;
  }
  return { ids, people, gain, idle: handovers - people };
}

/**
 * Starts from the best exchange with loops of any length, then cuts long loops into short ones.
 * When two riders accept each other's destination equally, the cut costs nothing.
 */
function cutFromCeiling(graph: Graph, ids: readonly string[], maxLength: number, weights: Weights): { loops: Loop[]; total: number; prices: number[] } {
  const arcs = ids.map((id) => graph.arcs.get(id)!);
  const value = (i: number, j: number) => { if (i === j) return 0; const arc = arcs[i]!.get(ids[j]!); return arc ? arcWeight(arc.gain, weights) : NaN; };
  const { next, total, give, take } = assign(ids.length, value);
  const legal = (loop: readonly number[]) => proposeLoop(graph, loop.map((i) => ids[i]!)).ok;
  const pending: number[][] = [];
  const seen = new Set<number>();
  for (let s = 0; s < ids.length; s++) { const loop: number[] = []; for (let i = s; !seen.has(i); i = next[i]!) { seen.add(i); loop.push(i); } if (loop.length > 1) pending.push(loop); }
  const loops: Loop[] = [];
  while (pending.length) {
    const loop = pending.pop()!;
    if (loop.length <= maxLength && legal(loop)) { loops.push(describe(graph, loop.map((i) => ids[i]!))); continue; }
    // Cutting at (a, b) sends rider a where b was going and b where a was going.
    let [cut, most]: [[number, number] | null, number] = [null, -Infinity];
    const at = (k: number) => loop[k % loop.length]!;
    for (let a = 0; a < loop.length; a++) for (let b = a + 1; b < loop.length; b++) {
      const change = value(at(a), at(b + 1)) + value(at(b), at(a + 1)) - value(at(a), at(a + 1)) - value(at(b), at(b + 1));
      // On a tie, prefer a piece that already fits.
      const fits = [b - a, loop.length - (b - a)].some((n) => n === maxLength) ? 0.5 : 0;
      if (change + fits > most) { most = change + fits; cut = [a, b]; }
    }
    if (!cut) continue;
    for (const part of [loop.slice(cut[0] + 1, cut[1] + 1), [...loop.slice(cut[1] + 1), ...loop.slice(0, cut[0] + 1)]]) if (part.length > 1) pending.push(part);
  }
  return { loops, total, prices: give.map((g, i) => g + take[i]!) };
}

/** Joins groups that contain the same person, so nobody can be used in two places at once. */
function rounds(graph: Graph): string[][] {
  const ids = [...graph.riders.keys()];
  const index = new Map(ids.map((id, i) => [id, i]));
  const links = ids.map((id) => [...graph.arcs.get(id)!.keys()].map((to) => index.get(to)!));
  const groups = components(links).filter((g) => g.length > 1);
  const parent = groups.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)));
  const home = new Map<string, number>();
  groups.forEach((g, i) => g.forEach((r) => { const who = graph.riders.get(ids[r]!)!.allocation.holder; const h = home.get(who); if (h === undefined) home.set(who, i); else parent[root(i)] = root(h); }));
  return [...Map.groupBy(groups.keys(), root).values()].map((all) => all.flatMap((i) => groups[i]!.map((r) => ids[r]!)).sort((a, b) => (a < b ? -1 : 1)));
}

export function bestOf(graph: Graph, options: Partial<BestOptions> = {}): BestResult {
  const o = { ...DEFAULT_BEST, ...options };
  const deadline = o.clock() + o.maxMillis;
  let late = false;
  const outOfTime = () => (late ||= o.clock() > deadline);
  const { loops: found, ...search } = findLoops(graph, { ...o, maxMillis: Math.max(0, deadline - o.clock()) });
  if (search.stoppedBy === 'TIME_LIMIT') late = true;
  const ceiling = ceilingOf(graph);
  const budget: PackBudget = { rounds: o.rounds, maxSteps: o.maxSteps, outOfTime };

  const groups = rounds(graph);
  const groupOf = new Map(groups.flatMap((g, i) => g.map((id) => [id, i] as const)));
  const loopsIn: Loop[][] = groups.map(() => []);
  for (const ids of found) loopsIn[groupOf.get(ids[0]!)!]!.push(describe(graph, ids));

  let steps = 0, bound = 0;
  let primary = search.complete, full = search.complete;
  const picked: Loop[] = [];
  groups.forEach((listed, g) => {
    // The seed sets the order of riders, so who wins an exact tie does not depend on booking numbers.
    const group = [...listed].sort((a, b) => tieOrder(o.seed, a) - tieOrder(o.seed, b) || (a < b ? -1 : 1));
    const holders = new Map<string, number>();
    const memberOf = new Map(group.map((id) => { const who = graph.riders.get(id)!.allocation.holder; if (!holders.has(who)) holders.set(who, holders.size); return [id, holders.get(who)!] as const; }));
    const strict = strictWeights(group.length);
    const guess = cutFromCeiling(graph, group, o.maxLength, strict);
    const key = (l: Loop) => l.ids.join('>');
    const loops = [...new Map([...loopsIn[g]!, ...guess.loops].map(rotate).map((l) => [key(l), l])).values()]
      .map((l) => ({ l, order: tieOrder(o.seed, key(l)) })).sort((a, b) => a.order - b.order || (key(a.l) < key(b.l) ? -1 : 1)).map((x) => x.l);
    const members = loops.map((l) => l.ids.map((id) => memberOf.get(id)!));
    const at = new Map(loops.map((l, i) => [key(l), i]));

    // The guess may use one person twice when they have two bookings; keep only what is legal.
    let best: number[] = [];
    const busy = new Set<number>();
    for (const l of guess.loops) { const i = at.get(key(rotate(l)))!; if (!members[i]!.some((m) => busy.has(m))) { best.push(i); members[i]!.forEach((m) => busy.add(m)); } }
    const goals = (chosen: readonly number[]) => goalsOf(chosen.map((i) => loops[i]!));
    const run = (w: Weights, weightOf: (l: Loop) => number, cut = cutFromCeiling(graph, group, o.maxLength, w)) => {
      const prices = new Array<number>(holders.size).fill(0);
      group.forEach((id, i) => { const m = memberOf.get(id)!; prices[m] = Math.max(prices[m]!, cut.prices[i]!); });
      const r = pack(holders.size, loops.map((l, i) => ({ members: members[i]!, weight: weightOf(l) })), best, budget, prices);
      steps += r.steps;
      if (better(goals(r.chosen), goals(best))) best = [...r.chosen];
      return r;
    };
    const allGoals = (w: Weights) => run(w, (l) => l.people * w.person + l.gain * w.gain - l.idle, w === strict ? guess : undefined);
    const total = () => { const [p, gain, idle] = goals(best); return p * strict.person + gain * strict.gain - idle; };

    let most = Math.floor((guess.total + group.length) / strict.person);
    let [primaryHere, fullHere] = [false, false];
    if (!loops.length) {
      // No legal loop here. (If the loop search was cut short, `search.complete` stops this being used as proof.)
      most = 0;
      primaryHere = fullHere = true;
    } else if (total() < guess.total) {
      if (goals(best)[0] < most) {
        // Stage 1: people only. The all-goals ceiling still gives usable prices: divide by the weight of a person, rounding up.
        const r = run(strict, (l) => l.people, { ...guess, prices: guess.prices.map((p) => Math.ceil(p / strict.person)) });
        most = Math.min(most, r.upper);
      }
      primaryHere = goals(best)[0] === most;
      // Stage 2: gain as well. Moderate weights are easier to prove; if they give up a person, use strict ones.
      const extra = graph.input.lab?.partialJourneys ? 2 * group.length : group.filter((id) => graph.riders.get(id)!.request.neutralHelper).length;
      for (const w of [{ gain: extra + 1, person: 10 * (extra + 1) }, strict]) {
        const r = allGoals(w);
        if (!r.proven) break;
        if (goals(r.chosen)[0] === most && primaryHere) { fullHere = true; break; }
      }
    }
    if (total() === guess.total) primaryHere = fullHere = true;
    if (goals(best)[0] === most) primaryHere = true;
    bound += most;
    primary &&= primaryHere;
    full &&= fullHere;
    picked.push(...best.map((i) => loops[i]!));
  });

  const swaps = picked.map((l) => { const s = proposeLoop(graph, l.ids); if (!s.ok) throw new Error('A chosen loop is not legal.'); return s.value; }).sort((a, b) => (a.participants[0]! < b.participants[0]! ? -1 : 1));
  const [improved, totalGain, idle] = goalsOf(picked);
  // If loops are missing, only the any-length ceiling can support a claim.
  const limit = search.complete ? Math.min(bound, ceiling.improved) : ceiling.improved;
  const primaryProven = primary || improved === ceiling.improved;
  const exit = late ? 'TIME_LIMIT' : full ? 'PROVEN' : !search.complete ? 'LOOP_LIMIT' : 'STEP_LIMIT';
  return { swaps, score: { improved, totalGain, moves: improved + idle }, bound: limit, ceiling: ceiling.improved, ceilingProof: ceiling.proof, primaryProven, fullyProven: full, exit, seed: o.seed, maxLength: o.maxLength, search, steps };
}

function rotate(l: Loop): Loop {
  const low = l.ids.reduce((best, id, i) => (id < l.ids[best]! ? i : best), 0);
  return low ? { ...l, ids: [...l.ids.slice(low), ...l.ids.slice(0, low)] } : l;
}

/** The main entry point: reads a chart and requests, and returns the best set of swaps it can prove or find. */
export function matchBest(input: MatchInput, options: Partial<BestOptions> = {}): Result<BestResult> {
  const graph = buildGraph(input);
  return graph.ok ? ok(bestOf(graph.value, options)) : graph;
}

/** A file that lets anyone check the decision without this engine. Contains made-up data only. */
export interface Certificate extends Pick<BestResult, 'swaps' | 'score' | 'bound' | 'ceiling' | 'ceilingProof' | 'primaryProven' | 'fullyProven' | 'exit' | 'seed' | 'maxLength' | 'search'> {
  readonly format: 'berthswap-certificate-1'; readonly simulated: true; readonly engine: string; readonly policy: string; readonly input: MatchInput;
}
export const ENGINE_VERSION = 'phase-5';

export function certify(input: MatchInput, options: Partial<BestOptions> = {}): Certificate {
  const r = matchBest(input, options);
  if (!r.ok) throw new Error(r.problems[0]!.message);
  const { steps: _steps, ...result } = r.value;
  return { format: 'berthswap-certificate-1', simulated: true, engine: ENGINE_VERSION, policy: POLICY, input, ...result };
}
