import { parseChart, resourceId, runId, type MatchInput, type SwapRequest } from '@berthswap/domain';
import { check } from '@berthswap/checker';
import { matchBest } from '@berthswap/engine';

export const KINDS = ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_MIDDLE', 'SIDE_UPPER'] as const;
export type Kind = (typeof KINDS)[number];
/** One person on one trip. Everyone given to `findSwaps` is on the same train, date, stations and class. */
export interface Place { readonly id: string; readonly coach: string; readonly berth: number; readonly kind: string; readonly wantKinds: readonly string[]; readonly wantCoach: string | null; /** Wants the same bay as this berth number, for example a relative's. */ readonly wantNear: number | null }
/** Sleeper and 3A coaches have eight berths to a bay. For other classes we do not claim to know. */
export const BAY: Readonly<Record<string, number>> = { SL: 8, '3A': 8 };
const bay = (n: number) => Math.ceil(n / 8);
/** The most people compared at once. The search grows quickly with size, and everyone else waits meanwhile. */
export const MOST = 108;

export const likes = (p: Place, other: Place) => p.id !== other.id && (p.wantKinds.length > 0 || p.wantCoach !== null) && (!p.wantKinds.length || p.wantKinds.includes(other.kind)) && (p.wantCoach === null || p.wantCoach === other.coach) && (p.wantNear === null || bay(p.wantNear) === bay(other.berth));

/**
 * Finds the best set of circles of two to four people. `no` says who must not take whose place.
 * The engine never sees a train, a berth number or a person: each place gets an invented number first, and the answer is translated back.
 */
export function findSwaps(given: readonly Place[], no: (taker: string, giver: string) => boolean, apart: (a: string, b: string) => boolean): { trip: string; takes: string }[][] {
  const found: { trip: string; takes: string }[][] = [], all = mixed(given);
  for (let i = 0; i < all.length; i += MOST) found.push(...solve(all.slice(i, i + MOST), no, apart));
  // Those left over from different groups may still suit each other.
  if (all.length > MOST) { const done = new Set(found.flat().map((m) => m.trip)); found.push(...solve(mixed(all.filter((p) => !done.has(p.id))).slice(0, MOST), no, apart)); }
  return found;
}
/** One of each berth type in turn, so that a rare type is not left outside every group. Within a type, the first to come stays first. */
function mixed(all: readonly Place[]): Place[] {
  if (all.length <= MOST) return [...all];
  const piles = new Map<string, Place[]>(); for (const p of all) piles.set(p.kind, [...(piles.get(p.kind) ?? []), p]);
  return Array.from({ length: Math.max(...[...piles.values()].map((x) => x.length)) }, (_, i) => [...piles.values()].flatMap((x) => x[i] ?? [])).flat();
}
function solve(people: readonly Place[], no: (taker: string, giver: string) => boolean, apart: (a: string, b: string) => boolean): { trip: string; takes: string }[][] {
  const run = { serviceNumber: 'D9001', originDate: '2027-01-01', instance: 1 }, coach = (i: number) => `c${Math.floor(i / 72)}`, seat = (i: number) => (i % 72) + 1;
  const wishes = people.map((p) => people.flatMap((o, j) => (likes(p, o) && !no(p.id, o.id) ? [j] : [])));
  if (!wishes.some((w) => w.length)) return [];
  const chart = parseChart({
    simulated: true, sourceRevision: 1, run, route: [{ stationCode: 'A', stationName: 'A', arrival: null, departure: { day: 0, minute: 0 } }, { stationCode: 'B', stationName: 'B', arrival: { day: 0, minute: 600 }, departure: null }],
    coaches: Array.from({ length: Math.ceil(people.length / 72) }, (_, i) => ({ physicalId: `c${i}`, displayName: `C${i}`, travelClass: '3A', layoutId: '3A-LHB-72', layoutRevision: 1 })),
    allocations: people.map((_, i) => ({ id: `p${i}`, bookingReference: `DEMO-${String(i).padStart(6, '0')}`, holder: `rider-${i}`, coachId: coach(i), berthNumber: seat(i), status: 'CONFIRMED', quota: 'GENERAL', dependant: 'NONE', board: 0, alight: 1 })),
  });
  if (!chart.ok) throw new Error('The places could not be prepared.');
  const requests: SwapRequest[] = wishes.flatMap((w, i) => (w.length ? [{ id: `r${i}`, allocationId: `p${i}`, holder: `rider-${i}`, sequence: i, revision: 1, expiresAt: 2, currentRank: 1, neutralHelper: false, maxCoaches: 9, options: [{ rank: 0, resources: w.map((j) => resourceId(runId(chart.value.run), coach(j), seat(j))) }] }] : []));
  const blocks = people.flatMap((a, i) => people.slice(i + 1).flatMap((b, k) => (apart(a.id, b.id) ? [[`rider-${i}`, `rider-${i + 1 + k}`] as const] : [])));
  const input: MatchInput = { chart: chart.value, requests, blocks, now: 1, lab: { crossCoach: true } }, found = matchBest(input, { maxLength: 4, maxLoopsPerGroup: 20_000, maxSteps: 100_000, rounds: 60 });
  if (!found.ok) throw new Error('The engine refused its input.');
  if (check(input, found.value.swaps).length) throw new Error('The separate checker refused the answer.');
  const at = (r: string) => { const [, c, n] = r.split('/'); return people[Number(c!.slice(1)) * 72 + Number(n) - 1]!.id; };
  return found.value.swaps.map((s) => s.moves.map((m) => ({ trip: at(m.from), takes: at(m.to) })));
}
