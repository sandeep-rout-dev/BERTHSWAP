import { LAYOUTS } from '@berthswap/domain';
import type { Allocation, MatchInput, SwapRequest } from '@berthswap/domain';

/** Works out berths, types and choices from the raw input, without any matching code. */
export function reader({ chart, fromLeg = 0, lab }: MatchInput) {
  const run = `${chart.run.serviceNumber}@${chart.run.originDate}#${chart.run.instance}`;
  const berthOf = (a: Allocation) => `${run}/${a.coachId}/${a.berthNumber}`;
  const kindOf = (a: Allocation) => {
    const coach = chart.coaches.find((c) => c.physicalId === a.coachId);
    const layout = LAYOUTS.find((l) => l.id === coach?.layoutId && l.revision === coach.layoutRevision && l.travelClass === coach.travelClass);
    return layout?.berths.find((b) => b.number === a.berthNumber)?.kind;
  };
  /** The asker's best rank for a berth, or Infinity if they never accepted it. */
  const rankFor = (request: SwapRequest, berth: string, giver: Allocation | undefined) => {
    const kind = giver && kindOf(giver);
    let rank = Infinity;
    for (const o of request.options) if ((kind && o.kinds?.includes(kind)) || o.resources?.includes(berth)) rank = Math.min(rank, o.rank);
    return rank;
  };
  const mayTakePart = (a: Allocation) => a.status === 'CONFIRMED' && a.quota === 'GENERAL' && a.dependant === 'NONE' && kindOf(a) !== undefined && a.alight > fromLeg &&
    !chart.route.calls[a.board]?.skipped && !chart.route.calls[a.alight]?.skipped;

  const clock = (call: number, which: 'arrival' | 'departure') => { const t = chart.route.calls[call]?.[which]; return t ? t.day * 1440 + t.minute : NaN; };
  const minutes = (from: number, to: number) => clock(to, 'arrival') - clock(from, 'departure');
  const start = (a: Allocation) => (a.board > fromLeg ? a.board : fromLeg);
  /**
   * The one stretch a set of riders may exchange, with everything wrong about it.
   * Written from the rules in ALGORITHM_DESIGN.md, not from the engine.
   */
  const stretch = (people: readonly { a: Allocation; r: SwapRequest }[]) => {
    const from = Math.max(...people.flatMap(({ a, r }) => [start(a), ...(r.within ? [r.within.board] : [])]));
    const to = Math.min(...people.flatMap(({ a, r }) => [a.alight, ...(r.within ? [r.within.alight] : [])]));
    const whole = people.every(({ a }) => start(a) === from && a.alight === to);
    const wrong: string[] = [];
    if (from >= to) wrong.push('NEVER_TOGETHER');
    else if (!whole) {
      const returning = people.filter(({ a }) => a.alight > to);
      if (!lab?.partialJourneys) wrong.push('JOURNEYS_DIFFER');
      if (people.some(({ r }) => !r.partial)) wrong.push('PART_JOURNEY_NOT_AGREED');
      if (returning.some(({ r }) => r.partial?.maxHandovers === 1)) wrong.push('TOO_MANY_CHANGES');
      if (minutes(from, to) < 45 || people.some(({ r }) => minutes(from, to) < (r.partial?.minMinutes ?? 0)) || (returning.length > 0 && minutes(to - 1, to) < 10)) wrong.push('TOO_SHORT');
    }
    return { from, to, whole, wrong };
  };
  const coachIndex = (a: Allocation) => chart.coaches.findIndex((c) => c.physicalId === a.coachId);
  const coachAllowed = (a: Allocation, r: SwapRequest, b: Allocation) => a.coachId === b.coachId || (lab?.crossCoach === true &&
    chart.coaches[coachIndex(a)]?.travelClass === chart.coaches[coachIndex(b)]?.travelClass && Math.abs(coachIndex(a) - coachIndex(b)) <= (r.maxCoaches ?? 0));
  return { berthOf, kindOf, rankFor, mayTakePart, minutes, start, stretch, coachAllowed };
}
