import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { pack, type PackItem } from '../src/index.ts';

const N = 8;
const items = fc.array(fc.record({ members: fc.uniqueArray(fc.nat(N - 1), { minLength: 1, maxLength: 4 }), weight: fc.integer({ min: 1, max: 60 }) }), { maxLength: 14 });
const best = (list: PackItem[], i = 0, used: number[] = []): number => i === list.length ? 0
  : Math.max(best(list, i + 1, used), list[i]!.members.some((m) => used.includes(m)) ? 0 : list[i]!.weight + best(list, i + 1, [...used, ...list[i]!.members]));
const never = () => false;
const legal = (list: PackItem[], chosen: readonly number[], weight: number) => {
  const m = chosen.flatMap((c) => list[c]!.members);
  expect(new Set(m).size).toBe(m.length);
  expect(chosen.reduce((t, c) => t + list[c]!.weight, 0)).toBe(weight);
};
/** Heavy but correct prices, so the exact search has all the work to do. */
const crude = (list: PackItem[]) => Array.from({ length: N }, (_, r) => Math.max(0, ...list.filter((i) => i.members.includes(r)).map((i) => i.weight)));

describe('choosing items that share nobody', () => {
  test.each([['with price adjustment', 200, false], ['by exact search alone', 0, false], ['by exact search from crude prices', 0, true]] as const)('property: finds and proves the best %s', async (_n, rounds, heavy) => {
    let searched = 0;
    await fc.assert(fc.property(items, (list) => {
      const r = pack(N, list, [], { rounds, maxSteps: Infinity, outOfTime: never }, heavy ? crude(list) : undefined);
      legal(list, r.chosen, r.weight);
      expect(r).toMatchObject({ weight: best(list), upper: best(list), proven: true });
      if (r.steps) searched++;
    }), { numRuns: 1500 });
    if (!rounds) expect(searched).toBeGreaterThan(200);
  });
  test('property: with few steps it never overclaims', async () => {
    let gaveUp = 0;
    await fc.assert(fc.property(items, fc.nat(6), fc.constantFrom(0, 3), (list, maxSteps, rounds) => {
      const r = pack(N, list, [], { rounds, maxSteps, outOfTime: never }, crude(list));
      const top = best(list);
      legal(list, r.chosen, r.weight);
      expect(r.upper).toBeGreaterThanOrEqual(top);
      if (r.proven) expect(r.weight).toBe(top); else gaveUp++;
    }), { numRuns: 1500 });
    expect(gaveUp).toBeGreaterThan(50);
  });
  test('the quick steps alone are not enough here, and the search still wins', () => {
    // Middle-heavy path: taking the biggest item first blocks two that are better together.
    const list = [{ members: [1, 2], weight: 10 }, { members: [0, 1], weight: 9 }, { members: [2, 3], weight: 9 }];
    expect(pack(4, list, [], { rounds: 0, maxSteps: Infinity, outOfTime: never })).toMatchObject({ weight: 18, proven: true });
  });
});
