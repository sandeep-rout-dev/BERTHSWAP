/** The research bets that needed riders over time or a changing train: G2, G3, G6 and G10, and the fairness audit. Writes benchmarks/bets-*.csv. */
import { fileURLToPath } from 'node:url';
import { findLayout, type MatchInput, type Swap } from '@berthswap/domain';
import { check } from '@berthswap/checker';
import { buildGraph, findLoops, matchWith, type BestResult } from '@berthswap/engine';
import { worldMatchInput } from '@berthswap/simulator';
import { at, best, helped, mean, rngFor, save, spread, worldOf } from './final.ts';

type Kind = 'scarce' | 'backup' | 'rehearse' | 'wait' | 'fair';
interface Job { readonly kind: Kind; readonly a: string; readonly b: number; readonly k: number }
const seeds = Array.from({ length: 30 }, (_, k) => k), WISHES = ['BALANCED', 'MOSTLY_LOWER'] as const, TRIES = 20;
const make = (kind: Kind, as: readonly string[], bs: readonly number[], runs = seeds.length) => as.flatMap((a) => bs.flatMap((b) => Array.from({ length: runs }, (_, k) => k).map((k): Job => ({ kind, a, b, k }))));
const jobs: Job[] = [...make('scarce', WISHES, [0.5, 1], 200), ...make('backup', WISHES, [0, 4, 12]), ...make('rehearse', ['MIXED', 'SHORT'], [1]), ...make('wait', WISHES, [0.25, 1]), ...make('fair', WISHES, [0.5, 1])];

const only = (i: MatchInput, keep: (id: string) => boolean): MatchInput => ({ ...i, requests: i.requests.filter((r) => keep(r.allocationId)) });
const inside = (swaps: readonly Swap[]) => new Set(swaps.flatMap((s) => s.participants));
/** How easily the riders left behind could be served later: the berths in the coach that would suit each of them, whoever holds them. After a best answer nobody left has a swap open, so counting open swaps would say nothing. */
const promise = (i: MatchInput) => { const l = findLayout(i.chart.coaches[0]!); if (!l.ok) throw new Error('layout'); return i.requests.reduce((t, r) => t + l.value.berths.filter((b) => r.options.some((o) => o.kinds?.includes(b.kind))).length, 0); };
/** Riders who still appear in at least one possible circle. */
const reach = (i: MatchInput) => { const g = buildGraph(i); if (!g.ok) throw new Error('graph'); return new Set(findLoops(g.value).loops.flat()).size; };
/** Different answers that are exactly as good on every goal. Waiting time is the last tie-break, so inventing waits leads to other answers. Repeats of the same set are dropped. */
const equals = (i: MatchInput): BestResult[] => {
  const first = best(i), key = (r: BestResult) => r.swaps.map((x) => x.participants.join()).sort().join('|'), all = new Map([[key(first), first]]);
  for (let t = 1; t < TRIES; t++) { const rng = rngFor(`tie-${t}`), r = best({ ...i, requests: i.requests.map((x) => ({ ...x, waitedMinutes: rng.int(10_000) })) }, 4, `tie-${t}`); if (r.score.improved === first.score.improved && r.score.totalGain === first.score.totalGain && r.score.moves === first.score.moves && !all.has(key(r))) all.set(key(r), r); }
  return [...all.values()];
};
/** Answers that help just as many people, but other people: one helped rider at a time is left out, and the search runs again. Total gain may be lower. */
const others = (i: MatchInput): BestResult[] => { const first = best(i), who = (r: BestResult) => [...inside(r.swaps)].sort().join(), all = new Map([[who(first), first]]); for (const id of inside(first.swaps)) { const r = best(only(i, (x) => x !== id)); if (r.score.improved === first.score.improved && !all.has(who(r))) all.set(who(r), r); } return [...all.values()]; };
const must = <T>(x: T | null): T => { if (x === null) throw new Error('A world could not be made.'); return x; };

const RUN = {
  /** G2. Half the riders ask later. Does keeping rare options open for those left behind serve more people in the end? */
  scarce({ a, b, k }: Job) {
    const w = must(worldOf(`final-g2-${a}-${b}-${k}`, 72, { wishes: a as 'BALANCED', optIn: b })), i = worldMatchInput(w), order = rngFor(`g2-${k}`).shuffle(i.requests.map((r) => r.allocationId)), early = new Set(order.slice(0, Math.ceil(order.length / 2))), now = only(i, (id) => early.has(id));
    const end = (r: BestResult) => { const gone = inside(r.swaps), rest = only(i, (id) => !gone.has(id)), then = best(rest); return { total: helped(r.swaps) + helped(then.swaps), stranded: rest.requests.length - reach(rest), bad: check(now, r.swaps).length + check(rest, then.swaps).length }; };
    const same = equals(now), groups = new Set(same.map((r) => [...inside(r.swaps)].sort().join())).size, all = others(now), usual = end(all[0]!), kept = [...all].map((r) => ({ r, open: promise(only(now, (id) => !inside(r.swaps).has(id))) })).sort((x, y) => y.open - x.open)[0]!, careful = end(kept.r);
    return { ways: same.length, groups, other: all.length, gain: kept.r.score.totalGain - all[0]!.score.totalGain, usual, careful };
  },
  /** G3. One member of a swap says no, after `b` other riders have left. A stored backup against working it out again. */
  backup({ a, b, k }: Job) {
    const i = worldMatchInput(must(worldOf(`final-g3-${a}-${k}`, 72, { wishes: a as 'BALANCED', optIn: 0.5 }))), r = best(i), s = r.swaps[0]; if (!s) return null;
    const others = inside(r.swaps.slice(1)), free = only(i, (id) => !others.has(id)), t0 = performance.now(), stored = new Map(s.participants.map((m) => [m, best(only(free, (id) => id !== m))])), ready = performance.now() - t0;
    const rng = rngFor(`g3-${k}-${b}`), no = rng.pick(s.participants), left = new Set(rng.shuffle(free.requests.map((x) => x.allocationId).filter((id) => id !== no)).slice(0, b)), t1 = performance.now(), fresh = best(only(free, (id) => id !== no && !left.has(id))), again = performance.now() - t1;
    const backup = stored.get(no)!, valid = backup.swaps.filter((x) => x.participants.every((id) => !left.has(id)));
    return { stale: backup.swaps.length - valid.length, stored: backup.swaps.length, backup: helped(valid), fresh: helped(fresh.swaps), prepareMs: ready, againMs: again };
  },
  /** G6. How much of a choice survives each change of the train, and whether an equally good choice survives better. No likelihood is claimed for any change. */
  rehearse({ a, k }: Job) {
    const i = worldMatchInput(must(worldOf(`final-g6-${a}-${k}`, 72, { journeys: a as 'MIXED', optIn: 1 }))), last = i.chart.route.calls.length - 1, trip = new Map(i.chart.allocations.map((x) => [x.id, x]));
    const under = (r: BestResult, skipped: number) => helped(r.swaps.filter((s) => s.participants.every((id) => trip.get(id)!.board !== skipped && trip.get(id)!.alight !== skipped))), stops = Array.from({ length: last - 1 }, (_, n) => n + 1);
    const inCoach = (r: BestResult) => Math.max(0, ...i.chart.coaches.map((c) => helped(r.swaps.filter((s) => s.participants.some((id) => trip.get(id)!.coachId === c.physicalId))))), see = (r: BestResult) => ({ all: helped(r.swaps), skips: stops.map((n) => under(r, n)), worst: Math.min(...stops.map((n) => under(r, n))), renamed: helped(r.swaps) - inCoach(r) });
    const all = others(i).map(see), usual = all[0]!, careful = [...all].sort((x, y) => y.worst - x.worst || y.skips.reduce((p, q) => p + q, 0) - x.skips.reduce((p, q) => p + q, 0))[0]!;
    return { ways: all.length, usual, careful };
  },
  /** G10. Riders arrive over four hours and give up after their own patience. Match at once, or gather them first? */
  wait({ a, b, k }: Job) {
    const i = worldMatchInput(must(worldOf(`final-g10-${a}-${b}-${k}`, 72, { wishes: a as 'BALANCED', optIn: b }))), rng = rngFor(`g10-${k}`), riders = i.requests.map((r) => ({ id: r.allocationId, comes: rng.next() * 240, stays: -Math.log(1 - rng.next()) * 60 }));
    return [0, 10, 30, 60].map((every) => {
      const ticks = every ? Array.from({ length: Math.ceil(300 / every) }, (_, n) => (n + 1) * every) : riders.map((r) => r.comes).sort((x, y) => x - y), done = new Map<string, number>(); let better = 0;
      for (const t of ticks) { const here = new Set(riders.filter((r) => r.comes <= t && t <= r.comes + r.stays && !done.has(r.id)).map((r) => r.id)); if (here.size < 2) continue; const r = best(only(i, (id) => here.has(id))); better += helped(r.swaps); for (const id of inside(r.swaps)) done.set(id, t); }
      return { every, better, wait: riders.filter((r) => done.has(r.id)).map((r) => done.get(r.id)! - r.comes), gone: riders.length - done.size };
    });
  },
  /** Who is helped, by first wish and by present berth. Nothing personal exists to compare. */
  fair({ a, b, k }: Job) {
    const i = worldMatchInput(must(worldOf(`final-fair-${a}-${b}-${k}`, 72, { wishes: a as 'BALANCED', optIn: b }))), first = matchWith('FIRST_COME', i); if (!first.ok) throw new Error('first come');
    const g = buildGraph(i); if (!g.ok) throw new Error('graph');
    const sets = [first.value.swaps, best(i, 2).swaps, best(i).swaps].map((s) => new Set(s.flatMap((x) => x.moves).filter((m) => m.gain > 0).map((m) => m.allocationId)));
    return i.requests.map((r) => ({ wish: r.options[0]!.kinds?.[0] ?? 'NONE', berth: g.value.riders.get(r.allocationId)!.kind, helped: sets.map((s) => s.has(r.allocationId)) }));
  },
};
const work = (j: Job) => (RUN[j.kind] as (j: Job) => object | null)(j);
const answers = await spread(fileURLToPath(import.meta.url), jobs, work);
const of = <K extends Kind>(kind: K, a: string, b: number) => jobs.flatMap((j, n) => (j.kind === kind && j.a === a && j.b === b && answers[n] ? [answers[n] as NonNullable<ReturnType<(typeof RUN)[K]>>] : []));
let bad = 0;

const g2 = ['wishes,opt_in,seeds,mean_equal_answers,mean_rider_groups_in_them,mean_answers_helping_other_riders,gain_given_up,helped_usual,helped_keeping_rare_options,stranded_usual,stranded_keeping,seeds_better,seeds_same,seeds_worse,checker_failures'];
for (const a of WISHES) for (const b of [0.5, 1]) { const r = of('scarce', a, b), d = r.map((x) => x.careful.total - x.usual.total), f = r.reduce((t, x) => t + x.usual.bad + x.careful.bad, 0); bad += f; g2.push([a, b, r.length, mean(r.map((x) => x.ways)), mean(r.map((x) => x.groups)), mean(r.map((x) => x.other)), mean(r.map((x) => -x.gain)), mean(r.map((x) => x.usual.total), 2), mean(r.map((x) => x.careful.total), 2), mean(r.map((x) => x.usual.stranded), 2), mean(r.map((x) => x.careful.stranded), 2), d.filter((x) => x > 0).length, d.filter((x) => x === 0).length, d.filter((x) => x < 0).length, f].join()); }
if (!jobs.some((j, n) => j.kind === 'scarce' && (answers[n] as { other: number }).other > 1)) throw new Error('G2 compared nothing: every answer was the same.');
save('bets-g2-rare-options.csv', g2);
const g3 = ['wishes,others_who_left,seeds,backups_stored,backups_stale,helped_by_backup,helped_by_working_it_out_again,ms_to_prepare_backups,ms_to_work_out_again'];
for (const a of WISHES) for (const b of [0, 4, 12]) { const r = of('backup', a, b); g3.push([a, b, r.length, mean(r.map((x) => x.stored), 2), mean(r.map((x) => x.stale), 2), mean(r.map((x) => x.backup), 2), mean(r.map((x) => x.fresh), 2), at(r.map((x) => x.prepareMs), 0.5).toFixed(1), at(r.map((x) => x.againMs), 0.5).toFixed(1)].join()); }
save('bets-g3-backup.csv', g3);
const g6 = ['journeys,seeds,mean_answers_helping_other_riders,helped,left_after_any_one_stop_is_skipped,worst_stop_usual,worst_stop_careful,left_after_a_coach_is_renamed,seeds_careful_better'];
for (const a of ['MIXED', 'SHORT']) { const r = of('rehearse', a, 1); g6.push([a, r.length, mean(r.map((x) => x.ways)), mean(r.map((x) => x.usual.all)), mean(r.flatMap((x) => x.usual.skips)), mean(r.map((x) => x.usual.worst), 2), mean(r.map((x) => x.careful.worst), 2), mean(r.map((x) => x.usual.renamed)), r.filter((x) => x.careful.worst > x.usual.worst).length].join()); }
save('bets-g6-rehearsal.csv', g6);
const g10 = ['wishes,opt_in,gather_minutes,seeds,helped,median_wait_minutes,left_without_a_swap,seeds_better_than_at_once,seeds_worse_than_at_once'];
for (const a of WISHES) for (const b of [0.25, 1]) { const r = of('wait', a, b); [0, 10, 30, 60].forEach((every, n) => g10.push([a, b, every, r.length, mean(r.map((x) => x[n]!.better)), at(r.flatMap((x) => x[n]!.wait), 0.5).toFixed(1), mean(r.map((x) => x[n]!.gone)), r.filter((x) => x[n]!.better > x[0]!.better).length, r.filter((x) => x[n]!.better < x[0]!.better).length].join())); }
save('bets-g10-waiting.csv', g10);
const fair = ['wishes,opt_in,grouped_by,group,asked,percent_first_come,percent_pairs,percent_up_to_4'];
for (const a of WISHES) for (const b of [0.5, 1]) { const all = of('fair', a, b).flat(); for (const by of ['wish', 'berth'] as const) for (const [group, r] of [...Map.groupBy(all, (x) => x[by])].sort(([x], [y]) => (x < y ? -1 : 1))) fair.push([a, b, by === 'wish' ? 'first_wish' : 'present_berth', group, r.length, ...[0, 1, 2].map((n) => ((100 * r.filter((x) => x.helped[n]).length) / r.length).toFixed(0))].join()); }
save('final-fairness.csv', fair);
console.log(`Made-up data. ${jobs.length} runs, ${bad} checker failures.`);
process.exitCode = bad ? 1 : 0;
