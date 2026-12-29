import { deepFreeze, fail, isRecord, isText, isWhole, ok, problem, type Problem, type Result } from './result.ts';

/** `day` counts from the train's origin date; `minute` is local time after midnight. */
export interface CallTime { day: number; minute: number }
export interface RouteCallInput { stationCode: string; stationName: string; arrival: CallTime | null; departure: CallTime | null;
  /** The train will not stop here after all. */
  skipped?: true }
export interface RouteCall { readonly index: number; readonly stationCode: string; readonly stationName: string; readonly arrival: Readonly<CallTime> | null; readonly departure: Readonly<CallTime> | null; readonly skipped?: true }
export interface Route { readonly calls: readonly RouteCall[] }
export interface TrainRun { readonly serviceNumber: string; readonly originDate: string; readonly instance: number }

const DAY_MS = 86_400_000;
const absolute = (t: CallTime) => t.day * 1440 + t.minute;
const isTime = (v: unknown): v is CallTime => isRecord(v) && isWhole(v['day'], 0, 9) && isWhole(v['minute'], 0, 1439);
const isCall = (v: unknown): v is RouteCallInput =>
  isRecord(v) && isText(v['stationCode'], /^[A-Z0-9]{1,6}$/) && isText(v['stationName'], /^.{1,60}$/) &&
  (v['arrival'] === null || isTime(v['arrival'])) && (v['departure'] === null || isTime(v['departure'])) && (v['skipped'] === undefined || v['skipped'] === true);

export function createRoute(input: unknown): Result<Route> {
  if (!Array.isArray(input)) return fail(problem('MALFORMED', 'The route must be a list of stops.', 'route'));
  if (input.length < 2) return fail(problem('ROUTE_TOO_SHORT', 'A route needs at least two stops.', 'route'));
  const problems: Problem[] = [];
  let last = -1;
  const calls = input.map((c: unknown, index): RouteCall | null => {
    const path = `route[${index}]`;
    if (!isCall(c)) { problems.push(problem('MALFORMED', 'This stop is missing a code, name or valid times.', path)); return null; }
    if ((index > 0 && !c.arrival) || (index < input.length - 1 && !c.departure))
      problems.push(problem('MISSING_TIME', 'Only the first stop may lack an arrival and only the last a departure.', path));
    for (const t of [c.arrival, c.departure]) {
      if (!t) continue;
      if (absolute(t) < last) problems.push(problem('TIME_ORDER', 'Stop times must move forward along the route.', path));
      last = absolute(t);
    }
    const copy = (t: CallTime | null) => t && { day: t.day, minute: t.minute };
    return { index, stationCode: c.stationCode, stationName: c.stationName, arrival: copy(c.arrival), departure: copy(c.departure), ...(c.skipped && { skipped: true as const }) };
  });
  return problems.length ? { ok: false, problems } : ok(deepFreeze({ calls: calls as RouteCall[] }));
}

/** Every call at a station. More than one means the rider must choose. */
export const findCalls = (route: Route, stationCode: string): readonly RouteCall[] => route.calls.filter((c) => c.stationCode === stationCode);

function isDate(v: unknown): v is string {
  if (!isText(v, /^\d{4}-\d{2}-\d{2}$/)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
}

export function createRun(input: unknown): Result<TrainRun> {
  if (!isRecord(input)) return fail(problem('MALFORMED', 'The train run is missing.', 'run'));
  const { serviceNumber, originDate, instance } = input;
  if (!isText(serviceNumber, /^D\d{4}$/)) return fail(problem('NOT_SYNTHETIC', 'Only demo train numbers such as D9001 are accepted.', 'run.serviceNumber'));
  if (!isDate(originDate)) return fail(problem('BAD_DATE', 'Use a real calendar date written as YYYY-MM-DD.', 'run.originDate'));
  if (!isWhole(instance, 1, 99)) return fail(problem('MALFORMED', 'The run instance must be a small whole number.', 'run.instance'));
  return ok(Object.freeze({ serviceNumber, originDate, instance }));
}
export const runId = (r: TrainRun): string => `${r.serviceNumber}@${r.originDate}#${r.instance}`;

/** Local date on which the train leaves (or, at the last stop, reaches) this call. */
export function callDate(run: TrainRun, call: RouteCall): string {
  const day = (call.departure ?? call.arrival)?.day ?? 0;
  return new Date(Date.parse(`${run.originDate}T00:00:00Z`) + day * DAY_MS).toISOString().slice(0, 10);
}

export interface RunMatch { readonly run: TrainRun; readonly route: Route; readonly call: RouteCall }
/** Every run and call that fits. More than one match must be shown as a choice, never guessed. */
export function findRuns(known: readonly { run: TrainRun; route: Route }[], q: { serviceNumber: string; stationCode: string; boardingDate: string }): RunMatch[] {
  return known.filter(({ run }) => run.serviceNumber === q.serviceNumber).flatMap(({ run, route }) =>
    findCalls(route, q.stationCode).filter((c) => c.departure && callDate(run, c) === q.boardingDate).map((call) => ({ run, route, call })));
}
