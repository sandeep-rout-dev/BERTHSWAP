import { describeBerth, findLayout, type Move } from '@berthswap/domain';
import { auditOutcome, buildGraph, loopsThrough, matchBest, proposeLoop } from '@berthswap/engine';
import { audit, isUuid, loadChart, type Run, type Session, type Tx, type World } from './core.ts';
import { Refusal } from './errors.ts';
import { matchInput } from './matching.ts';
import { loadPlan, membersOf, whyNot, type PlanRow } from './plans.ts';

export type ItemKind = 'REVIEW' | 'ENDING' | 'NO_REPORT' | 'TROUBLE' | 'TRAIN_CHANGED' | 'BROKEN' | 'REPORT' | 'APPEAL';
interface Item { readonly ref: string; readonly kind: ItemKind; readonly state: string; readonly minutes: number; readonly minutesLeft: number | null; readonly owner: string | null; readonly notes: number; readonly missing?: number; readonly number?: string; readonly about?: string }
const ENDING_MINUTES = 5;
const OPEN = ['PROPOSED', 'PARTIALLY_ACCEPTED', 'STAFF_REVIEW_PENDING', 'READY_CHECK'];
/** Ended before anything changed. With automatic matching off, a reviewer decides whether to look for a replacement. */
const ENDED_EARLY = ['DECLINED', 'WITHDRAWN', 'EXPIRED', 'STALE', 'REJECTED'];
export const caseNumber = (id: string) => `DC-${id.slice(0, 8).toUpperCase()}`;

/** Everything this role should look at now, the most urgent first. */
export async function deskOf(tx: Tx, w: World, run: Run, s: Session) {
  const now = w.now().getTime(), since = (d: Date) => Math.max(0, Math.floor((now - d.getTime()) / 60_000)), until = (d: Date | null) => (d ? Math.max(0, Math.floor((d.getTime() - now) / 60_000)) : null);
  const kept = new Map((await tx.query('select ref, owner, done from desk where run_id=$1', [run.id])).rows.map((r) => [r.ref as string, r as { owner: string | null; done: boolean }]));
  const notes = new Map((await tx.query('select ref, count(*)::int as n from desk_notes where run_id=$1 group by ref', [run.id])).rows.map((r) => [r.ref as string, r.n as number]));
  const extra = (ref: string) => ({ owner: kept.get(ref)?.owner ?? null, notes: notes.get(ref) ?? 0 });
  const items: Item[] = [];
  if (s.role === 'reviewer') {
    const { rows } = await tx.query(`select p.*, (select max(a.at) from audit a where a.plan_id=p.id and a.plan_version=p.version) as moved_at,
      (select a.detail->>'reason' from audit a where a.plan_id=p.id and a.plan_version=p.version and a.action='GO_STALE' limit 1) as why,
      (select count(*)::int from plan_members m where m.plan_id=p.id and m.version=p.version and m.report is null) as missing,
      exists (select 1 from cases c where c.plan_id=p.id and c.kind='HANDOVER' and c.state<>'RESOLVED') as trouble
      from plans p where p.run_id=$1 and not p.superseded and p.state = any($2)`, [run.id, [...OPEN, 'HANDOVER_PENDING', 'DISPUTED', ...ENDED_EARLY]]);
    for (const p of rows as (PlanRow & { moved_at: Date; why: string | null; missing: number; trouble: boolean })[]) {
      const end = p.state === 'READY_CHECK' ? p.ready_by : p.state === 'HANDOVER_PENDING' ? p.handover_by : OPEN.includes(p.state) ? p.expires_at : null, left = until(end);
      const kind: ItemKind | null = p.state === 'STAFF_REVIEW_PENDING' ? 'REVIEW' : p.state === 'DISPUTED' ? (p.trouble ? 'TROUBLE' : null) : p.state === 'HANDOVER_PENDING' ? (p.missing ? 'NO_REPORT' : null)
        : ENDED_EARLY.includes(p.state) ? (kept.get(p.id)?.done ? null : p.why === 'train changed' ? 'TRAIN_CHANGED' : !run.policy.auto ? 'BROKEN' : null) : left !== null && left < ENDING_MINUTES ? 'ENDING' : null;
      if (kind) items.push({ ref: p.id, kind, state: p.state, minutes: since(p.moved_at), minutesLeft: left, ...extra(p.id), ...(kind === 'NO_REPORT' && { missing: p.missing }) });
    }
  }
  if (s.role === 'moderator') for (const c of (await tx.query("select id, kind, state, at from cases where run_id=$1 and state<>'RESOLVED'", [run.id])).rows)
    items.push({ ref: c.id, kind: c.state === 'APPEALED' ? 'APPEAL' : c.kind === 'HANDOVER' ? 'TROUBLE' : 'REPORT', state: c.state, minutes: since(c.at), minutesLeft: null, ...extra(c.id), number: caseNumber(c.id), about: c.kind });
  items.sort((a, b) => (a.minutesLeft ?? 1e9) - (b.minutesLeft ?? 1e9) || b.minutes - a.minutes || (a.ref < b.ref ? -1 : 1));
  const chart = await loadChart(tx, run.id, run.revision);
  return { simulated: true, role: s.role, run: { id: run.id, mode: run.mode, revision: run.revision, train: chart.run.serviceNumber, originDate: chart.run.originDate, coaches: chart.coaches.map((c) => ({ id: c.physicalId, name: c.displayName })), stops: chart.route.map((c) => c.stationName) }, items };
}

/** Reviewers work on plans and moderators on cases. Anything else looks missing. */
async function mayOpen(tx: Tx, run: Run, s: Session, ref: string): Promise<void> {
  const table = s.role === 'reviewer' ? 'plans' : s.role === 'moderator' ? 'cases' : null;
  if (!table || !isUuid(ref) || !(await tx.query(`select 1 from ${table} where run_id=$1 and id=$2`, [run.id, ref])).rowCount) throw new Refusal('NOT_AVAILABLE');
}
export async function handle(tx: Tx, w: World, run: Run, s: Session, ref: string, action: 'TAKE' | 'RELEASE' | 'DONE'): Promise<void> {
  await mayOpen(tx, run, s, ref);
  const { rows: [old] } = await tx.query('select owner from desk where run_id=$1 and ref=$2', [run.id, ref]);
  if (old?.owner && old.owner !== s.actor) throw new Refusal('STALE_SNAPSHOT');
  // Only a finished matter can be put away. Anything still open stays in the queue until it is really settled.
  if (action === 'DONE' && !(await tx.query("select 1 from plans where run_id=$1 and id=$2 and not superseded and state = any($3)", [run.id, ref, ENDED_EARLY])).rowCount) throw new Refusal('NOT_AVAILABLE');
  await tx.query('insert into desk values ($1,$2,$3,$4) on conflict (run_id, ref) do update set owner=excluded.owner, done=desk.done or excluded.done', [run.id, ref, action === 'TAKE' ? s.actor : null, action === 'DONE']);
  await audit(tx, w, run.id, s.actor, `DESK_${action}`, { ref });
}
export async function addNote(tx: Tx, w: World, run: Run, s: Session, ref: string, text: string): Promise<void> {
  await mayOpen(tx, run, s, ref);
  await tx.query('insert into desk_notes (run_id, ref, author, text, at) values ($1,$2,$3,$4,$5)', [run.id, ref, s.actor, text, w.now()]);
}
/** What was done and when. Riders appear only as "a rider". */
export async function history(tx: Tx, run: Run, s: Session, ref: string) {
  await mayOpen(tx, run, s, ref);
  const { rows: events } = await tx.query("select at, actor, action, plan_version, detail from audit where run_id=$1 and (plan_id=$2 or detail->>'case'=$3 or detail->>'ref'=$3) order by seq", [run.id, ref, ref]);
  const { rows: notes } = await tx.query('select at, author, text from desk_notes where run_id=$1 and ref=$2 order by seq', [run.id, ref]);
  const known = (a: string) => (a === 'server' || a.startsWith('staff-') ? a : 'a rider');
  return { entries: [...events.map((e) => ({ kind: 'EVENT', at: e.at as Date, by: known(e.actor), text: e.action as string, version: e.plan_version as number | null, reason: known(e.actor) !== 'a rider' && typeof e.detail.reason === 'string' ? e.detail.reason : null })), ...notes.map((n) => ({ kind: 'NOTE', at: n.at as Date, by: n.author as string, text: n.text as string, version: null, reason: null }))].sort((a, b) => a.at.getTime() - b.at.getTime()) };
}

const placeOf = (resource: string) => { const [, coach, berth] = resource.split('/'); return { coach: coach!, berth: Number(berth) }; };
/** The berths of one plan, stop by stop: by ticket, as people sit now, and as they would sit. */
export async function comparePlan(tx: Tx, w: World, run: Run, p: PlanRow) {
  const chart = await loadChart(tx, run.id, run.revision), members = await membersOf(tx, p), moves = p.body.swaps.flatMap((x) => x.moves);
  const label = new Map(members.map((m, i) => [m.allocation_id, `Rider ${String.fromCharCode(65 + i)}`])), named = (id: string) => label.get(id) ?? 'Someone else';
  const seats = new Map((await tx.query('select allocation_id, resource from assignments where run_id=$1', [run.id])).rows.map((r) => [r.allocation_id as string, r.resource as string]));
  const present = chart.allocations.filter((a) => a.status !== 'CANCELLED' && a.status !== 'PENDING' && a.coachId && a.berthNumber), prefix = moves[0]!.from.split('/')[0]!;
  const applied = ['HANDOVER_PENDING', 'DISPUTED', 'COMPLETED'].includes(p.state);
  const after = (id: string, leg: number) => { const m: Move | undefined = moves.find((x) => x.allocationId === id && x.board <= leg && leg < x.alight); return m && !applied ? m.to : seats.get(id); };
  const berths = [...new Set(moves.flatMap((m) => [m.from, m.to]))].sort((a, b) => placeOf(a).berth - placeOf(b).berth).map((resource) => {
    const legs = chart.route.slice(0, -1).map((_, leg) => {
      const on = present.filter((a) => a.board <= leg && leg < a.alight), at = (where: (id: string) => string | undefined) => on.filter((a) => where(a.id) === resource);
      const next = at((id) => after(id, leg));
      return { ticket: on.filter((a) => `${prefix}/${a.coachId}/${a.berthNumber}` === resource).map((a) => named(a.id)), now: at((id) => seats.get(id)).map((a) => named(a.id)), after: next.map((a) => named(a.id)), collision: next.length > 1 && !next.every((a) => a.status === 'RAC'), getsOn: next.filter((a) => a.board === leg && leg > 0).map((a) => named(a.id)) };
    });
    return { berth: placeOf(resource).berth, coach: chart.coaches.find((c) => c.physicalId === placeOf(resource).coach)?.displayName ?? null, legs };
  });
  const open = OPEN.includes(p.state), why = open ? await whyNot(tx, w, run, p, members, { consent: false }) : null;
  const alternatives: { participants: string[]; riders: string[]; people: number }[] = [];
  if (open) {
    const g = buildGraph((await matchInput(tx, w, run)).input), same = (ids: readonly string[]) => [...ids].sort().join(), seen = new Set(p.body.swaps.map((x) => same(x.participants)));
    if (g.ok) for (const m of members) for (const x of loopsThrough(g.value, m.allocation_id, 20_000, undefined, run.policy.maxLoop).loops) {
      if (alternatives.length === 5 || seen.has(same(x.participants))) continue;
      seen.add(same(x.participants)); alternatives.push({ participants: [...x.participants], riders: x.participants.map(named), people: x.participants.length });
    }
  }
  return { stops: chart.route.map((c) => c.stationName), berths, problems: why ? (why.startsWith('checker: ') ? why.slice(9).split(',') : [why.toUpperCase().replaceAll(' ', '_')]) : [], alternatives, labels: Object.fromEntries(label), better: moves.filter((m) => m.gain > 0).length, expiresAt: (p.state === 'READY_CHECK' ? p.ready_by! : p.expires_at).toISOString() };
}
/** What another combination would do, worked out without saving anything. */
export async function dryRun(tx: Tx, w: World, run: Run, id: string, participants: readonly string[]) {
  const p = await loadPlan(tx, run.id, id), members = new Set((await membersOf(tx, p)).map((m) => m.allocation_id)), g = buildGraph((await matchInput(tx, w, run)).input);
  const swap = g.ok && OPEN.includes(p.state) && participants.length <= run.policy.maxLoop && participants.some((x) => members.has(x)) ? proposeLoop(g.value, participants) : null;
  if (!swap?.ok) return { possible: false };
  const { rows: [r] } = await tx.query('select count(distinct p.id)::int as n from plans p join plan_members m on m.plan_id=p.id and m.version=p.version where p.run_id=$1 and p.id<>$2 and not p.superseded and p.state = any($3) and m.allocation_id = any($4)', [run.id, p.id, OPEN, participants]);
  return { possible: true, people: swap.value.moves.length, better: swap.value.moves.filter((m) => m.gain > 0).length, moves: swap.value.moves.map((m) => ({ from: placeOf(m.from).berth, to: placeOf(m.to).berth })), alsoEnds: r.n as number };
}

/** The mock coach: which berths are free on which stretch, and how far each open plan is. No booking is named. */
export async function coachView(tx: Tx, run: Run) {
  const chart = await loadChart(tx, run.id, run.revision), riders = new Map(chart.allocations.map((a) => [a.id, a]));
  const seats = Map.groupBy((await tx.query('select allocation_id, resource, shared from assignments where run_id=$1', [run.id])).rows, (r) => { const x = placeOf(r.resource); return `${x.coach}/${x.berth}`; });
  const coaches = chart.coaches.map((c) => {
    const l = findLayout(c);
    if (!l.ok) return { name: c.displayName, unsupported: true, berths: [] };
    return { name: c.displayName, provenance: l.value.provenance.label, berths: l.value.berths.map(({ number }) => {
      const here = (seats.get(`${c.physicalId}/${number}`) ?? []).map((r) => ({ ...riders.get(r.allocation_id)!, shared: r.shared as boolean })), at = (leg: number) => here.filter((a) => a.board <= leg && leg < a.alight), b = describeBerth(l.value, number);
      const legs = chart.route.slice(0, -1).map((_, leg) => (!at(leg).length ? 'FREE' : at(leg).some((a) => a.shared) ? 'SHARED' : 'TAKEN'));
      return { berth: number, kind: b.ok ? b.value.kind : null, bay: b.ok ? b.value.bay : null, legs, changesAt: legs.flatMap((_, leg) => (leg > 0 && at(leg).map((a) => a.id).join() !== at(leg - 1).map((a) => a.id).join() ? [leg] : [])) };
    }) };
  });
  const { rows: plans } = await tx.query("select p.id, p.state, p.expires_at, count(*)::int as people, (count(*) filter (where m.decision='ACCEPTED'))::int as agreed from plans p join plan_members m on m.plan_id=p.id and m.version=p.version where p.run_id=$1 and not p.superseded and p.state = any($2) group by p.id, p.version order by p.created_at, p.id", [run.id, [...OPEN, 'HANDOVER_PENDING', 'DISPUTED']]);
  const { rows: [asking] } = await tx.query("select count(*)::int as n from requests where run_id=$1 and state='ACTIVE'", [run.id]);
  return { simulated: true, stops: chart.route.map((c) => c.stationName), coaches, asking: asking.n as number, plans: plans.map((p) => ({ id: p.id, state: p.state, people: p.people, agreed: p.agreed, expiresAt: p.expires_at })) };
}
/** The best set of swaps right now, as a preview. Nobody is asked. */
export async function results(tx: Tx, w: World, run: Run) {
  const { input } = await matchInput(tx, w, run, { skipBusy: true }), r = matchBest(input, { maxLength: run.policy.maxLoop });
  if (!r.ok) throw new Refusal('NOT_AVAILABLE');
  const o = auditOutcome(input, r.value.swaps), { rows: said } = await tx.query('select answer, count(*)::int as n from feedback where run_id=$1 group by answer', [run.id]), total = said.reduce((t, x) => t + x.n, 0);
  return { simulated: true, asking: o.overall.asked, helped: o.overall.helped, swaps: r.value.swaps.map((x) => ({ people: x.moves.length, better: x.moves.filter((m) => m.gain > 0).length })), proven: r.value.primaryProven, byWish: o.byWish, /** Totals only, and only when five or more have answered. */ feedback: total < 5 ? null : Object.fromEntries(said.map((x) => [x.answer, x.n])) };
}

/** Removes anything that looks like a way to find someone. Names in free text cannot be spotted safely, so a rider's own words are left out altogether. */
const clean = (s: string) => s.replace(/[\w.+-]+@[\w.-]+/g, '[removed]').replace(/\b(?:DEMO|KEY|INV)-\w+/gi, '[removed]').replace(/\b(?:rider|alloc)-\w+/gi, '[removed]').replace(/\+?\d(?:[\s-]?\d){4,}/g, '[removed]');
export async function exportCase(tx: Tx, w: World, run: Run, s: Session, id: string, reason: string) {
  await mayOpen(tx, run, s, id);
  const { rows: [c] } = await tx.query('select * from cases where run_id=$1 and id=$2', [run.id, id]);
  const { entries } = await history(tx, run, s, id);
  await audit(tx, w, run.id, s.actor, 'EXPORT_CASE', { case: id, reason });
  return { simulated: true, number: caseNumber(id), about: c.kind, state: c.state, opened: c.at, answer: c.note && clean(c.note), appealed: c.appeal !== null, words: 'The rider’s own words are left out, because they could say who it is.', steps: entries.map((e) => ({ at: e.at, by: e.by, text: e.kind === 'NOTE' ? clean(e.text) : e.text })) };
}
