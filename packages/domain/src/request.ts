import type { Chart } from './chart.ts';
import type { Party } from './party.ts';
import { createInterval, type Interval } from './interval.ts';
import type { BerthKind } from './layout.ts';
import { isWhole, ok, problem, type Problem, type Result } from './result.ts';
import type { ResourceId } from './timeline.ts';

/** Something a rider would accept. Rank 0 is their favourite. */
export interface RequestOption { readonly rank: number; readonly kinds?: readonly BerthKind[]; readonly resources?: readonly ResourceId[] }
export interface SwapRequest {
  readonly id: string; readonly allocationId: string; readonly holder: string;
  /** Order of arrival: lower came first. */
  readonly sequence: number; readonly revision: number; readonly expiresAt: number;
  /** How the rider ranks the berth they have now. */
  readonly currentRank: number;
  readonly options: readonly RequestOption[];
  /** Willing to move for no gain so that someone else can gain. Must be chosen, never assumed. */
  readonly neutralHelper: boolean;
  /** Lab only. Agrees to swap for part of the journey and go back afterwards. Absent means no. */
  readonly partial?: { readonly maxHandovers: 1 | 2; readonly minMinutes: number };
  /** Lab only. Wants the other berth on these legs only, for example at night. */
  readonly within?: Interval;
  /** Lab only. How many coaches away the rider would move. Absent means none. */
  readonly maxCoaches?: number;
  /** Agrees to move to these berth types for no personal gain, but only if it brings their own party closer. */
  readonly partyMove?: { readonly kinds: readonly BerthKind[] };
  /** Minutes since this request first became eligible. Used only to settle exact ties. */
  readonly waitedMinutes?: number;
}
/** Experiments. All off unless switched on, and never offered in the normal journey. */
export interface LabFlags { readonly partialJourneys?: boolean; readonly crossCoach?: boolean }
export const WORST_RANK = 5;

export interface MatchInput { readonly chart: Chart; readonly requests: readonly SwapRequest[]; readonly blocks: readonly (readonly [string, string])[]; readonly now: number; readonly lab?: LabFlags;
  readonly parties?: readonly Party[];
  /** The leg the train is on. Earlier legs are over. */
  readonly fromLeg?: number }
export interface Move { readonly allocationId: string; readonly holder: string; readonly from: ResourceId; readonly to: ResourceId; readonly board: number; readonly alight: number; readonly gain: number;
  /** 1, or 2 when the rider must go back to their own berth at `alight`. */
  readonly handovers: 1 | 2 }
/** A proposal, not an agreement: nobody has consented and nothing has moved. */
export interface Swap {
  /** In loop order, starting with the lowest ID. Each takes the next one's berth. */
  readonly participants: readonly string[]; readonly moves: readonly Move[];
  readonly chartRevision: number; readonly requestRevisions: Readonly<Record<string, number>>; readonly expiresAt: number;
  /** Covers only part of someone's journey (lab). */
  readonly partial: boolean;
}

function labWishesOk({ partial, within, maxCoaches, waitedMinutes = 0 }: SwapRequest, calls: number): boolean {
  if (partial && (!isWhole(partial.maxHandovers, 1, 2) || !(partial.minMinutes >= 0 && partial.minMinutes < Infinity))) return false;
  if (within && (!createInterval(within.board, within.alight).ok || within.alight >= calls)) return false;
  if (!(waitedMinutes >= 0 && waitedMinutes < Infinity)) return false;
  return maxCoaches === undefined || isWhole(maxCoaches, 0, 99);
}

/** Swaps that happen together or not at all, to bring one party closer. */
export interface Bundle {
  readonly party: string;
  /** Positions in the list of swaps. */
  readonly swaps: readonly number[];
  readonly before: { readonly level: string; readonly worst: number }; readonly after: { readonly level: string; readonly worst: number };
}

export function validateRequests(chart: Chart, requests: readonly SwapRequest[]): Result<readonly SwapRequest[]> {
  const problems: Problem[] = [];
  const seen = new Set<string>();
  const holders = new Map(chart.allocations.map((a) => [a.id, a.holder]));
  requests.forEach((r, i) => {
    const add = (code: string, message: string) => problems.push(problem(code, message, `requests[${i}]`));
    if (holders.get(r.allocationId) !== r.holder) add('UNKNOWN_BOOKING', 'This request does not belong to a booking on this chart.');
    if (seen.has(`id:${r.id}`) || seen.has(`for:${r.allocationId}`)) add('DUPLICATE_REQUEST', 'There is already a request for this booking.');
    seen.add(`id:${r.id}`).add(`for:${r.allocationId}`);
    if (![r.currentRank, ...r.options.map((o) => o.rank)].every((n) => isWhole(n, 0, WORST_RANK))) add('BAD_RANK', `Ranks are whole numbers from 0 to ${WORST_RANK}.`);
    if (!Number.isFinite(r.expiresAt) || !Number.isFinite(r.sequence) || !isWhole(r.revision, 1, Number.MAX_SAFE_INTEGER) || r.options.some((o) => !o.kinds?.length && !o.resources?.length) || !labWishesOk(r, chart.route.calls.length))
      add('BAD_REQUEST', 'This request is incomplete.');
  });
  return problems.length ? { ok: false, problems } : ok(requests);
}
