import type { Allocation, Chart } from './chart.ts';
import { legsOf } from './interval.ts';
import { describeBerth, findLayout, type BerthKind } from './layout.ts';
import { ok, problem, type Problem, type Result } from './result.ts';
import { runId } from './route.ts';

/** One physical berth on one run. Uses the physical coach, never its display name. */
export type ResourceId = string;
export const resourceId = (run: string, coach: string, berth: number): ResourceId => `${run}/${coach}/${berth}`;

export interface Timeline { readonly chart: Chart; readonly legCount: number; readonly held: ReadonlyMap<ResourceId, readonly (readonly Allocation[])[]> }
/** Who sits where in the demo, one row per rider and leg. Kept apart from the ticket. */
export interface Assignment { readonly allocationId: string; readonly holder: string; readonly leg: number; readonly resource: ResourceId }
/** What one rider reported during handover. It changes neither the ticket nor the assignment. */
export interface HandoverObservation { readonly allocationId: string; readonly report: 'MOVED' | 'NOT_MOVED' | 'NEEDS_HELP'; readonly reportedAt: string }

const holdsBerth = (a: Allocation) => a.status === 'CONFIRMED' || a.status === 'RAC';

export function berthKind(chart: Chart, coachId: string | null, berth: number | null): BerthKind | null {
  const coach = chart.coaches.find((c) => c.physicalId === coachId);
  const layout = coach && findLayout(coach);
  const found = layout?.ok && berth !== null ? describeBerth(layout.value, berth) : null;
  return found?.ok ? found.value.kind : null;
}

const built = new WeakMap<Chart, Result<Timeline>>();
/** Refuses the whole chart when any berth or rider is used twice on a leg. Charts are frozen, so each is checked once. */
export function buildTimeline(chart: Chart): Result<Timeline> {
  const known = built.get(chart);
  if (known) return known;
  const result = compute(chart);
  built.set(chart, result);
  return result;
}

function compute(chart: Chart): Result<Timeline> {
  const legCount = chart.route.calls.length - 1;
  const run = runId(chart.run);
  const held = new Map<ResourceId, Allocation[][]>();
  const byRider = new Map<string, Allocation[]>();
  const clashes = new Map<string, { code: string; subjects: string[]; legs: number[] }>();
  const clash = (code: string, rows: Allocation[], leg: number) => {
    const subjects = rows.map((a) => a.id);
    const key = `${code}:${subjects.join()}`;
    const known = clashes.get(key);
    if (known) known.legs.push(leg); else clashes.set(key, { code, subjects, legs: [leg] });
  };
  for (const a of chart.allocations.filter(holdsBerth)) {
    const id = resourceId(run, a.coachId!, a.berthNumber!);
    const legs = held.get(id) ?? Array.from({ length: legCount }, () => []);
    held.set(id, legs);
    for (const leg of legsOf(a)) {
      legs[leg]!.push(a);
      const key = `${a.holder}/${leg}`;
      byRider.set(key, [...(byRider.get(key) ?? []), a]);
    }
  }
  for (const legs of held.values()) legs.forEach((rows, leg) => {
    if (rows.length < 2) return;
    const shared = rows.length === 2 && rows.every((a) => a.status === 'RAC') && berthKind(chart, rows[0]!.coachId, rows[0]!.berthNumber) === 'SIDE_LOWER';
    if (!shared) clash('BERTH_OVERLAP', rows, leg);
  });
  for (const [key, rows] of byRider) if (rows.length > 1) clash('RIDER_DOUBLE_BOOKED', rows, Number(key.slice(key.lastIndexOf('/') + 1)));
  if (clashes.size) return {
    ok: false,
    problems: [...clashes.values()].map(({ code, subjects, legs }): Problem => ({
      ...problem(code, code === 'BERTH_OVERLAP' ? 'Two bookings claim the same berth on the same part of the journey.' : 'One rider holds two berths on the same part of the journey.'),
      subjects, legs,
    })),
  };
  return ok({ chart, legCount, held });
}

export const holderAt = (t: Timeline, resource: ResourceId, leg: number): Allocation | null => t.held.get(resource)?.[leg]?.[0] ?? null;

export interface Segment { readonly board: number; readonly alight: number; readonly state: 'HELD' | 'NO_BOOKING_SEEN'; readonly holders: readonly string[]; readonly assignable: false }
/** A berth's journey in blocks. A gap means only that this chart shows no booking; it is never offered. */
export function segments(t: Timeline, resource: ResourceId): Segment[] {
  const out: { board: number; alight: number; ids: string; holders: string[] }[] = [];
  for (let leg = 0; leg < t.legCount; leg++) {
    const rows = t.held.get(resource)?.[leg] ?? [];
    const ids = rows.map((a) => a.id).join();
    const last = out.at(-1);
    if (last?.ids === ids) last.alight = leg + 1;
    else out.push({ board: leg, alight: leg + 1, ids, holders: rows.map((a) => a.holder) });
  }
  return out.map(({ board, alight, holders }) => ({ board, alight, holders, state: holders.length ? 'HELD' : 'NO_BOOKING_SEEN', assignable: false }));
}

export function initialAssignments(t: Timeline): Assignment[] {
  return [...t.held].flatMap(([resource, legs]) => legs.flatMap((rows, leg) => rows.map((a) => ({ allocationId: a.id, holder: a.holder, leg, resource }))));
}

/** Checks a full set of assignments against the original chart: same berths, same riders, nobody doubled or stranded. */
export function validateAssignments(t: Timeline, assignments: readonly Assignment[]): Result<readonly Assignment[]> {
  const count = (keys: string[]) => keys.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>());
  const berth = (a: Assignment) => `${a.resource}|${a.leg}`;
  const rider = (a: Assignment) => `${a.allocationId}|${a.holder}|${a.leg}`;
  const original = initialAssignments(t);
  const [berthsWere, berthsAre] = [count(original.map(berth)), count(assignments.map(berth))];
  const [ridersWere, ridersAre] = [count(original.map(rider)), count(assignments.map(rider))];
  const found = new Set<string>();
  for (const [k, n] of berthsAre) if (!berthsWere.has(k)) found.add('NOT_A_BOOKED_BERTH'); else if (n > berthsWere.get(k)!) found.add('BERTH_OVERLAP');
  for (const [k, n] of ridersAre) if (!ridersWere.has(k)) found.add('UNKNOWN_RIDER'); else if (n > 1) found.add('RIDER_DOUBLE_BOOKED');
  for (const k of ridersWere.keys()) if (!ridersAre.has(k)) found.add('RIDER_WITHOUT_BERTH');
  return found.size ? { ok: false, problems: [...found].map((c) => problem(c, 'The proposed seating does not match the original chart.')) } : ok(assignments);
}
