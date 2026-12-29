import { buildTimeline, parseChart, resourceId, runId, type BerthKind, type LabFlags, type MatchInput, type SwapRequest } from '@berthswap/domain';
import type { Case } from './cases.ts';
import type { World } from './generate.ts';
import { createRng } from './rng.ts';

const HOUR = 3_600_000;
const KINDS: readonly BerthKind[] = ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'];

/** Turns a made-up world's wishes into requests. Half of those asking also have a second choice. */
export function worldMatchInput(world: World, { helperShare = 0, partialShare = 0, coachShare = 0, lab }: { helperShare?: number; partialShare?: number; coachShare?: number; lab?: LabFlags } = {}): MatchInput {
  const chart = parseChart(world.chart);
  if (!chart.ok) throw new Error('The demo world is not valid.');
  const rng = createRng(`${world.params.seed}:requests`);
  const other = createRng(`${world.params.seed}:part-journeys`); // separate, so switching this on changes nothing else
  const order = rng.shuffle(world.riders.map((_, i) => i));
  const requests = world.riders.flatMap((r, i): SwapRequest[] => {
    const second = rng.pick(KINDS.filter((k) => !r.acceptsKinds.includes(k)));
    const [hasSecond, helps] = [rng.chance(0.5), rng.chance(helperShare)];
    const currentRank = 2 + rng.int(3);
    const [splits, changes, minutes] = [other.chance(partialShare), other.chance(0.7) ? 2 as const : 1 as const, 60 * (1 + other.int(3))];
    const roams = other.chance(coachShare);
    const wishes = r.acceptsKinds.length > 0;
    if (!r.optedIn || (!wishes && !helps)) return [];
    return [{
      id: `req-${i + 1}`, allocationId: chart.value.allocations[i]!.id, holder: r.holder, sequence: order[i]!, revision: 1, expiresAt: HOUR, currentRank, neutralHelper: !wishes,
      options: wishes ? [{ rank: 0, kinds: r.acceptsKinds }, ...(hasSecond ? [{ rank: 1, kinds: [second] }] : [])] : [{ rank: currentRank, kinds: KINDS }],
      ...(roams && { maxCoaches: 1 + (i % 2) }),
      ...(splits && { partial: { maxHandovers: changes, minMinutes: minutes } }),
    }];
  });
  return { chart: chart.value, requests, blocks: [], now: 0, ...(lab && { lab }) };
}

/** The first chart of a written case, or null when that chart is meant to be refused. */
export function caseMatchInput(c: Case, { partial = false }: { partial?: boolean } = {}): MatchInput | null {
  const chart = parseChart(c.charts[0]!.chart);
  if (!chart.ok || !buildTimeline(chart.value).ok) return null;
  const berthOf = new Map(chart.value.allocations.map((a) => [a.holder.slice(6), resourceId(runId(chart.value.run), a.coachId!, a.berthNumber!)]));
  const requests = chart.value.allocations.flatMap((a, i): SwapRequest[] => {
    const resources = c.wants.filter(([who]) => `rider-${who}` === a.holder).map(([, target]) => berthOf.get(target)!);
    return resources.length ? [{ id: `req-${i + 1}`, allocationId: a.id, holder: a.holder, sequence: i, revision: 1, expiresAt: HOUR, currentRank: 1, neutralHelper: false, options: [{ rank: 0, resources }], ...(partial && { partial: { maxHandovers: 2 as const, minMinutes: 0 } }) }] : [];
  });
  return { chart: chart.value, requests, blocks: c.blocks.map(([a, b]) => [`rider-${a}`, `rider-${b}`] as const), now: 0, ...(partial && { lab: { partialJourneys: true } }) };
}
