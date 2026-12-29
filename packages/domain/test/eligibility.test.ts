import { describe, expect, test } from 'vitest';
import { compareCoaches, eligibilityOf, parseChart } from '../src/index.ts';
import { chart, must, type Row } from './helpers.ts';

const state = (rows: Row[], over = {}) => must(eligibilityOf(must(parseChart(chart(rows, over))), 'alloc-1'));
describe('D14: who can take part', () => {
  test.each<[string, Row[], object, string]>([
    ['a confirmed rider', [['a', 1, 0, 4]], {}, 'CONFIRMED'],
    ['no berth yet', [['a', 1, 0, 4, { status: 'PENDING', berthNumber: null, coachId: null }]], {}, 'PENDING_ALLOCATION'],
    ['a cancelled booking', [['a', 1, 0, 4, { status: 'CANCELLED' }]], {}, 'CANCELLED'],
    ['a shared RAC berth', [['a', 7, 0, 4, { status: 'RAC' }]], {}, 'SHARED_ACCOMMODATION'],
    ['a coach we have no layout for', [['a', 1, 0, 4]], { coaches: [{ physicalId: 'coach-1', displayName: 'M1', travelClass: '3E', layoutId: 'x', layoutRevision: 1 }] }, 'UNSUPPORTED_LAYOUT'],
    ['a berth number that is not on the layout', [['a', 99, 0, 4]], {}, 'UNSUPPORTED_LAYOUT'],
    ['a coach missing from the train', [['a', 1, 0, 4]], { coaches: [] }, 'MISSING_COACH'],
    ['two riders claiming one berth', [['a', 1, 0, 4], ['b', 1, 3, 4]], {}, 'CONFLICTING_CLAIM'],
    ['a disability-quota berth', [['a', 1, 0, 4, { quota: 'DISABILITY' }]], {}, 'PROTECTED_ACCOMMODATION'],
    ['an unverified dependant', [['a', 1, 0, 4, { dependant: 'UNVERIFIED' }]], {}, 'DEPENDANT_UNVERIFIED'],
  ])('%s', (_n, rows, over, expected) => {
    const e = state(rows, over);
    expect(e.state).toBe(expected);
    expect(e.eligible).toBe(expected === 'CONFIRMED');
    expect(e.reason.length).toBeGreaterThan(10);
    expect(e.nextStep.length).toBeGreaterThan(5);
  });
  test('a conflict elsewhere does not block an unaffected rider', () => expect(state([['a', 1, 0, 4], ['b', 2, 0, 4], ['c', 2, 0, 4]]).eligible).toBe(true));
  test('the reason never names another rider', () => expect(JSON.stringify(state([['a', 1, 0, 4], ['zed', 1, 0, 4]]))).not.toMatch(/zed|alloc-2/));
  test('an unknown booking is not eligible', () => expect(eligibilityOf(must(parseChart(chart([]))), 'nope').ok).toBe(false));
});

describe('F094: coach changes', () => {
  const c = (displayName: string, over = {}) => ({ physicalId: 'p1', displayName, travelClass: '3A', layoutId: '3A-LHB-72', layoutRevision: 1, ...over });
  test('no change', () => expect(compareCoaches([c('B2')], [c('B2')], [])).toEqual([{ physicalId: 'p1', result: 'UNCHANGED' }]));
  test('a rename without a verified mapping freezes the coach', () => expect(compareCoaches([c('B2')], [c('B3')], [])[0]!.result).toBe('FROZEN'));
  test('a rename with a verified mapping keeps the coach', () => expect(compareCoaches([c('B2')], [c('B3')], [{ physicalId: 'p1', from: 'B2', to: 'B3' }])[0]!.result).toBe('RENAMED'));
  test('a mapping for a different rename does not count', () => expect(compareCoaches([c('B2')], [c('B3')], [{ physicalId: 'p1', from: 'B2', to: 'B4' }])[0]!.result).toBe('FROZEN'));
  test('a new layout or a removed coach freezes, even with a mapping', () => {
    const m = [{ physicalId: 'p1', from: 'B2', to: 'B2' }];
    expect(compareCoaches([c('B2')], [c('B2', { layoutRevision: 2 })], m)[0]!.result).toBe('FROZEN');
    expect(compareCoaches([c('B2')], [], m)[0]!.result).toBe('FROZEN');
  });
  test('a new physical coach wearing the old name freezes the old one', () => expect(compareCoaches([c('B2')], [c('B2', { physicalId: 'p9' })], [])).toEqual([{ physicalId: 'p1', result: 'FROZEN' }]));
});
