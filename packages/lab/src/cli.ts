import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { applySwaps, buildTimeline, callDate, eligibilityOf, findLayout, itineraryOf, parseChart, resourceId, runId, type Bundle, type Chart, type LabFlags, type MatchInput, type Swap, type Timeline } from '@berthswap/domain';
import { check, verifyCertificate } from '@berthswap/checker';
import { METHODS, buildGraph, certify, findLoops, auditOutcome, choicesFor, groupAnswer, matchBest, matchWith, proposeLoop, type AuditRow, type LoopLimits, type MethodName } from '@berthswap/engine';
import { CASES, DEFAULT_PARAMS, NOTICE, caseMatchInput, fixtureFiles, generateWorld, worldMatchInput, type Case, type World } from '@berthswap/simulator';

const HELP = `Commands:
  show [--seed text] [--riders number] [--journeys FULL|MIXED|SHORT] [--rac pairs]
  case <${CASES[0]!.id}..${CASES.at(-1)!.id}>
  match [the same options as show] [--helpers share]
           compare four ways of making two-person swaps
  loops [the same options as match] [--limit number]
           find every swap loop of two, three and four people
  best [the same options as match] [--save file] [--families] [--lab part|coaches|all] [--at leg]
           choose the best set of swaps for the whole train
  explain [the same options] [--rider number]
           what one rider would see
  audit [the same options as best]
           who was helped, by what they asked for
  verify <file>
           check a saved decision without the matching engine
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

const TITLES: Record<MethodName, string> = { NO_SWAP: 'No swap', FIRST_COME: 'First come', GREEDY: 'Greedy', RANKED: 'Ranked' };
const judged = (input: MatchInput, swaps: readonly Swap[], bundles: readonly Bundle[] = []) => { const wrong = check(input, swaps, bundles); return `checker: ${wrong.length ? `FAILED ${wrong.join(', ')}` : 'passed'}`; };
/** The best choice with loops of up to two, three and four people. */
function compareBest(input: MatchInput): string[] {
  return ([[2, 'Best pairs'], [3, 'Best up to 3'], [4, 'Best up to 4']] as const).map(([maxLength, title]) => {
    const r = matchBest(input, { maxLength });
    if (!r.ok) throw new Stop(r.problems[0]!.message);
    const { score, swaps, bundles, bound, primaryProven } = r.value;
    return `  ${title.padEnd(12)}${String(score.improved).padStart(3)} improved ${String(swaps.length).padStart(3)} swaps ${String(score.totalGain).padStart(4)} gain   ${judged(input, swaps, bundles)}   ${primaryProven ? 'proved best' : `best found; at most ${bound} possible`}`;
  });
}

/** One line per method, each result judged by the separate checker. */
function compareMethods(input: MatchInput): string[] {
  return (Object.keys(METHODS) as MethodName[]).map((m) => {
    const r = matchWith(m, input);
    if (!r.ok) throw new Stop(r.problems[0]!.message);
    return `  ${TITLES[m].padEnd(12)}${String(r.value.improved).padStart(3)} improved ${String(r.value.swaps.length).padStart(3)} swaps ${String(r.value.totalGain).padStart(4)} gain   ${judged(input, r.value.swaps)}`;
  });
}

/** Finds loops and has the separate checker judge each one on its own. */
function searchLoops(input: MatchInput, limits: Partial<LoopLimits> = {}) {
  const graph = buildGraph(input);
  if (!graph.ok) throw new Stop(graph.problems[0]!.message);
  const found = findLoops(graph.value, limits);
  // Checking replays the whole train, so very long lists are sampled evenly, and the summary says so.
  const step = Math.ceil(found.loops.length / 4000) || 1;
  const sample = found.loops.filter((_, i) => i % step === 0);
  const failed = sample.filter((l) => { const s = proposeLoop(graph.value, l); return !s.ok || check(input, [s.value]).length > 0; }).length;
  const counts = found.byLength.map((l) => `${l.found} of ${['two', 'three', 'four'][l.length - 2]}`).join(', ');
  return { found, summary: `Loops found: ${counts}. ${failed ? `${failed} FAILED the checker.` : step > 1 ? `All ${sample.length} sampled passed the checker.` : 'Every one passed the checker.'}` };
}

const WORLD_OPTIONS = ['seed', 'riders', 'journeys', 'rac'];
function makeWorld(args: string[], extra: string[] = []): { world: World; helpers: number; limit: number; save: string | undefined; lab: LabFlags | undefined; at: number; families: boolean; rider: number | undefined } {
  let values: Record<string, string | undefined>;
  try {
    ({ values } = parseArgs({ args, options: Object.fromEntries([...WORLD_OPTIONS, ...extra].map((name) => [name, { type: name === 'families' ? 'boolean' as const : 'string' as const }])) }) as { values: Record<string, string | undefined> });
  } catch { throw new Stop(`That option is not recognised or has no value.\n${HELP}`); }
  const world = generateWorld({
    ...DEFAULT_PARAMS, seed: values['seed'] ?? DEFAULT_PARAMS.seed, riders: Number(values['riders'] ?? DEFAULT_PARAMS.riders),
    journeys: (values['journeys'] ?? DEFAULT_PARAMS.journeys) as 'FULL', racPairs: Number(values['rac'] ?? 0),
  });
  if (!world.ok) throw new Stop(world.problems[0]!.message);
  const helpers = Number(values['helpers'] ?? 0);
  if (!(helpers >= 0 && helpers <= 1)) throw new Stop('The helper share must be between 0 and 1.');
  const limit = Number(values['limit'] ?? 100_000);
  if (!Number.isInteger(limit) || limit < 0) throw new Stop('The limit must be a whole number.');
  const labs: Record<string, LabFlags> = { part: { partialJourneys: true }, coaches: { crossCoach: true }, all: { partialJourneys: true, crossCoach: true } };
  const lab = values['lab'] === undefined ? undefined : labs[values['lab']];
  if (values['lab'] !== undefined && !lab) throw new Stop('The lab option must be part, coaches or all.');
  return { world: world.value, helpers, limit, save: values['save'], lab, at: Number(values['at'] ?? 0), families: 'families' in values, rider: values['rider'] === undefined ? undefined : Number(values['rider']) };
}

function show(args: string[]): string {
  const { world } = makeWorld(args);
  const chart = parseChart(world.chart);
  const t = chart.ok ? buildTimeline(chart.value) : chart;
  if (!chart.ok || !t.ok) throw new Stop('The generated chart did not pass its own checks.');
  return `Train ${runId(chart.value.run)}, seed "${world.params.seed}", ${chart.value.allocations.length} riders\nFingerprint ${world.digest.slice(0, 16)}\n\n${table(chart.value, t.value)}`;
}

function match(args: string[]): string {
  const { world, helpers } = makeWorld(args, ['helpers']);
  const input = worldMatchInput(world, { helperShare: helpers });
  return [`Seed "${world.params.seed}": ${world.riders.length} riders, ${input.requests.length} asking.`, '', ...compareMethods(input), '', 'These are proposals only. Nobody has agreed and nothing has moved.'].join('\n');
}

function best(args: string[]): string {
  const { world, helpers, save, lab, at, families } = makeWorld(args, ['helpers', 'save', 'lab', 'at', 'families']);
  const input: MatchInput = { ...worldMatchInput(world, { helperShare: helpers, families, ...(lab && { lab, partialShare: 1, coachShare: 1 }) }), fromLeg: at };
  const graph = buildGraph(input);
  if (!graph.ok) throw new Stop(graph.problems[0]!.message);
  const c = certify(input);
  if (save) writeFileSync(save, `${JSON.stringify(c, null, 1)}\n`);
  return [
    `Seed "${world.params.seed}": ${world.riders.length} riders, ${input.requests.length} asking.`, '', ...compareMethods(input), ...compareBest(input), '',
    `No swaps of any length could help more than ${c.ceiling}.`,
    ...(lab ? ['', 'LAB EXPERIMENT: not part of the normal journey. Every rider is assumed to agree to it.', `${c.swaps.length} swaps, ${c.swaps.filter((s) => s.partial).length} of them for part of the journey. ${c.swaps.flatMap((s) => s.moves).filter((m) => m.handovers === 2).length} riders would have to go back to their own berth.`] : []), ...(families ? [`${input.parties!.length} parties booked together. ${input.parties!.filter((p) => groupAnswer(input, p.id).state !== 'ALREADY_TOGETHER').length} parties were apart. ${c.score.groups} would be brought closer.`] : []),
    ...(save ? ['Saved the decision. Check it with: npm run verify -- <file>'] : []),
    '', 'These are proposals only. Nobody has agreed and nothing has moved.',
  ].join('\n');
}

function explain(args: string[]): string {
  const { world, helpers, families, rider } = makeWorld(args, ['helpers', 'families', 'rider']);
  const input = worldMatchInput(world, { helperShare: helpers, families });
  const id = rider === undefined ? input.requests[0]?.allocationId : world.chart.allocations[rider - 1]?.id;
  if (!id) throw new Stop('There is no such rider.');
  const c = choicesFor(input, id);
  const own = world.chart.allocations.find((a) => a.id === id)!;
  const why = { OPTIONS: '', NOBODY_COMPATIBLE: 'Nobody compatible yet.', NOT_ASKING: 'You have not asked for a swap.', IN_A_PARTY: 'You are travelling in a party, so any change is decided for the party together.', NOT_AVAILABLE: 'This is not available.' }[c.reason];
  return [`1. Keep berth ${own.berthNumber}. This is always fine and needs no reason.`, ...c.options.flatMap((o, i) => ['', `${i + 2}. Berth ${o.to.berth}`, ...o.text.map((t) => `   ${t}`)]), ...(why ? ['', why] : []), '',
    c.search === 'FINISHED' ? 'We looked at every possible swap of up to four people for you.' : 'We did not finish looking, so there may be other choices.'].join('\n');
}

function audit(args: string[]): string {
  const { world, helpers, families } = makeWorld(args, ['helpers', 'families']);
  const input = worldMatchInput(world, { helperShare: helpers, families });
  const r = matchBest(input);
  if (!r.ok) throw new Stop(r.problems[0]!.message);
  const a = auditOutcome(input, r.value.swaps);
  const lines = (rows: readonly AuditRow[]) => rows.map((x) => `  ${words(x.group).replaceAll('_', ' ').padEnd(24)}${x.asked === null ? 'fewer than 5, hidden' : `${String(x.helped).padStart(3)} of ${String(x.asked).padStart(3)}`}`);
  return [`${a.overall.helped} of ${a.overall.asked} riders would get a berth they like better.`, '', 'Asked for:', ...lines(a.byWish), '', 'Holding now:', ...lines(a.byPresentBerth), '', `Largest gap between wishes shown: ${Math.round(a.largestGap * 100)} percentage points.`, 'This measures one made-up train. It does not promise fairness.'].join('\n');
}

function verify(file: string | undefined): string {
  if (!file) throw new Stop(HELP);
  let saved: unknown;
  try { saved = JSON.parse(readFileSync(file, 'utf8')); } catch { throw new Stop('That file could not be read.'); }
  const r = verifyCertificate(saved);
  if (!r.valid) throw new Stop(`Rejected: ${r.problems.join(', ')}`);
  return r.proof === 'PROVED_HERE' ? 'Valid. The file itself proves that no exchange could improve more riders.' : 'Valid swaps. The file alone does not prove they are the best; rerun the search to check that.';
}

function loops(args: string[]): string {
  const { world, helpers, limit } = makeWorld(args, ['helpers', 'limit']);
  const input = worldMatchInput(world, { helperShare: helpers });
  const { found, summary } = searchLoops(input, { maxLoopsPerGroup: limit });
  const reach = found.byLength.map(({ length }) => new Set(found.loops.filter((l) => l.length <= length).flat()).size);
  return [
    `Seed "${world.params.seed}": ${world.riders.length} riders, ${input.requests.length} asking, ${found.ridersInGroups} who could be in some loop.`, '', summary,
    `Riders with at least one possible swap: ${reach[0]} with pairs only, ${reach[1]} with up to three people, ${reach[2]} with up to four.`,
    found.complete ? 'The search finished: these are all the loops of up to four people.' : 'The search was NOT finished: the limit was reached, so other loops exist.',
    ...(found.longerLoopsPossible ? ['Loops of five or more people were not looked for.'] : []),
    '', 'Loops overlap: one rider can appear in many. "npm run best" chooses the best set.',
  ].join('\n');
}

/** What the part-journey experiment would do, rider by rider. */
function labCase(c: Case): string[] {
  const input = caseMatchInput(c, { partial: true })!;
  const r = matchBest(input);
  const t = buildTimeline(input.chart);
  if (!r.ok || !t.ok) throw new Stop('This case could not be read.');
  const seats = applySwaps(t.value, r.value.swaps);
  if (!seats.ok) throw new Stop('The experiment produced an impossible seating.');
  const stop = (i: number) => input.chart.route.calls[i]!.stationCode;
  return [
    `Lab experiment, off by default: swapping for part of the journey (expected: ${c.lab!.improved} improved):`,
    `  ${r.value.score.improved} improved, ${r.value.score.moves} changes of berth   ${judged(input, r.value.swaps)}`,
    ...input.chart.allocations.map((a) => `  ${a.holder.slice(6)}: ${itineraryOf(t.value, seats.value, a.id, 0).stretches.map((s, i) => `${i && s.own ? 'then back to ' : i ? 'then ' : ''}berth ${s.resource.split('/')[2]} from ${stop(s.board)} to ${stop(s.alight)}`).join(', ')}`),
  ];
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
  const input = caseMatchInput(c);
  if (input?.requests.length) out.push('', `Swaps (expected best: ${c.served.pairs} improved with pairs, ${c.served.upTo4} with up to four):`, ...compareMethods(input), ...compareBest(input));
  if (input) {
    const { found, summary } = searchLoops(input);
    const name = new Map(input.chart.allocations.map((a) => [a.id, a.holder.slice(6)]));
    out.push('', summary, ...found.loops.map((l) => `  ${[...l, l[0]!].map((id) => name.get(id)).join(' > ')}`));
  }
  if (c.lab) out.push('', ...labCase(c));
  const later = c.phases.filter((p) => p > 6);
  if (later.length) out.push('', `The rest of this case is not built yet (phase ${later.join(', ')}).`);
  return out.join('\n');
}

function main([command, ...rest]: string[]): string {
  if (command === 'show') return show(rest);
  if (command === 'match') return match(rest);
  if (command === 'loops') return loops(rest);
  if (command === 'best') return best(rest);
  if (command === 'explain') return explain(rest);
  if (command === 'audit') return audit(rest);
  if (command === 'verify') return verify(rest[0]);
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
