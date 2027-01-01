import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { DAY, HOUR, TRUSTED, lateNow, split } from '../src/index.ts';

const now = 1_000 * DAY, s = (station: string, minutes: number, hours: number) => ({ station, minutes, at: now - hours * HOUR });
test('the newest station first, each with its middle answer, how many and when', () => expect(lateNow([s('HWH', 10, 2), s('CTC', 40, 1), s('CTC', 44, 0.5), s('CTC', 600, 0.6)], now)).toEqual([{ station: 'CTC', minutes: 44, people: 3, at: now - HOUR / 2, mixed: true }, { station: 'HWH', minutes: 10, people: 1, at: now - 2 * HOUR, mixed: false }]));
test('between two answers the smaller delay is shown, so that nobody comes too late', () => { expect(lateNow([s('CTC', 20, 1), s('CTC', 50, 1)], now)[0]!.minutes).toBe(20); expect(lateNow([s('CTC', 20, 1), s('CTC', 50, 1)], now)[0]!.mixed).toBe(false); expect(lateNow([s('CTC', 20, 1), s('CTC', 51, 1)], now)[0]!.mixed).toBe(true); });
test('after three hours nobody knows, and the future is not believed', () => { expect(lateNow([s('A', 5, 3)], now)).toHaveLength(1); expect(lateNow([s('A', 5, 3.01), s('B', 5, -0.1)], now)).toEqual([]); expect(TRUSTED.LATE).toBe(3 * HOUR); });
test('at most three stations', () => expect(lateNow(['A', 'B', 'C', 'D'].map((x, i) => s(x, 0, i / 2)), now).map((x) => x.station)).toEqual(['A', 'B', 'C']));
test('one liar cannot move what two others agree on, and the order of answers never matters', () => fc.assert(fc.property(fc.nat(1440), fc.nat(1440), (truth, lie) => { const all = [s('A', truth, 1), s('A', truth, 1), s('A', lie, 1)]; return lateNow(all, now)[0]!.minutes === truth && lateNow([...all].reverse(), now)[0]!.minutes === truth; })));
test('minutes are split into hours for reading', () => expect([0, 59, 60, 130].map(split)).toEqual([[0, 0], [0, 59], [1, 0], [2, 10]]));
