import type { ChartInput } from '@berthswap/domain';
import { loadChart, type Run, type Tx, type World } from './core.ts';
import { Refusal } from './errors.ts';

export type Stage = 'NOT_STARTED' | 'UNDER_WAY' | 'ENDED';
type Time = { day: number; minute: number } | null;
const minutes = (t: Time) => (t ? t.day * 1440 + t.minute : null);

/** The practice train's own clock, in minutes after midnight of its first day. Null until the operator starts it. */
async function trainClock(tx: Tx, w: World, run: Run, chart: ChartInput): Promise<number | null> {
  const { rows: [r] } = await tx.query('select travel from runs where id=$1', [run.id]);
  if (!r?.travel) return null;
  return minutes(chart.route[0]!.departure as Time)! + ((w.now().getTime() - Date.parse(r.travel.startedAt)) / 60_000) * r.travel.speed;
}
export async function startTrain(tx: Tx, w: World, run: Run, speed: number): Promise<void> { await tx.query('update runs set travel=$2 where id=$1', [run.id, { startedAt: w.now().toISOString(), speed }]); }

const stageAt = (now: number | null, chart: ChartInput, board: number, alight: number): Stage =>
  now === null || now < minutes(chart.route[board]!.departure as Time)! ? 'NOT_STARTED' : now < minutes(chart.route[alight]!.arrival as Time)! ? 'UNDER_WAY' : 'ENDED';
export async function stageOf(tx: Tx, w: World, run: Run, journeyId: string): Promise<Stage> {
  const chart = await loadChart(tx, run.id, run.revision), a = chart.allocations.find((x) => x.id === journeyId);
  if (!a) throw new Refusal('NOT_AVAILABLE');
  return stageAt(await trainClock(tx, w, run, chart), chart, a.board, a.alight);
}
/** Where the made-up train is. Platform and coach order are not in the made-up data, so they are given as unknown. */
export async function travelView(tx: Tx, w: World, run: Run, journeyId: string) {
  const chart = await loadChart(tx, run.id, run.revision), { rows: [first] } = await tx.query('select chart from run_charts where run_id=$1 order by revision limit 1', [run.id]);
  const a = chart.allocations.find((x) => x.id === journeyId)!, now = await trainClock(tx, w, run, chart), planned = (first.chart as ChartInput).route;
  const stops = chart.route.map((c, i) => { const [arrive, leave] = [minutes(c.arrival as Time), minutes(c.departure as Time)], was = minutes((planned[i]?.arrival ?? planned[i]?.departure ?? null) as Time); return { name: c.stationName, code: c.stationCode, arrive, leave, halt: arrive !== null && leave !== null ? leave - arrive : null, late: was === null ? 0 : (arrive ?? leave ?? was) - was, skipped: c.skipped ?? false }; });
  let between: [number, number] | null = null, percent = 0;
  if (now !== null) {
    const next = stops.findIndex((x) => x.arrive !== null && x.arrive > now);
    if (next < 0) between = [stops.length - 1, stops.length - 1];
    else if (stops[next - 1]!.leave! > now) between = [next - 1, next - 1];
    else { between = [next - 1, next]; const from = stops[next - 1]!.leave!; percent = Math.round(((now - from) / (stops[next]!.arrive! - from)) * 100); }
  }
  return { simulated: true, source: 'MADE_UP_TIMETABLE', updatedAt: w.now().toISOString(), stage: stageAt(now, chart, a.board, a.alight), clock: now === null ? null : Math.floor(now), between, percent, board: a.board, alight: a.alight, minutesToMyStop: now === null ? null : Math.max(0, Math.ceil(stops[a.alight]!.arrive! - now)), stops, platform: null, coachPosition: null };
}
