import { fail, isWhole, ok, problem, type Result } from './result.ts';

/** Route calls [board, alight): includes the leg leaving `board`, stops before `alight`. */
export interface Interval { readonly board: number; readonly alight: number }

export function createInterval(board: unknown, alight: unknown): Result<Interval> {
  if (!isWhole(board, 0, Number.MAX_SAFE_INTEGER) || !isWhole(alight, 0, Number.MAX_SAFE_INTEGER) || alight <= board)
    return fail(problem('BAD_INTERVAL', 'A journey must end at a later stop than it starts.'));
  return ok({ board, alight });
}
/** Leg i runs from call i to call i + 1. */
export const legsOf = (i: Interval): number[] => Array.from({ length: i.alight - i.board }, (_, n) => i.board + n);
export const overlaps = (a: Interval, b: Interval): boolean => a.board < b.alight && b.board < a.alight;
