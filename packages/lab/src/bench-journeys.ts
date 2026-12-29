/**
 * Riders with different journeys: normal rules, the part-journey experiment, and what goes wrong without journey checks.
 * Writes benchmarks/phase5.csv.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { check } from '@berthswap/checker';
import { applySwaps, buildTimeline, type MatchInput, type Swap } from '@berthswap/domain';
import { matchBest, type BestResult } from '@berthswap/engine';
import { DEFAULT_PARAMS, generateWorld, worldMatchInput } from '@berthswap/simulator';

const SEEDS = 30;
const mean = (v: number[]) => (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1);
const at = (v: number[], p: number) => [...v].sort((a, b) => a - b)[Math.max(0, Math.ceil(p * v.length) - 1)]!.toFixed(0);

/**
 * The mistake this phase exists to prevent: swap anyone whose journeys overlap at all, and let each keep the new berth to the end.
 * Riders are paired greedily by berth type, then the result is seated on the real train.
 */
function overlapOnly(input: MatchInput): { swaps: number; clashes: number; stranded: number } {
  const asPlanned = matchBest({ ...input, requests: input.requests.map((r) => ({ ...r, partial: { maxHandovers: 2, minMinutes: 0 } })), lab: { partialJourneys: true } }, { maxLength: 2 });
  const t = buildTimeline(input.chart);
  if (!asPlanned.ok || !t.ok) throw new Error('refused');
  const journey = new Map(input.chart.allocations.map((a) => [a.id, a]));
  let clashes = 0, stranded = 0;
  for (const s of asPlanned.value.swaps) {
    const careless: Swap = { ...s, moves: s.moves.map((m) => { const a = journey.get(m.allocationId)!; return { ...m, board: a.board, alight: a.alight }; }) };
    const r = applySwaps(t.value, [careless]);
    if (r.ok) continue;
    if (r.problems.some((p) => p.code === 'BERTH_OVERLAP')) clashes++; else stranded++;
  }
  return { swaps: asPlanned.value.swaps.length, clashes, stranded };
}

const rows = ['riders,journeys,wishes,seeds,mean_asking,improved_normal,improved_part_30,improved_part_100,swaps_part_100,part_swaps_100,go_back_100,changes_normal,changes_part_100,careless_swaps,careless_double_booked,careless_unbooked_berth,riders_proved_100,ms_median_100,ms_p95_100,ms_max_100,checker_failures'];
let failures = 0;
for (const riders of [32, 72, 144]) for (const journeys of ['MIXED', 'SHORT'] as const) for (const wishes of ['BALANCED', 'MOSTLY_LOWER'] as const) {
  const cols: Record<string, number[]> = {};
  const add = (k: string, v: number) => (cols[k] ??= []).push(v);
  let bad = 0, proved = 0;
  for (let k = 0; k < SEEDS; k++) {
    const count = Math.ceil(riders / 72) + (journeys === 'MIXED' && riders >= 72 ? 1 : 0);
    const world = generateWorld({ ...DEFAULT_PARAMS, seed: `phase5-${k}`, riders, journeys, wishes, optIn: 1, stations: 8, composition: [{ ...DEFAULT_PARAMS.composition[0]!, count }] });
    if (!world.ok) throw new Error(world.problems[0]!.message);
    const solve = (share: number | null): [MatchInput, BestResult, number] => {
      const input = worldMatchInput(world.value, share === null ? {} : { partialShare: share, lab: { partialJourneys: true } });
      const start = performance.now();
      const r = matchBest(input);
      const ms = performance.now() - start;
      if (!r.ok) throw new Error('refused');
      const t = buildTimeline(input.chart);
      if (check(input, r.value.swaps).length || !t.ok || !applySwaps(t.value, r.value.swaps).ok) bad++;
      return [input, r.value, ms];
    };
    const [input, normal] = solve(null);
    const [, some] = solve(0.3);
    const [, all, ms] = solve(1);
    const careless = overlapOnly(input);
    add('asking', input.requests.length); add('normal', normal.score.improved); add('some', some.score.improved); add('all', all.score.improved);
    add('swaps', all.swaps.length); add('part', all.swaps.filter((s) => s.partial).length); add('back', all.swaps.flatMap((s) => s.moves).filter((m) => m.handovers === 2).length);
    add('changesNormal', normal.score.moves); add('changes', all.score.moves); add('careless', careless.swaps); add('clashes', careless.clashes); add('stranded', careless.stranded); add('ms', ms);
    if (all.primaryProven) proved++;
  }
  failures += bad;
  rows.push([riders, journeys, wishes, SEEDS, ...['asking', 'normal', 'some', 'all', 'swaps', 'part', 'back', 'changesNormal', 'changes', 'careless', 'clashes', 'stranded'].map((c) => mean(cols[c]!)), proved, at(cols['ms']!, 0.5), at(cols['ms']!, 0.95), at(cols['ms']!, 1), bad].join());
}
const out = new URL('../../../benchmarks/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('phase5.csv', out), `${rows.join('\n')}\n`);
console.log(`Made-up data. ${rows.length - 1} settings, ${SEEDS} seeds each, ${failures} checker failures. Wrote benchmarks/phase5.csv.`);
process.exitCode = failures ? 1 : 0;
