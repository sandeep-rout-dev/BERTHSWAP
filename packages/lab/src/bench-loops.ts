/** Counts and times loops of two, three and four on made-up trains. Writes benchmarks/phase3.csv. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { check } from '@berthswap/checker';
import { DEFAULT_LIMITS, buildGraph, findLoops, proposeLoop } from '@berthswap/engine';
import { DEFAULT_PARAMS, generateWorld, worldMatchInput } from '@berthswap/simulator';

const SEEDS = 30;
const settings = [8, 16, 32, 72, 144, 720].flatMap((riders) => (['BALANCED', 'MOSTLY_LOWER'] as const).flatMap((wishes) =>
  ([['FULL', 0.25], ['FULL', 0.5], ['FULL', 1], ['MIXED', 1]] as const).map(([journeys, optIn]) => ({ riders, wishes, journeys, optIn }))));
const mean = (v: number[]) => (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1);
const at = (v: number[], p: number) => [...v].sort((a, b) => a - b)[Math.max(0, Math.ceil(p * v.length) - 1)]!;

const rows = ['riders,wishes,journeys,opt_in,seeds,not_generated,mean_asking,mean_in_groups,median_pairs,median_threes,median_fours,max_loops,reach_pairs,reach_up_to_3,reach_up_to_4,truncated_seeds,ms_median,ms_p95,ms_max,checked,checker_failures'];
let failures = 0;
for (const s of settings) {
  const count = Math.ceil(s.riders / 72) + (s.journeys === 'MIXED' && s.riders >= 72 ? 1 : 0);
  const [asking, inGroups, ms, total]: [number[], number[], number[], number[]] = [[], [], [], []];
  const found: number[][] = [[], [], []];
  const reach: number[][] = [[], [], []];
  let [skipped, truncated, checked, bad] = [0, 0, 0, 0];
  for (let i = 0; i < SEEDS; i++) {
    const world = generateWorld({ ...DEFAULT_PARAMS, ...s, seed: `phase3-${i}`, composition: [{ ...DEFAULT_PARAMS.composition[0]!, count }] });
    if (!world.ok) { skipped++; continue; }
    const input = worldMatchInput(world.value);
    const graph = buildGraph(input);
    if (!graph.ok) { bad++; continue; }
    if (!ms.length) findLoops(graph.value); // warm up
    const start = performance.now();
    const r = findLoops(graph.value);
    ms.push(performance.now() - start);
    asking.push(input.requests.length); inGroups.push(r.ridersInGroups); total.push(r.loops.length);
    if (!r.complete) truncated++;
    r.byLength.forEach((l, k) => found[k]!.push(l.found));
    const seen = new Set<string>();
    for (let k = 0, at2 = 0; k < 3; k++) { for (const end = at2 + r.byLength[k]!.found; at2 < end; at2++) for (const id of r.loops[at2]!) seen.add(id); reach[k]!.push(seen.size); }
    for (let k = 0; k < r.loops.length; k += Math.ceil(r.loops.length / 20)) { checked++; const p = proposeLoop(graph.value, r.loops[k]!); if (!p.ok || check(input, [p.value]).length) bad++; }
  }
  failures += bad;
  rows.push([s.riders, s.wishes, s.journeys, s.optIn, ms.length, skipped, mean(asking), mean(inGroups), ...found.map((f) => at(f, 0.5)), Math.max(...total), ...reach.map(mean), truncated, ...[0.5, 0.95, 1].map((p) => at(ms, p).toFixed(2)), checked, bad].join());
}
const out = new URL('../../../benchmarks/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('phase3.csv', out), `${rows.join('\n')}\n`);
console.log(`Made-up data. ${settings.length} settings, ${SEEDS} seeds each, limit ${DEFAULT_LIMITS.maxLoopsPerGroup} loops per group, ${failures} failures. Wrote benchmarks/phase3.csv.`);
process.exitCode = failures ? 1 : 0;
