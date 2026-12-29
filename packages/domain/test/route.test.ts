import { describe, expect, test } from 'vitest';
import { callDate, createRoute, createRun, findCalls, findRuns, runId, type RouteCallInput } from '../src/index.ts';
import { codes, must } from './helpers.ts';

const t = (day: number, minute: number) => ({ day, minute });
/** Overnight loop service: ALP at 22:00, past midnight, and HUB twice. */
const calls: RouteCallInput[] = [
  { stationCode: 'ALP', stationName: 'Alpha Nagar', arrival: null, departure: t(0, 1320) },
  { stationCode: 'HUB', stationName: 'Hub Junction', arrival: t(1, 60), departure: t(1, 70) },
  { stationCode: 'CTY', stationName: 'City Fort', arrival: t(1, 200), departure: t(1, 220) },
  { stationCode: 'HUB', stationName: 'Hub Junction', arrival: t(1, 340), departure: t(1, 350) },
  { stationCode: 'END', stationName: 'End Town', arrival: t(1, 600), departure: null },
];
const route = must(createRoute(calls));
const run = (originDate: string, instance = 1) => must(createRun({ serviceNumber: 'D9001', originDate, instance }));

describe('route calls', () => {
  test('D10: a repeated station is two separate calls', () => expect(findCalls(route, 'HUB').map((c) => c.index)).toEqual([1, 3]));
  test('unknown station has no calls', () => expect(findCalls(route, 'ZZZ')).toEqual([]));
  test('needs at least two calls', () => expect(codes(createRoute(calls.slice(0, 1)))).toContain('ROUTE_TOO_SHORT'));
  test('refuses a call that arrives before the previous departure', () => {
    const bad = calls.map((c, i) => (i === 2 ? { ...c, arrival: t(1, 10) } : c));
    expect(codes(createRoute(bad))).toContain('TIME_ORDER');
  });
  test('refuses a departure before its own arrival', () => {
    const bad = calls.map((c, i) => (i === 2 ? { ...c, departure: t(1, 199) } : c));
    expect(codes(createRoute(bad))).toContain('TIME_ORDER');
  });
  test('refuses a missing time in the middle of the route', () => {
    const bad = calls.map((c, i) => (i === 2 ? { ...c, departure: null } : c));
    expect(codes(createRoute(bad))).toContain('MISSING_TIME');
  });
  test('the caller cannot change a route after creating it', () => {
    const own = structuredClone(calls);
    const r = must(createRoute(own));
    own[0]!.stationCode = 'XXX';
    expect(r.calls[0]!.stationCode).toBe('ALP');
    expect(() => { (r.calls as unknown[]).push(1); }).toThrow();
  });
});

describe('train runs', () => {
  test('D10: adjacent dates are different runs', () => expect(runId(run('2027-01-10'))).not.toBe(runId(run('2027-01-11'))));
  test('D10: boarding after midnight is the day after the origin date', () => {
    expect(callDate(run('2027-01-10'), route.calls[0]!)).toBe('2027-01-10');
    expect(callDate(run('2027-01-10'), route.calls[1]!)).toBe('2027-01-11');
  });
  test('day offsets cross month, year and leap day', () => {
    expect(callDate(run('2027-12-31'), route.calls[1]!)).toBe('2028-01-01');
    expect(callDate(run('2028-02-28'), route.calls[1]!)).toBe('2028-02-29');
  });
  test.each(['2027-02-30', '2027-13-01', '10-01-2027', '', '2027-1-1'])('refuses date %s', (d) =>
    expect(codes(createRun({ serviceNumber: 'D9001', originDate: d, instance: 1 }))).toEqual(['BAD_DATE']));
  test('refuses a service number that could be a real train', () =>
    expect(codes(createRun({ serviceNumber: '12841', originDate: '2027-01-10', instance: 1 }))).toEqual(['NOT_SYNTHETIC']));
});

describe('finding the right run', () => {
  const known = [run('2027-01-10'), run('2027-01-11')].map((r) => ({ run: r, route }));
  test('D10: searches by the boarding date, not the origin date', () => {
    const hits = findRuns(known, { serviceNumber: 'D9001', stationCode: 'CTY', boardingDate: '2027-01-11' });
    expect(hits.map((h) => [h.run.originDate, h.call.index])).toEqual([['2027-01-10', 2]]);
  });
  test('D10: returns every call when a station repeats, so the rider must choose', () => {
    const hits = findRuns(known, { serviceNumber: 'D9001', stationCode: 'HUB', boardingDate: '2027-01-12' });
    expect(hits.map((h) => [h.run.originDate, h.call.index])).toEqual([['2027-01-11', 1], ['2027-01-11', 3]]);
  });
  test('nobody can board at the last call', () =>
    expect(findRuns(known, { serviceNumber: 'D9001', stationCode: 'END', boardingDate: '2027-01-11' })).toEqual([]));
});
