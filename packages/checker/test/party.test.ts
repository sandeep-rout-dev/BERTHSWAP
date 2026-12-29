import { describe, expect, test } from 'vitest';
import { LHB_3A, bayPosition, parseChart, partyShape, type Bundle, type MatchInput, type Move, type Party, type Swap, type SwapRequest } from '@berthswap/domain';
import { CASES } from '../../simulator/src/index.ts';
import { certify } from '../../engine/src/index.ts';
import { check, verifyCertificate } from '../src/index.ts';

const base = CASES.find((c) => c.id === 'D01')!.charts[0]!.chart;
const R = (b: number) => `D9001@2027-01-10#1/coach-1/${b}`;
const KINDS = ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'] as const;
/** Everyone would gain from any berth listed for them, unless `party` says they move only for their party. */
interface P { berth: number; wants?: number[]; party?: boolean }
function scene(people: P[], parties: Partial<Party>[], blocks: [number, number][] = []): MatchInput {
  const chart = parseChart({ ...base, coaches: [{ ...base.coaches[0]!, travelClass: '3A', layoutId: LHB_3A.id }], allocations: people.map((s, i) => ({ ...base.allocations[0]!, id: `alloc-${i + 1}`, bookingReference: `DEMO-00000${i + 1}`, holder: `rider-${i + 1}`, berthNumber: s.berth })) });
  if (!chart.ok) throw new Error();
  return { chart: chart.value, now: 0, blocks: blocks.map(([a, b]) => [`rider-${a}`, `rider-${b}`] as const), parties: parties.map((p, i) => ({ id: `party-${i + 1}`, members: [], goals: ['SAME_BAY', 'NEAR', 'SAME_COACH'], locked: [], allOrNone: false, ...p })),
    requests: people.map((s, i): SwapRequest => ({ id: `r-${i + 1}`, allocationId: `alloc-${i + 1}`, holder: `rider-${i + 1}`, sequence: i, revision: 1, expiresAt: 100, currentRank: 1, neutralHelper: false, options: s.wants ? [{ rank: 0, resources: s.wants.map(R) }] : [], ...(s.party && { partyMove: { kinds: KINDS } }) })) };
}
/** Hand-written loop: each rider takes the next one's berth. */
function loop(i: MatchInput, ...who: number[]): Swap {
  const berth = (n: number) => i.chart.allocations[n - 1]!.berthNumber!;
  return { participants: who.map((n) => `alloc-${n}`), chartRevision: 1, expiresAt: 100, partial: false, requestRevisions: Object.fromEntries(who.map((n) => [`alloc-${n}`, 1])),
    moves: who.map((n, k): Move => { const to = R(berth(who[(k + 1) % who.length]!)); return { allocationId: `alloc-${n}`, holder: `rider-${n}`, from: R(berth(n)), to, board: 0, alight: 4, handovers: 1, gain: i.requests[n - 1]!.options.some((o) => o.resources!.includes(to)) ? 1 : 0 }; }) };
}
const pack = (swaps: number[], before: [string, number], after: [string, number], party = 'party-1'): Bundle => ({ party, swaps, before: { level: before[0], worst: before[1] }, after: { level: after[0], worst: after[1] } });
const m = (...n: number[]) => n.map((x) => `alloc-${x}`);

describe('packages for people travelling together', () => {
  // 1 in bay 1, 2 in bay 3; 3 in bay 1 wants 2's berth.
  const good = scene([{ berth: 1 }, { berth: 17, party: true }, { berth: 2, wants: [17] }], [{ members: m(1, 2) }]);
  const right = pack([0], ['SAME_COACH', 2], ['SAME_BAY', 0]);
  test('passes a correct one', () => expect(check(good, [loop(good, 2, 3)], [right])).toEqual([]));
  const apart = scene([{ berth: 1, wants: [65] }, { berth: 2 }, { berth: 65, wants: [1] }], [{ members: m(1, 2) }]);
  const locked = scene([{ berth: 1, wants: [9] }, { berth: 2 }, { berth: 17 }, { berth: 9, wants: [1] }], [{ members: m(1, 2, 3), locked: [['alloc-1', 'alloc-2']] }]);
  const blocked = scene([{ berth: 1 }, { berth: 17, party: true }, { berth: 33, party: true }, { berth: 2, wants: [17] }, { berth: 3, wants: [33] }], [{ members: m(1, 2, 3) }], [[4, 5]]);
  const four = scene([1, 2, 3, 4].flatMap((k): P[] => [{ berth: k * 16 + 1, party: true }]).concat([1, 2, 3, 4].map((k) => ({ berth: k, wants: [k * 16 + 1] }))), [{ members: m(1, 2, 3, 4) }]);
  const mixed = scene([{ berth: 1 }, { berth: 17, party: true }, { berth: 2, wants: [17] }, { berth: 25 }], [{ members: m(1, 2) }, { members: m(3, 4) }]);
  const useless = scene([{ berth: 1 }, { berth: 17, party: true }, { berth: 18, wants: [17] }], [{ members: m(1, 2) }]);
  test.each<[string, MatchInput, Swap[], Bundle[], string]>([
    ['a party split further apart', apart, [loop(apart, 1, 3)], [pack([0], ['SAME_BAY', 0], ['SAME_COACH', 8])], 'PARTY_WORSE'],
    ['a party further apart even though its only goal is still met', { ...apart, parties: [{ ...apart.parties![0]!, goals: ['SAME_COACH'] }] }, [loop(apart, 1, 3)], [pack([0], ['SAME_BAY', 0], ['SAME_COACH', 8])], 'PARTY_WORSE'],
    ['a locked pair separated', locked, [loop(locked, 1, 4)], [pack([0], ['SAME_COACH', 2], ['SAME_COACH', 2])], 'PARTY_LOCK_BROKEN'],
    ['a contact block between two swaps of one package', blocked, [loop(blocked, 2, 4), loop(blocked, 3, 5)], [pack([0, 1], ['SAME_COACH', 4], ['SAME_BAY', 0])], 'BLOCKED_PAIR'],
    ['more than three swaps in a package', four, [1, 2, 3, 4].map((k) => loop(four, k, k + 4)), [pack([0, 1, 2, 3], ['SAME_COACH', 6], ['SAME_BAY', 0])], 'PARTY_TOO_MANY_SWAPS'],
    ['another party’s member used', mixed, [loop(mixed, 2, 3)], [right], 'PARTY_MIXED'],
    ['a member moved for the party when it brings nobody closer', useless, [loop(useless, 2, 3)], [pack([0], ['SAME_COACH', 2], ['SAME_COACH', 2])], 'NOT_ACCEPTED'],
    ['a member moved outside any package', good, [loop(good, 2, 3)], [], 'PARTY_NOT_BUNDLED'],
    ['a false result', good, [loop(good, 2, 3)], [pack([0], ['SAME_COACH', 2], ['SAME_BAY', 1])], 'WRONG_GROUP_RESULT'],
    ['a package for an unknown party', good, [loop(good, 2, 3)], [{ ...right, party: 'party-9' }], 'BAD_BUNDLE'],
    ['two packages for one party', good, [loop(good, 2, 3)], [right, right], 'BAD_BUNDLE'],
    ['a package pointing at a missing swap', good, [loop(good, 2, 3)], [pack([0, 1], ['SAME_COACH', 2], ['SAME_BAY', 0])], 'BAD_BUNDLE'],
    ['a member who did not agree to move for the party', { ...good, requests: good.requests.map(({ partyMove: _p, ...r }) => r) }, [loop(good, 2, 3)], [right], 'NOT_ACCEPTED'],
    ['a member claiming a personal gain they did not have', good, [{ ...loop(good, 2, 3), moves: loop(good, 2, 3).moves.map((x) => ({ ...x, gain: 1 })) }], [right], 'WRONG_GAIN'],
  ])('catches %s', (_n, i, swaps, bundles, code) => expect(check(i, swaps, bundles)).toContain(code));
  test('a certificate cannot claim more parties than it brings closer', () => {
    const c = JSON.parse(JSON.stringify(certify(good)));
    expect(verifyCertificate(c)).toMatchObject({ valid: true, proof: 'NEEDS_SEARCH' });
    expect(verifyCertificate({ ...c, score: { ...c.score, groups: 2 } }).problems).toContain('WRONG_SCORE');
  });
});
test('bays in different coaches are never close', () => {
  const two = parseChart({ ...base, coaches: ['coach-1', 'coach-2'].map((physicalId, i) => ({ ...base.coaches[0]!, physicalId, displayName: `B${i}`, travelClass: '3A', layoutId: LHB_3A.id })) });
  if (!two.ok) throw new Error();
  const at = (coach: string, b: number) => bayPosition(two.value, `x/${coach}/${b}`)!;
  expect(partyShape([at('coach-1', 1), at('coach-2', 1)]).level).toBe('APART');
  expect(partyShape([at('coach-1', 1), at('coach-1', 72)]).level).toBe('SAME_COACH');
});
