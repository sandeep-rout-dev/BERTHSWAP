import { legsOf, type Swap } from '@berthswap/domain';
import { MAX_LOOP, mayNotShare, type Graph } from './graph.ts';
import { windowOf } from './window.ts';

/** Tarjan's method, without recursion. Riders in different groups can never share a loop. */
export function components(out: readonly (readonly number[])[]): number[][] {
  const order = new Int32Array(out.length).fill(-1);
  const low = new Int32Array(out.length);
  const onStack = new Uint8Array(out.length);
  const nextArc = new Int32Array(out.length);
  const stack: number[] = [];
  const found: number[][] = [];
  let count = 0;
  for (let root = 0; root < out.length; root++) {
    if (order[root] !== -1) continue;
    const path = [root];
    while (path.length) {
      const v = path.at(-1)!;
      if (order[v] === -1) { order[v] = low[v] = count++; stack.push(v); onStack[v] = 1; }
      const w = out[v]![nextArc[v]!++];
      if (w !== undefined) {
        if (order[w] === -1) path.push(w);
        else if (onStack[w]) low[v] = Math.min(low[v]!, order[w]!);
        continue;
      }
      path.pop();
      const parent = path.at(-1);
      if (parent !== undefined) low[parent] = Math.min(low[parent]!, low[v]!);
      if (low[v] !== order[v]) continue;
      const group: number[] = [];
      for (let w2 = -1; w2 !== v;) { w2 = stack.pop()!; onStack[w2] = 0; group.push(w2); }
      found.push(group.sort((a, b) => a - b));
    }
  }
  return found;
}

export interface LoopLimits {
  readonly maxLength: number;
  /** Per group of riders who can reach each other, so a crowded coach cannot starve another. */
  readonly maxLoopsPerGroup: number;
  /** A time limit can make two runs differ. Use Infinity when the answer must repeat exactly. */
  readonly maxMillis: number;
  readonly clock: () => number;
}
export const DEFAULT_LIMITS: LoopLimits = Object.freeze({ maxLength: MAX_LOOP, maxLoopsPerGroup: 100_000, maxMillis: Infinity, clock: () => performance.now() });

export interface LoopSearch {
  /** Booking IDs in loop order, lowest first. Shorter loops come first. */
  readonly loops: readonly (readonly string[])[];
  /** True only if every loop up to the length limit was found. */
  readonly complete: boolean;
  readonly stoppedBy: 'NOTHING' | 'LOOP_LIMIT' | 'TIME_LIMIT';
  readonly byLength: readonly { readonly length: number; readonly found: number; readonly complete: boolean }[];
  /** Some group is large enough for loops longer than the limit. They were not looked for. */
  readonly longerLoopsPossible: boolean;
  readonly groups: number; readonly largestGroup: number;
  /** Riders left after dropping everyone who cannot be in any loop. */
  readonly ridersInGroups: number;
}

class OutOfTime extends Error {}

/** Finds every loop of 2 up to `maxLength` riders, or says exactly what it left out. */
export function findLoops(graph: Graph, limits: Partial<LoopLimits> = {}): LoopSearch {
  const { maxLength, maxLoopsPerGroup, maxMillis, clock } = { ...DEFAULT_LIMITS, ...limits };
  if (!Number.isInteger(maxLength) || maxLength < 2 || maxLength > MAX_LOOP || !(maxLoopsPerGroup >= 0) || !(maxMillis >= 0)) throw new RangeError('Loop limits are out of range.');
  const ids = [...graph.riders.keys()];
  const riders = [...graph.riders.values()];
  const indexOf = new Map(ids.map((id, i) => [id, i]));
  // Party members are handled as packages, not here.
  const free = (id: string) => !graph.partyOf.has(id);
  const groups = components(ids.map((id) => (free(id) ? [...graph.arcs.get(id)!.keys()].filter(free).map((to) => indexOf.get(to)!) : []))).filter((g) => g.length > 1);
  const lengths = Array.from({ length: maxLength - 1 }, (_, i) => ({ length: i + 2, loops: [] as string[][], complete: true }));
  const deadline = clock() + maxMillis;
  let steps = 0;
  let stoppedBy: LoopSearch['stoppedBy'] = 'NOTHING';

  const searchGroup = (group: readonly number[]) => {
    const n = group.length;
    const local = new Map(group.map((g, i) => [g, i]));
    const out: number[][] = group.map(() => []);
    const arc = new Uint8Array(n * n); // 0 none, 1 no gain, 2 gain
    const apart = new Uint8Array(n * n);
    group.forEach((g, a) => {
      for (const [to, { gain }] of graph.arcs.get(ids[g]!)!) {
        const b = local.get(indexOf.get(to)!);
        if (b !== undefined) { out[a]!.push(b); arc[a * n + b] = gain > 0 ? 2 : 1; }
      }
      out[a]!.sort((x, y) => x - y);
      group.forEach((h, b) => { if (a !== b && mayNotShare(graph, riders[g]!, riders[h]!)) apart[a * n + b] = 1; });
    });

    const first = riders[group[0]!]!.span;
    const sameJourneys = group.every((g) => { const { span, request } = riders[g]!; return span.board === first.board && span.alight === first.alight && !request.within; });
    const opens = group.map((g) => Math.max(riders[g]!.span.board, riders[g]!.request.within?.board ?? 0));
    const closes = group.map((g) => Math.min(riders[g]!.span.alight, riders[g]!.request.within?.alight ?? Infinity));

    /** Loops of one length whose lowest member is `start`, up to `quota`. */
    const from = (start: number, length: number, quota: number, into: number[][]) => {
      const path = [start];
      const extend = (gains: boolean, open: number, close: number): boolean => {
        if (++steps % 1024 === 0 && clock() > deadline) throw new OutOfTime();
        const v = path.at(-1)!;
        const closing = path.length === length - 1;
        for (const w of out[v]!) {
          if (w <= start || path.includes(w) || path.some((p) => apart[p * n + w])) continue;
          const [lo, hi] = [Math.max(open, opens[w]!), Math.min(close, closes[w]!)];
          if (lo >= hi) continue; // no stretch in common
          const better = gains || arc[v * n + w] === 2;
          if (closing) {
            const back = arc[w * n + start];
            if (!back || !(better || back === 2)) continue;
            if (!sameJourneys && !windowOf(graph.input, [...path, w].map((i) => riders[group[i]!]!))) continue;
            if (into.length >= quota) return false;
            into.push([...path, w]);
          } else {
            path.push(w);
            const more = extend(better, lo, hi);
            path.pop();
            if (!more) return false;
          }
        }
        return true;
      };
      return extend(false, opens[start]!, closes[start]!);
    };

    let left = maxLoopsPerGroup;
    const keep = (at: number, found: readonly number[][]) => { left -= found.length; lengths[at]!.loops.push(...found.map((l) => l.map((i) => ids[group[i]!]!))); };
    for (let at = 0; at < lengths.length; at++) {
      const { length } = lengths[at]!;
      const all: number[][] = [];
      let fits = true;
      try {
        for (let s = 0; s < n && fits; s++) fits = from(s, length, left, all);
      } catch (e) {
        if (!(e instanceof OutOfTime)) throw e;
        keep(at, all);
        throw e;
      }
      if (fits) { keep(at, all); continue; }
      // Too many. Start again, giving each rider a fair share; riders with few loops pass on what they do not use.
      lengths[at]!.complete = false;
      stoppedBy = 'LOOP_LIMIT';
      const shares: number[][][] = [];
      let room = left;
      try {
        for (let s = n - 1; s >= 0; s--) { const mine: number[][] = []; shares.push(mine); from(s, length, Math.floor(room / (s + 1)), mine); room -= mine.length; }
      } finally { keep(at, shares.reverse().flat()); }
    }
  };

  try {
    for (const group of groups) searchGroup(group);
  } catch (e) {
    if (!(e instanceof OutOfTime)) throw e;
    stoppedBy = 'TIME_LIMIT';
    for (const l of lengths) l.complete = false;
  }
  return {
    loops: lengths.flatMap((l) => l.loops), stoppedBy, complete: lengths.every((l) => l.complete),
    byLength: lengths.map(({ length, loops, complete }) => ({ length, found: loops.length, complete })),
    longerLoopsPossible: groups.some((g) => g.length > maxLength),
    groups: groups.length, largestGroup: Math.max(0, ...groups.map((g) => g.length)), ridersInGroups: groups.reduce((t, g) => t + g.length, 0),
  };
}

/** Everything needed to judge, store and replay one proposal. */
export interface Candidate {
  readonly key: string; readonly swap: Swap;
  readonly benefit: { readonly improved: number; readonly totalGain: number; readonly moves: number };
  /** Every berth and leg involved. Two candidates sharing one cannot both happen. */
  readonly touches: readonly string[];
  readonly layouts: readonly string[]; readonly policy: string;
  readonly approvals: readonly ('EVERY_PARTICIPANT' | 'STAFF_REVIEW')[];
  readonly checks: readonly string[];
}
/** Prototype review policy. Not a railway requirement. */
export const POLICY = 'demo-1';

export function candidateOf(graph: Graph, swap: Swap): Candidate {
  const coaches = new Set(swap.participants.map((id) => graph.riders.get(id)!.allocation.coachId));
  return {
    key: swap.participants.join('>'), swap,
    benefit: { improved: swap.moves.filter((m) => m.gain > 0).length, totalGain: swap.moves.reduce((t, m) => t + m.gain, 0), moves: swap.moves.length },
    touches: swap.moves.flatMap((m) => legsOf(m).map((leg) => `${m.from}@${leg}`)),
    layouts: [...new Set(graph.input.chart.coaches.filter((c) => coaches.has(c.physicalId)).map((c) => `${c.layoutId}@${c.layoutRevision}`))],
    policy: POLICY, approvals: ['EVERY_PARTICIPANT', 'STAFF_REVIEW'],
    checks: ['ELIGIBLE', 'LIVE_REQUESTS', 'SAME_COACH', 'SAME_JOURNEY', 'NO_CONTACT_BLOCK', 'ALL_ACCEPT_NEW_BERTH', 'NOBODY_WORSE', 'SOMEONE_BETTER'],
  };
}
