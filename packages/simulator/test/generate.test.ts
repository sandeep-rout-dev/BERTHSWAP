import { createHash } from 'node:crypto';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { buildTimeline, eligibilityOf, parseChart } from '@berthswap/domain';
import { DEFAULT_PARAMS, applyChange, generateWorld, type SimParams, type World } from '../src/index.ts';

const make = (over: Partial<SimParams> = {}): World => {
  const r = generateWorld({ ...DEFAULT_PARAMS, ...over });
  if (!r.ok) throw new Error(JSON.stringify(r.problems));
  return r.value;
};
const fails = (over: Record<string, unknown>) => { const r = generateWorld({ ...DEFAULT_PARAMS, ...over } as SimParams); return r.ok ? 'OK' : r.problems[0]!.code; };
const timeline = (w: World) => { const c = parseChart(w.chart); return c.ok ? buildTimeline(c.value) : c; };
const live = (w: World) => w.chart.allocations.filter((a) => a.berthNumber !== null);

describe('SIM-01: same seed, same world', () => {
  test('repeats exactly', () => expect(make({ seed: 'x' })).toEqual(make({ seed: 'x' })));
  test('a different seed gives a different world', () => expect(make({ seed: 'x' }).digest).not.toBe(make({ seed: 'y' }).digest));
  test('the fingerprint covers the whole world', () => {
    const { digest, ...body } = make();
    expect(digest).toBe(createHash('sha256').update(JSON.stringify(body)).digest('hex'));
  });
  test('is labelled as simulated', () => { expect(make().simulated).toBe(true); expect(make().notice).toMatch(/made-up/i); });
});

describe('every generated chart is legal', () => {
  test('property: any seed and mix of settings gives a chart the domain accepts, or a clear capacity error', async () => {
    let built = 0;
    await fc.assert(fc.property(fc.record({
      seed: fc.string({ minLength: 1, maxLength: 8 }), stations: fc.integer({ min: 2, max: 20 }), coaches: fc.integer({ min: 1, max: 3 }), riders: fc.integer({ min: 0, max: 150 }),
      journeys: fc.constantFrom('FULL' as const, 'MIXED' as const, 'SHORT' as const), groupShare: fc.constantFrom(0, 0.5, 1), racPairs: fc.nat(5), emptyBerths: fc.nat(10),
    }), ({ coaches, ...over }) => {
      const r = generateWorld({ ...DEFAULT_PARAMS, ...over, composition: [{ travelClass: '3A', layoutId: '3A-LHB-72', layoutRevision: 1, count: coaches }] });
      if (!r.ok) { expect(['CAPACITY', 'BAD_PARAMS']).toContain(r.problems[0]!.code); return; }
      built++;
      expect(timeline(r.value).ok).toBe(true);
      expect(live(r.value)).toHaveLength(over.riders);
    }), { numRuns: 200 });
    expect(built).toBeGreaterThan(60);
  });
  test('fills a full 72-berth coach', () => { const w = make({ riders: 72, journeys: 'FULL' }); expect(new Set(live(w).map((a) => a.berthNumber)).size).toBe(72); });
  test('fills ten coaches with 720 riders', () => expect(live(make({ riders: 720, journeys: 'FULL', composition: [{ travelClass: '3A', layoutId: '3A-LHB-72', layoutRevision: 1, count: 10 }] }))).toHaveLength(720));
  test('says so when riders do not fit, instead of dropping them', () => expect(fails({ riders: 73, journeys: 'FULL' })).toBe('CAPACITY'));
});

describe('SIM-02: each parameter has an effect', () => {
  test('stations', () => expect(make({ stations: 9 }).chart.route).toHaveLength(9));
  test('coach count and unique names', () => { const w = make({ composition: [{ travelClass: '3A', layoutId: '3A-LHB-72', layoutRevision: 1, count: 3 }] }); expect(new Set(w.chart.coaches.map((c) => c.displayName)).size).toBe(3); });
  test('an unsupported class is refused', () => expect(fails({ composition: [{ travelClass: '3E', layoutId: 'x', layoutRevision: 1, count: 1 }] })).toBe('UNSUPPORTED_LAYOUT'));
  test('journeys: full means end to end, mixed does not', () => {
    expect(live(make({ journeys: 'FULL' })).every((a) => a.board === 0 && a.alight === DEFAULT_PARAMS.stations - 1)).toBe(true);
    expect(new Set(live(make({ journeys: 'MIXED' })).map((a) => `${a.board}-${a.alight}`)).size).toBeGreaterThan(3);
  });
  test('groups share one booking and one journey', () => {
    const w = make({ groupShare: 1, journeys: 'MIXED' });
    const groups = Map.groupBy(live(w), (a) => a.bookingReference);
    expect([...groups.values()].some((g) => g.length > 1)).toBe(true);
    for (const g of groups.values()) expect(new Set(g.map((a) => `${a.board}-${a.alight}`)).size).toBe(1);
    expect([...Map.groupBy(live(make({ groupShare: 0 })), (a) => a.bookingReference).values()].every((g) => g.length === 1)).toBe(true);
  });
  test('wishes', () => {
    const wants = (wishes: SimParams['wishes']) => make({ riders: 72, journeys: 'FULL', optIn: 1, wishes }).riders.flatMap((r) => r.acceptsKinds);
    expect(wants('NONE')).toEqual([]);
    const share = (l: string[]) => l.filter((k) => k === 'LOWER').length / l.length;
    expect(share(wants('MOSTLY_LOWER'))).toBeGreaterThan(share(wants('BALANCED')) + 0.2);
  });
  test('opt-in', () => { expect(make({ optIn: 0 }).riders.some((r) => r.optedIn)).toBe(false); expect(make({ optIn: 1 }).riders.every((r) => r.optedIn)).toBe(true); });
  test('synthetic access need stays out of the chart', () => {
    const w = make({ accessShare: 1 });
    expect(w.riders.every((r) => r.syntheticAccessNeed)).toBe(true);
    expect(JSON.stringify(w.chart)).not.toMatch(/access/i);
  });
  test('RAC pairs share side lowers and are never eligible', () => {
    const w = make({ racPairs: 2 });
    const rac = w.chart.allocations.filter((a) => a.status === 'RAC');
    expect(rac).toHaveLength(4);
    const c = parseChart(w.chart);
    if (c.ok) for (const a of rac) { const e = eligibilityOf(c.value, a.id); expect(e.ok && e.value.state).toBe('SHARED_ACCOMMODATION'); }
    expect(c.ok).toBe(true);
  });
  test('empty berths are left with no booking', () => expect(new Set(live(make({ riders: 62, journeys: 'FULL', emptyBerths: 10 })).map((a) => a.berthNumber)).size).toBe(62));
  test('empty berths reduce capacity', () => expect(fails({ riders: 63, journeys: 'FULL', emptyBerths: 10 })).toBe('CAPACITY'));
  test('decline, no reply and lost connection', () => {
    expect(make({ declineRate: 1, noReplyRate: 0 }).riders.every((r) => r.response === 'DECLINE')).toBe(true);
    expect(make({ declineRate: 0, noReplyRate: 1 }).riders.every((r) => r.response === 'NO_REPLY')).toBe(true);
    expect(make({ offlineRate: 1 }).riders.every((r) => r.losesConnection)).toBe(true);
  });
  test.each([{ riders: -1 }, { riders: 1.5 }, { optIn: 2 }, { optIn: NaN }, { stations: 1 }, { seed: '' }, { declineRate: 0.7, noReplyRate: 0.7 }, { journeys: 'ODD' }, { racPairs: 99 }, { composition: [] }])('refuses %o', (over) =>
    expect(fails(over)).toBe('BAD_PARAMS'));
});

describe('train and coach changes', () => {
  const w = make();
  const change = (c: Parameters<typeof applyChange>[1]) => { const before = structuredClone(w.chart); const r = applyChange(w.chart, c); expect(w.chart).toEqual(before); if (!r.ok) throw new Error(r.problems[0]!.code); return r.value; };
  test('each change makes a new revision', () => expect(change({ type: 'RENAME_COACH', coach: 'coach-1', to: 'B9' })).toMatchObject({ sourceRevision: 2, coaches: [{ physicalId: 'coach-1', displayName: 'B9' }] }));
  test('a removed coach leaves its riders in a missing-coach state', () => {
    const c = parseChart(change({ type: 'REMOVE_COACH', coach: 'coach-1' }));
    const e = c.ok && eligibilityOf(c.value, c.value.allocations[0]!.id);
    expect(e && e.ok && e.value.state).toBe('MISSING_COACH');
  });
  test('a delay moves later times, across midnight, and stays readable', () => {
    const c = change({ type: 'DELAY', fromCall: 1, minutes: 1500 });
    expect(c.route[0]).toEqual(w.chart.route[0]);
    const abs = (t: { day: number; minute: number }) => t.day * 1440 + t.minute;
    expect(abs(c.route[1]!.arrival!) - abs(w.chart.route[1]!.arrival!)).toBe(1500);
    expect(parseChart(c).ok).toBe(true);
  });
  test('a skipped stop affects only riders who start or end there', () => {
    const c = parseChart(change({ type: 'SKIP_STOP', call: 2 }));
    if (!c.ok) throw new Error();
    const hit = (a: { board: number; alight: number }) => a.board === 2 || a.alight === 2;
    expect(c.value.allocations.some(hit)).toBe(true);
    for (const a of c.value.allocations) { const e = eligibilityOf(c.value, a.id); expect(e.ok && e.value.state === 'JOURNEY_DISRUPTED').toBe(hit(a)); }
  });
  test.each([{ type: 'SKIP_STOP', call: 0 }, { type: 'SKIP_STOP', call: 5 }, { type: 'SKIP_STOP', call: 99 }, { type: 'REMOVE_COACH', coach: 'nope' }, { type: 'DELAY', fromCall: 99, minutes: 5 }, { type: 'DELAY', fromCall: 1, minutes: -5 }] as const)('refuses %o', (c) => expect(applyChange(w.chart, c).ok).toBe(false));
});
