import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { parseChart, type BerthKind, type MatchInput, type SwapRequest } from '@berthswap/domain';
import { check } from '../../checker/src/index.ts';
import { CASES, DEFAULT_PARAMS, caseMatchInput, generateWorld, worldMatchInput } from '../../simulator/src/index.ts';
import { METHODS, buildGraph, explainArc, matchWith, proposePair, type MethodName } from '../src/index.ts';

const NAMES = Object.keys(METHODS) as MethodName[];
const PAIRING = NAMES.filter((n) => n !== 'NO_SWAP');
const run = (m: MethodName, i: MatchInput) => { const r = matchWith(m, i); if (!r.ok) throw new Error(JSON.stringify(r.problems)); return r.value; };

/** Riders on berths 1..n of the eight-berth test coach (1 lower, 2 middle, 3 upper, 4 lower ...). */
type Wish = { berths?: number[]; kinds?: BerthKind[]; rank?: number; now?: number; helper?: boolean; seq?: number; expiresAt?: number; none?: boolean; from?: number; to?: number; extra?: object };
function input(wishes: Wish[], over: Partial<MatchInput> = {}): MatchInput {
  const base = structuredClone(CASES.find((c) => c.id === 'D01')!.charts[0]!.chart);
  const row = base.allocations[0]!;
  const chart = parseChart({ ...base, allocations: wishes.map((w, i) => ({ ...row, id: `alloc-${i + 1}`, bookingReference: `DEMO-00000${i + 1}`, holder: `rider-${i + 1}`, berthNumber: i + 1, board: w.from ?? 0, alight: w.to ?? 4, ...w.extra })) });
  if (!chart.ok) throw new Error(JSON.stringify(chart.problems));
  const requests = wishes.flatMap((w, i): SwapRequest[] => w.none ? [] : [{
    id: `req-${i + 1}`, allocationId: `alloc-${i + 1}`, holder: `rider-${i + 1}`, sequence: w.seq ?? i, revision: 1, expiresAt: w.expiresAt ?? 1000, currentRank: w.now ?? 2, neutralHelper: w.helper ?? false,
    options: [...(w.berths ? [{ rank: w.rank ?? 0, resources: w.berths.map((b) => `D9001@2027-01-10#1/coach-1/${b}`) }] : []), ...(w.kinds ? [{ rank: w.rank ?? 0, kinds: w.kinds }] : [])],
  }]);
  return { chart: chart.value, requests, blocks: [], now: 0, ...over };
}
const mutual = (a: Wish = {}, b: Wish = {}): Wish[] => [{ berths: [2], ...a }, { berths: [1], ...b }];
const pairs = (m: MethodName, i: MatchInput) => run(m, i).swaps.map((s) => s.participants.map((p) => Number(p.slice(6))));

describe('D01', () => {
  test('no swap leaves everyone where they are', () => expect(run('NO_SWAP', input(mutual()))).toMatchObject({ swaps: [], improved: 0 }));
  test.each(PAIRING)('%s finds exactly one pair with two moves', (m) => {
    const r = run(m, input(mutual()));
    expect(r.improved).toBe(2);
    expect(r.swaps).toHaveLength(1);
    expect(r.swaps[0]!.moves.map((x) => [x.holder, x.from.split('/')[2], x.to.split('/')[2]])).toEqual([['rider-1', '1', '2'], ['rider-2', '2', '1']]);
  });
});

describe('gates: every arc must be positively allowed', () => {
  const reason = (i: MatchInput) => explainArc(i, 'alloc-1', 'alloc-2');
  test('allowed', () => expect(reason(input(mutual()))).toBe('ALLOWED'));
  test.each<[string, MatchInput, string]>([
    ['the other rider never asked', input(mutual({}, { none: true })), 'NO_REQUEST'],
    ['a rider does not accept that berth', input(mutual({ berths: [3] })), 'NOT_ACCEPTED'],
    ['the move would be worse', input(mutual({ rank: 3 })), 'WOULD_BE_WORSE'],
    ['the move changes nothing and the rider is not a helper', input(mutual({ rank: 2 })), 'NO_IMPROVEMENT'],
    ['the journeys differ', input(mutual({}, { to: 3 })), 'DIFFERENT_JOURNEY'],
    ['a request has expired', input(mutual({}, { expiresAt: 0 })), 'EXPIRED'],
    ['a protected berth', input(mutual({}, { extra: { quota: 'DISABILITY' } })), 'NOT_ELIGIBLE'],
    ['an unverified dependant', input(mutual({}, { extra: { dependant: 'UNVERIFIED' } })), 'NOT_ELIGIBLE'],
    ['a contact block', input(mutual(), { blocks: [['rider-2', 'rider-1']] }), 'BLOCKED'],
    ['a rider and themselves', input([{ berths: [1] }]), 'SAME_RIDER'],
  ])('refuses when %s', (n, i, code) => {
    expect(explainArc(i, 'alloc-1', n.includes('themselves') ? 'alloc-1' : 'alloc-2')).toBe(code);
    for (const m of PAIRING) expect(run(m, i).swaps).toEqual([]);
  });
  test('different coaches never match', () => {
    const w = generateWorld({ ...DEFAULT_PARAMS, seed: 'two', optIn: 1, riders: 144, journeys: 'FULL', composition: [{ ...DEFAULT_PARAMS.composition[0]!, count: 2 }] });
    if (!w.ok) throw new Error();
    for (const m of PAIRING) for (const s of run(m, worldMatchInput(w.value)).swaps) expect(new Set(s.moves.flatMap((x) => [x.from.split('/')[1], x.to.split('/')[1]])).size).toBe(1);
  });
  test('the reason for refusing a rider in another coach is the coach', () => {
    const base = input(mutual());
    const chart = parseChart({ ...base.chart, route: base.chart.route.calls, coaches: [...base.chart.coaches, { ...base.chart.coaches[0]!, physicalId: 'coach-2', displayName: 'F2' }], allocations: base.chart.allocations.map((a, i) => (i ? { ...a, coachId: 'coach-2' } : a)) });
    expect(chart.ok && explainArc({ ...base, chart: chart.value }, 'alloc-1', 'alloc-2')).toBe('DIFFERENT_COACH');
  });
  test('a berth that fits two of a rider’s wishes counts as the better one', () => {
    const i = input(mutual({ now: 4 }));
    const both = (ranks: number[]): MatchInput => ({ ...i, requests: i.requests.map((r, n) => (n ? r : { ...r, options: [{ rank: ranks[0]!, resources: r.options[0]!.resources! }, { rank: ranks[1]!, kinds: ['MIDDLE'] }] })) });
    for (const ranks of [[1, 3], [3, 1]]) expect(run('GREEDY', both(ranks)).swaps[0]!.moves[0]!.gain).toBe(3);
  });
  test('a swap expires with whichever request ends first', () => {
    for (const [a, b] of [[500, 900], [900, 500]] as const) expect(run('GREEDY', input(mutual({ expiresAt: a }, { expiresAt: b }))).swaps[0]!.expiresAt).toBe(500);
  });
  test('a willing helper may swap for no gain, but only with someone who gains', () => {
    const one = input(mutual({ rank: 2, helper: true }));
    for (const m of PAIRING) expect(run(m, one).improved).toBe(1);
    const both = input(mutual({ rank: 2, helper: true }, { rank: 2, helper: true }));
    for (const m of PAIRING) expect(run(m, both).swaps).toEqual([]);
  });
  test('an empty berth is never offered', () => { for (const m of PAIRING) expect(run(m, input([{ berths: [5] }, { berths: [6] }])).swaps).toEqual([]); });
  test('bad requests are refused, not skipped', () => { const i = input(mutual()); expect(matchWith('GREEDY', { ...i, requests: [...i.requests, i.requests[0]!] }).ok).toBe(false); });
  test('a chart with a clash is refused before matching', () => {
    const c = CASES.find((x) => x.id === 'D05')!.charts[1]!.chart;
    const chart = parseChart(c);
    expect(chart.ok && matchWith('GREEDY', { chart: chart.value, requests: [], blocks: [], now: 0 }).ok).toBe(false);
  });
});

describe('how the methods differ', () => {
  // 1 can swap with 2 (arrived first) or 3 (which 1 likes better); 2 and 3 only want berth 1.
  const choice = input([{ berths: [3], rank: 0, seq: 2 }, { berths: [1], seq: 0 }, { berths: [1], seq: 1 }]);
  const i: MatchInput = { ...choice, requests: choice.requests.map((r, n) => n ? r : { ...r, options: [...r.options, { rank: 1, resources: ['D9001@2027-01-10#1/coach-1/2'] }] }) };
  test('first come, first served takes the partner who has waited longest', () => expect(pairs('FIRST_COME', i)).toEqual([[1, 2]]));
  test('preference-ranked takes the rider’s favourite', () => expect(pairs('RANKED', i)).toEqual([[1, 3]]));
  test('greedy takes the pair with the largest total gain', () => expect(pairs('GREEDY', i)).toEqual([[1, 3]]));
  test('ranked prefers two first choices over a larger total gain', () => {
    // 1 and 2 give each other a first choice (gain 1 each); 1 and 3 give a second choice worth more.
    const r = input([{ berths: [2], now: 1 }, { berths: [1], now: 1 }, { berths: [1], rank: 1, now: 5 }]);
    const both: MatchInput = { ...r, requests: r.requests.map((q, n) => n ? q : { ...q, currentRank: 5, options: [...q.options, { rank: 1, resources: ['D9001@2027-01-10#1/coach-1/3'] }] }) };
    expect(pairs('RANKED', both)).toEqual([[1, 2]]);
    expect(pairs('GREEDY', both)).toEqual([[1, 3]]);
  });
  /** Rider 1 can pair with 2 or 3. `mine` is how rider 1 ranks each of them. */
  const rivals = (mine: [number, number], two: Wish, three: Wish, first: Wish = {}): MatchInput => {
    const r = input([{ berths: [2], ...first }, { berths: [1], ...two }, { berths: [1], ...three }]);
    return { ...r, requests: r.requests.map((q, n) => (n ? q : { ...q, options: mine.map((rank, k) => ({ rank, resources: [`D9001@2027-01-10#1/coach-1/${k + 2}`] })) })) };
  };
  test('ranked judges a pair by its less happy rider first', () => expect(pairs('RANKED', rivals([0, 1], { rank: 2, now: 5 }, { rank: 1, now: 5 }, { now: 5 }))).toEqual([[1, 3]]));
  test('greedy counts people before total gain', () => {
    // With 2, only rider 2 gains, but by five. With 3, both gain one.
    expect(pairs('GREEDY', rivals([1, 0], { rank: 0, now: 5 }, { rank: 0, now: 1 }, { now: 1, helper: true }))).toEqual([[1, 3]]);
  });
  test('greedy puts improving two people ahead of a bigger gain for one', () => {
    const g = input([{ berths: [2], rank: 2, helper: true }, { berths: [1, 3], now: 1, seq: 0 }, { berths: [2], now: 1 }]);
    expect(pairs('GREEDY', g)).toEqual([[2, 3]]);
  });
});

describe('written cases', () => {
  const usable = CASES.flatMap((c) => { const x = caseMatchInput(c); return x ? [[c.id, c, x] as const] : []; });
  test.each(usable)('%s: every method serves what pairs can serve (never splitting a party), and the checker agrees', (_id, c, x) => {
    for (const m of PAIRING) { const r = run(m, x); expect([m, r.improved]).toEqual([m, c.locked.length ? 0 : c.served.pairs]); expect(check(x, r.swaps)).toEqual([]); }
  });
});

describe('F030: one validator for every route', () => {
  test('a direct invitation gives the same swap the matcher finds', () => {
    const i = input(mutual()); const g = buildGraph(i); if (!g.ok) throw new Error();
    const p = proposePair(g.value, 'alloc-2', 'alloc-1');
    expect(p.ok && p.value).toEqual(run('GREEDY', i).swaps[0]);
  });
  test('a refused invitation never says why', () => {
    const answers = [input(mutual(), { blocks: [['rider-1', 'rider-2']] }), input(mutual({ berths: [3] })), input(mutual({}, { none: true }))].map((i) => { const g = buildGraph(i); return g.ok && proposePair(g.value, 'alloc-1', 'alloc-2'); });
    expect(answers[0]).toMatchObject({ ok: false, problems: [{ code: 'NOT_AVAILABLE' }] });
    expect(answers[1]).toEqual(answers[0]); expect(answers[2]).toEqual(answers[0]);
  });
});

describe('random trains', () => {
  const worlds = fc.record({ seed: fc.string({ minLength: 1, maxLength: 6 }), riders: fc.integer({ min: 0, max: 72 }), journeys: fc.constantFrom('FULL' as const, 'MIXED' as const), wishes: fc.constantFrom('BALANCED' as const, 'MOSTLY_LOWER' as const), optIn: fc.constantFrom(0.25, 0.5, 1), racPairs: fc.nat(2) });
  test('property INV-P1 to P7: every method passes the independent checker, and repeats exactly', async () => {
    let swaps = 0;
    await fc.assert(fc.property(worlds, fc.constantFrom(0, 0.5), (p, helperShare) => {
      const w = generateWorld({ ...DEFAULT_PARAMS, ...p }); if (!w.ok) return;
      const i = worldMatchInput(w.value, { helperShare });
      for (const m of NAMES) {
        const r = run(m, i);
        swaps += r.swaps.length;
        expect(check(i, r.swaps)).toEqual([]);
        expect(run(m, { ...i, requests: [...i.requests].reverse() })).toEqual(r);
      }
    }), { numRuns: 150 });
    expect(swaps).toBeGreaterThan(500);
  });
  test('property: each method makes at least half as many swaps as the best possible, by brute force', async () => {
    const wish = fc.record({ berths: fc.uniqueArray(fc.integer({ min: 1, max: 7 }), { maxLength: 4 }), seq: fc.nat(100) });
    await fc.assert(fc.property(fc.array(wish, { minLength: 2, maxLength: 7 }), (ws) => {
      const i = input(ws.map((w) => (w.berths.length ? w : { ...w, none: true })));
      const ok = (a: number, b: number) => ws[a]!.berths.includes(b + 1) && ws[b]!.berths.includes(a + 1);
      const best = (left: number[]): number => { const [a, ...rest] = left; return a === undefined ? 0 : Math.max(best(rest), ...rest.filter((b) => ok(a, b)).map((b) => 1 + best(rest.filter((x) => x !== b)))); };
      const top = best(ws.map((_, n) => n));
      for (const m of PAIRING) { const n = run(m, i).swaps.length; expect(n).toBeLessThanOrEqual(top); expect(n * 2).toBeGreaterThanOrEqual(top); }
    }), { numRuns: 500 });
  });
});
