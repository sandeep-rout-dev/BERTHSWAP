import type { Bundle, MatchInput, Swap } from '@berthswap/domain';
import { LAYOUTS } from '@berthswap/domain';

const LEVELS = ['SAME_BAY', 'NEAR', 'SAME_COACH', 'APART'];

/** Checks the rules for people travelling together, from the raw chart. */
export function checkParties({ chart, parties = [], blocks, fromLeg = 0 }: MatchInput, swaps: readonly Swap[], bundles: readonly Bundle[]) {
  const wrong = new Set<string>();
  const packaged = new Set<number>(), reunites = new Set<number>(), closer = new Set<string>();
  const partyOf = (id: string) => parties.find((p) => p.members.includes(id));
  const bay = (berth: string) => {
    const [coach, number] = berth.split('/').slice(1);
    const at = chart.coaches.findIndex((c) => c.physicalId === coach), c = chart.coaches[at];
    const spot = LAYOUTS.find((l) => l.id === c?.layoutId && l.revision === c.layoutRevision)?.berths.find((b) => String(b.number) === number);
    return spot ? at * 100 + spot.bay : NaN;
  };
  const describe = (bays: number[]) => {
    const spread = Math.max(...bays) - Math.min(...bays);
    const shared = bays.some((b, i) => bays.indexOf(b) !== i);
    return { worst: spread, level: spread === 0 ? 0 : spread === 1 && shared ? 1 : spread < 50 ? 2 : 3 };
  };

  for (const b of bundles) {
    const party = parties.find((p) => p.id === b.party);
    const mine = b.swaps.map((i) => swaps[i]);
    if (!party || !mine.length || mine.includes(undefined) || b.swaps.some((i) => packaged.has(i)) || bundles.filter((x) => x.party === b.party).length > 1) { wrong.add('BAD_BUNDLE'); continue; }
    b.swaps.forEach((i) => packaged.add(i));
    if (mine.length > 3) wrong.add('PARTY_TOO_MANY_SWAPS');
    const moves = mine.flatMap((s) => s!.moves);
    if (mine.some((s) => s!.partial || !s!.moves.some((m) => party.members.includes(m.allocationId)))) wrong.add('BAD_BUNDLE');
    if (moves.some((m) => { const p = partyOf(m.allocationId); return p && p !== party; })) wrong.add('PARTY_MIXED');
    if (blocks.some(([x, y]) => moves.some((m) => m.holder === x) && moves.some((m) => m.holder === y))) wrong.add('BLOCKED_PAIR');
    const people = party.members.map((id) => chart.allocations.find((a) => a.id === id)!);
    if (new Set(people.map((a) => `${Math.max(a.board, fromLeg)}-${a.alight}`)).size > 1) wrong.add('PARTY_JOURNEYS_DIFFER');
    const old = people.map((a) => bay(`x/${a.coachId}/${a.berthNumber}`));
    const now = people.map((a, i) => { const m = moves.find((x) => x.allocationId === a.id); return m ? bay(m.to) : old[i]!; });
    if ([...old, ...now].some(Number.isNaN)) { wrong.add('BAD_BUNDLE'); continue; }
    const [was, is] = [describe(old), describe(now)];
    const wish = (level: number) => { const i = party.goals.findIndex((g) => level <= LEVELS.indexOf(g)); return i < 0 ? party.goals.length : i; };
    if (is.worst > was.worst || wish(is.level) > wish(was.level)) wrong.add('PARTY_WORSE');
    if (party.locked.some(([x, y]) => now[party.members.indexOf(x)] !== now[party.members.indexOf(y)])) wrong.add('PARTY_LOCK_BROKEN');
    if (party.allOrNone && party.members.some((id) => !moves.some((m) => m.allocationId === id))) wrong.add('PARTY_BROKEN_UP');
    if (b.before.worst !== was.worst || b.after.worst !== is.worst || b.before.level !== LEVELS[was.level] || b.after.level !== LEVELS[is.level]) wrong.add('WRONG_GROUP_RESULT');
    if (wish(is.level) < wish(was.level)) { closer.add(party.id); b.swaps.forEach((i) => reunites.add(i)); }
    else if ((mine.length > 1 && !party.allOrNone) || !moves.some((m) => m.gain > 0)) wrong.add('PARTY_NO_BENEFIT');
  }
  swaps.forEach((s, i) => { if (!packaged.has(i) && s.moves.some((m) => partyOf(m.allocationId))) wrong.add('PARTY_NOT_BUNDLED'); });
  return { wrong, packaged, reunites, closer };
}
