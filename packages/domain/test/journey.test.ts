import { describe, expect, test } from 'vitest';
import { applySwaps, buildTimeline, eligibilityOf, itineraryOf, minutesBetween, nightLegs, parseChart, resourceId, validateRequests, type Swap, type SwapRequest } from '../src/index.ts';
import { chart, codes, must, type Row } from './helpers.ts';

const R = (n: number) => resourceId('D9001@2027-01-10#1', 'coach-1', n);
const read = (rows: Row[], over = {}) => must(parseChart(chart(rows, over)));
/** D04: a holds r1 throughout; b holds r2 to call 2; c holds r2 after that. */
const d04: Row[] = [['a', 1, 0, 4], ['b', 2, 0, 2], ['c', 2, 2, 4]];
const swap = (board: number, alight: number): Swap => ({
  participants: ['alloc-1', 'alloc-2'], chartRevision: 1, requestRevisions: {}, expiresAt: 1, partial: true,
  moves: [{ allocationId: 'alloc-1', holder: 'rider-a', from: R(1), to: R(2), board, alight, gain: 1, handovers: 2 }, { allocationId: 'alloc-2', holder: 'rider-b', from: R(2), to: R(1), board, alight, gain: 1, handovers: 1 }],
});

describe('rider timelines', () => {
  const t = must(buildTimeline(read(d04)));
  test('without a swap a rider has one stretch and nothing to do', () => expect(itineraryOf(t, must(applySwaps(t, [])), 'alloc-1', 0)).toEqual({ stretches: [{ board: 0, alight: 4, resource: R(1), own: true }], nextChange: null, returnAt: null }));
  test('D04: a goes to r2, then returns to r1 when b gets off', () => {
    const seats = must(applySwaps(t, [swap(0, 2)]));
    expect(itineraryOf(t, seats, 'alloc-1', 0)).toEqual({ stretches: [{ board: 0, alight: 2, resource: R(2), own: false }, { board: 2, alight: 4, resource: R(1), own: true }], nextChange: { at: 2, to: R(1) }, returnAt: 2 });
    expect(itineraryOf(t, seats, 'alloc-2', 0)).toMatchObject({ returnAt: null, nextChange: null });
    expect(itineraryOf(t, seats, 'alloc-3', 0).stretches).toEqual([{ board: 2, alight: 4, resource: R(2), own: true }]);
  });
  test('the next change looks forward from where the train is', () => expect(itineraryOf(t, must(applySwaps(t, [swap(0, 2)])), 'alloc-1', 2)).toMatchObject({ nextChange: null, returnAt: null }));
  test('D04: keeping r2 to the end is refused, because c owns it', () => expect(codes(applySwaps(t, [swap(0, 4)]))).toContain('BERTH_OVERLAP'));
  test('the ticket never changes', () => { must(applySwaps(t, [swap(0, 2)])); expect(t.chart.allocations[0]).toMatchObject({ berthNumber: 1, board: 0, alight: 4 }); });
});

describe('time on the train', () => {
  const { route } = read([]);
  test('counts from departure to arrival', () => { expect(minutesBetween(route, 0, 2)).toBe(115); expect(minutesBetween(route, 1, 2)).toBe(55); });
  test('night is the longest stretch of legs that are mostly between 22:00 and 06:00', () => {
    const at = (m: number) => ({ day: Math.floor(m / 1440), minute: m % 1440 });
    const night = read([], { route: [1200, 1290, 1400, 1700, 1900, 2000].map((m, i, all) => ({ stationCode: `S${i}`, stationName: 'X', arrival: i ? at(m) : null, departure: i < all.length - 1 ? at(m + 5) : null })) }).route;
    expect(nightLegs(night)).toEqual({ board: 1, alight: 3 });
    expect(nightLegs(route)).toBeNull();
  });
});

describe('a stop the train skips', () => {
  const skipped = { route: chart([]).route.map((c, i) => (i === 2 ? { ...c, skipped: true as const } : c)) };
  test('blocks riders who start or end there, and nobody else', () => {
    const c = read(d04, skipped);
    expect(['alloc-1', 'alloc-2', 'alloc-3'].map((id) => must(eligibilityOf(c, id)).state)).toEqual(['CONFIRMED', 'JOURNEY_DISRUPTED', 'JOURNEY_DISRUPTED']);
  });
  test('refuses a skip marker that is not true', () => expect(codes(parseChart({ ...chart([]), route: chart([]).route.map((c) => ({ ...c, skipped: 'yes' })) }))).toContain('MALFORMED'));
});

describe('part-journey wishes in a request', () => {
  const c = read(d04);
  const ask = (over: object): SwapRequest => ({ id: 'r', allocationId: 'alloc-1', holder: 'rider-a', sequence: 1, revision: 1, expiresAt: 9, currentRank: 1, neutralHelper: false, options: [{ rank: 0, kinds: ['LOWER'] }], ...over });
  test('accepts a well-formed one', () => expect(validateRequests(c, [ask({ partial: { maxHandovers: 2, minMinutes: 60 }, within: { board: 1, alight: 3 }, maxCoaches: 1 })]).ok).toBe(true));
  test.each([{ partial: { maxHandovers: 3, minMinutes: 0 } }, { partial: { maxHandovers: 1, minMinutes: -1 } }, { partial: { maxHandovers: 1, minMinutes: NaN } }, { within: { board: 3, alight: 1 } }, { within: { board: 0, alight: 9 } }, { maxCoaches: -1 }, { maxCoaches: 1.5 }])('refuses %j', (o) =>
    expect(codes(validateRequests(c, [ask(o)]))).toContain('BAD_REQUEST'));
});
