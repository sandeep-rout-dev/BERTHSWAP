import { expect, test } from 'vitest';
import { EMPTY_PLAN, QUOTAS, check, place, swapped, toPaste, type TripPlan } from '../web/src/booking.ts';

const T = '2027-01-02', plan = (x: Partial<TripPlan> = {}): TripPlan => ({ ...EMPTY_PLAN, from: 'bbs', to: 'New  Delhi', day: '2027-01-09', ...x });
test('a code becomes capitals, a name stays as written', () => { expect([' bbs ', 'New  Delhi', 'ndls', 'Bhubaneswar'].map(place)).toEqual(['BBS', 'New Delhi', 'NDLS', 'Bhubaneswar']); });
test('what to paste, in the order IRCTC asks, with its way of writing the date', () => { expect(toPaste(plan({ class: '3A', quota: 'TATKAL', train: '12801' }))).toEqual([['from', 'BBS'], ['to', 'New Delhi'], ['day', '09/01/2027'], ['klass', 'AC 3 tier (3A)'], ['quota', 'TATKAL'], ['train', '12801']]); expect(toPaste(plan()).map(([k]) => k), 'no train when none was written').toEqual(['from', 'to', 'day', 'klass', 'quota']); });
test('mistakes are found before IRCTC opens', () => { expect(check(plan(), T)).toBeNull(); expect(check(plan({ from: ' ' }), T)).toBe('needFrom'); expect(check(plan({ to: '' }), T)).toBe('needTo'); expect(check(plan({ to: 'BBS ' }), T)).toBe('samePlace'); expect(check(plan({ day: '2027-01-01' }), T)).toBe('pastDay'); expect(check(plan({ day: '' }), T)).toBe('pastDay'); expect(check(plan({ day: T }), T)).toBeNull(); expect(check(plan({ train: '128' }), T)).toBe('badTrain'); });
test('the way back changes the two places and nothing else', () => { const p = plan({ class: 'SL' }); expect(swapped(p)).toEqual({ ...p, from: p.to, to: p.from }); });
test('the quotas are written as IRCTC writes them, the usual one first', () => { expect(QUOTAS[0]).toBe('GENERAL'); expect(QUOTAS.every((q) => q === q.toUpperCase())).toBe(true); });
