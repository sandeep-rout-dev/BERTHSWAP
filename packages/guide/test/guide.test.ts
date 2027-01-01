import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { COACH_M, DAY, HOUR, SAMPLE_STATIONS, SAMPLE_TRAIN, TRUSTED, agree, coachAt, frontOf, middle, orderAt, other, readOrder, sample, trainLeftFrom, trainLeftOf, trainLength, walk, walkAlong, type Side } from '../src/index.ts';

const side = fc.constantFrom<Side>('LEFT', 'RIGHT'), size = fc.integer({ min: 2, max: 30 });
describe('Which way to walk', () => {
  test('worked out by hand: engine on the left, 5 coaches, train starting at 0', () => {
    expect([0, 1, 4].map((i) => coachAt('LEFT', 0, 5, i))).toEqual([36, 60, 132]); expect([0, 1, 4].map((i) => coachAt('RIGHT', 0, 5, i))).toEqual([108, 84, 12]); // Six units of 24 m. The engine is 0 to 24, or 120 to 144.
    expect(walk(200, 80)).toEqual({ way: 'LEFT', coaches: 5, metres: 120 }); expect(walk(80, 200).way).toBe('RIGHT'); expect(walk(80, 90)).toEqual({ way: 'HERE', coaches: 0, metres: 0 });
  });
  test('every engine side, coach and position: walking that way really brings you closer, and the whole way brings you there', () => fc.assert(fc.property(side, size, fc.nat(), fc.integer({ min: 0, max: 200 }), fc.integer({ min: 0, max: 800 }), (engine, n, k, left, me) => {
    const to = coachAt(engine, left, n, k % n), w = walk(me, to); if (w.way === 'HERE') return Math.abs(to - me) <= COACH_M / 2; const step = w.way === 'RIGHT' ? 1 : -1; return Math.abs(to - (me + step)) < Math.abs(to - me) && Math.abs(to - (me + step * w.metres)) <= 5;
  })));
  test('from the other side of the same track, left and right change places', () => fc.assert(fc.property(side, size, fc.nat(), fc.integer({ min: 0, max: 200 }), fc.integer({ min: 0, max: 800 }), (engine, n, k, left, me) => {
    const long = 1000, here = walk(me, coachAt(engine, left, n, k % n)), there = walk(long - me, coachAt(other(engine), long - left - trainLength(n), n, k % n)); return here.metres === there.metres && (here.way === 'HERE' ? there.way === 'HERE' : there.way === other(here.way as Side));
  })));
  test('a train that turns round: the coaches do not jump, only the engine changes ends', () => fc.assert(fc.property(side, size, fc.nat(), (arriving, n, k) => {
    const cars = Array.from({ length: n }, (_, i) => `S${i}`), after = orderAt(cars, [2], 2), i = k % n; // Seen from the same spot, before and after the engine moved. The coach itself stays within one engine length.
    return after.indexOf(`S${i}`) === n - 1 - i && Math.abs(coachAt(arriving, 0, n, i) - coachAt(other(arriving), 0, n, n - 1 - i)) === COACH_M;
  })));
  test('turning twice gives the first order back; stops before the turn are untouched', () => { const c = ['A1', 'B1', 'S1']; expect([0, 1, 2, 3, 4].map((s) => orderAt(c, [1, 3], s)[0])).toEqual(['A1', 'S1', 'S1', 'A1', 'A1']); expect(orderAt(c, [0], 2)).toEqual(c); });
  test('where a coach stood tells where the train stands', () => fc.assert(fc.property(side, size, fc.nat(), fc.integer({ min: 0, max: 800 }), (engine, n, k, at) => coachAt(engine, trainLeftFrom(engine, n, k % n, at), n, k % n) === at)));
  test('a longer train tomorrow: the coaches near the engine stand where they stood', () => fc.assert(fc.property(side, size, size, fc.integer({ min: 0, max: 200 }), fc.nat(), (engine, n, m, left, k) => { const i = k % Math.min(n, m); return coachAt(engine, trainLeftOf(engine, frontOf(engine, left, n), m), m, i) === coachAt(engine, left, n, i); })));
  test('coach to coach agrees with place to place; without the engine’s side it never says left or right', () => fc.assert(fc.property(side, size, fc.nat(), fc.nat(), (engine, n, a, b) => { const x = walkAlong(engine, a % n, b % n), y = walk(coachAt(engine, 0, n, a % n), coachAt(engine, 0, n, b % n)), blind = walkAlong(null, a % n, b % n); return x.way === y.way && x.coaches === y.coaches && !['LEFT', 'RIGHT'].includes(blind.way) && blind.coaches === x.coaches; })));
});
test('a coach order is read as people write it, and nonsense is refused', () => { for (const t of ['ENG-SLR-GS-S1-S2', 'eng slr gs s1 s2', 'S2, S1, GS, SLR, ENG', 'L > SLR > GS > S1 > S2', 'SLR GS S1 S2']) expect(readOrder(t), t).toEqual(['SLR', 'GS', 'S1', 'S2']); for (const t of ['', 'ENG', 'S1 S1', '12345', 'HELLO WORLD', 'S1 ENG S2', '<b>S1</b> S2 CALLME99999', Array(31).fill('GS').join(' ')]) expect(readOrder(t), t).toBeNull(); });
describe('What passengers say', () => {
  const now = 1_000 * DAY, s = (value: string, hours: number) => ({ value, at: now - hours * HOUR });
  test('most people win, old reports fade, and a near tie is called disputed', () => { expect(agree([s('BROKEN', 1), s('BROKEN', 2), s('WORKING', 0)], now, TRUSTED.STATUS)).toEqual({ value: 'BROKEN', people: 2, at: now - HOUR, disputed: true }); expect(agree([s('BROKEN', 1), s('BROKEN', 2), s('BROKEN', 3), s('WORKING', 0)], now, TRUSTED.STATUS)!.disputed).toBe(false); expect(agree([s('BROKEN', 7)], now, TRUSTED.STATUS)).toBeNull(); expect(agree([s('BROKEN', -1)], now, TRUSTED.STATUS)).toBeNull(); expect(agree([], now, DAY)).toBeNull(); });
  test('one wild measurement does not move the middle', () => { expect(middle([s('40', 1), s('44', 2), s('9000', 3)], now, DAY)).toEqual({ value: 44, people: 3, at: now - HOUR }); expect(middle([s('40', 1), s('50', 1)], now, DAY)!.value).toBe(45); expect(middle([s('x', 1)], now, DAY)).toBeNull(); });
});
test('the sample is complete, cannot be taken for a real train, and its two sides of one track mirror each other', async () => { expect(SAMPLE_TRAIN.startsWith('00')).toBe(true); expect(SAMPLE_STATIONS).toHaveLength(3); for (const c of SAMPLE_STATIONS) { const ps = await sample.platforms(SAMPLE_TRAIN, c); expect(ps.length).toBeGreaterThan(0); expect(await sample.order(SAMPLE_TRAIN, '2027-01-01', c)).toHaveLength(19); } expect((await sample.order(SAMPLE_TRAIN, '', 'ZZB'))![3]).not.toBe((await sample.order(SAMPLE_TRAIN, '', 'ZZA'))![3]); expect(await sample.order('12801', '2027-01-01', 'NDLS')).toBeNull(); const [three, four] = await sample.platforms(SAMPLE_TRAIN, 'ZZB'); expect(three!.engine).toBe(other(four!.engine!)); const long = 520; expect(four!.trainLeft).toBe(long - three!.trainLeft! - trainLength(19)); for (const l of four!.landmarks) expect(three!.landmarks.find((x) => x.kind === l.kind)!.at).toBe(long - l.at); });
