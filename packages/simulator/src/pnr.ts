import { DEMO_REFERENCE, createRoute, createRun, eligibilityOf, fail, findRuns, ok, parseChart, problem, runId, type AllocationStatus, type EligibilityState, type Result, type RunMatch } from '@berthswap/domain';
import type { World } from './generate.ts';

export interface BookingView { readonly simulated: true; readonly run: string; readonly journeys: readonly { from: string; to: string; status: AllocationStatus }[] }
export interface Membership { readonly simulated: true; readonly actor: string; readonly allocationId: string; readonly run: string; readonly state: EligibilityState }
export interface MockPnr {
  /** Shows that a booking exists. Never proves who is asking. */
  lookup(reference: unknown): Result<BookingView>;
  /** Binds one rider, using the reference and that rider's own demo code. */
  claim(input: { reference: unknown; code: unknown }): Result<Membership>;
  search(q: { serviceNumber: string; stationCode: string; boardingDate: string }): RunMatch[];
}

const unavailable = () => fail(problem('NOT_AVAILABLE', 'This is not available.'));

/** Stands in for a booking system. Contains only generated data and contacts nothing. */
export function createMockPnr(worlds: readonly World[]): MockPnr {
  const known = worlds.map((world) => {
    const chart = parseChart(world.chart);
    if (!chart.ok) throw new Error('The demo world is not valid.');
    return { world, chart: chart.value };
  });
  const find = (reference: unknown) => {
    for (const { world, chart } of known) {
      const rows = chart.allocations.filter((a) => a.bookingReference === reference);
      if (rows.length) return { world, chart, rows };
    }
    return null;
  };
  return {
    lookup(reference) {
      if (typeof reference !== 'string' || !DEMO_REFERENCE.test(reference)) return fail(problem('NOT_SYNTHETIC', 'Enter a demo reference such as DEMO-ABC234. Never enter a real booking number.'));
      const hit = find(reference);
      if (!hit) return unavailable();
      const name = (i: number) => hit.chart.route.calls[i]!.stationName;
      return ok({ simulated: true, run: runId(hit.chart.run), journeys: hit.rows.map((a) => ({ from: name(a.board), to: name(a.alight), status: a.status })) });
    },
    claim({ reference, code }) {
      const hit = find(reference);
      const mine = hit?.world.entitlements.find((e) => e.code === code && hit.rows.some((a) => a.id === e.allocationId));
      const state = hit && mine && eligibilityOf(hit.chart, mine.allocationId);
      if (!hit || !mine || !state?.ok) return unavailable();
      return ok({ simulated: true, actor: mine.holder, allocationId: mine.allocationId, run: runId(hit.chart.run), state: state.value.state });
    },
    search: (q) => findRuns(worlds.flatMap(({ chart }) => {
      const [run, route] = [createRun(chart.run), createRoute(chart.route)];
      return run.ok && route.ok ? [{ run: run.value, route: route.value }] : [];
    }), q),
  };
}
