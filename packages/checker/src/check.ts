import { LAYOUTS } from '@berthswap/domain';
import type { Allocation, MatchInput, Swap } from '@berthswap/domain';

/**
 * Second opinion on proposed swaps, worked out from the raw chart and requests.
 * It deliberately repeats rules instead of importing them, so one bug cannot hide in both places.
 * Returns the codes of everything wrong; an empty list means the swaps passed.
 */
export function check(input: MatchInput, swaps: readonly Swap[]): string[] {
  const wrong = new Set<string>();
  const { chart, requests, blocks, now } = input;
  const run = `${chart.run.serviceNumber}@${chart.run.originDate}#${chart.run.instance}`;
  const seated = chart.allocations.filter((a) => a.status !== 'CANCELLED' && a.status !== 'PENDING');
  const berthOf = (a: Allocation) => `${run}/${a.coachId}/${a.berthNumber}`;
  const kindOf = (a: Allocation) => {
    const coach = chart.coaches.find((c) => c.physicalId === a.coachId);
    const layout = LAYOUTS.find((l) => l.id === coach?.layoutId && l.revision === coach.layoutRevision && l.travelClass === coach.travelClass);
    return layout?.berths.find((b) => b.number === a.berthNumber)?.kind;
  };

  /** Seats everyone leg by leg and looks for a berth or a rider used twice. */
  const replay = (where: (a: Allocation) => string, code: string) => {
    const berths = new Map<string, Allocation[]>();
    const riders = new Set<string>();
    for (const a of seated) for (let leg = a.board; leg < a.alight; leg++) {
      const key = `${where(a)}@${leg}`;
      berths.set(key, [...(berths.get(key) ?? []), a]);
      if (riders.has(`${a.holder}@${leg}`)) wrong.add(code);
      riders.add(`${a.holder}@${leg}`);
    }
    for (const group of berths.values())
      if (group.length > 1 && !(group.length === 2 && group.every((a) => a.status === 'RAC' && kindOf(a) === 'SIDE_LOWER'))) wrong.add(code);
    return new Set(berths.keys());
  };
  const before = replay(berthOf, 'CHART_DOUBLE_BOOKED');

  const newBerth = new Map<string, string>();
  const busy = new Set<string>();
  for (const swap of swaps) {
    const people: Allocation[] = [];
    if (swap.participants.length < 2 || swap.participants.length > 4) wrong.add('BAD_SIZE');
    if (swap.moves.length !== swap.participants.length || !swap.participants.every((id) => swap.moves.some((m) => m.allocationId === id))) wrong.add('MOVES_INCOMPLETE');
    if (swap.chartRevision !== chart.sourceRevision) wrong.add('STALE');
    let someoneGains = false;
    let earliest = Infinity;
    for (const move of swap.moves) {
      const a = chart.allocations.find((x) => x.id === move.allocationId);
      if (!a) { wrong.add('UNKNOWN_BOOKING'); continue; }
      people.push(a);
      if (a.holder !== move.holder) wrong.add('WRONG_RIDER');
      if (busy.has(a.holder)) wrong.add('RIDER_REPEATED');
      busy.add(a.holder);
      if (berthOf(a) !== move.from) wrong.add('WRONG_START');
      if (a.board !== move.board || a.alight !== move.alight) wrong.add('JOURNEY_CHANGED');
      if (a.status !== 'CONFIRMED' || a.quota !== 'GENERAL' || a.dependant !== 'NONE' || !kindOf(a)) wrong.add('NOT_ELIGIBLE');
      newBerth.set(a.id, move.to);

      const request = requests.find((r) => r.allocationId === a.id);
      if (!request || request.holder !== a.holder || request.expiresAt <= now) { wrong.add('NO_LIVE_REQUEST'); continue; }
      if (swap.requestRevisions[a.id] !== request.revision) wrong.add('STALE');
      earliest = Math.min(earliest, request.expiresAt);
      const giver = seated.find((x) => berthOf(x) === move.to && x.board === a.board && x.alight === a.alight);
      const kind = giver && kindOf(giver);
      let rank = Infinity;
      for (const o of request.options) if ((kind && o.kinds?.includes(kind)) || o.resources?.includes(move.to)) rank = Math.min(rank, o.rank);
      if (rank === Infinity) { wrong.add('NOT_ACCEPTED'); continue; }
      const gain = request.currentRank - rank;
      if (gain !== move.gain) wrong.add('WRONG_GAIN');
      if (gain < 0 || (gain === 0 && !request.neutralHelper)) wrong.add('WORSE_OFF');
      if (gain > 0) someoneGains = true;
    }
    if (!someoneGains) wrong.add('NOBODY_GAINS');
    if (earliest !== Infinity && swap.expiresAt !== earliest) wrong.add('WRONG_EXPIRY');
    if (new Set(people.map((a) => `${a.board}-${a.alight}`)).size > 1) wrong.add('JOURNEYS_DIFFER');
    if (new Set(people.map((a) => a.coachId)).size > 1) wrong.add('COACHES_DIFFER');
    const given = swap.moves.map((m) => m.from);
    const taken = swap.moves.map((m) => m.to);
    if (new Set(taken).size !== taken.length) wrong.add('BERTH_TWICE');
    if (taken.some((b) => !given.includes(b))) wrong.add('BERTH_NOT_IN_SWAP');
    for (const p of people) for (const q of people) if (blocks.some(([x, y]) => x === p.holder && y === q.holder)) wrong.add('BLOCKED_PAIR');
  }

  // The whole train after every swap: nobody doubled, and exactly the same berths in use.
  const after = replay((a) => newBerth.get(a.id) ?? berthOf(a), 'TRAIN_DOUBLE_BOOKED');
  if (after.size !== before.size || [...after].some((k) => !before.has(k))) wrong.add('BERTHS_CHANGED');
  return [...wrong];
}
