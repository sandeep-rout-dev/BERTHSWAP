import { FIXTURE_LAYOUT, type ChartInput } from '../src/index.ts';

const call = (stationCode: string, i: number) => ({
  stationCode, stationName: `Station ${stationCode}`,
  arrival: i === 0 ? null : { day: 0, minute: 600 + i * 60 },
  departure: i === 4 ? null : { day: 0, minute: 605 + i * 60 },
});

export type Row = [rider: string, berth: number, from: number, to: number, extra?: Record<string, unknown>];

/** A chart on route A..E with one eight-berth fixture coach. */
export function chart(rows: Row[], over: Partial<ChartInput> = {}): ChartInput {
  return {
    simulated: true, sourceRevision: 1,
    run: { serviceNumber: 'D9001', originDate: '2027-01-10', instance: 1 },
    route: ['A', 'B', 'C', 'D', 'E'].map(call),
    coaches: [{ physicalId: 'coach-1', displayName: 'F1', travelClass: 'FIXTURE', layoutId: FIXTURE_LAYOUT.id, layoutRevision: 1 }],
    allocations: rows.map(([rider, berthNumber, board, alight, extra], i) => ({
      id: `alloc-${i + 1}`, bookingReference: `DEMO-${String(i + 1).padStart(6, '0')}`, holder: `rider-${rider}`,
      coachId: 'coach-1', berthNumber, board, alight, status: 'CONFIRMED', quota: 'GENERAL', dependant: 'NONE', ...extra,
    })) as ChartInput['allocations'],
    ...over,
  };
}
export const codes = (r: { ok: boolean; problems?: readonly { code: string }[] }) => (r.ok ? [] : r.problems!.map((p) => p.code));
export function must<T>(r: { ok: true; value: T } | { ok: false; problems: readonly unknown[] }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.problems));
  return r.value;
}
