/**
 * Whole-coach choice against simpler methods. Writes benchmarks/phase4.csv (quality) and phase4-time.csv (speed).
 * Quality runs in four processes. Speed runs afterwards, alone, so other work does not distort it.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { check } from '@berthswap/checker';
import { matchBest, matchWith } from '@berthswap/engine';
import { DEFAULT_PARAMS, generateWorld, worldMatchInput } from '@berthswap/simulator';

const WORKERS = 4;
interface Setting { riders: number; wishes: 'BALANCED' | 'MOSTLY_LOWER'; journeys: 'FULL' | 'MIXED'; optIn: number; seeds: number }
const both = ['BALANCED', 'MOSTLY_LOWER'] as const;
const settings: Setting[] = [
  ...[16, 32, 72].flatMap((riders) => both.flatMap((wishes) => ([['FULL', 0.25], ['FULL', 0.5], ['FULL', 1], ['MIXED', 1]] as const).map(([journeys, optIn]) => ({ riders, wishes, journeys, optIn, seeds: 30 })))),
  ...both.map((wishes) => ({ riders: 720, wishes, journeys: 'FULL' as const, optIn: 0.5, seeds: 30 })),
];
const METHODS = ['first_come', 'greedy', 'best_pairs', 'best_3', 'best_4'] as const;

function inputFor(s: Setting, k: number) {
  const count = Math.ceil(s.riders / 72) + (s.journeys === 'MIXED' && s.riders >= 72 ? 1 : 0);
  const { seeds: _s, ...rest } = s;
  const world = generateWorld({ ...DEFAULT_PARAMS, ...rest, seed: `phase4-${k}`, composition: [{ ...DEFAULT_PARAMS.composition[0]!, count }] });
  if (!world.ok) throw new Error(world.problems[0]!.message);
  return worldMatchInput(world.value);
}

interface Row { setting: number; asking: number; improved: number[]; gain: number[]; ceiling: number; bound: number; proven: boolean; full: boolean; bad: number }
function quality(setting: number, k: number): Row {
  const input = inputFor(settings[setting]!, k);
  const simple = (['FIRST_COME', 'GREEDY'] as const).map((m) => matchWith(m, input));
  const best = [2, 3, 4].map((maxLength) => matchBest(input, { maxLength }));
  const results = [...simple, ...best].map((r) => { if (!r.ok) throw new Error('refused'); return r.value; });
  const top = best[2]!;
  if (!top.ok) throw new Error('refused');
  return {
    setting, asking: input.requests.length, improved: results.map((r) => ('score' in r ? r.score.improved : r.improved)), gain: results.map((r) => ('score' in r ? r.score.totalGain : r.totalGain)),
    ceiling: top.value.ceiling, bound: top.value.bound, proven: top.value.primaryProven, full: top.value.fullyProven, bad: results.filter((r) => check(input, r.swaps).length).length,
  };
}

const worker = process.argv[2] === 'worker' ? Number(process.argv[3]) : null;
if (worker !== null) {
  let n = 0;
  settings.forEach((s, i) => { for (let k = 0; k < s.seeds; k++) if (n++ % WORKERS === worker) console.log(JSON.stringify(quality(i, k))); });
} else {
  const parts = await Promise.all(Array.from({ length: WORKERS }, (_, w) => new Promise<string>((done, stop) => {
    const p = spawn(process.execPath, [fileURLToPath(import.meta.url), 'worker', String(w)], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('close', (code) => (code ? stop(new Error(`A worker stopped with code ${code}.`)) : done(out)));
  })));
  const all = parts.join('').trim().split('\n').map((l) => JSON.parse(l) as Row);
  const mean = (v: number[]) => (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1);
  const rows = [`riders,wishes,journeys,opt_in,seeds,mean_asking,${METHODS.map((m) => `improved_${m}`).join()},ceiling,${METHODS.map((m) => `gain_${m}`).join()},seeds_best4_beats_best_pairs,seeds_best4_beats_greedy,riders_proved,all_goals_proved,largest_gap,checker_failures`];
  settings.forEach((s, i) => {
    const r = all.filter((x) => x.setting === i);
    rows.push([s.riders, s.wishes, s.journeys, s.optIn, r.length, mean(r.map((x) => x.asking)), ...METHODS.map((_, m) => mean(r.map((x) => x.improved[m]!))), mean(r.map((x) => x.ceiling)), ...METHODS.map((_, m) => mean(r.map((x) => x.gain[m]!))),
      r.filter((x) => x.improved[4]! > x.improved[2]!).length, r.filter((x) => x.improved[4]! > x.improved[1]!).length, r.filter((x) => x.proven).length, r.filter((x) => x.full).length, Math.max(...r.map((x) => x.bound - x.improved[4]!)), r.reduce((t, x) => t + x.bad, 0)].join());
  });
  const out = new URL('../../../benchmarks/', import.meta.url);
  mkdirSync(out, { recursive: true });
  writeFileSync(new URL('phase4.csv', out), `${rows.join('\n')}\n`);

  const at = (v: number[], p: number) => [...v].sort((a, b) => a - b)[Math.max(0, Math.ceil(p * v.length) - 1)]!.toFixed(0);
  const times = ['riders,wishes,journeys,opt_in,seeds,budget_ms,ms_median,ms_p95,ms_max,over_budget'];
  for (const [riders, optIn, seeds, budget] of [[72, 0.5, 30, 1000], [72, 1, 30, 1000], [720, 0.5, 10, 5000], [720, 1, 6, 5000]] as const) for (const wishes of both) {
    const s: Setting = { riders, wishes, journeys: 'FULL', optIn, seeds };
    const ms: number[] = [];
    matchBest(inputFor(s, 999)); // warm up
    for (let k = 0; k < seeds; k++) { const input = inputFor(s, k); const start = performance.now(); matchBest(input); ms.push(performance.now() - start); }
    times.push([riders, wishes, 'FULL', optIn, seeds, budget, at(ms, 0.5), at(ms, 0.95), at(ms, 1), ms.filter((m) => m > budget).length].join());
  }
  writeFileSync(new URL('phase4-time.csv', out), `${times.join('\n')}\n`);
  const bad = all.reduce((t, x) => t + x.bad, 0);
  console.log(`Made-up data. ${all.length} trains, ${bad} checker failures. Wrote benchmarks/phase4.csv and phase4-time.csv.`);
  process.exitCode = bad ? 1 : 0;
}
