import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { buildTimeline, callDate, eligibilityOf, findLayout, parseChart, resourceId, runId, type Chart, type Timeline } from '@berthswap/domain';
import { CASES, fixtureFiles } from './cases.ts';
import { DEFAULT_PARAMS, NOTICE, generateWorld } from './generate.ts';

const HELP = `Commands:
  show [--seed text] [--riders number] [--journeys FULL|MIXED|SHORT] [--rac pairs]
  case <${CASES[0]!.id}..${CASES.at(-1)!.id}>
  reset    write the saved test cases again
  check    compare the saved test cases with the code`;
const FIXTURES = new URL('../../../fixtures/', import.meta.url);
class Stop extends Error {}
const words = (s: string) => (s[0]! + s.slice(1).toLowerCase()).replace('_', ' ');

function table(chart: Chart, t: Timeline): string {
  const { calls } = chart.route;
  const clock = (i: number) => { const c = (calls[i]!.departure ?? calls[i]!.arrival)!; return `${String(Math.floor(c.minute / 60)).padStart(2, '0')}:${String(c.minute % 60).padStart(2, '0')}`; };
  const out = calls.map((c, i) => `  ${i}  ${c.stationCode.padEnd(4)} ${c.stationName.padEnd(16)} ${callDate(chart.run, c)} ${clock(i)}`);
  for (const coach of chart.coaches) {
    const layout = findLayout(coach);
    if (!layout.ok) { out.push('', `Coach ${coach.displayName}: ${layout.problems[0]!.message}`); continue; }
    out.push('', `Coach ${coach.displayName}: ${layout.value.name}. ${layout.value.provenance.label}.`);
    out.push(`${'Berth'.padStart(5)} ${'Type'.padEnd(11)}${'Bay'.padEnd(4)}${Array.from({ length: t.legCount }, (_, i) => `${i}-${i + 1}`.padEnd(8)).join('')}`);
    for (const b of layout.value.berths) {
      const legs = t.held.get(resourceId(runId(chart.run), coach.physicalId, b.number));
      const cells = Array.from({ length: t.legCount }, (_, i) => ((legs?.[i] ?? []).map((a) => a.holder.slice(6)).join('+') || '.').padEnd(8));
      out.push(`${String(b.number).padStart(5)} ${words(b.kind).padEnd(11)}${String(b.bay).padEnd(4)}${cells.join('')}`.trimEnd());
    }
  }
  return [...out, '', '. = no booking seen on this chart. It is never offered to anyone.'].join('\n');
}

function show(args: string[]): string {
  let values;
  try {
    ({ values } = parseArgs({ args, options: { seed: { type: 'string' }, riders: { type: 'string' }, journeys: { type: 'string' }, rac: { type: 'string' } } }));
  } catch { throw new Stop(`That option is not recognised or has no value.\n${HELP}`); }
  const world = generateWorld({
    ...DEFAULT_PARAMS, seed: values.seed ?? DEFAULT_PARAMS.seed, riders: Number(values.riders ?? DEFAULT_PARAMS.riders),
    journeys: (values.journeys ?? DEFAULT_PARAMS.journeys) as 'FULL', racPairs: Number(values.rac ?? 0),
  });
  if (!world.ok) throw new Stop(world.problems[0]!.message);
  const chart = parseChart(world.value.chart);
  const t = chart.ok ? buildTimeline(chart.value) : chart;
  if (!chart.ok || !t.ok) throw new Stop('The generated chart did not pass its own checks.');
  return `Train ${runId(chart.value.run)}, seed "${world.value.params.seed}", ${chart.value.allocations.length} riders\nFingerprint ${world.value.digest.slice(0, 16)}\n\n${table(chart.value, t.value)}`;
}

function showCase(id: string | undefined): string {
  const c = CASES.find((x) => x.id === id?.toUpperCase());
  if (!c) throw new Stop(`There is no such case.\n${HELP}`);
  const out = [`${c.id}: ${c.title}`, '', 'Expected (written by hand):', `  ${c.expected}`, ...c.charts.map((x) => `  ${x.name}: ${x.expect}`), '', 'Actual (computed now):'];
  for (const { name, chart } of c.charts) {
    const parsed = parseChart(chart);
    const t = parsed.ok ? buildTimeline(parsed.value) : parsed;
    out.push(`  ${name}: ${t.ok ? 'ACCEPTED' : t.problems[0]!.code}`);
    if (parsed.ok) for (const a of parsed.value.allocations) { const e = eligibilityOf(parsed.value, a.id); if (e.ok) out.push(`    ${a.holder.slice(6)}: ${e.value.state}`); }
  }
  const later = c.phases.filter((p) => p > 1);
  if (later.length) out.push('', `Matching, consent or screens for this case are not built yet (phase ${later.join(', ')}).`);
  return out.join('\n');
}

function main([command, ...rest]: string[]): string {
  if (command === 'show') return show(rest);
  if (command === 'case') return showCase(rest[0]);
  if (command !== 'reset' && command !== 'check') throw new Stop(HELP);
  const files = Object.entries(fixtureFiles());
  if (command === 'reset') {
    mkdirSync(FIXTURES, { recursive: true });
    for (const [name, text] of files) writeFileSync(new URL(name, FIXTURES), text);
    return `Wrote ${files.length} saved cases.`;
  }
  const stale = files.filter(([name, text]) => { const f = new URL(name, FIXTURES); return !existsSync(f) || readFileSync(f, 'utf8') !== text; });
  if (stale.length) throw new Stop(`Saved cases differ from the code: ${stale.map(([n]) => n).join(', ')}. Run "npm run reset".`);
  return `All ${files.length} saved cases match.`;
}

try {
  console.log(`${NOTICE}\n\n${main(process.argv.slice(2))}`);
} catch (e) {
  if (!(e instanceof Stop)) throw e;
  console.error(e.message);
  process.exitCode = 1;
}
