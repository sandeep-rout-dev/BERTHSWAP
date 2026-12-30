import { callDate, parseChart } from '@berthswap/domain';
import d10 from '../../../fixtures/D10.json' with { type: 'json' };

export interface Boarding { readonly id: string; readonly train: string; readonly originDate: string; readonly boardDate: string; readonly daysEarlier: number; readonly station: string; readonly code: string; readonly stop: number; readonly stops: number; readonly towards: string; readonly departure: string }
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Every place a rider can get on, for the made-up trains of case D10: neighbouring dates, a night journey and a station visited twice. */
export const BOARDINGS: readonly Boarding[] = d10.charts.flatMap(({ chart }) => {
  const parsed = parseChart(chart);
  if (!parsed.ok) return [];
  const { run, route } = parsed.value;
  return route.calls.slice(0, -1).flatMap((c, i) => c.departure && !c.skipped ? [{
    id: `${run.originDate}/${i}`, train: run.serviceNumber, originDate: run.originDate, boardDate: callDate(run, c), daysEarlier: Math.round((Date.parse(callDate(run, c)) - Date.parse(run.originDate)) / 86_400_000),
    station: c.stationName, code: c.stationCode, stop: i + 1, stops: route.calls.length, towards: route.calls.at(-1)!.stationName, departure: clock(c.departure.minute),
  }] : []);
});
export const findBoardings = (code: string, date: string): Boarding[] => BOARDINGS.filter((b) => b.code === code && b.boardDate === date);
export const STATIONS = [...new Map(BOARDINGS.map((b) => [b.code, b.station])).entries()];
