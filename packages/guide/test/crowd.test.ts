import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { CROWDS, DAY, HOUR, TRUSTED, crowdNow, crowdUsual, readCoach, type Crowd } from '../src/index.ts';

const now = 1_000 * DAY, s = (value: Crowd, hours: number) => ({ value, at: now - hours * HOUR }), level = fc.constantFrom(...CROWDS);
test('the middle answer is shown, a tie leans to the fuller one, and far-apart answers are marked', () => {
  expect(crowdNow([s('SEATS', 1), s('STANDING', 0.5), s('STANDING', 0)], now)).toEqual({ level: 'STANDING', people: 3, at: now, mixed: true });
  expect(crowdNow([s('SEATS', 1), s('FULL', 1)], now)).toEqual({ level: 'FULL', people: 2, at: now - HOUR, mixed: false });
});
test('after two hours nobody knows, and the future is not believed', () => { expect(crowdNow([s('PACKED', 2)], now)?.level).toBe('PACKED'); expect(crowdNow([s('PACKED', 2.01)], now)).toBeNull(); expect(crowdNow([s('PACKED', -0.1)], now)).toBeNull(); expect(crowdNow([], now)).toBeNull(); expect(TRUSTED.CROWD).toBe(2 * HOUR); });
test('whatever people say: the order of answers does not matter, and at least half say it is that full or fuller', () => fc.assert(fc.property(fc.array(level, { minLength: 1, maxLength: 30 }), (all) => { const a = crowdNow(all.map((v) => s(v, 1)), now)!, b = crowdNow([...all].reverse().map((v) => s(v, 1)), now)!, rank = (c: Crowd) => CROWDS.indexOf(c); return a.level === b.level && all.includes(a.level) && all.filter((v) => rank(v) >= rank(a.level)).length * 2 >= all.length && all.filter((v) => rank(v) <= rank(a.level)).length * 2 >= all.length; })));
test('one liar cannot move what three others agree on', () => fc.assert(fc.property(level, level, (truth, lie) => crowdNow([s(truth, 1), s(truth, 1), s(truth, 1), s(lie, 0)], now)!.level === truth)));
test('usual: each day counts once however many spoke, and one day alone is not "usual"', () => { const d = (day: string, value: Crowd) => ({ day, value }); expect(crowdUsual([d('1', 'PACKED'), d('1', 'PACKED')])).toBeNull(); expect(crowdUsual([...Array<Crowd>(9).fill('SEATS').map((v) => d('1', v)), d('2', 'PACKED'), d('3', 'PACKED')])).toEqual({ level: 'PACKED', days: 3, people: 11 }); expect(crowdUsual([d('1', 'PACKED'), d('1', 'SEATS'), d('1', 'SEATS'), d('2', 'SEATS')])!.level, 'not whoever spoke first').toBe('SEATS'); });
test('a coach name is read, and nonsense is refused', () => { expect([' s4 ', 'GS', 'b12'].map(readCoach)).toEqual(['S4', 'GS', 'B12']); expect(['', 'ENG', 'S1 S2', '12', 'ABCDE1', 'S1|x', '<b>'].map(readCoach)).toEqual(Array(7).fill(null)); });
