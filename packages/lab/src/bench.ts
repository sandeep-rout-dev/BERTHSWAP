/** Compares the four pair-matching methods on made-up trains. Writes benchmarks/phase2.csv. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { check } from '@berthswap/checker';
import { METHODS, matchWith, type MethodName } from '@berthswap/engine';
import { DEFAULT_PARAMS, generateWorld, worldMatchInput, type SimParams } from '@berthswap/simulator';

const SEEDS = 30;
const settings = [8, 16, 32, 72, 144, 720].flatMap((riders) => (['BALANCED', 'MOSTLY_LOWER'] as const).flatMap((wishes) =>
  ([['FULL', 0.5], ['FULL', 1], ['MIXED', 1]] as const).map(([journeys, optIn]) => ({ riders, wishes, journeys, optIn }))));
const methods = Object.keys(METHODS) as MethodName[];
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const at = (v: number[], p: number) => [...v].sort((a, b) => a - b)[Math.max(0, Math.ceil(p * v.length) - 1)]!;

const rows = ['riders,wishes,journeys,opt_in,method,seeds,not_generated,mean_asking,mean_improved,min_improved,max_improved,mean_gain,ms_median,ms_p95,ms_max,checker_failures'];
let failures = 0;
for (const s of settings) {
  const inputs = [];
  let skipped = 0;
  for (let i = 0; i < SEEDS; i++) {
    // Mixed journeys leave gaps, so a coach that is exactly full by head count may not fit; one spare coach avoids that.
    const count = Math.ceil(s.riders / 72) + (s.journeys === 'MIXED' && s.riders >= 72 ? 1 : 0);
    const params: SimParams = { ...DEFAULT_PARAMS, ...s, seed: `phase2-${i}`, composition: [{ ...DEFAULT_PARAMS.composition[0]!, count }] };
    const world = generateWorld(params);
    if (world.ok) inputs.push(worldMatchInput(world.value)); else skipped++;
  }
  matchWith('GREEDY', inputs[0]!); // warm up
  for (const method of methods) {
    const [improved, gain, ms]: [number[], number[], number[]] = [[], [], []];
    let bad = 0;
    for (const input of inputs) {
      const start = performance.now();
      const r = matchWith(method, input);
      ms.push(performance.now() - start);
      if (!r.ok || check(input, r.value.swaps).length) { bad++; continue; }
      improved.push(r.value.improved); gain.push(r.value.totalGain);
    }
    failures += bad;
    rows.push([s.riders, s.wishes, s.journeys, s.optIn, method, inputs.length, skipped, mean(inputs.map((x) => x.requests.length)).toFixed(1), mean(improved).toFixed(1), Math.min(...improved), Math.max(...improved),
      mean(gain).toFixed(1), at(ms, 0.5).toFixed(2), at(ms, 0.95).toFixed(2), Math.max(...ms).toFixed(2), bad].join());
  }
}
const out = new URL('../../../benchmarks/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('phase2.csv', out), `${rows.join('\n')}\n`);
console.log(`Made-up data. ${settings.length} settings, ${SEEDS} seeds each, ${failures} checker failures. Wrote benchmarks/phase2.csv.`);
process.exitCode = failures ? 1 : 0;
