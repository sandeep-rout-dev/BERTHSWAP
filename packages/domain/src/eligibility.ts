import type { Chart, Coach } from './chart.ts';
import { fail, ok, problem, type Result } from './result.ts';
import { berthKind, buildTimeline } from './timeline.ts';

const TEXT = {
  CONFIRMED: ['Your berth is confirmed and yours alone in this demo.', 'You can look for a swap or keep your berth.'],
  PENDING_ALLOCATION: ['No berth has been given to this booking yet.', 'Check again after the demo chart is prepared.'],
  CANCELLED: ['This booking is cancelled.', 'Choose another journey.'],
  SHARED_ACCOMMODATION: ['This berth is shared with another rider, so it cannot be swapped here.', 'Keep your place, or explore the coach map.'],
  UNSUPPORTED_LAYOUT: ['We do not have a checked layout for this berth.', 'You can explore the journey but cannot swap.'],
  MISSING_COACH: ['This coach is not on the current demo train.', 'Your ticket is unchanged. Check again after the next update.'],
  JOURNEY_DISRUPTED: ['The train will not stop where this journey starts or ends.', 'Your ticket is unchanged. Ask the railway about your journey.'],
  CONFLICTING_CLAIM: ['The demo chart shows more than one claim involving this berth or booking.', 'Ask for a manual review. Nothing will change meanwhile.'],
  PROTECTED_ACCOMMODATION: ['This berth is set aside under a protected quota.', 'Keep your berth. It is not part of swapping.'],
  DEPENDANT_UNVERIFIED: ['This traveller may need a guardian, and that is not confirmed.', 'Ask for a manual review.'],
} as const;
export type EligibilityState = keyof typeof TEXT;
export interface Eligibility { readonly state: EligibilityState; readonly eligible: boolean; readonly reason: string; readonly nextStep: string }

/** Anything not positively confirmed is blocked. Reasons never mention another rider. */
export function eligibilityOf(chart: Chart, allocationId: string): Result<Eligibility> {
  const a = chart.allocations.find((x) => x.id === allocationId);
  if (!a) return fail(problem('NOT_AVAILABLE', 'This is not available.'));
  const timeline = buildTimeline(chart);
  const state: EligibilityState =
    a.status === 'CANCELLED' ? 'CANCELLED'
    : a.status === 'PENDING' ? 'PENDING_ALLOCATION'
    : [a.board, a.alight].some((i) => chart.route.calls[i]!.skipped) ? 'JOURNEY_DISRUPTED'
    : !chart.coaches.some((c) => c.physicalId === a.coachId) ? 'MISSING_COACH'
    : berthKind(chart, a.coachId, a.berthNumber) === null ? 'UNSUPPORTED_LAYOUT'
    : !timeline.ok && timeline.problems.some((p) => p.subjects?.includes(a.id)) ? 'CONFLICTING_CLAIM'
    : a.status === 'RAC' ? 'SHARED_ACCOMMODATION'
    : a.quota !== 'GENERAL' ? 'PROTECTED_ACCOMMODATION'
    : a.dependant !== 'NONE' ? 'DEPENDANT_UNVERIFIED'
    : 'CONFIRMED';
  const [reason, nextStep] = TEXT[state];
  return ok({ state, eligible: state === 'CONFIRMED', reason, nextStep });
}

export interface VerifiedRename { readonly physicalId: string; readonly from: string; readonly to: string }
export interface CoachChange { readonly physicalId: string; readonly result: 'UNCHANGED' | 'RENAMED' | 'FROZEN' }
/** Compares two chart revisions. Any change we cannot verify freezes plans that touch the coach. */
export function compareCoaches(before: readonly Coach[], after: readonly Coach[], verified: readonly VerifiedRename[]): CoachChange[] {
  return before.map((old) => {
    const now = after.find((c) => c.physicalId === old.physicalId);
    const sameBuild = now && now.travelClass === old.travelClass && now.layoutId === old.layoutId && now.layoutRevision === old.layoutRevision;
    const result = !sameBuild ? 'FROZEN'
      : now.displayName === old.displayName ? 'UNCHANGED'
      : verified.some((m) => m.physicalId === old.physicalId && m.from === old.displayName && m.to === now.displayName) ? 'RENAMED' : 'FROZEN';
    return { physicalId: old.physicalId, result };
  });
}
