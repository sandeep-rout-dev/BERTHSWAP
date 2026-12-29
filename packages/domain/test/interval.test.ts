import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { createInterval, legsOf, overlaps } from '../src/index.ts';
import { codes, must } from './helpers.ts';

const iv = (a: number, b: number) => must(createInterval(a, b));
describe('journey intervals [board, alight)', () => {
  test('covers the boarding leg and stops before the alighting call', () => expect(legsOf(iv(1, 4))).toEqual([1, 2, 3]));
  test('D05: touching journeys do not overlap', () => expect(overlaps(iv(0, 2), iv(2, 4))).toBe(false));
  test('D05: one shared leg is an overlap', () => expect(overlaps(iv(0, 2), iv(1, 4))).toBe(true));
  test.each([[2, 2], [3, 1], [-1, 2], [0.5, 2], [0, NaN], [0, Infinity]])('refuses [%s, %s)', (a, b) =>
    expect(codes(createInterval(a, b))).toEqual(['BAD_INTERVAL']));
  test('property: overlap means sharing at least one leg, in either order', async () => {
    const arb = fc.tuple(fc.nat(30), fc.integer({ min: 1, max: 10 })).map(([a, n]) => iv(a, a + n));
    await fc.assert(fc.property(arb, arb, (x, y) => {
      const shared = legsOf(x).some((l) => legsOf(y).includes(l));
      expect(overlaps(x, y)).toBe(shared);
      expect(overlaps(y, x)).toBe(shared);
    }), { numRuns: 1000 });
  });
});
