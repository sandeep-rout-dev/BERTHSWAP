import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { buildTimeline, holderAt, initialAssignments, parseChart, resourceId, segments, validateAssignments, type ChartInput } from '../src/index.ts';
import { chart, codes, must, type Row } from './helpers.ts';

const build = (rows: Row[], over?: Partial<ChartInput>) => buildTimeline(must(parseChart(chart(rows, over))));
const r = (n: number) => resourceId('D9001@2027-01-10#1', 'coach-1', n);

describe('berth timeline', () => {
  test('D05: one berth can serve two riders whose journeys touch', () => {
    const t = must(build([['asha', 1, 0, 2], ['dev', 1, 2, 4]]));
    expect([0, 1, 2, 3].map((leg) => holderAt(t, r(1), leg)?.holder)).toEqual(['rider-asha', 'rider-asha', 'rider-dev', 'rider-dev']);
  });
  test('D05: an overlap is refused, names both rows, and yields no timeline', () => {
    const res = build([['asha', 1, 0, 2], ['dev', 1, 1, 4]]);
    expect(codes(res)).toEqual(['BERTH_OVERLAP']);
    if (!res.ok) expect(res.problems[0]).toMatchObject({ subjects: ['alloc-1', 'alloc-2'], legs: [1] });
    expect(res).not.toHaveProperty('value');
  });
  test('a rider cannot hold two berths on the same leg', () => expect(codes(build([['asha', 1, 0, 3], ['asha', 2, 2, 4]]))).toEqual(['RIDER_DOUBLE_BOOKED']));
  test('a rider may change berth at a station', () => expect(build([['asha', 1, 0, 2], ['asha', 2, 2, 4]]).ok).toBe(true));
  test('cancelled and pending rows hold nothing', () => {
    const t = must(build([['asha', 1, 0, 4, { status: 'CANCELLED' }], ['dev', 1, 0, 4], ['mina', 1, 0, 4, { status: 'PENDING', berthNumber: null, coachId: null }]]));
    expect(holderAt(t, r(1), 0)?.holder).toBe('rider-dev');
  });
  test('an unlisted leg is "no booking seen", never "free"', () => {
    const s = segments(must(build([['asha', 1, 1, 3]])), r(1));
    expect(s.map((x) => [x.state, x.board, x.alight])).toEqual([['NO_BOOKING_SEEN', 0, 1], ['HELD', 1, 3], ['NO_BOOKING_SEEN', 3, 4]]);
    expect(s[0]!.assignable).toBe(false);
  });
  test('two RAC riders may share a side lower; a third, or a confirmed rider, may not', () => {
    const rac = { status: 'RAC' };
    expect(build([['a', 7, 0, 4, rac], ['b', 7, 0, 4, rac]]).ok).toBe(true);
    expect(codes(build([['a', 7, 0, 4, rac], ['b', 7, 0, 4, rac], ['c', 7, 0, 4, rac]]))).toContain('BERTH_OVERLAP');
    expect(codes(build([['a', 7, 0, 4, rac], ['b', 7, 0, 4]]))).toContain('BERTH_OVERLAP');
    expect(codes(build([['a', 1, 0, 4, rac], ['b', 1, 0, 4, rac]]))).toContain('BERTH_OVERLAP');
  });
  test('overlaps are found even in a coach whose layout we do not know', () => {
    const coaches = [{ physicalId: 'coach-1', displayName: 'M1', travelClass: '3E', layoutId: 'x', layoutRevision: 1 }];
    expect(codes(build([['a', 80, 0, 4], ['b', 80, 0, 4]], { coaches }))).toEqual(['BERTH_OVERLAP']);
  });
  test('a chart is checked once and the answer reused; a new revision is checked again', () => {
    const c = must(parseChart(chart([['asha', 1, 0, 4]])));
    expect(buildTimeline(c)).toBe(buildTimeline(c));
    expect(buildTimeline(must(parseChart(chart([['asha', 1, 0, 4]]))))).not.toBe(buildTimeline(c));
  });
  test('property INV-P2: accepted exactly when no berth or rider is used twice on a leg', async () => {
    const row = fc.tuple(fc.constantFrom('a', 'b', 'c', 'd', 'e'), fc.integer({ min: 1, max: 3 }), fc.nat(3), fc.integer({ min: 1, max: 4 }))
      .map(([who, berth, from, n]): Row => [who, berth, from, Math.min(4, from + n)]);
    let accepted = 0;
    await fc.assert(fc.property(fc.array(row, { maxLength: 6 }), (rows) => {
      const used = rows.flatMap(([w, b, f, t]) => Array.from({ length: t - f }, (_, i) => [`berth${b}/${f + i}`, `${w}/${f + i}`]));
      const legal = [0, 1].every((k) => new Set(used.map((u) => u[k])).size === used.length);
      if (legal) accepted++;
      expect(build(rows).ok).toBe(legal);
    }), { numRuns: 1000 });
    expect(accepted).toBeGreaterThan(50);
  });
});

describe('F093: assignments are a separate record from the ticket', () => {
  const swapped = () => {
    const t = must(build([['asha', 1, 0, 4], ['dev', 2, 0, 4]]));
    const a = initialAssignments(t).map((x) => ({ ...x, resource: x.resource === r(1) ? r(2) : r(1) }));
    return { t, a };
  };
  test('changing assignments leaves the allocations untouched', () => {
    const { t, a } = swapped();
    expect(validateAssignments(t, a).ok).toBe(true);
    expect(holderAt(t, r(1), 0)?.holder).toBe('rider-asha');
  });
  test('refuses a doubled berth, a stranded rider and an unbooked berth', () => {
    const { t, a } = swapped();
    expect(codes(validateAssignments(t, a.map((x) => ({ ...x, resource: r(1) }))))).toContain('BERTH_OVERLAP');
    expect(codes(validateAssignments(t, a.slice(1)))).toContain('RIDER_WITHOUT_BERTH');
    expect(codes(validateAssignments(t, [{ ...a[0]!, resource: r(3) }, ...a.slice(1)]))).toContain('NOT_A_BOOKED_BERTH');
    expect(codes(validateAssignments(t, [...a, a[0]!]))).toContain('RIDER_DOUBLE_BOOKED');
  });
});
