import { FIXTURE_LAYOUT, type Allocation, type ChartInput, type Coach, type RouteCallInput } from '@berthswap/domain';
import { DEFAULT_PARAMS, applyChange, generateWorld } from './generate.ts';

/** The fourteen scenario types in section 12 of the specification. */
export const SCENARIO_TYPES = ['EASY_PAIRS', 'THREE_WAY_ONLY', 'FOUR_WAY_ONLY', 'NONE_FEASIBLE', 'OVERLAPPING_JOURNEYS', 'SEPARATE_JOURNEYS', 'LATER_RESERVATION', 'GROUP',
  'PROTECTED_BERTH', 'DECLINE', 'TIMEOUT', 'OFFLINE_ACCEPTANCE', 'DUPLICATE_MESSAGE', 'CONFLICTING_PLANS'] as const;
export type ScenarioType = (typeof SCENARIO_TYPES)[number];

export interface CaseEvent { readonly type: string; readonly rider?: string; readonly plan?: string; readonly detail?: string }
export interface Case {
  readonly id: string; readonly title: string; readonly covers: readonly ScenarioType[];
  /** `expect` is what reading the chart must give: ACCEPTED or the first problem code. */
  readonly charts: readonly { readonly name: string; readonly chart: ChartInput; readonly expect: string }[];
  /** [asha, dev] means Asha accepts the berth Dev holds. Nothing else is implied. */
  readonly wants: readonly (readonly [string, string])[];
  readonly blocks: readonly (readonly [string, string])[];
  readonly locked: readonly (readonly string[])[];
  readonly events: readonly CaseEvent[];
  /** Most riders any legal set of swaps can serve, before consent. */
  readonly served: { readonly pairs: number; readonly upTo4: number };
  readonly expected: string;
  /** Riders the part-journey experiment should improve. Absent when it does not apply. */
  readonly lab?: { readonly improved: number };
  /** Phases that build the behaviour. Only phase 1 behaviour exists so far. */
  readonly phases: readonly number[];
}

type Row = [rider: string, berth: number, from: number, to: number, extra?: Partial<Allocation>];
const COACH: Coach = { physicalId: 'coach-1', displayName: 'F1', travelClass: FIXTURE_LAYOUT.travelClass, layoutId: FIXTURE_LAYOUT.id, layoutRevision: FIXTURE_LAYOUT.revision };
const stop = (stationCode: string, i: number, last: number, start = 600): RouteCallInput => {
  const time = (m: number) => ({ day: Math.floor(m / 1440), minute: m % 1440 });
  return { stationCode, stationName: `Station ${stationCode}`, arrival: i ? time(start + i * 60) : null, departure: i < last ? time(start + i * 60 + 5) : null };
};
function chart(rows: Row[], over: Partial<ChartInput> = {}): ChartInput {
  return {
    simulated: true, sourceRevision: 1, run: { serviceNumber: 'D9001', originDate: '2027-01-10', instance: 1 },
    route: ['A', 'B', 'C', 'D', 'E'].map((c, i) => stop(c, i, 4)), coaches: [COACH],
    allocations: rows.map(([rider, berthNumber, board, alight, extra], i) => ({
      id: `alloc-${i + 1}`, bookingReference: `DEMO-${String(i + 1).padStart(6, '0')}`, holder: `rider-${rider}`, coachId: 'coach-1', berthNumber, board, alight,
      status: 'CONFIRMED', quota: 'GENERAL', dependant: 'NONE', ...extra,
    })),
    ...over,
  };
}
/** Whole-route riders on r1, r2, r3 and so on. */
const line = (...riders: string[]): Row[] => riders.map((r, i) => [r, i + 1, 0, 4]);
/** "a>b>c>a" as wishes. */
const wish = (...chains: string[]) => chains.flatMap((c) => { const n = c.split('>'); return n.slice(1).map((to, i) => [n[i]!, to] as const); });
const make = (id: string, title: string, covers: ScenarioType[], rows: Row[], wants: Case['wants'], pairs: number, upTo4: number, expected: string, phases: number[], more: Partial<Case> = {}): Case =>
  ({ id, title, covers, charts: [{ name: 'chart', chart: chart(rows), expect: 'ACCEPTED' }], wants, blocks: [], locked: [], events: [], served: { pairs, upTo4 }, expected, phases, ...more });
const on = (type: string, rider?: string, plan?: string, detail?: string): CaseEvent => ({ type, ...(rider && { rider }), ...(plan && { plan }), ...(detail && { detail }) });
const accepted = (name: string, c: ChartInput) => ({ name, chart: c, expect: 'ACCEPTED' });

const midnight = (originDate: string, rider: string) => chart([[rider, 1, 1, 3]], {
  run: { serviceNumber: 'D9001', originDate, instance: 1 }, route: ['A', 'B', 'C', 'B', 'E'].map((c, i) => stop(c, i, 4, 1380)),
});
const pair = line('asha', 'dev');
const renamed = applyChange(chart(pair), { type: 'RENAME_COACH', coach: 'coach-1', to: 'F2' });
if (!renamed.ok) throw new Error('D09 fixture is not valid.');

export const CASES: readonly Case[] = [
  make('D01', 'Asha and Dev swap', ['EASY_PAIRS'], pair, wish('asha>dev>asha'), 2, 2, 'One pair. Nothing changes after one acceptance. After every check, both berths change together and both tickets stay as they were.', [2, 7],
    { events: [on('ACCEPT', 'asha', 'p1'), on('ACCEPT', 'dev', 'p1')] }),
  make('D02', 'Three-way loop', ['THREE_WAY_ONLY', 'DECLINE'], line('a', 'b', 'c'), wish('a>b>c>a'), 0, 3, 'Pairs serve nobody; a three-way loop serves three. One decline changes nothing and names nobody.', [3, 7], { events: [on('DECLINE', 'b', 'p1')] }),
  make('D03', 'The easy pair blocks a better loop', [], line('a', 'b', 'c', 'd', 'e'), wish('a>b>a', 'a>c>d>e>a'), 2, 4, 'Taking the pair first serves two. The best choice serves four; b stays put.', [4]),
  make('D04', 'A later booking owns the berth', ['LATER_RESERVATION'], [['a', 1, 0, 4], ['b', 2, 0, 2], ['c', 2, 2, 4]], wish('a>b>a'), 0, 0, 'a cannot take r2 to the end. R1 refuses unequal journeys. The lab may allow the first half only with a checked return to r1.', [5], { lab: { improved: 2 } }),
  make('D05', 'Touching is fine, overlapping is not', [], [], [], 0, 0, 'The touching bookings are legal. Moving the second one earlier is refused before any matching.', [1], { charts: [
    accepted('touching', chart([['a', 1, 0, 2], ['b', 1, 2, 4]])), { name: 'overlapping', chart: chart([['a', 1, 0, 2], ['b', 1, 1, 4]]), expect: 'BERTH_OVERLAP' }] }),
  make('D06', 'Two friends need two swaps', ['GROUP'], line('a', 'b', 'c', 'd'), wish('a>c>a', 'b>d>b'), 4, 4, 'Both pairs go ahead together or not at all.', [6, 7], { locked: [['a', 'b']], events: [on('DECLINE', 'd', 'bundle')] }),
  make('D07', 'Two plans need the same rider', ['CONFLICTING_PLANS'], line('a', 'b', 'c'), wish('a>b>a', 'a>c>a'), 2, 2, 'At most one plan commits, whatever order acceptance, expiry and withdrawal arrive in.', [7],
    { events: [on('ACCEPT', 'a', 'p1'), on('ACCEPT', 'a', 'p2'), on('ACCEPT', 'b', 'p1'), on('ACCEPT', 'c', 'p2'), on('WITHDRAW', 'a', 'p1'), on('EXPIRE', undefined, 'p2')] }),
  make('D08', 'Accepted offline, then the plan changed', ['OFFLINE_ACCEPTANCE'], line('a', 'b', 'c'), wish('a>b>a', 'a>c>a'), 2, 2, 'Acceptance of version 3 cannot approve version 4. The rider sees what changed and decides again.', [8],
    { events: [on('GO_OFFLINE', 'a'), on('ACCEPT', 'a', 'p1.v3'), on('REPLACE', undefined, 'p1.v4'), on('RECONNECT', 'a', undefined, 'device clock 20 minutes slow')] }),
  make('D09', 'The coach is renamed after review', [], pair, wish('asha>dev>asha'), 2, 2, 'The plan freezes until the new name is verified. No stale commit.', [1, 7],
    { charts: [accepted('before', chart(pair)), accepted('renamed', renamed.value)], events: [on('REVIEW_APPROVE', undefined, 'p1'), on('RENAME_COACH', undefined, undefined, 'F1 to F2')] }),
  make('D10', 'Same train number on two dates, same station twice', [], [], [], 0, 0, 'The runs and the two calls at B stay separate. No matching across runs.', [1],
    { charts: [accepted('10 January', midnight('2027-01-10', 'a')), accepted('11 January', midnight('2027-01-11', 'b'))] }),
  make('D11', 'A blocked rider in someone else’s loop', [], line('a', 'b', 'c'), wish('a>b>c>a'), 0, 0, 'No proposal and no contact. The reason shown reveals nothing about a block.', [3, 7], { blocks: [['a', 'b']] }),
  make('D12', 'One rider cannot move after the commit', [], line('a', 'b', 'c'), wish('a>b>c>a'), 0, 3, 'The plan becomes DISPUTED. No completion claim, no automatic reversal, help for everyone.', [7, 10],
    { events: [on('COMMIT', undefined, 'p1'), on('MOVED', 'a'), on('NEEDS_HELP', 'b'), on('GO_OFFLINE', 'c')] }),
  make('D13', 'A watch alert arrives late and twice', [], pair, wish('asha>dev>asha'), 2, 2, 'At most one inbox item. The old link explains that the offer ended.', [7, 9],
    { events: [on('WATCH_MATCH', 'asha'), on('EXPIRE', undefined, 'p1'), on('WATCH_ALERT', 'asha'), on('WATCH_ALERT', 'asha')] }),
  make('D14', 'Bad or unsupported input', [], [], [], 0, 0, 'Manual review or exploring only. Nobody becomes eligible by accident.', [1, 9], { charts: [
    accepted('coach with no known layout', chart(line('a'), { coaches: [{ ...COACH, travelClass: '3E', layoutId: '3E-UNKNOWN' }] })),
    { name: 'journey past the last stop', chart: chart([['a', 1, 0, 9]]), expect: 'CALL_NOT_ON_ROUTE' },
    { name: 'two claims on one berth', chart: chart([['a', 1, 0, 4], ['b', 1, 0, 4]]), expect: 'BERTH_OVERLAP' },
    accepted('unverified dependant', chart([['a', 1, 0, 4, { dependant: 'UNVERIFIED' }]]))] }),
  make('D15', 'Nobody compatible', ['NONE_FEASIBLE'], line('a', 'b', 'c'), wish('a>b', 'c>b'), 0, 0, '"No match" and "search not finished" are different screens. Keeping the seat always works.', [4, 9], { events: [on('BUDGET_EXHAUSTED')] }),
  make('D16', 'Two languages, one meaning', [], pair, wish('asha>dev>asha'), 2, 2, 'Both riders understand the same journey and decision, using a keyboard, a screen reader and large text.', [9],
    { events: [on('USE_LANGUAGE', 'asha', undefined, 'English'), on('USE_LANGUAGE', 'dev', undefined, 'Hindi')] }),
  make('S01', 'Four-way loop only', ['FOUR_WAY_ONLY'], line('a', 'b', 'c', 'd'), wish('a>b>c>d>a'), 0, 4, 'Only a four-way loop helps anyone.', [3]),
  make('S02', 'Journeys that partly overlap', ['OVERLAPPING_JOURNEYS'], [['a', 1, 0, 3], ['b', 2, 1, 4]], wish('a>b>a'), 0, 0, 'R1 refuses because the journeys differ. The lab may allow the shared part, with everyone back in their own berth afterwards.', [2, 5], { lab: { improved: 2 } }),
  make('S03', 'Journeys that never meet', ['SEPARATE_JOURNEYS'], [['a', 1, 0, 2], ['b', 2, 2, 4]], wish('a>b>a'), 0, 0, 'They are never on board together, so there is no swap, in the lab either.', [2, 5], { lab: { improved: 0 } }),
  make('S04', 'A protected berth', ['PROTECTED_BERTH'], [['a', 1, 0, 4], ['b', 2, 0, 4, { quota: 'DISABILITY' }]], wish('a>b>a'), 0, 0, 'The protected berth stays out of matching.', [1, 2]),
  make('S05', 'Someone never answers', ['TIMEOUT'], pair, wish('asha>dev>asha'), 2, 2, 'The offer expires and nothing changes.', [7], { events: [on('ACCEPT', 'asha', 'p1'), on('EXPIRE', undefined, 'p1')] }),
  make('S06', 'Accept is sent twice', ['DUPLICATE_MESSAGE'], pair, wish('asha>dev>asha'), 2, 2, 'It counts once.', [7], { events: [on('ACCEPT', 'asha', 'p1'), on('ACCEPT', 'asha', 'p1'), on('ACCEPT', 'dev', 'p1')] }),
  make('S07', 'A block between riders who are not next to each other', [], line('a', 'b', 'c', 'd'), wish('a>b>c>d>a'), 0, 0, 'The loop is refused even though neither takes the other’s berth.', [3], { blocks: [['a', 'c']] }),
];

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
/** Every saved fixture, by file name. `npm run reset` writes these. */
export function fixtureFiles(): Record<string, string> {
  const files = Object.fromEntries(CASES.map((c) => [`${c.id}.json`, json({ simulated: true, seed: 'written by hand', layout: `${FIXTURE_LAYOUT.id} revision ${FIXTURE_LAYOUT.revision}`, ...c })]));
  const w = generateWorld(DEFAULT_PARAMS);
  if (!w.ok) throw new Error('The default demo train is not valid.');
  files['demo-coach.json'] = json(w.value);
  return files;
}
