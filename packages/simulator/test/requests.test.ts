import { describe, expect, test } from 'vitest';
import { parseChart, validateRequests } from '@berthswap/domain';
import { CASES, DEFAULT_PARAMS, caseMatchInput, generateWorld, worldMatchInput } from '../src/index.ts';

const world = generateWorld({ ...DEFAULT_PARAMS, optIn: 1 });
if (!world.ok) throw new Error('world');
describe('requests from made-up worlds', () => {
  const input = worldMatchInput(world.value);
  test('are valid and repeatable', () => { expect(validateRequests(input.chart, input.requests).ok).toBe(true); expect(worldMatchInput(world.value)).toEqual(input); });
  test('only riders with a wish ask, unless helpers are turned on', () => {
    const wishing = world.value.riders.filter((r) => r.acceptsKinds.length).length;
    expect(input.requests).toHaveLength(wishing);
    const helped = worldMatchInput(world.value, { helperShare: 1 });
    expect(helped.requests.length).toBeGreaterThan(wishing);
    expect(helped.requests.filter((r) => r.neutralHelper).length).toBe(helped.requests.length - wishing);
  });
  test('riders who did not opt in never ask', () => {
    const w = generateWorld({ ...DEFAULT_PARAMS, optIn: 0 });
    expect(w.ok && worldMatchInput(w.value, { helperShare: 1 }).requests).toEqual([]);
  });
  test('some riders have a second choice, so ranks matter', () => expect(new Set(input.requests.map((r) => r.options.length))).toEqual(new Set([1, 2])));
  test('riders differ in how much they mind their current berth', () => expect(new Set(input.requests.map((r) => r.currentRank))).toEqual(new Set([2, 3, 4])));
  test('arrival order is not simply the rider number', () => expect([...input.requests].sort((a, b) => a.sequence - b.sequence).map((r) => r.holder)).not.toEqual(input.requests.map((r) => r.holder).sort()));
});
test('every written case with a legal chart turns into valid requests', () => {
  for (const c of CASES) { const i = caseMatchInput(c); if (i) { expect(validateRequests(i.chart, i.requests).ok).toBe(true); expect(parseChart(c.charts[0]!.chart).ok).toBe(true); } }
  expect(CASES.filter((c) => caseMatchInput(c)).length).toBeGreaterThan(20);
});
