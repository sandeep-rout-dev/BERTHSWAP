import { createInterval, type Interval } from './interval.ts';
import { deepFreeze, fail, isRecord, isText, isWhole, ok, problem, type Problem, type Result } from './result.ts';
import { createRoute, createRun, type Route, type RouteCallInput, type TrainRun } from './route.ts';

export type AllocationStatus = 'CONFIRMED' | 'RAC' | 'PENDING' | 'CANCELLED';
export interface Coach { readonly physicalId: string; readonly displayName: string; readonly travelClass: string; readonly layoutId: string; readonly layoutRevision: number }
/** The original ticket row. Frozen: nothing in BerthSwap may change it. */
export interface Allocation extends Interval {
  readonly id: string; readonly bookingReference: string; readonly holder: string;
  readonly coachId: string | null; readonly berthNumber: number | null;
  readonly status: AllocationStatus; readonly quota: 'GENERAL' | 'DISABILITY'; readonly dependant: 'NONE' | 'UNVERIFIED';
}
export interface ChartInput {
  simulated: true; sourceRevision: number;
  run: { serviceNumber: string; originDate: string; instance: number };
  route: RouteCallInput[]; coaches: Coach[]; allocations: Allocation[];
}
export interface Chart { readonly simulated: true; readonly sourceRevision: number; readonly run: TrainRun; readonly route: Route; readonly coaches: readonly Coach[]; readonly allocations: readonly Allocation[] }

const ID = /^[a-z0-9-]{1,64}$/;
const LABEL = /^[A-Za-z0-9-]{1,24}$/;
const HOLDER = /^rider-[a-z0-9-]{1,40}$/;
/** Real references are ten digits, so none can match this. */
export const DEMO_REFERENCE = /^DEMO-[A-Z0-9]{6}$/;

const isCoach = (v: unknown): v is Coach => isRecord(v) && isText(v['physicalId'], ID) && isText(v['displayName'], LABEL) &&
  isText(v['travelClass'], LABEL) && isText(v['layoutId'], LABEL) && isWhole(v['layoutRevision'], 1, 9999);
const oneOf = <T extends string>(v: unknown, ...all: T[]): v is T => (all as unknown[]).includes(v);

function readAllocation(v: unknown, path: string, calls: number): Result<Allocation> {
  const bad = (code: string, message: string) => fail(problem(code, message, path));
  if (!isRecord(v)) return bad('MALFORMED', 'This booking row is not readable.');
  const { id, bookingReference, holder, coachId, berthNumber, status, quota, dependant } = v;
  if (!isText(id, ID)) return bad('MALFORMED', 'This booking row has no valid ID.');
  if (!isText(bookingReference, DEMO_REFERENCE) || !isText(holder, HOLDER))
    return bad('NOT_SYNTHETIC', 'Only made-up demo references and rider labels are accepted.');
  if (!oneOf(status, 'CONFIRMED', 'RAC', 'PENDING', 'CANCELLED') || !oneOf(quota, 'GENERAL', 'DISABILITY') || !oneOf(dependant, 'NONE', 'UNVERIFIED'))
    return bad('MALFORMED', 'This booking row has an unknown status, quota or dependant value.');
  if (!(coachId === null || isText(coachId, ID)) || !(berthNumber === null || isWhole(berthNumber, 1, 999)))
    return bad('MALFORMED', 'This booking row has an invalid coach or berth.');
  if ((status === 'CONFIRMED' || status === 'RAC') && (coachId === null || berthNumber === null))
    return bad('MALFORMED', 'A confirmed or shared booking must name its coach and berth.');
  const interval = createInterval(v['board'], v['alight']);
  if (!interval.ok) return bad('BAD_INTERVAL', interval.problems[0]!.message);
  if (interval.value.alight >= calls) return bad('CALL_NOT_ON_ROUTE', 'This journey ends at a stop the train does not make.');
  return ok({ id, bookingReference, holder, coachId, berthNumber, status, quota, dependant, ...interval.value });
}

const repeats = (ids: string[]) => new Set(ids).size !== ids.length;

/** Reads untrusted data. Unknown fields are dropped; every problem is reported; nothing is repaired. */
export function parseChart(input: unknown): Result<Chart> {
  if (!isRecord(input)) return fail(problem('MALFORMED', 'The chart is not readable.'));
  if (input['simulated'] !== true) return fail(problem('NOT_SYNTHETIC', 'Only data marked as simulated is accepted.', 'simulated'));
  const { sourceRevision, coaches, allocations } = input;
  const run = createRun(input['run']);
  const route = createRoute(input['route']);
  const problems: Problem[] = [...(run.ok ? [] : run.problems), ...(route.ok ? [] : route.problems)];
  if (!isWhole(sourceRevision, 1, Number.MAX_SAFE_INTEGER)) problems.push(problem('MALFORMED', 'The chart revision must be a whole number.', 'sourceRevision'));
  if (!Array.isArray(coaches) || !coaches.every(isCoach)) problems.push(problem('MALFORMED', 'The coach list is not readable.', 'coaches'));
  else if (repeats(coaches.map((c) => c.physicalId)) || repeats(coaches.map((c) => c.displayName))) problems.push(problem('DUPLICATE_ID', 'A coach is listed twice.', 'coaches'));
  if (!Array.isArray(allocations)) problems.push(problem('MALFORMED', 'The booking list is not readable.', 'allocations'));
  if (!run.ok || !route.ok || problems.length || !Array.isArray(allocations)) return { ok: false, problems };

  const rows: Allocation[] = [];
  allocations.forEach((a: unknown, i) => {
    const row = readAllocation(a, `allocations[${i}]`, route.value.calls.length);
    if (row.ok) rows.push(row.value); else problems.push(...row.problems);
  });
  if (repeats(rows.map((a) => a.id))) problems.push(problem('DUPLICATE_ID', 'Two booking rows share an ID.', 'allocations'));
  if (problems.length) return { ok: false, problems };
  return ok(deepFreeze({
    simulated: true as const, sourceRevision: sourceRevision as number, run: run.value, route: route.value, allocations: rows,
    coaches: (coaches as Coach[]).map(({ physicalId, displayName, travelClass, layoutId, layoutRevision }) => ({ physicalId, displayName, travelClass, layoutId, layoutRevision })),
  }));
}
