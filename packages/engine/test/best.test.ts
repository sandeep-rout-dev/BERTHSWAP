import { readFileSync, readdirSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { parseChart, type MatchInput } from '@berthswap/domain';
import { check } from '../../checker/src/index.ts';
import { CASES, DEFAULT_PARAMS, caseMatchInput, generateWorld, worldMatchInput, type SimParams } from '../../simulator/src/index.ts';
import { METHODS, buildGraph, ceilingOf, matchBest, matchWith, type BestOptions, type BestResult, type MethodName } from '../src/index.ts';

const best = (i: MatchInput, o?: Partial<BestOptions>): BestResult => { const r = matchBest(i, o); if (!r.ok) throw new Error(JSON.stringify(r.problems)); return r.value; };
const ofCase = (id: string) => caseMatchInput(CASES.find((c) => c.id === id)!)!;
const world = (over: Partial<SimParams> = {}, helperShare = 0) => { const w = generateWorld({ ...DEFAULT_PARAMS, optIn: 1, journeys: 'FULL', riders: 72, ...over }); if (!w.ok) throw new Error('world'); return worldMatchInput(w.value, { helperShare }); };
const COACH = DEFAULT_PARAMS.composition[0]!;

interface Arrow { to: number; rank: number }
/** Rider i+1 holds berth i+1 and rates it `now`. */
function drawn(arrows: Arrow[][], now: number[], blocks: [number, number][] = [], helpers: number[] = []): MatchInput {
  const base = CASES.find((c) => c.id === 'D01')!.charts[0]!.chart;
  const chart = parseChart({ ...base, allocations: arrows.map((_, i) => ({ ...base.allocations[0]!, id: `alloc-${i + 1}`, bookingReference: `DEMO-00000${i + 1}`, holder: `rider-${i + 1}`, berthNumber: i + 1 })) });
  if (!chart.ok) throw new Error();
  return { chart: chart.value, now: 0, blocks: blocks.map(([a, b]) => [`rider-${a}`, `rider-${b}`] as const),
    requests: arrows.flatMap((l, i) => l.length ? [{ id: `req-${i + 1}`, allocationId: `alloc-${i + 1}`, holder: `rider-${i + 1}`, sequence: i, revision: 1, expiresAt: 100, currentRank: now[i]!, neutralHelper: helpers.includes(i + 1),
      options: l.map((a) => ({ rank: a.rank, resources: [`D9001@2027-01-10#1/coach-1/${a.to}`] })) }] : []) };
}
type Score = [improved: number, gain: number, fewerMoves: number];
const scoreOf = (r: BestResult): Score => [r.score.improved, r.score.totalGain, -r.score.moves];

/** Tries every set of loops. Written only for this test. */
function brute(arrows: Arrow[][], now: number[], blocks: [number, number][], helpers: number[], max: number): Score {
  const n = arrows.length;
  const gain = (a: number, b: number): number | null => { const x = arrows[a]!.filter((y) => y.to === b + 1).map((y) => y.rank); if (!x.length) return null; const g = now[a]! - Math.min(...x); return g > 0 || (g === 0 && helpers.includes(a + 1)) ? g : null; };
  const loops: { m: number[]; s: Score }[] = [];
  const grow = (p: number[]) => {
    const gains = p.map((x, i) => gain(x, p[(i + 1) % p.length]!));
    if (p.length > 1 && gains.every((g) => g !== null) && gains.some((g) => g! > 0) && !blocks.some(([a, b]) => p.includes(a - 1) && p.includes(b - 1))) loops.push({ m: p, s: [gains.filter((g) => g! > 0).length, gains.reduce<number>((t, g) => t + g!, 0), -p.length] });
    if (p.length < max) for (let x = p[0]! + 1; x < n; x++) if (!p.includes(x)) grow([...p, x]);
  };
  for (let s = 0; s < n; s++) grow([s]);
  let top: Score = [0, 0, 0];
  const better = (a: Score, b: Score) => a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2];
  const pick = (i: number, used: number[], s: Score) => {
    if (better(s, top)) top = s;
    for (let k = i; k < loops.length; k++) if (!loops[k]!.m.some((x) => used.includes(x))) pick(k + 1, [...used, ...loops[k]!.m], [s[0] + loops[k]!.s[0], s[1] + loops[k]!.s[1], s[2] + loops[k]!.s[2]]);
  };
  pick(0, [], [0, 0, 0]);
  return top;
}
const small = fc.record({
  raw: fc.array(fc.uniqueArray(fc.record({ to: fc.integer({ min: 1, max: 7 }), rank: fc.integer({ min: 0, max: 4 }) }), { maxLength: 4, selector: (a) => a.to }), { minLength: 2, maxLength: 7 }),
  now: fc.array(fc.integer({ min: 1, max: 5 }), { minLength: 7, maxLength: 7 }),
  blocks: fc.uniqueArray(fc.tuple(fc.integer({ min: 1, max: 7 }), fc.integer({ min: 1, max: 7 })), { maxLength: 2 }),
  helpers: fc.uniqueArray(fc.integer({ min: 1, max: 7 }), { maxLength: 3 }),
}).map(({ raw, now, blocks, helpers }) => ({ now, helpers, blocks: blocks.filter(([a, b]) => a !== b), arrows: raw.map((l, i) => l.filter((a) => a.to <= raw.length && a.to !== i + 1)) }));

describe('written cases', () => {
  test('D03: serves four through a, c, d, e and leaves b alone', () => {
    const r = best(ofCase('D03'));
    expect(r.swaps.map((s) => s.moves.map((m) => m.holder.slice(6)).join(''))).toEqual(['acde']);
    expect(r).toMatchObject({ score: { improved: 4 }, primaryProven: true, fullyProven: true });
  });
  test.each(CASES.flatMap((c) => { const i = caseMatchInput(c); return i ? [[c.id, c, i] as const] : []; }))('%s: serves the stated best, with pairs only and with up to four', (_id, c, i) => {
    for (const [maxLength, want] of [[2, c.served.pairs], [4, c.served.upTo4]] as const) { const r = best(i, { maxLength }); expect([r.score.improved, r.primaryProven]).toEqual([want, true]); expect(check(i, r.swaps, r.bundles)).toEqual([]); }
  });
});

describe('is it really the best?', () => {
  test('property: equals trying every combination, on all three goals in order', async () => {
    let interesting = 0;
    await fc.assert(fc.property(small, fc.constantFrom(2, 3, 4), ({ arrows, now, blocks, helpers }, maxLength) => {
      const i = drawn(arrows, now, blocks, helpers);
      const want = brute(arrows, now, blocks, helpers, maxLength);
      const r = best(i, { maxLength });
      if (want[0] > 2) interesting++;
      expect(scoreOf(r).map((x) => x + 0)).toEqual(want.map((x) => x + 0));
      expect(r.fullyProven).toBe(true);
      expect(r.bound).toBeGreaterThanOrEqual(want[0]);
      expect(check(i, r.swaps)).toEqual([]);
    }), { numRuns: 1500 });
    expect(interesting).toBeGreaterThan(40);
  });
  test('property: the any-length ceiling is never below the best', async () => {
    await fc.assert(fc.property(small, ({ arrows, now, blocks, helpers }) => {
      const i = drawn(arrows, now, blocks, helpers); const g = buildGraph(i); if (!g.ok) throw new Error();
      const c = ceilingOf(g.value);
      expect(c.improved).toBeGreaterThanOrEqual(brute(arrows, now, blocks, helpers, 4)[0]);
      if (!blocks.length) expect(c.improved).toBe(brute(arrows, now, [], helpers, 7)[0]);
    }), { numRuns: 500 });
  });
  test('more people comes before more total gain', () => {
    // 1 and 2 could gain 8 together; the loop 1-3 plus 2-4 gains only 4 but helps four people.
    const r = best(drawn([[{ to: 2, rank: 0 }, { to: 3, rank: 3 }], [{ to: 1, rank: 0 }, { to: 4, rank: 3 }], [{ to: 1, rank: 0 }], [{ to: 2, rank: 0 }]], [4, 4, 1, 1]));
    expect(scoreOf(r)).toEqual([4, 4, -4]);
  });
  test('more people wins even against a very large gain, and the gain is then the best for that many', () => {
    // Loop 1-2-3 gains 15 for three. Pairs 1-4 and 2-5 help four but gain only 4; pairs 1-4 and 2-6 gain 6.
    const r = best(drawn([[{ to: 2, rank: 0 }, { to: 4, rank: 4 }], [{ to: 3, rank: 0 }, { to: 5, rank: 4 }, { to: 6, rank: 4 }], [{ to: 1, rank: 0 }], [{ to: 1, rank: 0 }], [{ to: 2, rank: 0 }], [{ to: 2, rank: 0 }]], [5, 5, 5, 1, 1, 3]));
    expect(scoreOf(r)).toEqual([4, 6, -4]);
    expect(r.fullyProven).toBe(true);
  });
  test('a helper is not moved when it makes no difference', () => {
    const r = best(drawn([[{ to: 2, rank: 0 }, { to: 3, rank: 0 }], [{ to: 1, rank: 0 }], [{ to: 2, rank: 1 }]], [1, 1, 1], [], [3]));
    expect(scoreOf(r)).toEqual([2, 2, -2]);
  });
});

describe('whole coaches', () => {
  const inputs = [world({ seed: 'p' }), world({ seed: 'q', wishes: 'MOSTLY_LOWER' }), world({ seed: 'r', optIn: 0.5 }), world({ seed: 's', journeys: 'MIXED', riders: 60 }, 0.3)];
  test('at least as good as every simple method, within its own bound, and passed by the checker', () => {
    for (const i of inputs) {
      const r = best(i);
      expect(check(i, r.swaps)).toEqual([]);
      expect(r.bound).toBeGreaterThanOrEqual(r.score.improved);
      expect(r.ceiling).toBeGreaterThanOrEqual(r.bound);
      for (const m of Object.keys(METHODS) as MethodName[]) { const s = matchWith(m, i); expect(s.ok && s.value.improved).toBeLessThanOrEqual(r.score.improved); }
      expect(best(i, { maxLength: 3 }).score.improved).toBeLessThanOrEqual(r.score.improved);
    }
  });
  test('the same input gives the same answer, whatever order requests are listed in', () => {
    for (const i of inputs) expect(best({ ...i, requests: [...i.requests].reverse() }).swaps).toEqual(best(i).swaps);
  });
  test('the seed for ties is recorded and changes only ties', () => {
    const [a, b] = ['one', 'two'].map((seed) => best(inputs[0]!, { seed }));
    expect(a!.seed).toBe('one');
    expect(a!.score.improved).toBe(b!.score.improved);
  });
  test('a tie is not always won by the same rider', () => {
    // Rider 1 can swap with 2 or with 3, and nothing separates them.
    const i = drawn([[{ to: 2, rank: 0 }, { to: 3, rank: 0 }], [{ to: 1, rank: 0 }], [{ to: 1, rank: 0 }]], [1, 1, 1]);
    const winners = Array.from({ length: 40 }, (_, k) => best(i, { seed: `s${k}` }).swaps[0]!.moves[1]!.holder);
    expect(winners.filter((w) => w === 'rider-2').length).toBeGreaterThan(8);
    expect(winners.filter((w) => w === 'rider-3').length).toBeGreaterThan(8);
  });
  test('among exact ties, a longer wait wins, then a shorter walk, whatever the seed', () => {
    const tie = drawn([[{ to: 2, rank: 0 }, { to: 3, rank: 0 }], [{ to: 1, rank: 0 }], [{ to: 1, rank: 0 }]], [1, 1, 1]);
    const partner = (i: MatchInput, k: number) => best(i, { seed: `s${k}` }).swaps[0]!.moves[1]!.holder;
    const waited = { ...tie, requests: tie.requests.map((r, n) => (n === 2 ? { ...r, waitedMinutes: 90 } : r)) };
    const far = parseChart({ ...tie.chart, route: tie.chart.route.calls, coaches: [{ ...tie.chart.coaches[0]!, travelClass: '3A', layoutId: '3A-LHB-72' }], allocations: tie.chart.allocations.map((a, n) => (n === 1 ? { ...a, berthNumber: 70 } : a)) });
    if (!far.ok) throw new Error();
    const walk = { ...tie, chart: far.value, requests: tie.requests.map((r, n) => (n ? r : { ...r, options: [{ rank: 0, resources: [70, 3].map((b) => `D9001@2027-01-10#1/coach-1/${b}`) }] })) };
    for (let k = 0; k < 20; k++) { expect(partner(waited, k)).toBe('rider-3'); expect(partner(walk, k)).toBe('rider-3'); }
  });
  test('waiting and walking never outweigh the real goals', () => {
    // Rider 2 gains more; rider 3 has waited all day.
    const i = drawn([[{ to: 2, rank: 0 }, { to: 3, rank: 0 }], [{ to: 1, rank: 0 }], [{ to: 1, rank: 0 }]], [1, 2, 1]);
    expect(best({ ...i, requests: i.requests.map((r, n) => (n === 2 ? { ...r, waitedMinutes: 9999 } : r)) }).swaps[0]!.moves[1]!.holder).toBe('rider-2');
  });
  test('two coaches are solved apart and add up', () => {
    const two = world({ riders: 144, composition: [{ ...COACH, count: 2 }] });
    const only = (coach: string) => ({ ...two, requests: two.requests.filter((r) => two.chart.allocations.find((a) => a.id === r.allocationId)!.coachId === coach) });
    expect(best(two).score.improved).toBe(best(only('coach-1')).score.improved + best(only('coach-2')).score.improved);
  });
  test('one person with two bookings joins at most one swap in a round', () => {
    const base = CASES.find((c) => c.id === 'D01')!.charts[0]!.chart;
    const row = base.allocations[0]!;
    const seat = (n: number, holder: string, berthNumber: number, board: number, alight: number) => ({ ...row, id: `alloc-${n}`, bookingReference: `DEMO-00000${n}`, holder, berthNumber, board, alight });
    const chart = parseChart({ ...base, allocations: [seat(1, 'rider-x', 1, 0, 2), seat(2, 'rider-a', 2, 0, 2), seat(3, 'rider-x', 1, 2, 4), seat(4, 'rider-b', 2, 2, 4)] });
    if (!chart.ok) throw new Error();
    const other = [2, 1, 2, 1];
    const i: MatchInput = { chart: chart.value, blocks: [], now: 0, requests: chart.value.allocations.map((a, k) => ({ id: `req-${k}`, allocationId: a.id, holder: a.holder, sequence: k, revision: 1, expiresAt: 100, currentRank: 1, neutralHelper: false, options: [{ rank: 0, resources: [`D9001@2027-01-10#1/coach-1/${other[k]}`] }] })) };
    const r = best(i);
    expect(r.swaps).toHaveLength(1);
    expect(check(i, r.swaps)).toEqual([]);
    expect(r.primaryProven).toBe(true);
  });
});

describe('running out of budget', () => {
  test('property: whatever is switched off, every claim made is true', async () => {
    const seen = { proven: 0, unproven: 0, cut: 0 };
    await fc.assert(fc.property(small, fc.constantFrom(0, 200), fc.constantFrom(0, 5, Infinity), fc.constantFrom(0, 1, 3, Infinity), ({ arrows, now, blocks, helpers }, rounds, maxSteps, maxLoopsPerGroup) => {
      const i = drawn(arrows, now, blocks, helpers);
      const want = brute(arrows, now, blocks, helpers, 4);
      const r = best(i, { rounds, maxSteps, maxLoopsPerGroup });
      expect(check(i, r.swaps)).toEqual([]);
      expect(r.bound).toBeGreaterThanOrEqual(want[0]);
      expect(r.score.improved).toBeLessThanOrEqual(want[0]);
      if (r.primaryProven) expect(r.score.improved).toBe(want[0]);
      if (r.fullyProven) expect(scoreOf(r).map((x) => x + 0)).toEqual(want.map((x) => x + 0));
      seen[r.fullyProven ? 'proven' : 'unproven']++;
      if (!r.search.complete) seen.cut++;
    }), { numRuns: 2000 });
    expect(Math.min(seen.proven, seen.unproven, seen.cut)).toBeGreaterThan(20);
  });
  const i = world({ seed: 'p' });
  test('no time at all still gives a valid answer and claims nothing it cannot support', () => {
    let t = 0;
    const r = best(i, { maxMillis: 0, clock: () => t++ });
    expect(r.exit).toBe('TIME_LIMIT');
    expect(check(i, r.swaps)).toEqual([]);
    expect(r.bound).toBeGreaterThanOrEqual(best(i).score.improved);
    if (r.primaryProven) expect(r.score.improved).toBe(r.ceiling);
  });
  test('an unfinished loop search never supports a claim on its own', () => {
    for (const maxLoopsPerGroup of [0, 5, 60]) {
      const r = best(i, { maxLoopsPerGroup });
      expect(r.search.complete).toBe(false);
      expect(r.bound).toBe(r.ceiling);
      expect(r.primaryProven).toBe(r.score.improved === r.ceiling);
      expect(check(i, r.swaps)).toEqual([]);
    }
  });
});

test('F106: the engine depends on nothing but our own domain package', () => {
  const root = new URL('../', import.meta.url);
  expect(Object.keys(JSON.parse(readFileSync(new URL('package.json', root), 'utf8')).dependencies)).toEqual(['@berthswap/domain']);
  for (const f of readdirSync(new URL('src/', root))) for (const m of readFileSync(new URL(`src/${f}`, root), 'utf8').matchAll(/from '([^']+)'/g)) expect(m[1]).toMatch(/^(\.\/|@berthswap\/domain$)/);
});
