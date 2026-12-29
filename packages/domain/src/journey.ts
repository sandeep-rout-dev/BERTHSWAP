import type { Interval } from './interval.ts';
import type { Swap } from './request.ts';
import type { Result } from './result.ts';
import type { Route } from './route.ts';
import { holderAt, initialAssignments, validateAssignments, type Assignment, type ResourceId, type Timeline } from './timeline.ts';

const absolute = (t: { day: number; minute: number }) => t.day * 1440 + t.minute;
/** Minutes from leaving one call to arriving at a later one. */
export const minutesBetween = (route: Route, board: number, alight: number): number => absolute(route.calls[alight]!.arrival!) - absolute(route.calls[board]!.departure!);

/** The longest run of legs that are mostly between 22:00 and 06:00, or null. A demo preference, not a railway rule. */
export function nightLegs(route: Route): Interval | null {
  const dark = (leg: number) => {
    const from = absolute(route.calls[leg]!.departure!), to = absolute(route.calls[leg + 1]!.arrival!);
    let night = 0;
    for (let day = -1; day <= Math.ceil(to / 1440); day++) night += Math.max(0, Math.min(to, day * 1440 + 1800) - Math.max(from, day * 1440 + 1320));
    return night * 2 > to - from;
  };
  let best: Interval | null = null;
  for (let leg = 0; leg < route.calls.length - 1; leg++) {
    if (!dark(leg)) continue;
    const board = leg;
    while (leg + 1 < route.calls.length - 1 && dark(leg + 1)) leg++;
    if (!best || leg + 1 - board > best.alight - best.board) best = { board, alight: leg + 1 };
  }
  return best;
}

/** Seats everyone as if these swaps had happened. Refused if any berth or rider would be doubled or left out. Tickets are untouched. */
export function applySwaps(t: Timeline, swaps: readonly Swap[]): Result<readonly Assignment[]> {
  const moved = new Map(swaps.flatMap((s) => s.moves).flatMap((m) => Array.from({ length: m.alight - m.board }, (_, i) => [`${m.allocationId}|${m.board + i}`, m.to] as const)));
  return validateAssignments(t, initialAssignments(t).map((a) => ({ ...a, resource: moved.get(`${a.allocationId}|${a.leg}`) ?? a.resource })));
}

export interface Stretch extends Interval { readonly resource: ResourceId; readonly own: boolean }
export interface Itinerary {
  readonly stretches: readonly Stretch[];
  /** The next time this rider changes berth, looking forward from the train's position. */
  readonly nextChange: { readonly at: number; readonly to: ResourceId } | null;
  /** The call at which they must be back in the berth on their ticket. */
  readonly returnAt: number | null;
}
/** One rider's journey, berth by berth. Contains nobody else's details. */
export function itineraryOf(t: Timeline, seats: readonly Assignment[], allocationId: string, fromLeg: number): Itinerary {
  const stretches: { board: number; alight: number; resource: ResourceId; own: boolean }[] = [];
  for (const { leg, resource } of seats.filter((a) => a.allocationId === allocationId).sort((a, b) => a.leg - b.leg)) {
    const last = stretches.at(-1);
    if (last && last.resource === resource) last.alight = leg + 1;
    else stretches.push({ board: leg, alight: leg + 1, resource, own: holderAt(t, resource, leg)?.id === allocationId });
  }
  const ahead = stretches.slice(1).filter((s) => s.board > fromLeg);
  return { stretches, nextChange: ahead[0] ? { at: ahead[0].board, to: ahead[0].resource } : null, returnAt: ahead.find((s) => s.own)?.board ?? null };
}
