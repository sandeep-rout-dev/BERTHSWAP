import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { LHB_3A, parseChart, type MatchInput, type Party, type PartyGoal, type SwapRequest } from '@berthswap/domain';
import { check, verifyCertificate } from '../../checker/src/index.ts';
import { CASES, DEFAULT_PARAMS, caseMatchInput, generateWorld, worldMatchInput } from '../../simulator/src/index.ts';
import { buildGraph, certify, groupAnswer, matchBest, matchWith, proposeLoop, type BestOptions } from '../src/index.ts';

const best = (i: MatchInput, o?: Partial<BestOptions>) => { const r = matchBest(i, o); if (!r.ok) throw new Error(JSON.stringify(r.problems)); return r.value; };
const base = CASES.find((c) => c.id === 'D01')!.charts[0]!.chart;
interface Seat { berth: number; wants?: number[]; now?: number; helper?: boolean; forParty?: boolean }
/** Riders in a 3A coach: bay 1 is berths 1 to 8, bay 2 is 9 to 16, and so on. */
function make(seats: Seat[], parties: Partial<Party>[], blocks: [number, number][] = []): MatchInput {
  const chart = parseChart({ ...base, coaches: [{ ...base.coaches[0]!, travelClass: '3A', layoutId: LHB_3A.id }], allocations: seats.map((s, i) => ({ ...base.allocations[0]!, id: `alloc-${i + 1}`, bookingReference: `DEMO-00000${i + 1}`, holder: `rider-${i + 1}`, berthNumber: s.berth })) });
  if (!chart.ok) throw new Error();
  return { chart: chart.value, now: 0, blocks: blocks.map(([a, b]) => [`rider-${a}`, `rider-${b}`] as const),
    parties: parties.map((p, i) => ({ id: `party-${i + 1}`, members: [], goals: ['SAME_BAY'], locked: [], allOrNone: false, ...p })),
    requests: seats.flatMap((s, i): SwapRequest[] => s.wants?.length || s.forParty ? [{ id: `r-${i + 1}`, allocationId: `alloc-${i + 1}`, holder: `rider-${i + 1}`, sequence: i, revision: 1, expiresAt: 100, currentRank: s.now ?? 1, neutralHelper: s.helper ?? false,
      options: s.wants?.length ? [{ rank: s.helper ? (s.now ?? 1) : 0, resources: s.wants.map((w) => `D9001@2027-01-10#1/coach-1/${seats[w - 1]!.berth}`) }] : [], ...(s.forParty && { partyMove: { kinds: ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'] as const } }) }] : []) };
}
const ids = (...n: number[]) => n.map((x) => `alloc-${x}`);
const seatOf = (i: MatchInput, r: ReturnType<typeof best>) => Object.fromEntries(i.chart.allocations.map((a) => [a.id.slice(6), Number(r.swaps.flatMap((s) => s.moves).find((m) => m.allocationId === a.id)?.to.split('/')[2] ?? a.berthNumber)]));

describe('D06: two friends need two swaps', () => {
  const i = caseMatchInput(CASES.find((c) => c.id === 'D06')!)!;
  test('both pairs go ahead as one package', () => {
    const r = best(i);
    expect(r.swaps).toHaveLength(2);
    expect(r.bundles).toHaveLength(1);
    expect(r.bundles[0]!.swaps).toEqual([0, 1]);
    expect(check(i, r.swaps, r.bundles)).toEqual([]);
  });
  test('if either partner is not willing, nothing happens', () => { for (const gone of ['c', 'd']) expect(best({ ...i, requests: i.requests.filter((r) => r.holder !== `rider-${gone}`) }).swaps).toEqual([]); });
  test('half of the package is rejected by the checker', () => { const r = best(i); expect(check(i, [r.swaps[0]!], [])).toContain('PARTY_NOT_BUNDLED'); expect(check(i, [r.swaps[0]!], [{ ...r.bundles[0]!, swaps: [0] }])).toContain('PARTY_BROKEN_UP'); });
  test('a party member cannot be pulled out by a direct invitation or a simple method', () => {
    const g = buildGraph(i); expect(g.ok && proposeLoop(g.value, ids(1, 3)).ok).toBe(false);
    for (const m of ['FIRST_COME', 'GREEDY', 'RANKED'] as const) { const r = matchWith(m, i); expect(r.ok && r.value.swaps).toEqual([]); }
  });
});

describe('bringing a family together', () => {
  // 1 sits in bay 1; 2 is in bay 3; 3 sits in bay 1 and would like 2's berth.
  const family = (over: Partial<Party> = {}) => make([{ berth: 1 }, { berth: 17, forParty: true }, { berth: 2, wants: [2] }], [{ members: ids(1, 2), ...over }]);
  test('a member may move for no personal gain when it reunites the party', () => {
    const i = family(); const r = best(i);
    expect(seatOf(i, r)).toEqual({ 1: 1, 2: 2, 3: 17 });
    expect(r.score).toMatchObject({ improved: 3, groups: 1 });
    expect(r.bundles[0]).toMatchObject({ party: 'party-1', before: { level: 'SAME_COACH', worst: 2 }, after: { level: 'SAME_BAY', worst: 0 } });
    expect(check(i, r.swaps, r.bundles)).toEqual([]);
  });
  test('but never without that member’s own agreement', () => { const i = family(); expect(best({ ...i, requests: i.requests.filter((r) => r.holder !== 'rider-2') }).swaps).toEqual([]); });
  test('and never just to move them somewhere that does not help', () => expect(best(make([{ berth: 1 }, { berth: 17, forParty: true }, { berth: 33, wants: [2] }], [{ members: ids(1, 2) }])).swaps).toEqual([]));
  test('the party’s own order of goals decides', () => expect(best(family({ goals: ['SAME_COACH'] })).swaps).toEqual([]));
  test('two loops can be needed for three people', () => {
    const i = make([{ berth: 1 }, { berth: 17, forParty: true }, { berth: 33, forParty: true }, { berth: 2, wants: [2] }, { berth: 3, wants: [3] }], [{ members: ids(1, 2, 3) }]);
    const r = best(i);
    expect(seatOf(i, r)).toEqual({ 1: 1, 2: 2, 3: 3, 4: 17, 5: 33 });
    expect(r.bundles[0]!.swaps).toHaveLength(2);
  });
  test('G5: a better average cannot leave one member further away', () => {
    // 2 could join 1 in bay 1, but only by a swap that sends 3 from bay 2 to bay 9.
    const i = make([{ berth: 1 }, { berth: 17, forParty: true }, { berth: 9, forParty: true }, { berth: 2, wants: [3] }, { berth: 65, wants: [2] }], [{ members: ids(1, 2, 3), goals: ['NEAR', 'SAME_COACH'] }]);
    const r = best(i);
    for (const b of r.bundles) expect(b.after.worst).toBeLessThanOrEqual(b.before.worst);
    expect(check(i, r.swaps, r.bundles)).toEqual([]);
  });
  test('locked pairs stay in the same bay', () => {
    const seats: Seat[] = [{ berth: 1, wants: [3] }, { berth: 2 }, { berth: 17, wants: [1] }];
    expect(best(make(seats, [{ members: ids(1, 2), goals: ['SAME_COACH'], locked: [] }])).swaps).toHaveLength(0); // further apart than before
    expect(best(make([{ berth: 1, wants: [3] }, { berth: 2 }, { berth: 4, wants: [1] }], [{ members: ids(1, 2), locked: [['alloc-1', 'alloc-2']] }])).swaps).toHaveLength(1);
  });
  test('F057: a block anywhere in the package stops it', () => {
    const seats: Seat[] = [{ berth: 1 }, { berth: 17, forParty: true }, { berth: 33, forParty: true }, { berth: 2, wants: [2] }, { berth: 3, wants: [3] }];
    expect(best(make(seats, [{ members: ids(1, 2, 3) }], [[2, 5]])).swaps).toEqual([]);
  });
  test('the loop length limit applies inside packages too', () => {
    // 2 can only reach berth 2 through a loop of three.
    const i = make([{ berth: 1 }, { berth: 17, forParty: true }, { berth: 2, wants: [4] }, { berth: 33, wants: [2] }], [{ members: ids(1, 2) }]);
    expect(best(i, { maxLength: 3 }).score.groups).toBe(1);
    expect(best(i, { maxLength: 2 }).swaps).toEqual([]);
  });
  test('says why a party cannot sit together', () => {
    const answer = (i: MatchInput) => groupAnswer(i, 'party-1');
    expect(answer(family())).toMatchObject({ state: 'POSSIBLE' });
    expect(answer(make(Array.from({ length: 9 }, (_, k) => ({ berth: k * 8 + 1, forParty: true })), [{ members: ids(1, 2, 3, 4, 5, 6, 7, 8, 9) }]))).toMatchObject({ state: 'IMPOSSIBLE', reason: 'TOO_LARGE_FOR_A_BAY' });
    expect(answer(make([{ berth: 1 }, { berth: 17, forParty: true }], [{ members: ids(1, 2) }]))).toMatchObject({ state: 'IMPOSSIBLE', reason: 'NOT_ENOUGH_WILLING' });
    expect(answer(make([{ berth: 1 }, { berth: 2 }], [{ members: ids(1, 2) }]))).toMatchObject({ state: 'ALREADY_TOGETHER' });
  });
});

/** A separate statement of the group rules: tries every way of reseating everyone. */
function brute(i: MatchInput): [people: number, groups: number, gain: number] {
  const seats = i.chart.allocations, n = seats.length, bay = (b: number) => Math.ceil(b / 8);
  const req = seats.map((a) => i.requests.find((r) => r.allocationId === a.id));
  const partyOf = seats.map((a) => i.parties!.findIndex((p) => p.members.includes(a.id)));
  const blocked = (x: number, y: number) => i.blocks.some(([a, b]) => (a === seats[x]!.holder && b === seats[y]!.holder) || (b === seats[x]!.holder && a === seats[y]!.holder));
  const LEVELS: PartyGoal[] = ['SAME_BAY', 'NEAR', 'SAME_COACH'];
  const shape = (p: Party, pos: number[]) => {
    const bays = p.members.map((m) => bay(pos[seats.findIndex((a) => a.id === m)]!));
    const worst = Math.max(...bays) - Math.min(...bays);
    const level: PartyGoal = worst === 0 ? 'SAME_BAY' : new Set(bays).size < bays.length && worst <= 1 ? 'NEAR' : 'SAME_COACH';
    // The best goal on the party's own list that this seating meets.
    const met = p.goals.findIndex((g) => LEVELS.indexOf(level) <= LEVELS.indexOf(g));
    return { worst, met: met < 0 ? p.goals.length : met };
  };
  let top: [number, number, number] = [0, 0, 0];
  const now = seats.map((a) => a.berthNumber!);
  const judge = (next: number[]) => {
    const seen = new Set<number>(), loops: number[][] = [];
    for (let s = 0; s < n; s++) if (!seen.has(s)) { const l: number[] = []; for (let x = s; !seen.has(x); x = next[x]!) { seen.add(x); l.push(x); } if (l.length > 1) loops.push(l); }
    const pos = next.map((x) => now[x]!);
    const onlyForParty = new Set<number>();
    const gains = next.map((x, k) => {
      if (x === k) return 0;
      const r = req[k]; if (!r) return null;
      const rank = Math.min(...r.options.filter((o) => o.resources!.some((q) => q.endsWith(`/${now[x]}`))).map((o) => o.rank));
      const g = r.currentRank - rank;
      if (g > 0 || (g === 0 && r.neutralHelper)) return g;
      if (partyOf[k]! < 0 || !r.partyMove) return null;
      onlyForParty.add(k);
      return 0;
    });
    if (gains.some((g) => g === null) || loops.some((l) => l.length > 4)) return;
    const better = new Set(next.flatMap((x, k) => (x !== k && gains[k]! > 0 ? [k] : [])));
    let groups = 0;
    const touching = i.parties!.map((_, p) => loops.filter((l) => l.some((x) => partyOf[x] === p)));
    for (const l of loops) {
      const ps = new Set(l.map((x) => partyOf[x]!).filter((p) => p >= 0));
      if (ps.size > 1) return;
      if (l.some((x) => l.some((y) => blocked(x, y)))) return;
      if (!ps.size && !l.some((x) => gains[x]! > 0)) return;
    }
    for (const [k, p] of i.parties!.entries()) {
      const mine = touching[k]!; if (!mine.length) continue;
      const all = mine.flat();
      if (mine.length > 3 || all.some((x) => all.some((y) => blocked(x, y)))) return;
      const before = shape(p, now), after = shape(p, pos), at = (m: string) => pos[seats.findIndex((a) => a.id === m)]!;
      if (after.worst > before.worst || after.met > before.met || p.locked.some(([a, b]) => bay(at(a)) !== bay(at(b)))) return;
      const members = p.members.map((m) => seats.findIndex((a) => a.id === m));
      const goal = after.met < before.met;
      if (p.allOrNone && members.some((m) => next[m] === m)) return;
      if (!goal && !p.allOrNone && mine.length > 1) return;
      if (goal) { groups++; members.forEach((m) => better.add(m)); }
      else if (all.some((x) => onlyForParty.has(x)) || !all.some((x) => gains[x]! > 0)) return;
    }
    const s: [number, number, number] = [better.size, groups, gains.reduce<number>((t, g) => t + g!, 0)];
    if (s[0] > top[0] || (s[0] === top[0] && (s[1] > top[1] || (s[1] === top[1] && s[2] > top[2])))) top = s;
  };
  const perm = (k: number, left: number[], next: number[]) => { if (k === n) return judge(next); for (const x of left) if (x === k || req[k]) perm(k + 1, left.filter((y) => y !== x), [...next, x]); };
  perm(0, seats.map((_, k) => k), []);
  return top;
}
test('property: groups and everyone else together match trying every possible reseating', async () => {
  let reunited = 0, packages = 0;
  const seat = fc.record({ bay: fc.nat(2), wants: fc.uniqueArray(fc.integer({ min: 1, max: 6 }), { minLength: 1, maxLength: 5 }), now: fc.integer({ min: 1, max: 3 }), helper: fc.boolean(), forParty: fc.constantFrom(true, true, false) });
  await fc.assert(fc.property(fc.array(seat, { minLength: 5, maxLength: 6 }), fc.constantFrom<PartyGoal[]>(['SAME_BAY'], ['SAME_BAY', 'NEAR'], ['NEAR', 'SAME_COACH'], ['SAME_COACH']), fc.integer({ min: 2, max: 3 }), fc.constantFrom(false, false, true), fc.boolean(), fc.boolean(), fc.constantFrom<[number, number][]>([], [], [[1, 4]], [[2, 3]]), (raw, goals, size, allOrNone, lock, two, blocks) => {
    const parties: Partial<Party>[] = [{ members: ids(...Array.from({ length: size }, (_, k) => k + 1)), goals, allOrNone, locked: lock && raw[0]!.bay === raw[1]!.bay ? [['alloc-1', 'alloc-2']] : [] }];
    if (two && raw.length >= size + 2) parties.push({ members: ids(raw.length - 1, raw.length) });
    const i = make(raw.map((s, k) => ({ berth: s.bay * 8 + k + 1, now: s.now, helper: s.helper, forParty: s.forParty && parties.some((p) => p.members!.includes(`alloc-${k + 1}`)), wants: s.wants.filter((w) => w <= raw.length && w !== k + 1) })), parties, blocks);
    const r = best(i);
    expect(check(i, r.swaps, r.bundles)).toEqual([]);
    const [people, groups, gain] = brute(i);
    expect([r.score.improved, r.score.groups, r.score.totalGain]).toEqual([people, groups, gain]);
    expect(r.primaryProven).toBe(true);
    expect(verifyCertificate(JSON.parse(JSON.stringify(certify(i)))).valid).toBe(true);
    reunited += groups; if (r.bundles.some((b) => b.swaps.length > 1)) packages++;
  }), { numRuns: 1200 });
  expect(reunited).toBeGreaterThan(100); expect(packages).toBeGreaterThan(20);
});

test('a dense coach of families is decided in seconds, not minutes', () => {
  // The densest train found while building this phase. The limit here is loose so a busy computer cannot fail it.
  const w = generateWorld({ ...DEFAULT_PARAMS, seed: 'phase6-0', riders: 72, optIn: 1, journeys: 'FULL', groupShare: 0.5 }); if (!w.ok) throw new Error();
  const i = worldMatchInput(w.value, { families: true });
  const start = performance.now();
  expect(best(i).score.groups).toBeGreaterThanOrEqual(5);
  expect(performance.now() - start).toBeLessThan(10_000);
});
test('made-up trains with families: checked, bounded, and repeatable', () => {
  for (const seed of ['f1', 'f2', 'f3']) {
    const w = generateWorld({ ...DEFAULT_PARAMS, seed, riders: 72, journeys: 'FULL', optIn: 0.6, groupShare: 0.6 }); if (!w.ok) throw new Error();
    const i = worldMatchInput(w.value, { families: true });
    expect(i.parties!.length).toBeGreaterThan(5);
    const r = best(i);
    expect(r.score.groups).toBeGreaterThan(0);
    expect(check(i, r.swaps, r.bundles)).toEqual([]);
    expect(r.bound).toBeGreaterThanOrEqual(r.score.improved);
    expect(best({ ...i, requests: [...i.requests].reverse(), parties: [...i.parties!].reverse() }).score).toEqual(r.score);
  }
});
