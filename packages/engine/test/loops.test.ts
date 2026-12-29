import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { parseChart, type MatchInput } from '@berthswap/domain';
import { check } from '../../checker/src/index.ts';
import { CASES, DEFAULT_PARAMS, caseMatchInput, generateWorld, worldMatchInput, type SimParams } from '../../simulator/src/index.ts';
import { buildGraph, candidateOf, components, findLoops, proposeLoop, type Graph, type LoopLimits } from '../src/index.ts';

const graphOf = (i: MatchInput): Graph => { const g = buildGraph(i); if (!g.ok) throw new Error(JSON.stringify(g.problems)); return g.value; };
const caseGraph = (id: string) => graphOf(caseMatchInput(CASES.find((c) => c.id === id)!)!);
const world = (over: Partial<SimParams> = {}, helperShare = 0) => { const w = generateWorld({ ...DEFAULT_PARAMS, optIn: 1, journeys: 'FULL', riders: 72, ...over }); if (!w.ok) throw new Error('world'); return worldMatchInput(w.value, { helperShare }); };
const keys = (loops: readonly (readonly string[])[]) => loops.map((l) => l.join('>')).sort();
const find = (g: Graph, limits?: Partial<LoopLimits>) => findLoops(g, limits);

/** Riders 1..n on berths 1..n; arrows[i] lists who rider i+1 would take from. */
function drawn(arrows: number[][], blocks: [number, number][] = [], helpers: number[] = []): MatchInput {
  const base = CASES.find((c) => c.id === 'D01')!.charts[0]!.chart;
  const chart = parseChart({ ...base, allocations: arrows.map((_, i) => ({ ...base.allocations[0]!, id: `alloc-${i + 1}`, bookingReference: `DEMO-00000${i + 1}`, holder: `rider-${i + 1}`, berthNumber: i + 1 })) });
  if (!chart.ok) throw new Error();
  return {
    chart: chart.value, now: 0, blocks: blocks.map(([a, b]) => [`rider-${a}`, `rider-${b}`] as const),
    requests: arrows.flatMap((to, i) => to.length ? [{ id: `req-${i + 1}`, allocationId: `alloc-${i + 1}`, holder: `rider-${i + 1}`, sequence: i, revision: 1, expiresAt: 100 + i, currentRank: 1, neutralHelper: helpers.includes(i + 1),
      options: [{ rank: helpers.includes(i + 1) ? 1 : 0, resources: to.map((t) => `D9001@2027-01-10#1/coach-1/${t}`) }] }] : []),
  };
}
const short = (loops: readonly (readonly string[])[]) => loops.map((l) => l.map((x) => x.slice(6)).join('')).sort();

describe('written cases', () => {
  test('D02: finds the three-way loop and no pair', () => { const r = find(caseGraph('D02')); expect(short(r.loops)).toEqual(['123']); expect(r.byLength.map((x) => x.found)).toEqual([0, 1, 0]); });
  test('D03: finds both the pair and the four-way loop', () => expect(short(find(caseGraph('D03')).loops)).toEqual(['12', '1345']));
  test('S01: finds the four-way loop', () => expect(short(find(caseGraph('S01')).loops)).toEqual(['1234']));
  test('D11: a block removes the loop', () => expect(find(caseGraph('D11')).loops).toEqual([]));
  test('S07: a block between riders who are not neighbours also removes it', () => expect(find(caseGraph('S07')).loops).toEqual([]));
  test('every loop in every case passes the independent checker', () => {
    for (const c of CASES) { const i = caseMatchInput(c); if (!i) continue; const g = graphOf(i);
      for (const l of find(g).loops) { const s = proposeLoop(g, l); expect(s.ok && check(i, [s.value])).toEqual([]); } }
  });
});

describe('one loop, one name', () => {
  const g = graphOf(drawn([[2, 3], [3, 1], [1, 2]]));
  test('the same loop from any starting rider is one proposal', () => {
    const [a, b, c] = ['alloc-1', 'alloc-2', 'alloc-3'];
    const all = [[a, b, c], [b, c, a], [c, a, b]].map((l) => proposeLoop(g, l as string[]));
    expect(all[0]!.ok && all[0]!.value.participants).toEqual([a, b, c]);
    expect(all[1]).toEqual(all[0]); expect(all[2]).toEqual(all[0]);
  });
  test('the reverse direction is a different loop', () => expect(short(find(g).loops)).toEqual(['12', '123', '13', '132', '23']));
  test.each([[['alloc-1']], [['alloc-1', 'alloc-1']], [['alloc-1', 'alloc-2', 'alloc-1']], [['alloc-1', 'nobody']], [[]]])('refuses %j without a reason', (ids) =>
    expect(proposeLoop(g, ids)).toMatchObject({ ok: false, problems: [{ code: 'NOT_AVAILABLE' }] }));
  test('inviting blocked riders into a larger loop by hand is refused, even when they are not neighbours', () => {
    const ids = ['alloc-1', 'alloc-2', 'alloc-3', 'alloc-4'];
    expect(proposeLoop(caseGraph('S01'), ids).ok).toBe(true);
    expect(proposeLoop(caseGraph('S07'), ids)).toMatchObject({ ok: false, problems: [{ code: 'NOT_AVAILABLE' }] });
  });
  test('refuses five riders', () => { const five = graphOf(drawn([[2], [3], [4], [5], [1]])); expect(proposeLoop(five, [1, 2, 3, 4, 5].map((n) => `alloc-${n}`)).ok).toBe(false); });
});

describe('groups that can reach each other', () => {
  test('property: matches a plain reachability check', async () => {
    await fc.assert(fc.property(fc.array(fc.uniqueArray(fc.nat(7), { maxLength: 4 }), { minLength: 1, maxLength: 8 }), (raw) => {
      const n = raw.length;
      const out = raw.map((l, i) => l.filter((x) => x < n && x !== i));
      const reach = (from: number) => { const seen = new Set([from]); const go = [from]; while (go.length) for (const t of out[go.pop()!]!) if (!seen.has(t)) { seen.add(t); go.push(t); } return seen; };
      const r = out.map((_, i) => reach(i));
      const want = new Set(out.map((_, i) => [...r[i]!].filter((j) => r[j]!.has(i)).sort().join()));
      expect(new Set(components(out).map((c) => [...c].sort().join()))).toEqual(want);
    }), { numRuns: 1000 });
  });
  test('a chain of 50,000 does not overflow', () => expect(components(Array.from({ length: 50_000 }, (_, i) => (i ? [i - 1] : [])))).toHaveLength(50_000));
});

describe('completeness', () => {
  test('property: finds exactly the loops a brute-force search finds, with blocks and helpers', async () => {
    let total = 0;
    await fc.assert(fc.property(fc.array(fc.uniqueArray(fc.integer({ min: 1, max: 7 }), { maxLength: 5 }), { minLength: 2, maxLength: 7 }), fc.uniqueArray(fc.tuple(fc.integer({ min: 1, max: 7 }), fc.integer({ min: 1, max: 7 })), { maxLength: 2 }), fc.uniqueArray(fc.integer({ min: 1, max: 7 }), { maxLength: 4 }), (raw, blocks, helpers) => {
      const n = raw.length;
      const arrows = raw.map((l, i) => l.filter((x) => x <= n && x !== i + 1));
      const real = blocks.filter(([a, b]) => a !== b);
      const want: string[] = [];
      const extend = (p: number[]) => {
        if (p.length > 1 && arrows[p.at(-1)! - 1]!.includes(p[0]!) && p.some((x) => !helpers.includes(x)) && !real.some(([a, b]) => p.includes(a) && p.includes(b))) want.push(p.join(''));
        if (p.length < 4) for (const x of arrows[p.at(-1)! - 1]!) if (x > p[0]! && !p.includes(x)) extend([...p, x]);
      };
      for (let s = 1; s <= n; s++) extend([s]);
      total += want.length;
      const r = find(graphOf(drawn(arrows, real, helpers)));
      expect(short(r.loops)).toEqual(want.sort());
      expect(r.complete).toBe(true);
    }), { numRuns: 1000 });
    expect(total).toBeGreaterThan(1000);
  });
  test('INV-P1 to P7: every loop on made-up trains passes the independent checker', () => {
    let seen = 0;
    for (const [seed, p, helpers] of [['a', { riders: 30 }, 0], ['b', { riders: 60, journeys: 'MIXED' }, 0.5], ['c', { riders: 40, wishes: 'MOSTLY_LOWER' }, 0.3]] as const) {
      const i = world({ seed, ...p }, helpers); const g = graphOf(i);
      const { loops } = find(g);
      for (let k = 0; k < loops.length; k += Math.ceil(loops.length / 400)) { seen++; const s = proposeLoop(g, loops[k]!); expect(s.ok && check(i, [s.value])).toEqual([]); }
    }
    expect(seen).toBeGreaterThan(500);
  });
  test('shorter limits give the same loops, only fewer lengths', () => {
    const g = graphOf(world({ riders: 40 })); const all = find(g).loops;
    expect(keys(find(g, { maxLength: 3 }).loops)).toEqual(keys(all.filter((l) => l.length <= 3)));
  });
  test('request order does not change the answer', () => { const i = world({ riders: 40 }); expect(find(graphOf({ ...i, requests: [...i.requests].reverse() }))).toEqual(find(graphOf(i))); });
});

describe('limits are always reported', () => {
  const g = graphOf(world());
  const full = find(g);
  test('a finished search says so', () => { expect(full.complete).toBe(true); expect(full.stoppedBy).toBe('NOTHING'); expect(full.byLength.every((x) => x.complete)).toBe(true); });
  test('it admits that longer loops were not looked for', () => { expect(full.longerLoopsPossible).toBe(true); expect(find(caseGraph('D02')).longerLoopsPossible).toBe(false); });
  test('a loop limit is kept, reported, and spent on short loops first', () => {
    const pairs = full.byLength[0]!.found;
    const r = find(g, { maxLoopsPerGroup: pairs + 500 });
    expect(r.loops.length).toBe(pairs + 500);
    expect(r).toMatchObject({ complete: false, stoppedBy: 'LOOP_LIMIT' });
    expect(r.byLength.map((x) => [x.length, x.complete])).toEqual([[2, true], [3, false], [4, false]]);
    expect(new Set(keys(full.loops)).isSupersetOf(new Set(keys(r.loops)))).toBe(true);
  });
  test('hitting the limit exactly is still complete', () => expect(find(g, { maxLoopsPerGroup: full.loops.length }).complete).toBe(true));
  test('a limited search is spread across riders, not used up by the first few', () => {
    const starts = (loops: readonly (readonly string[])[], n: number) => new Set(loops.filter((l) => l.length === n).map((l) => l[0]));
    const pairs = full.byLength[0]!.found;
    expect(starts(find(g, { maxLoopsPerGroup: pairs + 200 }).loops, 3)).toEqual(starts(full.loops, 3));
  });
  test('a time limit stops early, says so, and keeps only real loops', () => {
    let t = 0;
    const r = find(g, { maxMillis: 5, clock: () => t++ });
    expect(r).toMatchObject({ complete: false, stoppedBy: 'TIME_LIMIT' });
    expect(new Set(keys(full.loops)).isSupersetOf(new Set(keys(r.loops)))).toBe(true);
    expect(r.loops.length).toBeLessThan(full.loops.length);
  });
  test('one crowded coach does not use up another coach’s share', () => {
    const two = graphOf(world({ riders: 144, composition: [{ ...DEFAULT_PARAMS.composition[0]!, count: 2 }] }));
    const r = find(two, { maxLoopsPerGroup: 300 });
    const coach = new Map(two.input.chart.allocations.map((a) => [a.id, a.coachId]));
    expect(Map.groupBy(r.loops, (l) => coach.get(l[0]!)).values().map((l) => l.length).toArray()).toEqual([300, 300]);
  });
  test.each([{ maxLength: 1 }, { maxLength: 5 }, { maxLoopsPerGroup: -1 }, { maxLoopsPerGroup: NaN }, { maxMillis: NaN }])('refuses the limit %o', (l) => expect(() => find(g, l)).toThrow(RangeError));
});

test('F098: a candidate records everything needed to judge and replay it', () => {
  const g = caseGraph('D02');
  const s = proposeLoop(g, ['alloc-2', 'alloc-3', 'alloc-1']);
  if (!s.ok) throw new Error();
  const c = candidateOf(g, s.value);
  expect(c).toMatchObject({ key: 'alloc-1>alloc-2>alloc-3', benefit: { improved: 3, totalGain: 3, moves: 3 }, approvals: ['EVERY_PARTICIPANT', 'STAFF_REVIEW'], layouts: ['FIXTURE-8@1'], policy: 'demo-1' });
  expect(c.touches).toHaveLength(12);
  expect(c.checks).toEqual(expect.arrayContaining(['SAME_COACH', 'SAME_JOURNEY', 'NO_CONTACT_BLOCK', 'ALL_ACCEPT_NEW_BERTH', 'NOBODY_WORSE']));
});
