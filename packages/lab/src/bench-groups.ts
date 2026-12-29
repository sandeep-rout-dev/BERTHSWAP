/** Families, and who gets helped. Writes benchmarks/phase6.csv. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { check } from '@berthswap/checker';
import { auditOutcome, groupAnswer, matchBest, matchWith } from '@berthswap/engine';
import { DEFAULT_PARAMS, generateWorld, worldMatchInput } from '@berthswap/simulator';

const SEEDS = 30;
const mean = (v: number[]) => (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1);
const at = (v: number[], p: number) => [...v].sort((a, b) => a - b)[Math.max(0, Math.ceil(p * v.length) - 1)]!.toFixed(0);
const rows = ['riders,opt_in,wishes,seeds,parties,parties_apart,could_be_closer,brought_closer,improved_as_individuals,improved_with_families,berth_gain_individuals,berth_gain_families,packages_fully_searched,riders_proved,ms_median,ms_p95,ms_max,gap_first_come,gap_best,checker_failures'];
let failures = 0;
for (const riders of [32, 72]) for (const optIn of [0.5, 1]) for (const wishes of ['BALANCED', 'MOSTLY_LOWER'] as const) {
  const c: Record<string, number[]> = {};
  const add = (k: string, v: number) => (c[k] ??= []).push(v);
  const total = { first: new Map<string, [number, number]>(), best: new Map<string, [number, number]>() };
  let bad = 0;
  for (let k = 0; k < SEEDS; k++) {
    const world = generateWorld({ ...DEFAULT_PARAMS, seed: `phase6-${k}`, riders, optIn, wishes, journeys: 'FULL', groupShare: 0.5 });
    if (!world.ok) throw new Error(world.problems[0]!.message);
    const alone = worldMatchInput(world.value), together = worldMatchInput(world.value, { families: true });
    const start = performance.now();
    const f = matchBest(together);
    add('ms', performance.now() - start);
    const s = matchBest(alone), first = matchWith('FIRST_COME', alone);
    if (!f.ok || !s.ok || !first.ok) throw new Error('refused');
    if (check(together, f.value.swaps, f.value.bundles).length || check(alone, s.value.swaps).length) bad++;
    const answers = together.parties!.map((p) => groupAnswer(together, p.id).state);
    add('parties', answers.length); add('apart', answers.filter((a) => a !== 'ALREADY_TOGETHER').length); add('could', answers.filter((a) => a === 'POSSIBLE').length); add('closer', f.value.score.groups);
    add('alone', s.value.score.improved); add('families', f.value.score.improved); add('gainAlone', s.value.score.totalGain); add('gainFamilies', f.value.score.totalGain);
    add('proved', Number(f.value.primaryProven)); add('searched', Number(f.value.exit !== 'LOOP_LIMIT'));
    for (const [name, swaps] of [['first', first.value.swaps], ['best', s.value.swaps]] as const)
      for (const r of auditOutcome(alone, swaps).byWish) if (r.asked) { const t = total[name].get(r.group) ?? [0, 0]; total[name].set(r.group, [t[0] + r.helped!, t[1] + r.asked]); }
  }
  failures += bad;
  const gap = (t: Map<string, [number, number]>) => { const v = [...t.values()].map(([h, a]) => h / a); return v.length ? (Math.max(...v) - Math.min(...v)).toFixed(2) : ''; };
  rows.push([riders, optIn, wishes, SEEDS, ...['parties', 'apart', 'could', 'closer', 'alone', 'families', 'gainAlone', 'gainFamilies'].map((k) => mean(c[k]!)), ...['searched', 'proved'].map((k) => c[k]!.reduce((a, b) => a + b, 0)), at(c['ms']!, 0.5), at(c['ms']!, 0.95), at(c['ms']!, 1), gap(total.first), gap(total.best), bad].join());
}
const out = new URL('../../../benchmarks/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('phase6.csv', out), `${rows.join('\n')}\n`);
console.log(`Made-up data. ${rows.length - 1} settings, ${SEEDS} seeds each, ${failures} checker failures. Wrote benchmarks/phase6.csv.`);
process.exitCode = failures ? 1 : 0;
