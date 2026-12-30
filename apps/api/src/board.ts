import { randomUUID } from 'node:crypto';
import { berthKind, describeBerth, findLayout, type BerthKind } from '@berthswap/domain';
import { buildGraph, loopsThrough, proposeLoop } from '@berthswap/engine';
import { isUuid, later, mustBeMember, type Run, type Session, type Tx, type World } from './core.ts';
import { Refusal } from './errors.ts';
import { createPlan, matchInput } from './matching.ts';

export type Part = 'FRONT' | 'MIDDLE' | 'REAR';
export interface Search { readonly journeyId: string; readonly kind?: BerthKind; readonly part?: Part; readonly sameJourney?: boolean; readonly sort: 'FIT' | 'RECENT' }
/** What another rider may learn about a post: a berth type and a third of the coach, never a number or a name. */
interface Card { readonly post: string; readonly kind: BerthKind; readonly part: Part; readonly sameJourney: boolean; readonly age: 'NEW' | 'EARLIER'; readonly fits: boolean }
type Entry = Card & { readonly allocationId: string };

/** Fewer posts than this are never listed, so that narrow filters cannot point at one person. */
export const MIN_POSTS = 3;
const PAGE = 10, SEARCH_MINUTES = 5;

/** Everyone free to be asked right now, seen through the same rules as automatic matching. */
async function freeRiders(tx: Tx, w: World, run: Run, journeyId: string) {
  const { input, rows } = await matchInput(tx, w, run, { skipBusy: true });
  const graph = buildGraph(input);
  if (!graph.ok) throw new Refusal('NOT_AVAILABLE');
  return { input, rows, graph: graph.value, me: input.chart.allocations.find((a) => a.id === journeyId)! };
}

export async function searchBoard(tx: Tx, w: World, run: Run, s: Session, q: Search) {
  await mustBeMember(tx, s, q.journeyId);
  const { input, graph, me } = await freeRiders(tx, w, run, q.journeyId);
  const coach = input.chart.coaches.find((c) => c.physicalId === me.coachId), layout = coach && findLayout(coach);
  const entries: Entry[] = [];
  if (layout?.ok) {
    const bays = Math.max(...layout.value.berths.map((b) => b.bay)), hidden = new Set((input.blocks ?? []).flatMap(([a, b]) => (a === s.holder ? [b] : b === s.holder ? [a] : [])));
    for (const r of [...input.requests].reverse()) {
      const a = input.chart.allocations.find((x) => x.id === r.allocationId)!, b = a.berthNumber ? describeBerth(layout.value, a.berthNumber) : null;
      if (a.holder === s.holder || hidden.has(a.holder) || a.coachId !== me.coachId || !b?.ok || berthKind(input.chart, a.coachId, a.berthNumber) === null) continue;
      entries.push({
        post: randomUUID(), allocationId: a.id, kind: b.value.kind, part: (['FRONT', 'MIDDLE', 'REAR'] as const)[Math.min(2, Math.floor(((b.value.bay - 1) * 3) / bays))]!,
        sameJourney: a.board === me.board && a.alight === me.alight, age: (r.waitedMinutes ?? 0) < 60 ? 'NEW' : 'EARLIER', fits: proposeLoop(graph, [me.id, a.id]).ok,
      });
    }
  }
  const found = entries.filter((e) => (!q.kind || e.kind === q.kind) && (!q.part || e.part === q.part) && (!q.sameJourney || e.sameJourney));
  if (q.sort === 'FIT') found.sort((a, b) => Number(b.fits) - Number(a.fits));
  const id = randomUUID(), few = found.length < MIN_POSTS;
  await tx.query('insert into board_searches values ($1,$2,$3,$4,$5,$6)', [id, run.id, s.holder, q.journeyId, JSON.stringify(few ? [] : found), later(w.now(), SEARCH_MINUTES)]);
  return few ? { snapshot: id, few, total: null, posts: [], more: false } : { ...page(id, found, 0), few };
}

const page = (id: string, all: readonly Entry[], n: number) => ({ snapshot: id, total: all.length, posts: all.slice(n * PAGE, (n + 1) * PAGE).map(({ allocationId: _a, ...card }): Card => card), more: all.length > (n + 1) * PAGE });

async function saved(tx: Tx, w: World, run: Run, s: Session, id: string): Promise<{ entries: Entry[]; allocation_id: string }> {
  const { rows: [r] } = isUuid(id) ? await tx.query('select * from board_searches where id=$1 and run_id=$2 and holder=$3 and expires_at > $4', [id, run.id, s.holder, w.now()]) : { rows: [] };
  if (!r) throw new Refusal('NOT_AVAILABLE');
  await mustBeMember(tx, s, r.allocation_id);
  return r;
}
export const boardPage = async (tx: Tx, w: World, run: Run, s: Session, id: string, n: number) => page(id, (await saved(tx, w, run, s, id)).entries, n);

/** Turns a rider's own choice into a proposal. Being chosen promises nothing: everyone in it is asked. */
async function ask(tx: Tx, w: World, run: Run, s: Session, journeyId: string, pick: (free: Awaited<ReturnType<typeof freeRiders>>) => readonly string[] | null) {
  await mustBeMember(tx, s, journeyId);
  if (run.mode !== 'OPEN') throw new Refusal('RUN_FROZEN');
  const free = await freeRiders(tx, w, run, journeyId);
  const people = pick(free), swap = people && proposeLoop(free.graph, people);
  if (!swap?.ok) throw new Refusal('NOT_AVAILABLE');
  return { planId: (await createPlan(tx, w, run, free.input, [swap.value], undefined, free.rows)).id };
}
export async function askPost(tx: Tx, w: World, run: Run, s: Session, b: { journeyId: string; snapshot: string; post: string }) {
  const { entries, allocation_id } = await saved(tx, w, run, s, b.snapshot);
  const other = entries.find((e) => e.post === b.post);
  return ask(tx, w, run, s, b.journeyId, () => (other && allocation_id === b.journeyId ? [b.journeyId, other.allocationId] : null));
}
/** Asks for the swap with the fewest people that gives the rider this berth. */
export const askBerth = (tx: Tx, w: World, run: Run, s: Session, b: { journeyId: string; berth: number }) => ask(tx, w, run, s, b.journeyId, ({ graph, input }) => {
  if (!graph.riders.has(b.journeyId)) return null;
  const to = (id: string) => input.chart.allocations.find((a) => a.id === id)!.berthNumber;
  const loop = loopsThrough(graph, b.journeyId, 60_000, undefined, run.policy.maxLoop).loops.find((x) => { const i = x.participants.indexOf(b.journeyId); return to(x.participants[(i + 1) % x.participants.length]!) === b.berth; });
  return loop?.participants ?? null;
});
