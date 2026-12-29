import { describe, expect, test } from 'vitest';
import { DEFAULT_PARAMS, createMockPnr, generateWorld } from '../src/index.ts';

const w = generateWorld({ ...DEFAULT_PARAMS, groupShare: 1 });
if (!w.ok) throw new Error('world');
const pnr = createMockPnr([w.value]);
const [mine, other] = w.value.entitlements;
const code = (r: { ok: boolean; problems?: readonly { code: string }[] }) => (r.ok ? 'OK' : r.problems![0]!.code);
const refOf = (id: string) => w.value.chart.allocations.find((a) => a.id === id)!.bookingReference;

describe('mock booking lookup', () => {
  test('finds a demo booking and says it is simulated', () => { const r = pnr.lookup(refOf(mine!.allocationId)); expect(r.ok && r.value.simulated).toBe(true); });
  test('AUTH-02: lookup reveals no rider, berth or entitlement, and gives no membership', () => {
    const text = JSON.stringify(pnr.lookup(refOf(mine!.allocationId)));
    expect(text).not.toMatch(/rider-|berth|alloc-|KEY-|membership/i);
  });
  test('AUTH-01: a ten-digit reference is refused and never repeated', () => {
    const r = pnr.lookup('4512345678');
    expect(code(r)).toBe('NOT_SYNTHETIC');
    expect(JSON.stringify(r)).not.toContain('4512345678');
  });
  test('an unknown demo reference is simply not available', () => expect(code(pnr.lookup('DEMO-ZZZZZZ'))).toBe('NOT_AVAILABLE'));
  test.each([null, undefined, 5, {}, ''])('refuses %o', (x) => expect(pnr.lookup(x).ok).toBe(false));
});
describe('claiming a journey', () => {
  test('the right reference and code bind exactly one rider', () => {
    const r = pnr.claim({ reference: refOf(mine!.allocationId), code: mine!.code });
    expect(r.ok && r.value).toMatchObject({ simulated: true, actor: mine!.holder, allocationId: mine!.allocationId });
  });
  test('a wrong code and an unknown booking look the same', () => {
    const a = pnr.claim({ reference: refOf(mine!.allocationId), code: 'KEY-WRONG1' });
    expect(a).toEqual(pnr.claim({ reference: 'DEMO-ZZZZZZ', code: 'KEY-WRONG1' }));
    expect(code(a)).toBe('NOT_AVAILABLE');
  });
  test('a code from another booking does not work', () => {
    const stranger = w.value.entitlements.find((e) => refOf(e.allocationId) !== refOf(mine!.allocationId))!;
    expect(pnr.claim({ reference: refOf(mine!.allocationId), code: stranger.code }).ok).toBe(false);
  });
  test('codes are unique, even inside one booking', () => { expect(new Set(w.value.entitlements.map((e) => e.code)).size).toBe(w.value.entitlements.length); expect(mine!.code).not.toBe(other!.code); });
});
describe('manual train search', () => {
  const q = { serviceNumber: w.value.chart.run.serviceNumber, stationCode: w.value.chart.route[0]!.stationCode, boardingDate: w.value.chart.run.originDate };
  test('finds the run', () => expect(pnr.search(q)).toHaveLength(1));
  test('finds nothing on another date', () => expect(pnr.search({ ...q, boardingDate: '2020-01-01' })).toEqual([]));
});
