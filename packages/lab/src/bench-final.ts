/** The final comparison (BEN-01, BEN-02, BEN-04). Writes the benchmarks/final-*.csv files. Everything is made up. */
import { fileURLToPath } from 'node:url';
import { availableParallelism, cpus, loadavg } from 'node:os';
import { bayPosition, describeBerth, findLayout, resourceId, runId, type MatchInput } from '@berthswap/domain';
import { check } from '@berthswap/checker';
import { matchWith } from '@berthswap/engine';
import { worldMatchInput, type World } from '@berthswap/simulator';
import { SHAPES, at, best, helped, instance, mean, save, spread, worldOf, type Shape } from './final.ts';

const SIZES = [8, 16, 32, 72, 144, 720], SEEDS = 30;
type Job =
  | { readonly kind: 'methods'; readonly shape: Shape; readonly riders: number; readonly k: number }
  | { readonly kind: 'realized'; readonly wishes: World['params']['wishes']; readonly optIn: number; readonly decline: number; readonly k: number }
  | { readonly kind: 'adoption'; readonly wishes: World['params']['wishes']; readonly optIn: number; readonly helpers: number; readonly k: number }
  | { readonly kind: 'ablation'; readonly wishes: World['params']['wishes']; readonly k: number };
const seeds = Array.from({ length: SEEDS }, (_, k) => k), WISHES = ['BALANCED', 'MOSTLY_LOWER'] as const, OPT = [0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1], DECLINES = [0, 0.1, 0.2, 0.35];
const jobs: Job[] = [
  ...SHAPES.flatMap((shape) => SIZES.flatMap((riders) => seeds.map((k) => ({ kind: 'methods' as const, shape, riders, k })))),
  ...WISHES.flatMap((wishes) => [0.5, 1].flatMap((optIn) => DECLINES.flatMap((decline) => seeds.map((k) => ({ kind: 'realized' as const, wishes, optIn, decline, k }))))),
  ...WISHES.flatMap((wishes) => OPT.flatMap((optIn) => [0, 0.3].flatMap((helpers) => seeds.map((k) => ({ kind: 'adoption' as const, wishes, optIn, helpers, k }))))),
  ...WISHES.flatMap((wishes) => seeds.map((k) => ({ kind: 'ablation' as const, wishes, k }))),
];

/** Offers, answers and new attempts. Someone who says no, or nothing, is left alone afterwards. Offline riders answer in time only when their choice can wait on the phone. */
function realized(world: World, input: MatchInput, maxLength: number, repairs: number, offlineMode = true): { helped: number; offers: number; broken: number } {
  const says = new Map(world.riders.map((r) => [r.holder, r.response === 'ACCEPT' && (offlineMode || !r.losesConnection)]));
  let requests = [...input.requests], [done, offers, broken] = [0, 0, 0];
  for (let round = 0; round <= repairs && requests.length > 1; round++) {
    const { swaps } = best({ ...input, requests }, maxLength);
    if (!swaps.length) break;
    const gone = new Set<string>();
    for (const s of swaps) { offers++; const no = s.moves.filter((m) => !says.get(m.holder)); if (no.length) { broken++; for (const m of no) gone.add(m.allocationId); } else { done += helped([s]); for (const m of s.moves) gone.add(m.allocationId); } }
    requests = requests.filter((r) => !gone.has(r.allocationId));
  }
  return { helped: done, offers, broken };
}
/** The greatest total gain when the rule "nobody ends up worse off" is dropped: an ordinary assignment of the askers' own berths to the askers. */
function withoutTheRule(input: MatchInput): { better: number; worse: number } {
  const layout = findLayout(input.chart.coaches[0]!), who = input.requests.map((r) => ({ r, a: input.chart.allocations.find((x) => x.id === r.allocationId)! })), n = who.length;
  if (!layout.ok || !n) return { better: 0, worse: 0 };
  const kind = (b: number) => { const x = describeBerth(layout.value, b); return x.ok ? x.value.kind : null; };
  const rank = ({ r, a }: (typeof who)[number], berth: number) => (berth === a.berthNumber ? r.currentRank : r.options.find((o) => o.kinds?.includes(kind(berth)!))?.rank ?? r.currentRank + 1);
  const cost = who.map((w) => who.map((x) => rank(w, x.a.berthNumber!)));
  // Hungarian method, smallest total rank.
  const u = Array(n + 1).fill(0), v = Array(n + 1).fill(0), p = Array(n + 1).fill(0), way = Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) { p[0] = i; let j0 = 0; const low = Array(n + 1).fill(Infinity), used = Array(n + 1).fill(false); do { used[j0] = true; const i0 = p[j0]; let [delta, j1] = [Infinity, 0]; for (let j = 1; j <= n; j++) if (!used[j]) { const c = cost[i0 - 1]![j - 1]! - u[i0] - v[j]; if (c < low[j]) { low[j] = c; way[j] = j0; } if (low[j] < delta) { delta = low[j]; j1 = j; } } for (let j = 0; j <= n; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else low[j] -= delta; j0 = j1; } while (p[j0]); do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0); }
  let [better, worse] = [0, 0];
  for (let j = 1; j <= n; j++) { const w = who[p[j] - 1]!, r = cost[p[j] - 1]![j - 1]!; if (r < w.r.currentRank) better++; else if (r > w.r.currentRank) worse++; }
  return { better, worse };
}

type Asked<K extends Job['kind']> = Extract<Job, { kind: K }>;
const RUN = {
  methods(j: Asked<'methods'>) {
    const x = instance(j.shape, j.riders, j.k);
    if (!x) return null;
    const simple = (['FIRST_COME', 'GREEDY'] as const).map((m) => { const r = matchWith(m, x.input); if (!r.ok) throw new Error(m); return r.value; }), results = [2, 3, 4].map((n) => best(x.input, n)), top = results[2]!;
    const swaps = [...simple, ...results].map((r) => r.swaps);
    return { asking: x.input.requests.length, improved: swaps.map(helped), gain: swaps.map((s) => s.flatMap((y) => y.moves).reduce((t, m) => t + m.gain, 0)), moved: swaps.map((s) => s.reduce((t, y) => t + y.moves.length, 0)), worse: swaps.flat().flatMap((s) => s.moves).filter((m) => m.gain < 0).length, bound: top.bound, ceiling: top.ceiling, proven: top.primaryProven, found: top.search.byLength.reduce((t, l) => t + l.found, 0), complete: top.search.complete, bad: swaps.filter((s) => check(x.input, s).length).length };
  },
  realized(j: Asked<'realized'>) {
    const w = worldOf(`final-real-${j.wishes}-${j.optIn}-${j.k}`, 72, { wishes: j.wishes, optIn: j.optIn, declineRate: j.decline / 2, noReplyRate: j.decline / 2, offlineRate: 0.1 });
    if (!w) return null;
    const input = worldMatchInput(w), first = matchWith('FIRST_COME', input), says = new Map(w.riders.map((r) => [r.holder, r.response === 'ACCEPT']));
    if (!first.ok) throw new Error('first come');
    return { asking: input.requests.length, planned: [helped(first.value.swaps), helped(best(input, 2).swaps), helped(best(input, 4).swaps)], first: helped(first.value.swaps.filter((s) => s.moves.every((m) => says.get(m.holder)))), once: [2, 3, 4].map((n) => realized(w, input, n, 0)), repaired: [2, 3, 4].map((n) => realized(w, input, n, 3)), noOffline: realized(w, input, 4, 3, false) };
  },
  adoption(j: Asked<'adoption'>) {
    const w = worldOf(`final-adopt-${j.wishes}-${j.optIn}-${j.k}`, 72, { wishes: j.wishes, optIn: j.optIn });
    if (!w) return null;
    const input = worldMatchInput(w, { helperShare: j.helpers });
    return { asking: input.requests.filter((r) => !r.neutralHelper).length, helpers: input.requests.filter((r) => r.neutralHelper).length, pairs: helped(best(input, 2).swaps), four: helped(best(input, 4).swaps) };
  },
  /** What each rule or part is worth, or what breaks without it. */
  ablation(j: Asked<'ablation'>) {
  const w = worldOf(`final-ablate-${j.wishes}-${j.k}`, 72, { wishes: j.wishes, optIn: 1 }), mixed = worldOf(`final-ablate-mixed-${j.wishes}-${j.k}`, 72, { wishes: j.wishes, optIn: 1, journeys: 'MIXED' }), two = worldOf(`final-ablate-two-${j.wishes}-${j.k}`, 144, { wishes: j.wishes, optIn: 0.5 });
  if (!w || !mixed || !two) return null;
  const input = worldMatchInput(w), full = best(input), families = worldMatchInput(w, { families: true }), kept = best(families), rule = withoutTheRule(input);
  const mi = worldMatchInput(mixed), right = best(mi);
  // Without journeys: everyone is treated as if they travelled the whole way, then the result is laid over the real journeys.
  const last = mi.chart.route.calls.length - 1, seat = new Map(mi.chart.allocations.map((a) => [a.id, `${a.coachId}/${a.berthNumber}`])), asked = new Set(mi.requests.map((r) => r.allocationId)), taken = new Set<string>(), whole = mi.chart.allocations.filter((a) => { const b = seat.get(a.id)!; if (!asked.has(a.id) || taken.has(b)) return false; taken.add(b); return true; }), ids = new Set(whole.map((a) => a.id));
  const pretend = best({ ...mi, chart: { ...mi.chart, allocations: whole.map((a) => ({ ...a, board: 0, alight: last })) }, requests: mi.requests.filter((r) => ids.has(r.allocationId)) }), to = new Map(pretend.swaps.flatMap((s) => s.moves).map((m) => [m.allocationId, m.to.split('/').slice(1).join('/')]));
  let clashes = 0;
  for (let leg = 0; leg < last; leg++) { const on = new Map<string, number>(); for (const a of mi.chart.allocations) if (a.board <= leg && leg < a.alight) { const b = to.get(a.id) ?? seat.get(a.id)!; on.set(b, (on.get(b) ?? 0) + 1); } for (const n of on.values()) if (n > 1) clashes += n - 1; }
  const closer = (swaps: readonly { moves: readonly { allocationId: string; to: string }[] }[]) => { const now = new Map(families.chart.allocations.map((a) => [a.id, bayPosition(families.chart, resourceId(runId(families.chart.run), a.coachId!, a.berthNumber!))])), then = new Map(now); for (const m of swaps.flatMap((s) => s.moves)) then.set(m.allocationId, bayPosition(families.chart, m.to)); const spread = (at2: typeof now, ms: readonly string[]) => { const v = ms.map((x) => at2.get(x)!); return Math.max(...v) - Math.min(...v); }; let n = 0; for (const p of families.parties ?? []) { const [b, a] = [spread(now, p.members), spread(then, p.members)]; if (a < b) n++; else if (a > b) n--; } return n; };
  const roaming = worldMatchInput(two, { coachShare: 1, lab: { crossCoach: true } }), still = worldMatchInput(two);
  return { helped: helped(full.swaps), ruleBetter: rule.better, ruleWorse: rule.worse, familiesWith: closer(kept.swaps), familiesWithout: closer(full.swaps), helpedWithFamilies: helped(kept.swaps), journeysRight: helped(right.swaps), journeysIgnored: helped(pretend.swaps), clashes, sameCoach: helped(best(still).swaps), acrossCoaches: helped(best(roaming).swaps), bad: [check(input, full.swaps), check(families, kept.swaps, kept.bundles), check(mi, right.swaps), check(still, best(still).swaps), check(roaming, best(roaming).swaps)].filter((x) => x.length).length };
  },
};
const work = (j: Job) => (RUN[j.kind] as (j: Job) => object | null)(j);
type Of<K extends Job['kind']> = NonNullable<ReturnType<(typeof RUN)[K]>>;

const answers = await spread(fileURLToPath(import.meta.url), jobs, work);
const pick = <K extends Job['kind']>(kind: K, test: (j: Extract<Job, { kind: K }>) => boolean) => { const all = jobs.flatMap((j, i) => (j.kind === kind && test(j as Extract<Job, { kind: K }>) ? [answers[i]!] : [])); const good = all.filter((x) => x !== null) as unknown as Of<K>[]; return { good, skipped: all.length - good.length }; };
const share = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(0) : '');
const sum = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
let bad = 0;

const methods = ['shape,riders,seeds,not_generated,mean_asking,improved_none,improved_first_come,improved_greedy,improved_pairs,improved_up_to_3,improved_up_to_4,ceiling_any_length,percent_of_askers_up_to_4,gain_first_come,gain_pairs,gain_up_to_4,anyone_worse_off,seeds_4_beats_pairs,seeds_4_same_as_pairs,seeds_4_beats_first_come,seeds_first_come_beats_4,seeds_proved,largest_gap,median_circles,seeds_list_incomplete,checker_failures'];
for (const shape of SHAPES) for (const riders of SIZES) {
  const { good: r, skipped } = pick('methods', (j) => j.shape === shape && j.riders === riders), m = (i: number) => mean(r.map((x) => x.improved[i]!)), g = (i: number) => mean(r.map((x) => x.gain[i]!)), count = (f: (x: (typeof r)[number]) => boolean) => r.filter(f).length, fails = sum(r.map((x) => x.bad));
  bad += fails;
  methods.push([shape, riders, r.length, skipped, mean(r.map((x) => x.asking)), '0.0', m(0), m(1), m(2), m(3), m(4), mean(r.map((x) => x.ceiling)), share(sum(r.map((x) => x.improved[4]!)), sum(r.map((x) => x.asking))), g(0), g(2), g(4), sum(r.map((x) => x.worse)), count((x) => x.improved[4]! > x.improved[2]!), count((x) => x.improved[4]! === x.improved[2]!), count((x) => x.improved[4]! > x.improved[0]!), count((x) => x.improved[0]! > x.improved[4]!), count((x) => x.proven), Math.max(0, ...r.map((x) => x.bound - x.improved[4]!)), at(r.map((x) => x.found), 0.5), count((x) => !x.complete), fails].join());
}
save('final-methods.csv', methods);

const real = ['wishes,opt_in,no_or_silent,seeds,not_generated,mean_asking,planned_first_come,planned_pairs,planned_up_to_4,done_first_come,done_pairs,done_up_to_3,done_up_to_4,done_pairs_repaired,done_up_to_3_repaired,done_up_to_4_repaired,offers_up_to_4_repaired,broken_up_to_4_repaired,done_up_to_4_no_offline_queue,seeds_4_beats_pairs_repaired,seeds_pairs_beat_4_repaired,seeds_pairs_beat_4_once'];
for (const wishes of WISHES) for (const optIn of [0.5, 1]) for (const decline of DECLINES) {
  const { good: r, skipped } = pick('realized', (j) => j.wishes === wishes && j.optIn === optIn && j.decline === decline), m = (f: (x: (typeof r)[number]) => number) => mean(r.map(f));
  real.push([wishes, optIn, decline, r.length, skipped, m((x) => x.asking), ...[0, 1, 2].map((i) => mean(r.map((x) => x.planned[i]!))), m((x) => x.first), ...[0, 1, 2].map((i) => m((x) => x.once[i]!.helped)), ...[0, 1, 2].map((i) => m((x) => x.repaired[i]!.helped)), m((x) => x.repaired[2]!.offers), m((x) => x.repaired[2]!.broken), m((x) => x.noOffline.helped), r.filter((x) => x.repaired[2]!.helped > x.repaired[0]!.helped).length, r.filter((x) => x.repaired[0]!.helped > x.repaired[2]!.helped).length, r.filter((x) => x.once[0]!.helped > x.once[2]!.helped).length].join());
}
save('final-realized.csv', real);

const adopt = ['wishes,opt_in,share_of_others_who_help,seeds,not_generated,mean_asking,mean_helpers,improved_pairs,improved_up_to_4,percent_of_askers,percent_of_all_riders,seeds_nobody_helped'];
for (const wishes of WISHES) for (const helpers of [0, 0.3]) for (const optIn of OPT) { const { good: r, skipped } = pick('adoption', (j) => j.wishes === wishes && j.optIn === optIn && j.helpers === helpers); adopt.push([wishes, optIn, helpers, r.length, skipped, mean(r.map((x) => x.asking)), mean(r.map((x) => x.helpers)), mean(r.map((x) => x.pairs)), mean(r.map((x) => x.four)), share(sum(r.map((x) => x.four)), sum(r.map((x) => x.asking))), share(sum(r.map((x) => x.four)), 72 * r.length), r.filter((x) => !x.four).length].join()); }
save('final-adoption.csv', adopt);

const ablate = ['wishes,seeds,not_generated,helped_full_rules,without_nobody_worse_better_off,without_nobody_worse_worse_off,families_net_closer_with_goal,families_net_closer_without_goal,helped_with_family_goal,helped_with_journeys,helped_ignoring_journeys,double_booked_legs_ignoring_journeys,helped_same_coach_144,helped_across_coaches_144,checker_failures'];
for (const wishes of WISHES) { const { good: r, skipped } = pick('ablation', (j) => j.wishes === wishes), m = (f: (x: (typeof r)[number]) => number) => mean(r.map(f)), fails = sum(r.map((x) => x.bad)); bad += fails; ablate.push([wishes, r.length, skipped, m((x) => x.helped), m((x) => x.ruleBetter), m((x) => x.ruleWorse), m((x) => x.familiesWith), m((x) => x.familiesWithout), m((x) => x.helpedWithFamilies), m((x) => x.journeysRight), m((x) => x.journeysIgnored), m((x) => x.clashes), m((x) => x.sameCoach), m((x) => x.acrossCoaches), fails].join()); }
save('final-ablations.csv', ablate);
console.log(`Made-up data. ${jobs.length} runs, ${bad} checker failures. ${cpus()[0]!.model.trim()}, ${availableParallelism()} threads, load ${loadavg()[0]!.toFixed(1)}.`);
process.exitCode = bad ? 1 : 0;
