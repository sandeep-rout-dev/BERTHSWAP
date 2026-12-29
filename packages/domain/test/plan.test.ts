import { describe, expect, test } from 'vitest';
import { ENDED, LIVE, PLAN_STATES, nextState, type PlanEvent, type PlanState } from '../src/index.ts';

const go = (s: PlanState, ...e: PlanEvent[]) => e.reduce<PlanState | null>((x, ev) => x && nextState(x, ev), s);
const EVENTS: PlanEvent[] = ['OFFER', 'ACCEPT', 'ACCEPT_LAST', 'NEEDS_REVIEW', 'NO_REVIEW', 'REVIEW_APPROVE', 'REVIEW_REJECT', 'OPEN_READINESS', 'COMMIT', 'BEGIN_HANDOVER', 'ALL_MOVED', 'PROBLEM', 'DECLINE', 'WITHDRAW', 'EXPIRE', 'GO_STALE'];
describe('plan states', () => {
  test('the full path with review', () => expect(go('DRAFT', 'OFFER', 'ACCEPT', 'ACCEPT_LAST', 'NEEDS_REVIEW', 'REVIEW_APPROVE', 'OPEN_READINESS', 'COMMIT', 'BEGIN_HANDOVER', 'ALL_MOVED')).toBe('COMPLETED'));
  test('the path without review', () => expect(go('ALL_PASSENGERS_ACCEPTED', 'NO_REVIEW', 'OPEN_READINESS', 'COMMIT')).toBe('COMMITTED'));
  test('approval alone never commits', () => { expect(nextState('APPROVED', 'COMMIT')).toBeNull(); expect(nextState('ALL_PASSENGERS_ACCEPTED', 'COMMIT')).toBeNull(); });
  test('every state before commit can end in each way; nothing after commit can', () => {
    for (const s of LIVE) for (const [e, want] of [['DECLINE', 'DECLINED'], ['WITHDRAW', 'WITHDRAWN'], ['EXPIRE', 'EXPIRED'], ['GO_STALE', 'STALE']] as const) expect([s, nextState(s, e)]).toEqual([s, want]);
    for (const s of ['COMMITTED', 'HANDOVER_PENDING', 'DISPUTED'] as const) for (const e of ['DECLINE', 'WITHDRAW', 'EXPIRE', 'GO_STALE'] as const) expect(nextState(s, e)).toBeNull();
  });
  test('ended plans never reopen', () => { for (const s of ENDED) for (const e of EVENTS) expect([s, e, nextState(s, e)]).toEqual([s, e, null]); });
  test('a disputed plan never becomes completed', () => { for (const e of EVENTS) expect(nextState('DISPUTED', e)).toBeNull(); });
  test('only READY_CHECK can commit', () => expect(PLAN_STATES.filter((s) => nextState(s, 'COMMIT'))).toEqual(['READY_CHECK']));
});
