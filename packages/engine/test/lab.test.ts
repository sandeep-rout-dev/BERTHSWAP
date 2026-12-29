import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { applySwaps, buildTimeline, parseChart, type MatchInput, type SwapRequest } from '@berthswap/domain';
import { check, verifyCertificate } from '../../checker/src/index.ts';
import { CASES, DEFAULT_PARAMS, caseMatchInput, generateWorld, worldMatchInput } from '../../simulator/src/index.ts';
import { buildGraph, certify, explainArc, matchBest, matchWith, proposeLoop, type BestOptions } from '../src/index.ts';

const best = (i: MatchInput, o?: Partial<BestOptions>) => { const r = matchBest(i, o); if (!r.ok) throw new Error(JSON.stringify(r.problems)); return r.value; };
const base = CASES.find((c) => c.id === 'D01')!.charts[0]!.chart;
interface Seat { from: number; to: number; wants?: number[]; now?: number; rank?: number; partial?: { maxHandovers: 1 | 2; minMinutes: number } | null; within?: [number, number]; helper?: boolean; berth?: number; coach?: number; maxCoaches?: number }
/** Calls are an hour apart with a five-minute halt, so k legs last 60k − 5 minutes. */
function make(seats: Seat[], over: Partial<MatchInput> = {}, chartOver: object = {}): MatchInput {
  const coaches = [1, 2, 3].map((n) => ({ ...base.coaches[0]!, physicalId: `coach-${n}`, displayName: `F${n}` }));
  const chart = parseChart({ ...base, coaches, allocations: seats.map((s, i) => ({ ...base.allocations[0]!, id: `alloc-${i + 1}`, bookingReference: `DEMO-00000${i + 1}`, holder: `rider-${i + 1}`, coachId: `coach-${s.coach ?? 1}`, berthNumber: s.berth ?? i + 1, board: s.from, alight: s.to })), ...chartOver });
  if (!chart.ok) throw new Error(JSON.stringify(chart.problems));
  const name = (n: number) => { const a = chart.value.allocations[n - 1]!; return `D9001@2027-01-10#1/${a.coachId}/${a.berthNumber}`; };
  const requests = seats.flatMap((s, i): SwapRequest[] => s.wants?.length ? [{
    id: `req-${i + 1}`, allocationId: `alloc-${i + 1}`, holder: `rider-${i + 1}`, sequence: i, revision: 1, expiresAt: 100, currentRank: s.now ?? 1, neutralHelper: s.helper ?? false, options: [{ rank: s.rank ?? 0, resources: s.wants.map(name) }],
    ...(s.partial === null ? {} : { partial: s.partial ?? { maxHandovers: 2, minMinutes: 0 } }), ...(s.within ? { within: { board: s.within[0], alight: s.within[1] } } : {}), ...(s.maxCoaches === undefined ? {} : { maxCoaches: s.maxCoaches }),
  }] : []);
  return { chart: chart.value, requests, blocks: [], now: 0, lab: { partialJourneys: true }, ...over };
}
const D04: Seat[] = [{ from: 0, to: 4, wants: [2] }, { from: 0, to: 2, wants: [1] }, { from: 2, to: 4, berth: 2 }];
const windows = (i: MatchInput) => best(i).swaps.map((s) => s.moves.map((m) => [m.holder.slice(6), m.board, m.alight, m.handovers]));

describe('D04: a later booking owns the berth', () => {
  test('normally refused', () => { const i = make(D04, { lab: {} }); expect(best(i).swaps).toEqual([]); expect(explainArc(i, 'alloc-1', 'alloc-2')).toBe('DIFFERENT_JOURNEY'); });
  test('the lab flag alone is not enough: both riders must have agreed to part-journey swaps', () => {
    expect(best(make([{ ...D04[0]!, partial: null }, D04[1]!, D04[2]!])).swaps).toEqual([]);
    expect(best(make([D04[0]!, { ...D04[1]!, partial: null }, D04[2]!])).swaps).toEqual([]);
  });
  test('in the lab a uses r2 only until b gets off, and c’s berth is free on time', () => {
    const i = make(D04);
    const r = best(i);
    expect(windows(i)).toEqual([[['1', 0, 2, 2], ['2', 0, 2, 1]]]);
    expect(r.swaps[0]!.partial).toBe(true);
    expect(check(i, r.swaps)).toEqual([]);
    const t = buildTimeline(i.chart); expect(t.ok && applySwaps(t.value, r.swaps).ok).toBe(true);
  });
  test('a rider who allows only one change of berth is not asked to return', () => expect(best(make([{ ...D04[0]!, partial: { maxHandovers: 1, minMinutes: 0 } }, D04[1]!, D04[2]!])).swaps).toEqual([]));
});

describe('which stretch is shared', () => {
  test('S02-style overlap uses only the common legs, and both return if they travel on', () =>
    expect(windows(make([{ from: 0, to: 4, wants: [2] }, { from: 1, to: 3, wants: [1] }]))).toEqual([[['1', 1, 3, 2], ['2', 1, 3, 1]]]));
  test('journeys that only touch never match', () => expect(best(make([{ from: 0, to: 2, wants: [2] }, { from: 2, to: 4, wants: [1] }])).swaps).toEqual([]));
  test('a three-way loop needs a stretch common to all three', () => {
    expect(windows(make([{ from: 0, to: 3, wants: [2] }, { from: 1, to: 4, wants: [3] }, { from: 0, to: 4, wants: [1] }]))).toEqual([[['1', 1, 3, 1], ['2', 1, 3, 2], ['3', 1, 3, 2]]]);
    expect(best(make([{ from: 0, to: 2, wants: [2] }, { from: 1, to: 3, wants: [3] }, { from: 2, to: 4, wants: [1] }])).swaps).toEqual([]);
  });
  test('identical journeys still swap for the whole way, even without agreeing to part journeys', () => {
    const r = best(make([{ from: 0, to: 4, wants: [2], partial: null }, { from: 0, to: 4, wants: [1], partial: null }]));
    expect(r.swaps[0]).toMatchObject({ partial: false, moves: [{ board: 0, alight: 4, handovers: 1 }, { board: 0, alight: 4, handovers: 1 }] });
  });
  test('a rider’s own minimum time is respected', () => {
    const two = (min: number) => best(make([{ from: 0, to: 4, wants: [2], partial: { maxHandovers: 2, minMinutes: min } }, { from: 1, to: 3, wants: [1] }])).swaps.length;
    expect([two(115), two(116)]).toEqual([1, 0]);
  });
  test('stretches too short to be worth it, or with too little time to move back, are refused', () => {
    const at = (m: number) => ({ day: 0, minute: m });
    const route = (times: number[]) => ({ route: times.map((m, i) => ({ stationCode: `S${i}`, stationName: 'X', arrival: i ? at(m) : null, departure: i < 4 ? at(m) : null })) });
    const pair: Seat[] = [{ from: 0, to: 4, wants: [2] }, { from: 0, to: 2, wants: [1] }];
    expect(best(make(pair, {}, route([600, 630, 645, 800, 900]))).swaps).toHaveLength(1); // 45 minutes, last leg 15
    expect(best(make(pair, {}, route([600, 630, 644, 800, 900]))).swaps).toEqual([]); // 44 minutes
    expect(best(make(pair, {}, route([600, 690, 699, 800, 900]))).swaps).toEqual([]); // last leg 9 minutes
  });
  test('gain shrinks with the share of the journey, but never to nothing', () => {
    const g = (from: number, to: number) => best(make([{ from: 0, to: 4, wants: [2], now: 5 }, { from, to, wants: [1] }])).swaps[0]!.moves[0]!.gain;
    expect([g(0, 4), g(0, 2), g(0, 1)]).toEqual([5, 2, 1]);
  });
  test('INN-7: a wish for certain legs only (such as the night) is kept to those legs', () => {
    const night: Seat[] = [{ from: 0, to: 4, wants: [2], within: [1, 3] }, { from: 0, to: 4, wants: [1] }];
    expect(windows(make(night))).toEqual([[['1', 1, 3, 2], ['2', 1, 3, 2]]]);
    expect(best(make(night, { lab: {} })).swaps).toEqual([]);
  });
  test('riders at a skipped stop take no part', () => expect(best(make(D04, {}, { route: base.route.map((c, i) => (i === 2 ? { ...c, skipped: true } : c)) })).swaps).toEqual([]));
});

describe('once the train is moving', () => {
  const seats: Seat[] = [{ from: 0, to: 4, wants: [2], partial: null }, { from: 1, to: 4, wants: [1], partial: null }];
  test('riders whose remaining journeys are identical can swap without the lab', () => {
    expect(best(make(seats, { lab: {} })).swaps).toEqual([]);
    const i = make(seats, { lab: {}, fromLeg: 1 });
    expect(best(i).swaps[0]).toMatchObject({ partial: false, moves: [{ board: 1, alight: 4 }, { board: 1, alight: 4 }] });
    expect(check(i, best(i).swaps)).toEqual([]);
  });
  test('riders who have got off are out', () => expect(best(make([{ from: 0, to: 2, wants: [2] }, { from: 0, to: 2, wants: [1] }], { fromLeg: 2 })).swaps).toEqual([]));
  test.each([-1, 4, 1.5, NaN])('refuses position %s', (fromLeg) => expect(matchBest(make(seats, { fromLeg })).ok).toBe(false));
});

describe('F162: other coaches, off unless asked for', () => {
  const far = (a: number | undefined, b: number | undefined, coach = 2): Seat[] => [{ from: 0, to: 4, wants: [2], ...(a === undefined ? {} : { maxCoaches: a }) }, { from: 0, to: 4, wants: [1], berth: 1, coach, ...(b === undefined ? {} : { maxCoaches: b }) }];
  test('needs the flag and both riders’ agreement to the distance', () => {
    const on = { lab: { crossCoach: true } };
    expect(best(make(far(1, 1), { lab: {} })).swaps).toEqual([]);
    expect(best(make(far(1, undefined), on)).swaps).toEqual([]);
    expect(best(make(far(1, 1, 3), on)).swaps).toEqual([]);
    const i = make(far(1, 1), on);
    expect(best(i).score.improved).toBe(2);
    expect(check(i, best(i).swaps)).toEqual([]);
    expect(check({ ...i, lab: {} }, best(i).swaps)).toContain('COACHES_DIFFER');
  });
});

/** A third, separate statement of the rules, used only to test the other two. */
function brute(seats: Seat[], lab: boolean, max: number): [number, number, number] {
  const mins = (a: number, b: number) => 60 * (b - a) - 5;
  const out: { m: number[]; s: [number, number, number] }[] = [];
  const consider = (loop: number[]) => {
    const p = loop.map((i) => seats[i]!);
    const lo = Math.max(...p.map((s) => Math.max(s.from, s.within?.[0] ?? 0))), hi = Math.min(...p.map((s) => Math.min(s.to, s.within?.[1] ?? 9)));
    if (lo >= hi) return;
    const whole = p.every((s) => s.from === lo && s.to === hi);
    if (!whole) {
      if (!lab || p.some((s) => s.partial === null || mins(lo, hi) < (s.partial?.minMinutes ?? 0) || (s.to > hi && (s.partial?.maxHandovers ?? 2) < 2)) || mins(lo, hi) < 45) return;
    }
    let [people, gain, extra] = [0, 0, 0];
    for (const [k, i] of loop.entries()) {
      const s = seats[i]!;
      if (!s.wants?.includes(loop[(k + 1) % loop.length]! + 1)) return;
      const g = (s.now ?? 1) - (s.rank ?? 0);
      if (g < 0 || (g === 0 && !s.helper)) return;
      if (g > 0) { people++; gain += whole ? g : Math.max(1, Math.floor((g * mins(lo, hi)) / mins(s.from, s.to))); } else extra++;
      if (s.to > hi) extra++;
    }
    if (people) out.push({ m: loop, s: [people, gain, -extra] });
  };
  const grow = (p: number[]) => { if (p.length > 1) consider(p); if (p.length < max) for (let x = p[0]! + 1; x < seats.length; x++) if (!p.includes(x)) grow([...p, x]); };
  for (let s = 0; s < seats.length; s++) grow([s]);
  let top: [number, number, number] = [0, 0, 0];
  const pick = (i: number, used: number[], t: [number, number, number]) => {
    if (t[0] > top[0] || (t[0] === top[0] && (t[1] > top[1] || (t[1] === top[1] && t[2] > top[2])))) top = t;
    for (let k = i; k < out.length; k++) if (!out[k]!.m.some((x) => used.includes(x))) pick(k + 1, [...used, ...out[k]!.m], [t[0] + out[k]!.s[0], t[1] + out[k]!.s[1], t[2] + out[k]!.s[2]]);
  };
  pick(0, [], [0, 0, 0]);
  return top;
}

describe('random groups', () => {
  const seat = fc.record({ from: fc.nat(3), n: fc.integer({ min: 1, max: 4 }), wants: fc.uniqueArray(fc.integer({ min: 1, max: 6 }), { minLength: 2, maxLength: 5 }), now: fc.integer({ min: 1, max: 5 }), rank: fc.nat(1), helper: fc.boolean(),
    partial: fc.constantFrom(null, { maxHandovers: 2 as const, minMinutes: 0 }, { maxHandovers: 2 as const, minMinutes: 0 }, { maxHandovers: 1 as const, minMinutes: 0 }, { maxHandovers: 2 as const, minMinutes: 0 }, { maxHandovers: 2 as const, minMinutes: 100 }), within: fc.constantFrom(undefined, undefined, undefined, [1, 3] as [number, number], [0, 2] as [number, number]) });
  const toSeats = (raw: { from: number; n: number; wants: number[]; within?: [number, number] | undefined }[]): Seat[] => raw.map(({ n, within, ...s }, i) => ({ ...s, to: Math.min(4, s.from + n), wants: s.wants.filter((w) => w <= raw.length && w !== i + 1), ...(within ? { within } : {}) }));
  test('property: best set equals trying everything, passes the checker, and nobody is doubled or stranded', async () => {
    let partial = 0;
    await fc.assert(fc.property(fc.array(seat, { minLength: 3, maxLength: 6 }), fc.constantFrom(true, true, true, false), fc.constantFrom(2, 4), (raw, on, maxLength) => {
      const seats = toSeats(raw);
      // Whoever gets off early is followed in the same berth by someone who asked for nothing.
      const later = seats.flatMap((s, i): Seat[] => (s.to < 4 && i % 2 ? [{ from: s.to, to: 4, berth: i + 1 }] : []));
      const i = make([...seats, ...later], { lab: { partialJourneys: on } });
      const r = best(i, { maxLength });
      const [p, g, e] = brute(seats, on, maxLength);
      expect([r.score.improved, r.score.totalGain, r.score.moves]).toEqual([p, g, p - e]);
      expect(r.primaryProven).toBe(true);
      expect(r.bound).toBeGreaterThanOrEqual(p);
      expect(check(i, r.swaps)).toEqual([]);
      const t = buildTimeline(i.chart);
      expect(t.ok && applySwaps(t.value, r.swaps).ok).toBe(true);
      expect(verifyCertificate(JSON.parse(JSON.stringify(certify(i, { maxLength })))).valid).toBe(true);
      if (r.swaps.some((s) => s.partial)) partial++;
    }), { numRuns: 1500 });
    expect(partial).toBeGreaterThan(200); // usually about 300
  });
});

describe('made-up trains', () => {
  const world = (seed: string) => { const w = generateWorld({ ...DEFAULT_PARAMS, seed, riders: 72, journeys: 'MIXED', optIn: 1, composition: [{ ...DEFAULT_PARAMS.composition[0]!, count: 2 }] }); if (!w.ok) throw new Error('world'); return w.value; };
  test('the lab never helps fewer riders, protects every later booking, and stays off by default', () => {
    for (const seed of ['a', 'b', 'c']) {
      const plain = worldMatchInput(world(seed)), lab = worldMatchInput(world(seed), { partialShare: 1, lab: { partialJourneys: true } });
      expect(plain.lab ?? {}).toEqual({});
      expect(best(plain).swaps.some((s) => s.partial)).toBe(false);
      const r = best(lab);
      expect(r.score.improved).toBeGreaterThan(best(plain).score.improved);
      expect(check(lab, r.swaps)).toEqual([]);
      for (const m of ['FIRST_COME', 'GREEDY', 'RANKED'] as const) { const s = matchWith(m, lab); expect(s.ok && check(lab, s.value.swaps)).toEqual([]); }
    }
  });
  test('a proposal made by hand follows the same rules', () => {
    const g = buildGraph(make(D04)); expect(g.ok && proposeLoop(g.value, ['alloc-2', 'alloc-1']).ok).toBe(true);
    const h = buildGraph(make(D04, { lab: {} })); expect(h.ok && proposeLoop(h.value, ['alloc-2', 'alloc-1'])).toMatchObject({ ok: false, problems: [{ code: 'NOT_AVAILABLE' }] });
  });
  test('written cases: D04 and S02 work only in the lab, S03 never', () => {
    for (const c of CASES) if (c.lab) expect([c.id, best(caseMatchInput(c, { partial: true })!).score.improved]).toEqual([c.id, c.lab.improved]);
    for (const [id, want] of [['D04', 2], ['S02', 2], ['S03', 0], ['S04', 0], ['D11', 0]] as const) {
      const c = CASES.find((x) => x.id === id)!;
      expect([id, best(caseMatchInput(c)!).score.improved, best(caseMatchInput(c, { partial: true })!).score.improved]).toEqual([id, 0, want]);
    }
  });
});
