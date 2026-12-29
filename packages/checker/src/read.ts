import { LAYOUTS } from '@berthswap/domain';
import type { Allocation, MatchInput, SwapRequest } from '@berthswap/domain';

/** Works out berths, types and choices from the raw input, without any matching code. */
export function reader({ chart }: MatchInput) {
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
  const mayTakePart = (a: Allocation) => a.status === 'CONFIRMED' && a.quota === 'GENERAL' && a.dependant === 'NONE' && kindOf(a) !== undefined;
  return { berthOf, kindOf, rankFor, mayTakePart };
}
