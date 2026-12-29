import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { eligibilityOf, parseChart } from '../src/index.ts';
import { chart, codes, must } from './helpers.ts';

const good = () => chart([['asha', 1, 0, 4], ['dev', 2, 0, 4]]);
describe('reading a chart', () => {
  test('accepts a well-formed synthetic chart', () => expect(must(parseChart(good())).allocations).toHaveLength(2));
  test('F004: the original allocation cannot be changed', () => {
    const input = good();
    const c = must(parseChart(input));
    (input.allocations[0] as { berthNumber: number }).berthNumber = 7;
    expect(c.allocations[0]!.berthNumber).toBe(1);
    expect(() => { (c.allocations[0] as { berthNumber: number }).berthNumber = 7; }).toThrow(TypeError);
  });
  const first = (over: object) => { const c = good(); return { ...c, allocations: [{ ...c.allocations[0], ...over }, c.allocations[1]] }; };
  test.each<[string, unknown, string]>([
    ['nothing', null, 'MALFORMED'], ['text', 'chart', 'MALFORMED'], ['a list', [], 'MALFORMED'],
    ['not marked simulated', { ...good(), simulated: false }, 'NOT_SYNTHETIC'],
    ['allocations not a list', { ...good(), allocations: {} }, 'MALFORMED'],
    ['a null allocation', { ...good(), allocations: [null] }, 'MALFORMED'],
    ['a null station', { ...good(), route: [null, null] }, 'MALFORMED'],
    ['a null coach', { ...good(), coaches: [null] }, 'MALFORMED'],
    ['revision as text', { ...good(), sourceRevision: '1' }, 'MALFORMED'],
    ['a stop past the end', first({ alight: 5 }), 'CALL_NOT_ON_ROUTE'],
    ['a backwards journey', first({ board: 3, alight: 1 }), 'BAD_INTERVAL'],
    ['a station index as text', first({ board: '0' }), 'BAD_INTERVAL'],
    ['a repeated allocation ID', first({ id: 'alloc-2' }), 'DUPLICATE_ID'],
    ['an unknown status', first({ status: 'MAYBE' }), 'MALFORMED'],
    ['confirmed without a berth', first({ berthNumber: null }), 'MALFORMED'],
    ['a coach listed twice', { ...good(), coaches: [...good().coaches, ...good().coaches] }, 'DUPLICATE_ID'],
  ])('refuses %s', (_n, input, code) => expect(codes(parseChart(input))).toContain(code));
  test('refuses real-looking references and names without repeating them', () => {
    for (const over of [{ bookingReference: '4512345678' }, { holder: 'Asha Kumari' }]) {
      const r = parseChart(first(over));
      expect(codes(r)).toEqual(['NOT_SYNTHETIC']);
      expect(JSON.stringify(r)).not.toMatch(/4512345678|Kumari/);
    }
  });
  test('reports every problem, not only the first', () => {
    const c = good();
    expect(codes(parseChart({ ...c, allocations: c.allocations.map((a) => ({ ...a, alight: 9 })) }))).toHaveLength(2);
  });
});

describe('damaged charts', () => {
  test('property: any value placed anywhere is read or refused, never a crash', async () => {
    const paths = [['run'], ['run', 'originDate'], ['route'], ['route', 1], ['route', 1, 'arrival'], ['coaches', 0, 'layoutId'], ['allocations', 0], ['allocations', 0, 'board'], ['allocations', 0, 'holder'], ['allocations', 1, 'berthNumber'], ['sourceRevision']];
    await fc.assert(fc.property(fc.constantFrom(...paths), fc.anything(), (path, junk) => {
      const c = structuredClone(good()) as unknown as Record<string | number, unknown>;
      let at = c;
      for (const k of path.slice(0, -1)) at = at[k] as typeof at;
      at[path.at(-1)!] = junk;
      const r = parseChart(c);
      if (r.ok) for (const a of r.value.allocations) expect(eligibilityOf(r.value, a.id).ok).toBe(true);
      else expect(r.problems.length).toBeGreaterThan(0);
    }), { numRuns: 2000 });
  });
});
