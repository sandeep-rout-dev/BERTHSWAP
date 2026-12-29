import type { Chart } from './chart.ts';
import { describeBerth, findLayout } from './layout.ts';
import { ok, problem, type Problem, type Result } from './result.ts';
import type { ResourceId } from './timeline.ts';

/** From closest to loosest. NEAR: at least two members share a bay and everyone is within one bay. */
export const PARTY_GOALS = ['SAME_BAY', 'NEAR', 'SAME_COACH'] as const;
export type PartyGoal = (typeof PARTY_GOALS)[number];
/** People travelling together. Joining is a separate, personal choice; nobody can accept a swap for another adult. */
export interface Party {
  readonly id: string; readonly members: readonly string[];
  /** What the party wants, best first. */
  readonly goals: readonly PartyGoal[];
  /** Pairs who must share a bay after any change. */
  readonly locked: readonly (readonly [string, string])[];
  /** Either every member changes berth or none does. */
  readonly allOrNone: boolean;
}

export function validateParties(chart: Chart, parties: readonly Party[]): Result<readonly Party[]> {
  const known = new Set(chart.allocations.map((a) => a.id));
  const used = new Set<string>(), names = new Set<string>();
  const problems: Problem[] = [];
  parties.forEach((p, i) => {
    const members = new Set(p.members);
    const fine = members.size >= 2 && members.size === p.members.length && p.members.every((m) => known.has(m) && !used.has(m)) && !names.has(p.id) &&
      p.goals.length > 0 && new Set(p.goals).size === p.goals.length && p.goals.every((g) => PARTY_GOALS.includes(g)) && p.locked.every(([a, b]) => a !== b && members.has(a) && members.has(b));
    if (!fine) problems.push(problem('BAD_PARTY', 'This party is not complete, or someone is in two parties.', `parties[${i}]`));
    names.add(p.id);
    p.members.forEach((m) => used.add(m));
  });
  return problems.length ? { ok: false, problems } : ok(parties);
}

/** Bay number counted along the train, so bays in different coaches are far apart. Null if the layout is unknown. */
export function bayPosition(chart: Chart, resource: ResourceId): number | null {
  const [, coachId, berth] = resource.split('/');
  const at = chart.coaches.findIndex((c) => c.physicalId === coachId);
  const layout = at < 0 ? null : findLayout(chart.coaches[at]!);
  const found = layout?.ok ? describeBerth(layout.value, Number(berth)) : null;
  return found?.ok ? at * 100 + found.value.bay : null;
}
export interface PartyShape { readonly level: PartyGoal | 'APART'; /** Bays between the two members furthest apart. */ readonly worst: number; readonly total: number }
export function partyShape(bays: readonly number[]): PartyShape {
  const worst = Math.max(...bays) - Math.min(...bays);
  let total = 0;
  for (const [i, a] of bays.entries()) for (const b of bays.slice(i + 1)) total += Math.abs(a - b);
  const level = worst === 0 ? 'SAME_BAY' : worst <= 1 && new Set(bays).size < bays.length ? 'NEAR' : worst < 50 ? 'SAME_COACH' : 'APART';
  return { level, worst, total };
}
/** Position of the best goal on the party's list that this seating meets; the list's length if none. */
export function goalMet(party: Party, level: PartyShape['level']): number {
  const rank = level === 'APART' ? PARTY_GOALS.length : PARTY_GOALS.indexOf(level);
  const at = party.goals.findIndex((g) => rank <= PARTY_GOALS.indexOf(g));
  return at < 0 ? party.goals.length : at;
}
