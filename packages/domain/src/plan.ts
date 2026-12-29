/** Life of a proposal. Only the server moves a plan between states. */
export const PLAN_STATES = ['DRAFT', 'PROPOSED', 'PARTIALLY_ACCEPTED', 'ALL_PASSENGERS_ACCEPTED', 'STAFF_REVIEW_PENDING', 'APPROVED', 'READY_CHECK', 'COMMITTED', 'HANDOVER_PENDING',
  'COMPLETED', 'DISPUTED', 'DECLINED', 'WITHDRAWN', 'EXPIRED', 'STALE', 'REJECTED'] as const;
export type PlanState = (typeof PLAN_STATES)[number];
export type PlanEvent = 'OFFER' | 'ACCEPT' | 'ACCEPT_LAST' | 'NEEDS_REVIEW' | 'NO_REVIEW' | 'REVIEW_APPROVE' | 'REVIEW_REJECT' | 'OPEN_READINESS' | 'COMMIT' | 'BEGIN_HANDOVER' | 'ALL_MOVED' | 'PROBLEM' | 'DECLINE' | 'WITHDRAW' | 'EXPIRE' | 'GO_STALE';

/** Still open: nothing has been committed and the plan can still end. */
export const LIVE: readonly PlanState[] = ['DRAFT', 'PROPOSED', 'PARTIALLY_ACCEPTED', 'ALL_PASSENGERS_ACCEPTED', 'STAFF_REVIEW_PENDING', 'APPROVED', 'READY_CHECK'];
/** Final. A disputed plan is closed by a staff note, never by changing its state. */
export const ENDED: readonly PlanState[] = ['COMPLETED', 'DISPUTED', 'DECLINED', 'WITHDRAWN', 'EXPIRED', 'STALE', 'REJECTED'];

const STEPS: Partial<Record<PlanState, Partial<Record<PlanEvent, PlanState>>>> = {
  DRAFT: { OFFER: 'PROPOSED' },
  PROPOSED: { ACCEPT: 'PARTIALLY_ACCEPTED' },
  PARTIALLY_ACCEPTED: { ACCEPT: 'PARTIALLY_ACCEPTED', ACCEPT_LAST: 'ALL_PASSENGERS_ACCEPTED' },
  ALL_PASSENGERS_ACCEPTED: { NEEDS_REVIEW: 'STAFF_REVIEW_PENDING', NO_REVIEW: 'APPROVED' },
  STAFF_REVIEW_PENDING: { REVIEW_APPROVE: 'APPROVED', REVIEW_REJECT: 'REJECTED' },
  APPROVED: { OPEN_READINESS: 'READY_CHECK' },
  READY_CHECK: { COMMIT: 'COMMITTED' },
  COMMITTED: { BEGIN_HANDOVER: 'HANDOVER_PENDING' },
  HANDOVER_PENDING: { ALL_MOVED: 'COMPLETED', PROBLEM: 'DISPUTED' },
};
const ENDINGS: Partial<Record<PlanEvent, PlanState>> = { DECLINE: 'DECLINED', WITHDRAW: 'WITHDRAWN', EXPIRE: 'EXPIRED', GO_STALE: 'STALE' };

/** The next state, or null when this may not happen. */
export const nextState = (state: PlanState, event: PlanEvent): PlanState | null => STEPS[state]?.[event] ?? (LIVE.includes(state) ? ENDINGS[event] ?? null : null);
