import { randomUUID } from 'node:crypto';
import { findLayout, type Bundle, type MatchInput, type Swap } from '@berthswap/domain';
import { verifyCertificate } from '@berthswap/checker';
import { buildGraph, certify, findLoops, forcedChoice, proposeLoop, type Certificate } from '@berthswap/engine';
import { audit, canonical, isUuid, sha, type Run, type Session, type Tx, type World } from './core.ts';
import { Refusal } from './errors.ts';
import { createPlan, matchInput } from './matching.ts';
import { loadPlan, membersOf } from './plans.ts';

const OTHERS_SHOWN = 8;
const BROKEN = ['DECLINED', 'WITHDRAWN', 'EXPIRED', 'STALE', 'REJECTED'];
const berth = (resource: string) => Number(resource.split('/')[2]);
/** Everything a choice rests on. Waiting time is left out: it only settles exact ties, and it changes every minute. */
const markOf = (run: Run, i: MatchInput) => sha(canonical({ revision: run.revision, chart: i.chart, requests: i.requests.map(({ waitedMinutes: _w, ...r }) => r), blocks: [...(i.blocks ?? [])].map((b) => b.join('|')).sort(), parties: i.parties ?? [], longest: run.policy.maxLoop }));
/** One swap as staff may see it: berths and stops, no booking and no person. */
const shown = (i: MatchInput, s: Swap, tied: number | null = null) => ({ people: s.moves.length, better: s.moves.filter((m) => m.gain > 0).length, from: i.chart.route.calls[s.moves[0]!.board]!.stationName, to: i.chart.route.calls[s.moves[0]!.alight]!.stationName, moves: s.moves.map((m) => ({ from: berth(m.from), to: berth(m.to), better: m.gain > 0 })), tied });
const tiedTo = (bundles: readonly Bundle[], index: number) => { const at = bundles.findIndex((b) => b.swaps.includes(index)); return at < 0 ? null : at; };

interface Saved { readonly certificate: Certificate; readonly others: readonly Swap[]; readonly facts: object }
/** Steps 1 to 6: look, connect, list, choose, check and explain. Nobody is asked and nothing changes. */
export async function optimize(tx: Tx, w: World, run: Run, s: Session) {
  const { input } = await matchInput(tx, w, run, { skipBusy: true }), graph = buildGraph(input), longest = run.policy.maxLoop;
  if (!graph.ok) throw new Refusal('NOT_AVAILABLE');
  const certificate = certify(input, { maxLength: longest }), verdict = verifyCertificate(JSON.parse(JSON.stringify(certificate))), search = findLoops(graph.value, { maxLength: longest }), loops = search.loops.flatMap((ids) => { const x = proposeLoop(graph.value, ids); return x.ok ? [x.value] : []; });
  const key = (x: Swap) => x.participants.join(), chosen = new Set(certificate.swaps.map(key)), better = (x: Swap) => x.moves.filter((m) => m.gain > 0).length;
  const others = loops.filter((x) => !chosen.has(key(x))).sort((a, b) => better(b) - better(a) || a.moves.length - b.moves.length || (key(a) < key(b) ? -1 : 1)).slice(0, OTHERS_SHOWN), size = (n: number) => search.loops.filter((x) => x.length === n).length;
  const pairs = certify(input, { maxLength: 2 }), layouts = input.chart.coaches.flatMap((c) => { const l = findLayout(c); return l.ok ? [l.value.berths.length] : []; }), { rows: [seats] } = await tx.query('select count(*)::int as n from assignments where run_id=$1', [run.id]);
  const facts = {
    longest, seated: seats.n as number, berths: layouts.reduce((t, n) => t + n, 0), asking: input.requests.length, exchanges: [...graph.value.arcs.values()].reduce((t, m) => t + m.size, 0),
    candidates: { 2: size(2), 3: size(3), 4: size(4), complete: search.complete }, best: { helped: certificate.score.improved, most: certificate.bound, proven: certificate.primaryProven }, pairsOnly: pairs.score.improved,
    checker: { agrees: verdict.problems.length === 0, problems: verdict.problems }, fingerprint: sha(canonical(certificate)).slice(0, 12),
  };
  const id = randomUUID();
  await tx.query('insert into optimizations values ($1,$2,$3,$4,$5,$6,null)', [id, run.id, run.revision, markOf(run, input), w.now(), JSON.stringify({ certificate, others, facts } satisfies Saved)]);
  await audit(tx, w, run.id, s.actor, 'OPTIMIZE', { asking: facts.asking, helped: facts.best.helped, proven: facts.best.proven, fingerprint: facts.fingerprint });
  return view(tx, w, run, id);
}
const load = async (tx: Tx, run: Run, id: string): Promise<{ id: string; revision: number; mark: string; at: Date; body: Saved; plans: string[] | null }> => { const { rows: [r] } = isUuid(id) ? await tx.query('select * from optimizations where id=$1 and run_id=$2', [id, run.id]) : { rows: [] }; if (!r) throw new Refusal('NOT_AVAILABLE'); return r; };
const fits = async (tx: Tx, w: World, run: Run, mark: string) => markOf(run, (await matchInput(tx, w, run, { skipBusy: true })).input) === mark;

/** The nine steps as they stand now. Steps 7 to 9 follow the real plans. */
export async function view(tx: Tx, w: World, run: Run, id: string) {
  const o = await load(tx, run, id), { certificate: c, others, facts } = o.body;
  const { rows } = o.plans ? await tx.query("select p.id, p.state, count(m.*)::int as people, (count(*) filter (where m.decision='ACCEPTED'))::int as agreed, exists (select 1 from audit a where a.plan_id=p.id and a.plan_version=p.version and a.action='REVIEW_APPROVE') as approved, exists (select 1 from audit a where a.plan_id=p.id and a.action='COMMIT') as changed from plans p join plan_members m on m.plan_id=p.id and m.version=p.version where p.id = any($1::uuid[]) and not p.superseded group by p.id, p.version", [o.plans]) : { rows: [] };
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((t, r) => t + f(r), 0);
  return {
    simulated: true, id, at: o.at, sent: o.plans !== null, stale: o.plans === null && !(await fits(tx, w, run, o.mark)), ...facts,
    swaps: c.swaps.map((x, i) => shown(c.input, x, tiedTo(c.bundles, i))), others: others.map((x) => shown(c.input, x)),
    progress: o.plans && { plans: o.plans.length, people: sum((r) => r.people), agreed: sum((r) => r.agreed), waitingReview: sum((r) => Number(r.state === 'STAFF_REVIEW_PENDING')), approved: sum((r) => Number(r.approved)), changed: sum((r) => Number(r.changed)), ended: sum((r) => Number(BROKEN.includes(r.state))) },
  };
}
/** Creates one plan for each package and one for each swap that stands alone. Every rider is asked from the beginning. */
async function offer(tx: Tx, w: World, run: Run, input: MatchInput, rows: Awaited<ReturnType<typeof matchInput>>['rows'], swaps: readonly Swap[], bundles: readonly Bundle[]): Promise<string[]> {
  const tied = new Set(bundles.flatMap((b) => b.swaps)), ids: string[] = [];
  for (const b of bundles) ids.push((await createPlan(tx, w, run, input, b.swaps.map((i) => swaps[i]!), b, rows)).id);
  for (const [i, s] of swaps.entries()) if (!tied.has(i)) ids.push((await createPlan(tx, w, run, input, [s], undefined, rows)).id);
  return ids;
}
/** Step 7. Refused if anything the answer rests on has changed since. */
export async function send(tx: Tx, w: World, run: Run, s: Session, id: string) {
  const o = await load(tx, run, id), { certificate: c } = o.body;
  if (run.mode !== 'OPEN') throw new Refusal('RUN_FROZEN');
  if (!c.swaps.length || verifyCertificate(c).problems.length) throw new Refusal('NOT_AVAILABLE');
  const { input, rows } = await matchInput(tx, w, run, { skipBusy: true });
  if (o.plans || markOf(run, input) !== o.mark) throw new Refusal('STALE_SNAPSHOT');
  const ids = await offer(tx, w, run, input, rows, c.swaps, c.bundles);
  await tx.query('update optimizations set plans=$2 where id=$1', [id, JSON.stringify(ids)]);
  await audit(tx, w, run.id, s.actor, 'OPTIMIZE_SEND', { plans: ids.length });
  return { plans: ids.length };
}
/** What forcing one swap would do to everybody else. The search is run again with that swap fixed. */
export async function explain(tx: Tx, run: Run, id: string, b: { list: 'SWAPS' | 'OTHERS'; index: number }) {
  const { body: { certificate: c, others } } = await load(tx, run, id), x = (b.list === 'SWAPS' ? c.swaps : others)[b.index];
  if (!x) throw new Refusal('NOT_AVAILABLE');
  const f = forcedChoice(c.input, x.participants, { maxLength: c.maxLength });
  // A swap that exists only as part of a group's package cannot be weighed on its own.
  if (!f.possible) return { possible: false, tied: true };
  return { possible: true, tied: false, helpedBest: f.best.improved, helpedForced: f.forced.improved, fewerPeople: f.fewerPeople, sharedBerths: f.competesFor.map((a) => c.input.chart.allocations.find((y) => y.id === a)!.berthNumber!).sort((p, q) => p - q), proven: f.proven };
}

/**
 * Looks again only at the riders a broken plan could still concern: those who are left, everyone they could exchange with, and so on.
 * Riders outside that circle share no possible swap with them, so their plans and chances cannot be affected.
 */
async function around(tx: Tx, w: World, run: Run, planId: string) {
  const p = await loadPlan(tx, run.id, planId), { input, rows } = await matchInput(tx, w, run, { skipBusy: true }), g = buildGraph(input);
  if (!BROKEN.includes(p.state) || !g.ok) throw new Refusal('NOT_AVAILABLE');
  const next = new Map<string, Set<string>>(), join = (a: string, b: string) => { for (const [x, y] of [[a, b], [b, a]] as const) next.set(x, (next.get(x) ?? new Set()).add(y)); };
  for (const [a, to] of g.value.arcs) for (const b of to.keys()) join(a, b);
  for (const party of input.parties ?? []) for (const m of party.members) join(party.members[0]!, m);
  const near = new Set((await membersOf(tx, p)).map((m) => m.allocation_id)), todo = [...near];
  for (let a = todo.pop(); a !== undefined; a = todo.pop()) for (const b of next.get(a) ?? []) if (!near.has(b)) { near.add(b); todo.push(b); }
  const part: MatchInput = { ...input, requests: input.requests.filter((r) => near.has(r.allocationId)), ...(input.parties && { parties: input.parties.filter((x) => x.members.every((m) => near.has(m))) }) };
  const c = certify(part, { maxLength: run.policy.maxLoop }), { rows: [open] } = await tx.query("select count(*)::int as n from plans where run_id=$1 and id<>$2 and not superseded and state = any($3)", [run.id, planId, ['PROPOSED', 'PARTIALLY_ACCEPTED', 'STAFF_REVIEW_PENDING', 'READY_CHECK', 'HANDOVER_PENDING']]);
  return { p, part, rows, c, mark: sha(`${planId}:${markOf(run, part)}`), untouched: open.n as number };
}
export async function repair(tx: Tx, w: World, run: Run, id: string) {
  const { part, c, mark, untouched } = await around(tx, w, run, id);
  if (!c.swaps.length) return { possible: false, reason: 'NOTHING_LEFT', untouched };
  return { possible: true, mark, untouched, helped: c.score.improved, proven: c.primaryProven, swaps: c.swaps.map((x, i) => shown(part, x, tiedTo(c.bundles, i))) };
}
export async function sendRepair(tx: Tx, w: World, run: Run, s: Session, id: string, mark: string) {
  if (run.mode !== 'OPEN') throw new Refusal('RUN_FROZEN');
  const { p, part, rows, c, mark: now } = await around(tx, w, run, id);
  if (now !== mark || !c.swaps.length || verifyCertificate(JSON.parse(JSON.stringify(c))).problems.length) throw new Refusal('STALE_SNAPSHOT');
  const ids = await offer(tx, w, run, part, rows, c.swaps, c.bundles);
  await tx.query('insert into desk values ($1,$2,null,true) on conflict (run_id, ref) do update set done=true', [run.id, id]);
  await audit(tx, w, run.id, s.actor, 'REPAIR', { plans: ids.length }, p);
  return { plans: ids.length };
}
