import { bayPosition, findLayout, goalMet, partyShape, type Bundle, type MatchInput, type Party, type PartyShape, type ResourceId, type Swap } from '@berthswap/domain';
import { resourceId, runId } from '@berthswap/domain';
import { MAX_LOOP, buildGraph, mayNotShare, proposeLoop, type Graph } from './graph.ts';

export const MAX_PACKAGE_LOOPS = 3;
export interface Package {
  readonly party: Party; readonly swaps: readonly Swap[];
  /** Everyone who changes berth. */
  readonly touched: readonly string[];
  readonly people: number; readonly reunites: boolean; readonly gain: number; readonly idle: number; readonly apart: number;
  readonly before: PartyShape; readonly after: PartyShape;
}
export interface PackageLimits { readonly maxSteps: number; readonly maxTries: number; readonly maxLength: number }
export const PACKAGE_LIMITS: PackageLimits = Object.freeze({ maxSteps: 60_000, maxTries: 60_000, maxLength: MAX_LOOP });

const ownBerths = ({ input: { chart } }: Graph) => new Map(chart.allocations.filter((a) => a.coachId !== null && a.berthNumber !== null).map((a) => [a.id, resourceId(runId(chart.run), a.coachId!, a.berthNumber!)]));

/** Every loop through one rider, shortest first. Stops, and says so, after `maxSteps`. */
export function loopsThrough(graph: Graph, start: string, maxSteps: number, party?: Party, maxLength = MAX_LOOP): { loops: Swap[]; complete: boolean } {
  const loops: Swap[] = [];
  let steps = 0;
  const walk = (path: string[], length: number): boolean => {
    for (const next of graph.arcs.get(path.at(-1)!)?.keys() ?? []) {
      if (++steps > maxSteps) return false;
      const theirs = graph.partyOf.get(next);
      const closing = path.length === length - 1;
      if (closing && !graph.arcs.get(next)!.has(start)) continue;
      if (path.includes(next) || (theirs && theirs !== party) || path.some((p) => mayNotShare(graph, graph.riders.get(p)!, graph.riders.get(next)!))) continue;
      if (closing) {
        const s = proposeLoop(graph, [...path, next], party);
        if (s.ok) loops.push(s.value);
      } else if (!walk([...path, next], length)) return false;
    }
    return true;
  };
  for (let length = 2; length <= maxLength; length++) if (!walk([start], length)) return { loops, complete: false };
  return { loops, complete: true };
}

/** Members who are not all on the same journey cannot be kept together leg by leg, so their party is left as it is. */
const sameJourney = (graph: Graph, party: Party) => {
  const { chart, fromLeg = 0 } = graph.input;
  const spans = party.members.map((m) => { const a = chart.allocations.find((x) => x.id === m)!; return `${Math.max(a.board, fromLeg)}-${a.alight}`; });
  return new Set(spans).size === 1;
};

/** Bay of every berth that could be involved, worked out once. */
const bayTable = (graph: Graph, own: ReadonlyMap<string, ResourceId>) => new Map([...own.values()].map((r) => [r, bayPosition(graph.input.chart, r)]));

function judge(graph: Graph, party: Party, swaps: readonly Swap[], own: ReadonlyMap<string, ResourceId>, bayOf: ReadonlyMap<ResourceId, number | null>): Package | null {
  const moves = swaps.flatMap((s) => s.moves);
  const to = new Map(moves.map((m) => [m.allocationId, m.to]));
  const bays = (after: boolean) => party.members.map((m) => { const r = (after && to.get(m)) || own.get(m); return r === undefined ? null : bayOf.get(r) ?? null; });
  const [was, is] = [bays(false), bays(true)];
  if ([...was, ...is].includes(null)) return null;
  const [before, after] = [partyShape(was as number[]), partyShape(is as number[])];
  const [metBefore, metAfter] = [goalMet(party, before.level), goalMet(party, after.level)];
  if (after.worst > before.worst || metAfter > metBefore) return null;
  if (party.locked.some(([a, b]) => is[party.members.indexOf(a)] !== is[party.members.indexOf(b)])) return null;
  if (party.allOrNone && party.members.some((m) => !to.has(m))) return null;
  const reunites = metAfter < metBefore;
  if (!reunites) {
    if (swaps.length > 1 && !party.allOrNone) return null;
    const personal = moves.every((m) => { const s = swaps.find((x) => x.moves.includes(m))!; return !graph.arcs.get(m.allocationId)!.get(s.participants[(s.participants.indexOf(m.allocationId) + 1) % s.participants.length]!)!.forParty; });
    if (!personal || !moves.some((m) => m.gain > 0)) return null;
  }
  const touched = moves.map((m) => m.allocationId);
  const riders = touched.map((id) => graph.riders.get(id)!);
  if (new Set(touched).size !== touched.length || riders.some((a, i) => riders.slice(i + 1).some((b) => mayNotShare(graph, a, b)))) return null;
  const better = new Set([...moves.filter((m) => m.gain > 0).map((m) => m.allocationId), ...(reunites ? party.members : [])]);
  return { party, swaps, touched, people: better.size, reunites, gain: moves.reduce((t, m) => t + m.gain, 0), idle: moves.length - moves.filter((m) => m.gain > 0).length, apart: Math.min(99, after.worst) * 10 + Math.min(9, after.total), before, after };
}

/**
 * Every package for one party: up to three loops that happen together. At most one package per party is ever chosen.
 * Small parties are searched fully. When there are too many combinations, only promising ones are tried and `complete` is false.
 */
export function packagesFor(graph: Graph, party: Party, options: Partial<PackageLimits> = {}): { packages: Package[]; complete: boolean } {
  const limits = { ...PACKAGE_LIMITS, ...options };
  if (!sameJourney(graph, party)) return { packages: [], complete: true };
  const own = ownBerths(graph);
  const bayOf = bayTable(graph, own);
  const live = party.members.filter((m) => graph.riders.has(m));
  let complete = true;
  const through = new Map(live.map((m) => { const r = loopsThrough(graph, m, limits.maxSteps, party, limits.maxLength); complete &&= r.complete; return [m, r.loops] as const; }));
  const best = new Map<string, Package>();
  const keep = (swaps: Swap[]) => {
    const p = judge(graph, party, swaps, own, bayOf);
    if (!p) return;
    const key = [...p.touched].sort().join();
    const old = best.get(key);
    const value = (x: Package) => [x.people, Number(x.reunites), x.gain, -x.idle, -x.apart];
    if (!old || value(p).map((v, i) => v - value(old)[i]!).find((d) => d !== 0)! > 0) best.set(key, p);
  };
  let tries = 0;
  /** Decides each member in turn: stay, or join one of the loops offered. */
  const combine = (offered: ReadonlyMap<string, readonly Swap[]>, mayStay: (m: string) => boolean, most: number) => {
    const go = (at: number, chosen: Swap[], used: ReadonlySet<string>, stay: ReadonlySet<string>): boolean => {
      while (at < live.length && used.has(live[at]!)) at++;
      if (++tries > most) return false;
      if (at === live.length) { if (chosen.length) keep(chosen); return true; }
      const m = live[at]!;
      if (mayStay(m) && !go(at + 1, chosen, used, new Set([...stay, m]))) return false;
      if (chosen.length < MAX_PACKAGE_LOOPS) for (const s of offered.get(m)!) {
        if (s.participants.some((p) => used.has(p) || stay.has(p))) continue;
        if (!go(at + 1, [...chosen, s], new Set([...used, ...s.participants]), stay)) return false;
      }
      return true;
    };
    return go(0, [], new Set(), new Set());
  };

  const combinations = [...through.values()].reduce((t, l) => t * (l.length + 1), 1);
  // Most combinations clash early, so the real work is far smaller than this product. Try unless it is hopeless.
  if (combinations <= limits.maxTries * 100 && combine(through, () => true, limits.maxTries)) return { packages: [...best.values()], complete };

  complete = false;
  for (const loops of through.values()) for (const s of loops) keep([s]);
  const good = (s: Swap) => s.moves.filter((m) => m.gain > 0).length * 100 - s.moves.length;
  const bays = [...new Set([...through.values()].flat().flatMap((s) => s.moves.map((m) => bayOf.get(m.to)!)))].sort((a, b) => a - b);
  for (const width of [0, 1]) for (const bay of bays) {
    const inside = (r: ResourceId | undefined) => { const b = r === undefined ? null : bayOf.get(r) ?? null; return b !== null && b >= bay && b <= bay + width; };
    if (party.members.some((m) => !through.has(m) && !inside(own.get(m)))) continue;
    const offered = new Map([...through].map(([m, loops]) => [m, loops.filter((s) => s.moves.every((x) => !party.members.includes(x.allocationId) || inside(x.to))).sort((a, b) => good(b) - good(a)).slice(0, 24)]));
    tries = 0;
    combine(offered, (m) => inside(own.get(m)), limits.maxTries / 40);
  }
  return { packages: [...best.values()], complete };
}

export const bundleOf = (p: Package, swaps: readonly number[]): Bundle => ({ party: p.party.id, swaps, before: { level: p.before.level, worst: p.before.worst }, after: { level: p.after.level, worst: p.after.worst } });

export type GroupAnswer =
  | { readonly state: 'ALREADY_TOGETHER' }
  | { readonly state: 'POSSIBLE'; readonly level: string }
  /** IMPOSSIBLE covers loops of up to four and packages of up to three loops, which are the current limits. */
  | { readonly state: 'IMPOSSIBLE'; readonly reason: 'TOO_LARGE_FOR_A_BAY' | 'DIFFERENT_JOURNEYS' | 'NOT_ENOUGH_WILLING'; readonly text: string }
  | { readonly state: 'NOT_FOUND'; readonly text: string };
/** Tells a party whether anything can bring it closer, and if not, why. Names nobody. */
export function groupAnswer(input: MatchInput, partyId: string): GroupAnswer {
  const g = buildGraph(input);
  const party = input.parties?.find((p) => p.id === partyId);
  if (!g.ok || !party) return { state: 'NOT_FOUND', text: 'This is not available.' };
  const own = ownBerths(g.value);
  const bays = party.members.map((m) => { const r = own.get(m); return r === undefined ? null : bayPosition(input.chart, r); });
  if (!bays.includes(null) && goalMet(party, partyShape(bays as number[]).level) === 0) return { state: 'ALREADY_TOGETHER' };
  if (!sameJourney(g.value, party)) return { state: 'IMPOSSIBLE', reason: 'DIFFERENT_JOURNEYS', text: 'Your party’s journeys differ, so we cannot keep you together the whole way.' };
  const { packages, complete } = packagesFor(g.value, party);
  const options = packages.filter((p) => p.reunites).sort((a, b) => goalMet(party, a.after.level) - goalMet(party, b.after.level));
  if (options[0]) return { state: 'POSSIBLE', level: options[0].after.level };
  const coach = input.chart.coaches.find((c) => c.physicalId === input.chart.allocations.find((a) => a.id === party.members[0])!.coachId);
  const layout = coach && findLayout(coach);
  const largest = layout?.ok ? Math.max(...[...Map.groupBy(layout.value.berths, (b) => b.bay).values()].map((b) => b.length)) : 0;
  if (party.goals[0] === 'SAME_BAY' && party.members.length > largest) return { state: 'IMPOSSIBLE', reason: 'TOO_LARGE_FOR_A_BAY', text: `A bay here has ${largest} berths, so a party of ${party.members.length} cannot share one.` };
  if (!complete) return { state: 'NOT_FOUND', text: 'We did not find a way to bring you closer, but the search was not finished.' };
  return { state: 'IMPOSSIBLE', reason: 'NOT_ENOUGH_WILLING', text: 'No set of willing swaps, of the sizes we allow, would bring you closer right now.' };
}
