import { describe, expect, test } from 'vitest';
import { FIXTURE_LAYOUT, LAYOUTS, LHB_3A, describeBerth, findLayout, validateLayout, type LayoutTemplate } from '../src/index.ts';
import { codes, must } from './helpers.ts';

/** Typed by hand from the third-party drawing recorded as R14 in the rules register, not computed. */
const DRAWN: Record<string, number[]> = {
  LOWER: [1, 4, 9, 12, 17, 20, 25, 28, 33, 36, 41, 44, 49, 52, 57, 60, 65, 68],
  MIDDLE: [2, 5, 10, 13, 18, 21, 26, 29, 34, 37, 42, 45, 50, 53, 58, 61, 66, 69],
  UPPER: [3, 6, 11, 14, 19, 22, 27, 30, 35, 38, 43, 46, 51, 54, 59, 62, 67, 70],
  SIDE_LOWER: [7, 15, 23, 31, 39, 47, 55, 63, 71],
  SIDE_UPPER: [8, 16, 24, 32, 40, 48, 56, 64, 72],
};
describe('LAY-01: 3A LHB template', () => {
  test('all 72 numbers have the drawn berth type', () => {
    for (const [kind, numbers] of Object.entries(DRAWN))
      for (const n of numbers) expect([n, must(describeBerth(LHB_3A, n)).kind]).toEqual([n, kind]);
    expect(LHB_3A.berths).toHaveLength(72);
  });
  test('bay boundaries', () => expect([1, 8, 9, 64, 65, 72].map((n) => must(describeBerth(LHB_3A, n)).bay)).toEqual([1, 1, 2, 8, 9, 9]));
  test('direction stays unknown', () => expect(must(describeBerth(LHB_3A, 1)).orientation).toBe('UNKNOWN'));
  test.each([0, 73, -1, 1.5, NaN])('refuses berth %s', (n) => expect(codes(describeBerth(LHB_3A, n))).toEqual(['UNKNOWN_BERTH']));
  test('says it is corroborated by a third party, not official', () => {
    expect(LHB_3A.provenance.level).toBe('THIRD_PARTY_CORROBORATED');
    expect(LHB_3A.provenance.label).toMatch(/not official/i);
    expect(LHB_3A.provenance.source).toMatch(/^https:/);
  });
});
describe('layout registry', () => {
  test('finds a template by exact ID, revision and class', () => expect(must(findLayout({ travelClass: '3A', layoutId: LHB_3A.id, layoutRevision: 1 }))).toBe(LHB_3A));
  test.each([
    { travelClass: 'SL', layoutId: LHB_3A.id, layoutRevision: 1 },
    { travelClass: '3A', layoutId: LHB_3A.id, layoutRevision: 2 },
    { travelClass: '3E', layoutId: '3E-LHB', layoutRevision: 1 },
  ])('refuses rather than guesses: %o', (q) => expect(codes(findLayout(q))).toEqual(['UNSUPPORTED_LAYOUT']));
  test('every template is valid and states its source', () => {
    for (const l of LAYOUTS) { expect(codes(validateLayout(l))).toEqual([]); expect(l.provenance.label).not.toBe(''); }
    expect(FIXTURE_LAYOUT.provenance.level).toBe('SYNTHETIC');
  });
  test('refuses a template with a repeated berth number', () => {
    const bad: LayoutTemplate = { ...FIXTURE_LAYOUT, berths: [...FIXTURE_LAYOUT.berths, FIXTURE_LAYOUT.berths[0]!] };
    expect(codes(validateLayout(bad))).toContain('DUPLICATE_BERTH');
  });
});
