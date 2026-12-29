import { createHash } from 'node:crypto';
import { fail, findLayout, ok, overlaps, parseChart, problem, type Allocation, type BerthKind, type ChartInput, type Coach, type Interval, type Result, type RouteCallInput } from '@berthswap/domain';
import { createRng, type Rng } from './rng.ts';

export const NOTICE = 'SIMULATION: made-up trains, riders and bookings. Not a railway service.';

export interface CoachGroup { readonly travelClass: string; readonly layoutId: string; readonly layoutRevision: number; readonly count: number }
export interface SimParams {
  readonly seed: string; readonly originDate: string; readonly stations: number; readonly composition: readonly CoachGroup[]; readonly riders: number;
  readonly journeys: 'FULL' | 'MIXED' | 'SHORT';
  /** Share of riders placed in bookings of two to four. */
  readonly groupShare: number;
  readonly wishes: 'BALANCED' | 'MOSTLY_LOWER' | 'NONE'; readonly optIn: number;
  /** Share given an invented access need. Kept out of the chart. */
  readonly accessShare: number;
  readonly racPairs: number;
  /** Berths deliberately left with no booking. */
  readonly emptyBerths: number;
  readonly declineRate: number; readonly noReplyRate: number; readonly offlineRate: number;
}
export const DEFAULT_PARAMS: SimParams = Object.freeze({
  seed: 'demo', originDate: '2027-01-10', stations: 6, composition: [{ travelClass: '3A', layoutId: '3A-LHB-72', layoutRevision: 1, count: 1 }], riders: 60,
  journeys: 'MIXED', groupShare: 0.4, wishes: 'BALANCED', optIn: 0.5, accessShare: 0.05, racPairs: 0, emptyBerths: 0, declineRate: 0.1, noReplyRate: 0.1, offlineRate: 0.1,
});

export interface SimRider { readonly holder: string; readonly optedIn: boolean; readonly acceptsKinds: readonly BerthKind[]; readonly syntheticAccessNeed: boolean; readonly response: 'ACCEPT' | 'DECLINE' | 'NO_REPLY'; readonly losesConnection: boolean }
/** Demo-only proof that a rider belongs to a booking. */
export interface Entitlement { readonly allocationId: string; readonly holder: string; readonly code: string }
export interface World { readonly simulated: true; readonly notice: string; readonly params: SimParams; readonly chart: ChartInput; readonly riders: readonly SimRider[]; readonly entitlements: readonly Entitlement[]; readonly digest: string }

const PLACES = ['Amberpur', 'Birchgarh', 'Cedarabad', 'Dunewadi', 'Elmkot', 'Fernpalli', 'Grovenagar', 'Hazelpet', 'Irisganj', 'Junipur'];
const KINDS: readonly BerthKind[] = ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'];
const SKEWED: readonly BerthKind[] = ['LOWER', 'LOWER', 'LOWER', 'LOWER', 'LOWER', 'LOWER', 'LOWER', 'SIDE_LOWER', 'MIDDLE', 'UPPER'];
const SYMBOLS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function paramProblem(p: SimParams): string | null {
  const whole = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
  const share = (n: number) => n >= 0 && n <= 1;
  if (typeof p.seed !== 'string' || !p.seed) return 'The seed must not be empty.';
  if (!whole(p.stations, 2, 60)) return 'Use 2 to 60 stations.';
  if (!Array.isArray(p.composition) || !p.composition.length || !p.composition.every((c) => whole(c.count, 1, 24))) return 'Use at least one coach.';
  if (!whole(p.riders, 0, 5000) || !whole(p.racPairs, 0, 500) || !whole(p.emptyBerths, 0, 5000)) return 'Rider and berth counts must be whole numbers.';
  if (![p.groupShare, p.optIn, p.accessShare, p.declineRate, p.noReplyRate, p.offlineRate].every(share)) return 'Rates must be between 0 and 1.';
  if (p.declineRate + p.noReplyRate > 1) return 'Decline and no-reply rates add up to more than 1.';
  if (!['FULL', 'MIXED', 'SHORT'].includes(p.journeys) || !['BALANCED', 'MOSTLY_LOWER', 'NONE'].includes(p.wishes)) return 'Unknown journey or wish pattern.';
  if (p.racPairs * 2 > p.riders) return 'There are more shared-berth riders than riders.';
  return null;
}

function makeRoute(stations: number, rng: Rng): RouteCallInput[] {
  let clock = 17 * 60 + rng.int(180);
  const time = () => ({ day: Math.floor(clock / 1440), minute: clock % 1440 });
  return Array.from({ length: stations }, (_, i) => {
    if (i) clock += 40 + rng.int(80);
    const arrival = i ? time() : null;
    if (i) clock += 2 + rng.int(9);
    const round = Math.floor(i / PLACES.length);
    return { stationCode: `S${String(i + 1).padStart(2, '0')}`, stationName: PLACES[i % PLACES.length]! + (round ? ` ${round + 1}` : ''), arrival, departure: i < stations - 1 ? time() : null };
  });
}

function drawJourney(p: SimParams, rng: Rng): Interval {
  const last = p.stations - 1;
  if (p.journeys === 'FULL' || (p.journeys === 'MIXED' && rng.chance(0.5))) return { board: 0, alight: last };
  const longest = p.journeys === 'SHORT' ? Math.max(1, Math.floor(last / 2)) : last;
  const length = 1 + rng.int(longest);
  const board = rng.int(last - length + 1);
  return { board, alight: board + length };
}

const digestOf = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Builds a complete made-up world. Riders who do not fit are an error, never silently dropped. */
export function generateWorld(params: SimParams): Result<World> {
  const wrong = paramProblem(params);
  if (wrong) return fail(problem('BAD_PARAMS', wrong));
  const rng = createRng(params.seed);
  const coaches: Coach[] = [];
  const slots: { coachId: string; number: number; kind: BerthKind; taken: Interval[] }[] = [];
  for (const { count, ...build } of params.composition) {
    const layout = findLayout(build);
    if (!layout.ok) return layout;
    for (let i = 0; i < count; i++) {
      const n = coaches.length + 1;
      coaches.push({ physicalId: `coach-${n}`, displayName: `B${n}`, travelClass: build.travelClass, layoutId: build.layoutId, layoutRevision: build.layoutRevision });
      for (const b of layout.value.berths) slots.push({ coachId: `coach-${n}`, number: b.number, kind: b.kind, taken: [] });
    }
  }
  const sideLowers = rng.shuffle(slots.filter((s) => s.kind === 'SIDE_LOWER'));
  if (params.racPairs > sideLowers.length) return fail(problem('BAD_PARAMS', 'There are not enough side-lower berths to share.'));
  if (params.emptyBerths > slots.length - params.racPairs) return fail(problem('BAD_PARAMS', 'More berths are left empty than exist.'));

  const route = makeRoute(params.stations, rng);
  const allocations: Allocation[] = [];
  const kinds: BerthKind[] = [];
  const codes = new Set<string>();
  const code = (prefix: string): string => {
    const c = prefix + Array.from({ length: 6 }, () => SYMBOLS[rng.int(SYMBOLS.length)]).join('');
    if (codes.has(c)) return code(prefix);
    codes.add(c);
    return c;
  };
  const add = (slot: (typeof slots)[number], journey: Interval, bookingReference: string, status: 'CONFIRMED' | 'RAC') => {
    const n = String(allocations.length + 1).padStart(3, '0');
    allocations.push({ id: `alloc-${n}`, bookingReference, holder: `rider-${n}`, coachId: slot.coachId, berthNumber: slot.number, ...journey, status, quota: 'GENERAL', dependant: 'NONE' });
    kinds.push(slot.kind);
  };

  const shared = sideLowers.slice(0, params.racPairs);
  for (const slot of shared) {
    const journey = drawJourney(params, rng);
    slot.taken.push(journey);
    add(slot, journey, code('DEMO-'), 'RAC');
    add(slot, journey, code('DEMO-'), 'RAC');
  }
  const open = rng.shuffle(slots.filter((s) => !shared.includes(s))).slice(params.emptyBerths);
  open.push(...shared);
  while (allocations.length < params.riders) {
    const left = params.riders - allocations.length;
    const size = left > 1 && rng.chance(params.groupShare) ? Math.min(left, 2 + rng.int(3)) : 1;
    const journey = drawJourney(params, rng);
    const reference = code('DEMO-');
    for (let i = 0; i < size; i++) {
      const slot = open.find((s) => !s.taken.some((t) => overlaps(t, journey)));
      if (!slot) return fail(problem('CAPACITY', `Only ${allocations.length} of ${params.riders} riders fit on this train.`));
      slot.taken.push(journey);
      add(slot, journey, reference, 'CONFIRMED');
    }
  }

  const riders = allocations.map((a, i): SimRider => {
    const optedIn = rng.chance(params.optIn);
    const wish = rng.pick(params.wishes === 'MOSTLY_LOWER' ? SKEWED : KINDS);
    const roll = rng.next();
    return {
      holder: a.holder, optedIn,
      acceptsKinds: optedIn && params.wishes !== 'NONE' && wish !== kinds[i] ? [wish] : [],
      syntheticAccessNeed: rng.chance(params.accessShare),
      response: roll < params.declineRate ? 'DECLINE' : roll < params.declineRate + params.noReplyRate ? 'NO_REPLY' : 'ACCEPT',
      losesConnection: rng.chance(params.offlineRate),
    };
  });
  const entitlements = allocations.map((a): Entitlement => ({ allocationId: a.id, holder: a.holder, code: code('KEY-') }));
  const body = {
    simulated: true as const, notice: NOTICE, params, riders, entitlements,
    chart: { simulated: true as const, sourceRevision: 1, run: { serviceNumber: 'D9001', originDate: params.originDate, instance: 1 }, route, coaches, allocations },
  };
  const checked = parseChart(body.chart);
  return checked.ok ? ok({ ...body, digest: digestOf(body) }) : checked;
}

export type TrainChange =
  | { readonly type: 'REMOVE_COACH'; readonly coach: string }
  | { readonly type: 'RENAME_COACH'; readonly coach: string; readonly to: string }
  | { readonly type: 'SKIP_STOP'; readonly call: number }
  | { readonly type: 'DELAY'; readonly fromCall: number; readonly minutes: number };

/** Returns a new chart revision. The earlier revision is left as it was. */
export function applyChange(chart: ChartInput, change: TrainChange): Result<ChartInput> {
  const next: ChartInput = { ...structuredClone(chart), sourceRevision: chart.sourceRevision + 1 };
  if (change.type === 'DELAY') {
    if (!(change.minutes > 0) || !next.route[change.fromCall]) return fail(problem('BAD_CHANGE', 'A delay needs a stop on the route and a number of minutes.'));
    const later = (t: { day: number; minute: number } | null) => { if (!t) return null; const m = t.day * 1440 + t.minute + change.minutes; return { day: Math.floor(m / 1440), minute: m % 1440 }; };
    next.route = next.route.map((c, i) => (i < change.fromCall ? c : { ...c, arrival: later(c.arrival), departure: later(c.departure) }));
  } else if (change.type === 'SKIP_STOP') {
    if (!(change.call > 0) || !next.route[change.call + 1]) return fail(problem('BAD_CHANGE', 'Only a stop between the first and last can be skipped.'));
    next.route = next.route.map((c, i) => (i === change.call ? { ...c, skipped: true as const } : c));
  } else {
    if (!next.coaches.some((c) => c.physicalId === change.coach)) return fail(problem('BAD_CHANGE', 'That coach is not on this train.'));
    next.coaches = change.type === 'REMOVE_COACH'
      ? next.coaches.filter((c) => c.physicalId !== change.coach)
      : next.coaches.map((c) => (c.physicalId === change.coach ? { ...c, displayName: change.to } : c));
  }
  const checked = parseChart(next);
  return checked.ok ? ok(next) : checked;
}
