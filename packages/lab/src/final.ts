/** The pieces the final benchmark and the experiments share. Seeds begin with "final-" and were never used while building. */
import { fork } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resourceId, runId, type MatchInput, type Swap } from '@berthswap/domain';
import { matchBest, type BestResult } from '@berthswap/engine';
import { DEFAULT_PARAMS, createRng, generateWorld, worldMatchInput, type SimParams, type World } from '@berthswap/simulator';

export const SHAPES = ['SPARSE', 'TYPICAL', 'HUB', 'DENSE', 'ADVERSARIAL'] as const;
export type Shape = (typeof SHAPES)[number];
const PARAMS: Record<Shape, Partial<SimParams>> = { SPARSE: { optIn: 0.25 }, TYPICAL: { optIn: 0.5 }, HUB: { optIn: 1, wishes: 'MOSTLY_LOWER' }, DENSE: { optIn: 1 }, ADVERSARIAL: { optIn: 1 } };

export function worldOf(seed: string, riders: number, more: Partial<SimParams> = {}): World | null {
  const spare = (more.journeys ?? 'FULL') !== 'FULL' && riders >= 72 ? 1 : 0;
  const w = generateWorld({ ...DEFAULT_PARAMS, journeys: 'FULL', ...more, seed, riders, composition: [{ ...DEFAULT_PARAMS.composition[0]!, count: Math.ceil(riders / 72) + spare }] });
  return w.ok ? w.value : null;
}
/** Groups of five in which the obvious pair blocks a circle of four, repeated along the train. */
function trap(world: World): MatchInput {
  const base = worldMatchInput(world), all = [...base.chart.allocations].sort((a, b) => (a.coachId! < b.coachId! ? -1 : a.coachId! > b.coachId! ? 1 : a.berthNumber! - b.berthNumber!)), run = runId(base.chart.run);
  const requests: MatchInput['requests'][number][] = [];
  for (let i = 0; i + 5 <= all.length; i += 5) {
    const g = all.slice(i, i + 5);
    if (new Set(g.map((a) => a.coachId)).size > 1) continue;
    const berth = (k: number) => resourceId(run, g[k]!.coachId!, g[k]!.berthNumber!);
    ([[1, 2], [0], [3], [4], [0]] as const).forEach((wants, k) => requests.push({ id: `req-${i + k}`, allocationId: g[k]!.id, holder: g[k]!.holder, sequence: i + k, revision: 1, expiresAt: 3_600_000, currentRank: 1, neutralHelper: false, options: [{ rank: 0, resources: wants.map(berth) }] }));
  }
  return { ...base, requests };
}
export function instance(shape: Shape, riders: number, k: number): { world: World; input: MatchInput } | null {
  const world = worldOf(`final-${shape}-${k}`, riders, PARAMS[shape]);
  return world && { world, input: shape === 'ADVERSARIAL' ? trap(world) : worldMatchInput(world) };
}
export const best = (input: MatchInput, maxLength = 4, seed = 'berthswap'): BestResult => { const r = matchBest(input, { maxLength, seed }); if (!r.ok) throw new Error(r.problems[0]!.message); return r.value; };
export const helped = (swaps: readonly Swap[]) => swaps.reduce((t, s) => t + s.moves.filter((m) => m.gain > 0).length, 0);

export const mean = (v: readonly number[], digits = 1) => (v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(digits) : '');
export const at = (v: readonly number[], p: number) => [...v].sort((a, b) => a - b)[Math.max(0, Math.ceil(p * v.length) - 1)] ?? 0;
export const rngFor = (seed: string) => createRng(seed);
export function save(name: string, rows: readonly string[]): void { const out = new URL('../../../benchmarks/', import.meta.url); mkdirSync(out, { recursive: true }); writeFileSync(new URL(name, out), `${rows.join('\n')}\n`); }

/** Shares jobs between processes. A job that fails stops the run, so nothing is dropped in silence. */
export async function spread<J, R>(file: string, jobs: readonly J[], work: (j: J) => R, workers = 6): Promise<R[]> {
  if (process.argv[2] === 'worker') { const w = Number(process.argv[3]); jobs.forEach((j, i) => { if (i % workers === w) process.send!([i, work(j)]); }); process.send!([-1, null], () => process.exit(0)); return new Promise(() => {}); }
  const all: R[] = [];
  await Promise.all(Array.from({ length: workers }, (_, w) => new Promise<void>((done, stop) => { const p = fork(file, ['worker', String(w)]); p.on('message', (m) => { const [i, r] = m as [number, R]; if (i >= 0) all[i] = r; }); p.on('close', (code) => (code ? stop(new Error(`A worker stopped with code ${code}.`)) : done())); })));
  if (all.filter((x) => x !== undefined).length !== jobs.length) throw new Error('Some jobs gave no answer.');
  return all;
}
