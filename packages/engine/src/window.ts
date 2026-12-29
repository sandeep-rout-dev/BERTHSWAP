import { minutesBetween, type Interval, type MatchInput } from '@berthswap/domain';
import type { Rider } from './graph.ts';

/** Prototype limits for part-journey swaps. */
export const MIN_WINDOW_MINUTES = 45;
/** The last leg of a stretch must be at least this long, so there is time to go back before the next stop. */
export const MIN_RETURN_MINUTES = 10;

export interface Window extends Interval { readonly whole: boolean }

/** What is left of a journey from the train's position. */
export const remaining = (a: Interval, fromLeg = 0): Interval => ({ board: Math.max(a.board, fromLeg), alight: a.alight });

/**
 * The legs these riders would exchange, or null if they may not.
 * It is the longest stretch they all share. Outside it everyone sits in their own berth, so no other booking is touched.
 */
export function windowOf({ chart, lab }: MatchInput, riders: readonly Rider[]): Window | null {
  let [board, alight] = [0, Infinity];
  for (const { span, request: { within } } of riders) {
    board = Math.max(board, span.board, within?.board ?? 0);
    alight = Math.min(alight, span.alight, within?.alight ?? Infinity);
  }
  if (board >= alight) return null;
  if (riders.every(({ span }) => span.board === board && span.alight === alight)) return { board, alight, whole: true };
  if (!lab?.partialJourneys) return null;
  const minutes = minutesBetween(chart.route, board, alight);
  if (minutes < MIN_WINDOW_MINUTES) return null;
  const goesBack = (r: Rider) => r.span.alight > alight;
  if (riders.some((r) => !r.request.partial || minutes < r.request.partial.minMinutes || (goesBack(r) && r.request.partial.maxHandovers < 2))) return null;
  if (riders.some(goesBack) && minutesBetween(chart.route, alight - 1, alight) < MIN_RETURN_MINUTES) return null;
  return { board, alight, whole: false };
}

/** Gain in ranks, reduced to the share of the journey it covers. A real gain always counts for at least 1. */
export function gainOver({ chart }: MatchInput, rider: Rider, ranks: number, w: Window): number {
  if (ranks <= 0 || w.whole) return ranks;
  return Math.max(1, Math.floor((ranks * minutesBetween(chart.route, w.board, w.alight)) / minutesBetween(chart.route, rider.span.board, rider.span.alight)));
}
