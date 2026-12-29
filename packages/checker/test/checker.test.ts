import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { MatchInput, Swap } from '@berthswap/domain';
import { CASES, caseMatchInput } from '../../simulator/src/index.ts';
import { check } from '../src/index.ts';

const R = (n: number) => `D9001@2027-01-10#1/coach-1/${n}`;
const base = (id = 'D01') => caseMatchInput(CASES.find((c) => c.id === id)!)!;
/** Written by hand so the engine plays no part in these tests. */
const loop = (holders: string[], over: Partial<Swap> = {}): Swap => ({
  participants: holders.map((_, i) => `alloc-${i + 1}`), chartRevision: 1, expiresAt: base().requests[0]!.expiresAt,
  requestRevisions: Object.fromEntries(holders.map((_, i) => [`alloc-${i + 1}`, 1])),
  moves: holders.map((h, i) => ({ allocationId: `alloc-${i + 1}`, holder: `rider-${h}`, from: R(i + 1), to: R(((i + 1) % holders.length) + 1), board: 0, alight: 4, gain: 1, handovers: 1 })), partial: false, ...over,
});
const swap = loop(['asha', 'dev']);
const move = (n: number, over: object): Swap => ({ ...swap, moves: swap.moves.map((m, i) => (i === n ? { ...m, ...over } : m)) });
type Row = MatchInput['chart']['allocations'][number];
const row = (over: Partial<Row>): MatchInput => { const i = base(); return { ...i, chart: { ...i.chart, allocations: i.chart.allocations.map((a, n) => (n ? { ...a, ...over } : a)) } }; };
const req = (n: number, over: object): MatchInput => { const i = base(); return { ...i, requests: i.requests.map((r, k) => (k === n ? { ...r, ...over } : r)) }; };

describe('the independent checker', () => {
  test('passes a correct swap, a correct three-way loop, and no swaps at all', () => {
    expect(check(base(), [swap])).toEqual([]);
    expect(check(base('D02'), [loop(['a', 'b', 'c'])])).toEqual([]);
    expect(check(base(), [])).toEqual([]);
  });
  test.each<[string, MatchInput, Swap[], string]>([
    ['P1 a rider twice in one swap', base(), [{ ...swap, participants: ['alloc-1', 'alloc-1'], moves: [swap.moves[0]!, swap.moves[0]!] }], 'RIDER_REPEATED'],
    ['P1 a rider in two swaps', base(), [swap, swap], 'RIDER_REPEATED'],
    ['P2 two riders sent to one berth', base('D02'), [{ ...loop(['a', 'b', 'c']), moves: loop(['a', 'b', 'c']).moves.map((m, i) => (i === 2 ? { ...m, to: R(2) } : m)) }], 'BERTH_TWICE'],
    ['P4 a move for only part of the journey', base(), [move(0, { alight: 2 })], 'JOURNEY_CHANGED'],
    ['P4 different journeys', row({ alight: 3 }), [move(1, { alight: 3 })], 'JOURNEYS_DIFFER'],
    ['P5 a berth the rider did not accept', req(0, { options: [{ rank: 0, resources: [R(5)] }] }), [swap], 'NOT_ACCEPTED'],
    ['P5 a worse berth', req(0, { currentRank: 0, options: [{ rank: 1, resources: [R(2)] }] }), [swap], 'WORSE_OFF'],
    ['P5 no gain for a rider who is not a helper', req(0, { currentRank: 0 }), [swap], 'WORSE_OFF'],
    ['nobody gains', { ...base(), requests: base().requests.map((r) => ({ ...r, currentRank: 0, neutralHelper: true })) }, [{ ...swap, moves: swap.moves.map((m) => ({ ...m, gain: 0 })) }], 'NOBODY_GAINS'],
    ['P7 a move into an unbooked berth', base(), [move(0, { to: R(5) })], 'BERTH_NOT_IN_SWAP'],
    ['a false starting berth', base(), [move(0, { from: R(6) })], 'WRONG_START'],
    ['a false holder', base(), [move(0, { holder: 'rider-dev' })], 'WRONG_RIDER'],
    ['a booking that does not exist', base(), [{ ...swap, participants: ['alloc-9', 'alloc-2'], moves: [{ ...swap.moves[0]!, allocationId: 'alloc-9' }, swap.moves[1]!] }], 'UNKNOWN_BOOKING'],
    ['a missing move', base(), [{ ...swap, moves: [swap.moves[0]!] }], 'MOVES_INCOMPLETE'],
    ['a false gain', base(), [move(0, { gain: 5 })], 'WRONG_GAIN'],
    ['a rider who never asked', { ...base(), requests: base().requests.slice(1) }, [swap], 'NO_LIVE_REQUEST'],
    ['an expired request', { ...base(), now: 9e15 }, [swap], 'NO_LIVE_REQUEST'],
    ['an old request revision', req(0, { revision: 2 }), [swap], 'STALE'],
    ['an old chart revision', { ...base(), chart: { ...base().chart, sourceRevision: 2 } }, [swap], 'STALE'],
    ['an expiry later than a request allows', base(), [{ ...swap, expiresAt: swap.expiresAt + 1 }], 'WRONG_EXPIRY'],
    ['a cancelled booking', row({ status: 'CANCELLED' }), [swap], 'NOT_ELIGIBLE'],
    ['a shared berth', row({ status: 'RAC' }), [swap], 'NOT_ELIGIBLE'],
    ['a protected berth', row({ quota: 'DISABILITY' }), [swap], 'NOT_ELIGIBLE'],
    ['an unverified dependant', row({ dependant: 'UNVERIFIED' }), [swap], 'NOT_ELIGIBLE'],
    ['a coach with no known layout', { ...base(), chart: { ...base().chart, coaches: base().chart.coaches.map((c) => ({ ...c, layoutId: 'x' })) } }, [swap], 'NOT_ELIGIBLE'],
    ['a block between neighbours', { ...base(), blocks: [['rider-dev', 'rider-asha']] }, [swap], 'BLOCKED_PAIR'],
    ['a block between riders who are not neighbours', base('S07'), [loop(['a', 'b', 'c', 'd'])], 'BLOCKED_PAIR'],
    ['a loop of one', base(), [{ ...swap, participants: ['alloc-1'], moves: [move(0, { to: R(1) }).moves[0]!] }], 'BAD_SIZE'],
  ])('catches %s', (_n, i, swaps, code) => expect(check(i, swaps)).toContain(code));
  test('P2 catches a chart that already double-books, whatever the swap says', () => {
    const i = base(); const a = i.chart.allocations[0]!;
    expect(check({ ...i, chart: { ...i.chart, allocations: [...i.chart.allocations, { ...a, id: 'alloc-3', holder: 'rider-x' }] } }, [swap])).toContain('CHART_DOUBLE_BOOKED');
  });
  test('uses no matching or timeline code: only types and the layout list', () => {
    const dir = new URL('../src/', import.meta.url);
    const imports = readdirSync(dir).flatMap((f) => [...readFileSync(new URL(f, dir), 'utf8').matchAll(/^(?:import|export) .*from .*$/gm)].map((m) => m[0]));
    for (const line of imports) expect(line).toMatch(/^import type |^import \{ LAYOUTS \} from '@berthswap\/domain'|^(import|export) .* from '\.\//);
    expect(imports.length).toBeGreaterThan(1);
  });
});

describe('part-journey swaps', () => {
  const lab = (): MatchInput => { const i = caseMatchInput(CASES.find((c) => c.id === 'D04')!, { partial: true })!; return i; };
  const good: Swap = { participants: ['alloc-1', 'alloc-2'], chartRevision: 1, requestRevisions: { 'alloc-1': 1, 'alloc-2': 1 }, expiresAt: lab().requests[0]!.expiresAt, partial: true,
    moves: [{ allocationId: 'alloc-1', holder: 'rider-a', from: R(1), to: R(2), board: 0, alight: 2, gain: 1, handovers: 2 }, { allocationId: 'alloc-2', holder: 'rider-b', from: R(2), to: R(1), board: 0, alight: 2, gain: 1, handovers: 1 }] };
  const both = (over: object): Swap => ({ ...good, moves: good.moves.map((m) => ({ ...m, ...over })) });
  const ask = (over: object): MatchInput => { const i = lab(); return { ...i, requests: i.requests.map((r) => ({ ...r, ...over })) }; };
  test('passes the correct plan', () => expect(check(lab(), [good])).toEqual([]));
  test.each<[string, MatchInput, Swap, string]>([
    ['the lab switched off', { ...lab(), lab: {} }, good, 'JOURNEYS_DIFFER'],
    ['staying past the next booking', lab(), both({ alight: 4 }), 'TRAIN_DOUBLE_BOOKED'],
    ['a stretch outside a rider’s journey', lab(), both({ alight: 3 }), 'JOURNEY_CHANGED'],
    ['riders with different stretches', lab(), { ...good, moves: [good.moves[0]!, { ...good.moves[1]!, alight: 1 }] }, 'WINDOWS_DIFFER'],
    ['a shorter stretch than they share', lab(), both({ alight: 1 }), 'WRONG_WINDOW'],
    ['a rider who did not agree to part journeys', ask({ partial: undefined }), good, 'PART_JOURNEY_NOT_AGREED'],
    ['more changes than a rider allows', ask({ partial: { maxHandovers: 1, minMinutes: 0 } }), good, 'TOO_MANY_CHANGES'],
    ['less time than a rider asked for', ask({ partial: { maxHandovers: 2, minMinutes: 500 } }), good, 'TOO_SHORT'],
    ['a hidden return trip', lab(), { ...good, moves: [{ ...good.moves[0]!, handovers: 1 }, good.moves[1]!] }, 'WRONG_HANDOVERS'],
    ['a part-journey swap labelled as a whole one', lab(), { ...good, partial: false }, 'WRONG_LABEL'],
    ['a swap that began before the train’s position', { ...lab(), fromLeg: 1 }, good, 'JOURNEY_CHANGED'],
    ['an overstated gain', lab(), { ...good, moves: [{ ...good.moves[0]!, gain: 2 }, good.moves[1]!] }, 'WRONG_GAIN'],
  ])('catches %s', (_n, i, s, code) => expect(check(i, [s])).toContain(code));
});
