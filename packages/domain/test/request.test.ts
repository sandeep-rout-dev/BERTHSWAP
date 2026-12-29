import { describe, expect, test } from 'vitest';
import { parseChart, validateRequests, type SwapRequest } from '../src/index.ts';
import { chart, codes, must } from './helpers.ts';

const c = must(parseChart(chart([['asha', 1, 0, 4], ['dev', 2, 0, 4]])));
const ask = (over: Partial<SwapRequest> = {}): SwapRequest => ({ id: 'req-1', allocationId: 'alloc-1', holder: 'rider-asha', sequence: 1, revision: 1, expiresAt: 1000, currentRank: 1, neutralHelper: false, options: [{ rank: 0, kinds: ['LOWER'] }], ...over });
describe('swap requests', () => {
  test('accepts a well-formed request', () => expect(validateRequests(c, [ask()]).ok).toBe(true));
  test.each<[string, SwapRequest[], string]>([
    ['a booking that is not on the chart', [ask({ allocationId: 'alloc-9' })], 'UNKNOWN_BOOKING'],
    ['someone asking on another rider’s booking', [ask({ holder: 'rider-dev' })], 'UNKNOWN_BOOKING'],
    ['two requests for one booking', [ask(), ask({ id: 'req-2' })], 'DUPLICATE_REQUEST'],
    ['a repeated request ID', [ask(), ask({ allocationId: 'alloc-2', holder: 'rider-dev' })], 'DUPLICATE_REQUEST'],
    ['a fractional rank', [ask({ options: [{ rank: 0.5, kinds: ['LOWER'] }] })], 'BAD_RANK'],
    ['a rank out of range', [ask({ currentRank: 99 })], 'BAD_RANK'],
    ['an expiry that is not a number', [ask({ expiresAt: NaN })], 'BAD_REQUEST'],
    ['an option that names nothing', [ask({ options: [{ rank: 0 }] })], 'BAD_REQUEST'],
  ])('refuses %s', (_n, list, code) => expect(codes(validateRequests(c, list))).toContain(code));
});
