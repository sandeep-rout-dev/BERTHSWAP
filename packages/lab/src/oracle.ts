/** Sends the oracle cases to the outside solver and saves its answers. Needs the Python setup in tests/oracle/README.md. */
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildGraph } from '@berthswap/engine';
import { oracleCases } from './oracle-cases.ts';

const folder = fileURLToPath(new URL('../../../tests/oracle/', import.meta.url));
const python = [`${folder}.venv/Scripts/python.exe`, `${folder}.venv/bin/python`].find((p) => existsSync(p));
if (!python) { console.error('The outside solver is not set up. See tests/oracle/README.md.'); process.exit(1); }

const lines = oracleCases().map(({ id, maxLength, input }) => {
  const graph = buildGraph(input);
  if (!graph.ok) throw new Error(id);
  const ids = [...graph.value.riders.keys()];
  const at = new Map(ids.map((x, i) => [x, i]));
  return JSON.stringify({ id, maxLength, riders: ids.map((x) => graph.value.riders.get(x)!.allocation.holder), blocks: input.blocks, arcs: ids.flatMap((a, i) => [...graph.value.arcs.get(a)!].map(([b, arc]) => [i, at.get(b), arc.gain])) });
});
const WORKERS = 6;
const answers = (await Promise.all(Array.from({ length: WORKERS }, (_, w) => new Promise<string>((done, stop) => {
  const p = spawn(python, ['-I', `${folder}solve.py`], { stdio: ['pipe', 'pipe', 'inherit'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.on('close', (code) => (code ? stop(new Error(`The solver stopped with code ${code}.`)) : done(out)));
  p.stdin.end(lines.filter((_l, i) => i % WORKERS === w).join('\n'));
})))).join('').trim().split(/\r?\n/).map((l) => JSON.parse(l) as { id: string; score: number[] });
answers.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
writeFileSync(`${folder}answers.json`, `{\n${answers.map((a) => `  ${JSON.stringify(a.id)}: ${JSON.stringify(a.score)}`).join(',\n')}\n}\n`);
const solved = [1, 2, 3].map((n) => answers.filter((a) => a.score.length >= n).length);
console.log(`${answers.length} cases. The outside solver finished riders improved for ${solved[0]}, total gain for ${solved[1]} and all three goals for ${solved[2]}.`);
