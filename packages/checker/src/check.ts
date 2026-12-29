import type { Allocation, Bundle, MatchInput, Move, Swap, SwapRequest } from '@berthswap/domain';
import { checkParties } from './party.ts';
import { reader } from './read.ts';

/**
 * Second opinion on proposed swaps, worked out from the raw chart and requests.
 * It deliberately repeats rules instead of importing them, so one bug cannot hide in both places.
 * Returns the codes of everything wrong; an empty list means the swaps passed.
 */
export function check(input: MatchInput, swaps: readonly Swap[], bundles: readonly Bundle[] = []): string[] {
  const wrong = new Set<string>();
  const { chart, requests, blocks, now } = input;
  const seated = chart.allocations.filter((a) => a.status !== 'CANCELLED' && a.status !== 'PENDING');
  const { berthOf, kindOf, rankFor, mayTakePart, minutes, start, stretch, coachAllowed } = reader(input);

  /** Seats everyone leg by leg and looks for a berth or a rider used twice. */
  const replay = (where: (a: Allocation, leg: number) => string, code: string) => {
    const berths = new Map<string, Allocation[]>();
    const riders = new Set<string>();
    for (const a of seated) for (let leg = a.board; leg < a.alight; leg++) {
      const key = `${where(a, leg)}@${leg}`;
      berths.set(key, [...(berths.get(key) ?? []), a]);
      if (riders.has(`${a.holder}@${leg}`)) wrong.add(code);
      riders.add(`${a.holder}@${leg}`);
    }
    for (const group of berths.values())
      if (group.length > 1 && !(group.length === 2 && group.every((a) => a.status === 'RAC' && kindOf(a) === 'SIDE_LOWER'))) wrong.add(code);
    return new Set(berths.keys());
  };
  const before = replay(berthOf, 'CHART_DOUBLE_BOOKED');

  const newBerth = new Map<string, { to: string; board: number; alight: number }>();
  const busy = new Set<string>();
  const party = checkParties(input, swaps, bundles);
  party.wrong.forEach((w) => wrong.add(w));
  for (const [at, swap] of swaps.entries()) {
    const people: Allocation[] = [];
    const asked: { a: Allocation; r: SwapRequest; move: Move }[] = [];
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
      if (move.board < start(a) || move.alight > a.alight || (!input.lab?.partialJourneys && (move.board !== start(a) || move.alight !== a.alight))) wrong.add('JOURNEY_CHANGED');
      if (!mayTakePart(a)) wrong.add('NOT_ELIGIBLE');
      newBerth.set(a.id, move);

      const request = requests.find((r) => r.allocationId === a.id);
      if (!request || request.holder !== a.holder || request.expiresAt <= now) { wrong.add('NO_LIVE_REQUEST'); continue; }
      if (swap.requestRevisions[a.id] !== request.revision) wrong.add('STALE');
      earliest = Math.min(earliest, request.expiresAt);
      asked.push({ a, r: request, move });
    }
    const shared = asked.length ? stretch(asked) : null;
    shared?.wrong.forEach((w) => wrong.add(w));
    if (new Set(swap.moves.map((m) => `${m.board}-${m.alight}`)).size > 1) wrong.add('WINDOWS_DIFFER');
    if (shared && swap.partial === shared.whole) wrong.add('WRONG_LABEL');
    for (const { a, r: request, move } of asked) {
      if (move.board !== shared!.from || move.alight !== shared!.to) wrong.add('WRONG_WINDOW');
      if (move.handovers !== (a.alight > move.alight ? 2 : 1)) wrong.add('WRONG_HANDOVERS');
      const giver = seated.find((x) => berthOf(x) === move.to && x.board <= move.board && x.alight >= move.alight);
      if (giver && !coachAllowed(a, request, giver)) wrong.add('COACHES_DIFFER');
      const rank = rankFor(request, move.to, giver);
      // A member may move for no gain if they agreed to and the package really brings the party closer.
      const forParty = party.reunites.has(at) && request.partyMove !== undefined && giver !== undefined && request.partyMove.kinds.includes(kindOf(giver)!);
      if (forParty && (rank === Infinity || rank > request.currentRank || (rank === request.currentRank && !request.neutralHelper))) { if (move.gain !== 0) wrong.add('WRONG_GAIN'); continue; }
      if (rank === Infinity) { wrong.add('NOT_ACCEPTED'); continue; }
      const ranks = request.currentRank - rank;
      const gain = ranks > 0 && !shared!.whole ? Math.max(1, Math.floor((ranks * minutes(shared!.from, shared!.to)) / minutes(start(a), a.alight))) : ranks;
      if (gain !== move.gain) wrong.add('WRONG_GAIN');
      if (gain < 0 || (gain === 0 && !request.neutralHelper)) wrong.add('WORSE_OFF');
      if (gain > 0) someoneGains = true;
    }
    if (!someoneGains && !party.packaged.has(at)) wrong.add('NOBODY_GAINS');
    if (earliest !== Infinity && swap.expiresAt !== earliest) wrong.add('WRONG_EXPIRY');
    const given = swap.moves.map((m) => m.from);
    const taken = swap.moves.map((m) => m.to);
    if (new Set(taken).size !== taken.length) wrong.add('BERTH_TWICE');
    if (taken.some((b) => !given.includes(b))) wrong.add('BERTH_NOT_IN_SWAP');
    for (const p of people) for (const q of people) if (blocks.some(([x, y]) => x === p.holder && y === q.holder)) wrong.add('BLOCKED_PAIR');
  }

  // The whole train after every swap: nobody doubled, and exactly the same berths in use on every leg.
  const after = replay((a, leg) => { const m = newBerth.get(a.id); return m && leg >= m.board && leg < m.alight ? m.to : berthOf(a); }, 'TRAIN_DOUBLE_BOOKED');
  if (after.size !== before.size || [...after].some((k) => !before.has(k))) wrong.add('BERTHS_CHANGED');
  return [...wrong];
}
