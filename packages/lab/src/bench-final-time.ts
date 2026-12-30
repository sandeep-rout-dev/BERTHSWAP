/** Time and memory of the final engine (BEN-02). Runs one at a time, because other work distorts it. Writes benchmarks/final-time.csv. */
import { spawnSync } from 'node:child_process';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { verifyCertificate } from '@berthswap/checker';
import { buildGraph, findLoops, certify, matchBest } from '@berthswap/engine';
import { SHAPES, at, instance, save, type Shape } from './final.ts';

const CASES: readonly [riders: number, seeds: number, budget: number][] = [[72, 100, 1000], [144, 40, 2000], [720, 12, 5000]];
if (process.argv[2] === 'one') {
  const [shape, riders, seeds] = [process.argv[3] as Shape, Number(process.argv[4]), Number(process.argv[5])], [search, choose, verify]: [number[], number[], number[]] = [[], [], []];
  matchBest(instance(shape, riders, 999)!.input); // warm up
  for (let k = 0; k < seeds; k++) {
    const x = instance(shape, riders, k); if (!x) continue;
    const g = buildGraph(x.input); if (!g.ok) throw new Error('graph');
    let t = performance.now(); findLoops(g.value); search.push(performance.now() - t);
    t = performance.now(); matchBest(x.input); choose.push(performance.now() - t);
    const c = certify(x.input); t = performance.now(); verifyCertificate(JSON.parse(JSON.stringify(c))); verify.push(performance.now() - t);
  }
  console.log(JSON.stringify({ search, choose, verify, memory: process.resourceUsage().maxRSS / 1024 }));
} else {
  const rows = ['shape,riders,seeds,budget_ms,circles_ms_p50,choose_ms_p50,choose_ms_p95,choose_ms_p99,choose_ms_max,over_budget,separate_check_ms_p50,peak_memory_mb'];
  for (const [riders, seeds, budget] of CASES) for (const shape of SHAPES) {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'one', shape, String(riders), String(seeds)], { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (r.status !== 0) throw new Error(r.stderr);
    const x = JSON.parse(r.stdout) as { search: number[]; choose: number[]; verify: number[]; memory: number }, f = (v: number[], p: number) => at(v, p).toFixed(1);
    rows.push([shape, riders, x.choose.length, budget, f(x.search, 0.5), f(x.choose, 0.5), f(x.choose, 0.95), f(x.choose, 0.99), f(x.choose, 1), x.choose.filter((t) => t > budget).length, f(x.verify, 0.5), x.memory.toFixed(0)].join());
  }
  save('final-time.csv', rows);
  console.log(`Made-up data. ${cpus()[0]!.model.trim()}, Node ${process.version}. Run it with nothing else busy.`);
}
