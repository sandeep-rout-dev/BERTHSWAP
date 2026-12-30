import { describe, expect, test } from 'vitest';
import { WORDS } from '@berthswap/client';
import { BOARDINGS, STATIONS, findBoardings } from '../src/catalogue.ts';
import { isQuiet } from '../src/quiet.ts';
import { TEXT, describeWish, sayIn, type Key, type Wish } from '../src/text.ts';

const all = Object.entries(TEXT) as [Key, readonly [string, string]][];
const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
describe('The wording', () => {
  test('both languages say everything, with the same facts in them', () => {
    for (const [key, [en, hi]] of all) { expect(en.trim() && hi.trim(), key).toBeTruthy(); expect(hi, key).toMatch(/[\u0900-\u097f]/); expect(holes(hi), key).toEqual(holes(en)); }
  });
  test('never claims to be the railway, to change a ticket, or to have settled what is not settled', () => {
    for (const [key, [en]] of all) {
      expect(en, key).not.toMatch(/\b(official (approval|berth|seat)|transfer your ticket|new ticket|guarantee|TTE)\b/i);
      expect(en, key).not.toMatch(/\b(pay (to|for)|tip|bid|price|boost|hurry|last chance|don.t miss)\b/i);
    }
  });
  test('messages about a plan never tell anybody to move', () => { for (const k of ['PLAN_OFFER', 'PLAN_ENDED', 'READY_CHECK', 'AGREED', 'HELP_OPEN', 'WATCH_MATCH'] as const) expect(TEXT[k][0]).not.toMatch(/\b(move|berth \d|go to)\b/i); });
  test('nobody is asked to show a ticket', () => { for (const [key, [en]] of all) if (/show (a|your) ticket/i.test(en)) expect(en, key).toMatch(/nobody has to show a ticket/i); expect(WORDS.SAVED_NOT_SENT.hi).toMatch(/[\u0900-\u097f]/); });
  test('uses plain sentences', () => { for (const [key, [en]] of all) for (const s of en.split(/[.?!:]\s/)) expect(s.split(' ').length, `${key}: ${s}`).toBeLessThanOrEqual(26); });
});

describe('Reading a wish back', () => {
  const en = sayIn('en');
  test('says each part, with how important it is', () => {
    const w: Wish = { berth: { kinds: ['LOWER', 'SIDE_LOWER'], level: 'REQUIRED' }, near: { berth: 12, bays: 1, level: 'PREFERRED' }, location: { wish: 'QUIET', level: 'PREFERRED' }, helper: true };
    expect(describeWish(w, en)).toEqual(['It must be: Lower, Side lower.', 'You would prefer it within 1 bay of berth 12.', '“Quiet” cannot be checked on this coach, so it is set aside.', 'You would also take a berth that is just as good, to help others.', 'For the rest of your journey.']);
  });
  test('leaves out what does not matter, and is empty when nothing is asked', () => { expect(describeWish({ berth: { kinds: ['LOWER'], level: 'IRRELEVANT' }, near: { berth: 3, bays: 1, level: 'IRRELEVANT' }, location: { wish: 'QUIET', level: 'IRRELEVANT' } }, en)).toEqual([]); expect(describeWish({}, en)).toEqual([]); });
  test('counts one and many properly', () => { expect(en('baysAway', { n: 1 })).toBe('1 bay away'); expect(en('baysAway', { n: 2 })).toBe('2 bays away'); expect(en('rowPeopleValue', { n: 1 })).toBe('You and 1 other'); for (const [k] of all) for (const n of [1, 3]) expect(en(k, { n })).not.toContain('(s)'); });
  test('has as many lines in Hindi', () => { const w: Wish = { berths: [3, 4], forParty: true }; expect(describeWish(w, sayIn('hi'))).toHaveLength(describeWish(w, en).length); });
});

test('quiet hours can pass midnight', () => { const night = { from: 1320, to: 420 }, day = { from: 540, to: 600 }; expect([1319, 1320, 0, 419, 420].map((n) => isQuiet(night, n))).toEqual([false, true, true, true, false]); expect([539, 540, 599, 600].map((n) => isQuiet(day, n))).toEqual([false, true, true, false]); expect(isQuiet({ from: 5, to: 5 }, 5) || isQuiet(null, 5)).toBe(false); });

describe('Looking for a train by hand', () => {
  test('the date is the day you get on, not the day the train started', () => {
    const night = BOARDINGS.find((b) => b.daysEarlier > 0)!;
    expect(findBoardings(night.code, night.boardDate)).toContainEqual(night);
    expect(night.boardDate > night.originDate).toBe(true);
  });
  test('a station visited twice gives separate choices', () => {
    const counts = Map.groupBy(BOARDINGS, (b) => `${b.originDate} ${b.code}`);
    expect([...counts.values()].some((x) => x.length > 1)).toBe(true);
    expect(new Set(BOARDINGS.map((b) => b.id)).size).toBe(BOARDINGS.length);
  });
  test('one date and station can still leave a choice, and each choice says when the train started', () => { const x = findBoardings('B', '2027-01-11'); expect(x.map((b) => [b.stop, b.departure, b.originDate])).toEqual([[2, '00:05', '2027-01-10'], [4, '02:05', '2027-01-10']]); });
  test('an unknown station or date finds nothing', () => { expect(findBoardings('ZZZ', '2027-01-10')).toEqual([]); expect(findBoardings(STATIONS[0]![0], '1999-01-01')).toEqual([]); });
});
