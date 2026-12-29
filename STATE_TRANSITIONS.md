# State transitions

## Plan

| From | Event | To |
|---|---|---|
| DRAFT | Validated and offered | PROPOSED |
| PROPOSED | First acceptance | PARTIALLY_ACCEPTED |
| PARTIALLY_ACCEPTED | Last acceptance | ALL_PASSENGERS_ACCEPTED |
| ALL_PASSENGERS_ACCEPTED | Policy needs review | STAFF_REVIEW_PENDING |
| ALL_PASSENGERS_ACCEPTED | Explicit policy exemption | APPROVED |
| STAFF_REVIEW_PENDING | Exact version approved | APPROVED |
| APPROVED | Readiness window opens | READY_CHECK |
| READY_CHECK | Everyone ready and all checks pass | COMMITTED |
| COMMITTED | Same transaction's event is processed | HANDOVER_PENDING |
| HANDOVER_PENDING | Everyone reports moved | COMPLETED |
| HANDOVER_PENDING | A problem, contradiction or deadline | DISPUTED |
| Any state before COMMITTED | Decline, withdrawal, deadline, stale input or rejection | DECLINED, WITHDRAWN, EXPIRED, STALE or REJECTED |

The last five, plus COMPLETED, are final. DISPUTED is closed by a staff resolution note; it is never rewritten as COMPLETED.

A missing report is unknown. When the handover deadline passes with a report missing, the plan becomes DISPUTED, not COMPLETED.

## Commit, in one transaction

1. Lock the plan, then riders, then resource-legs, each in ID order.
2. Read the server clock, revisions, blocks, decisions, review and readiness again.
3. Replay the full timeline with the independent checker.
4. Write every assignment, the audit record, cancellations of conflicting offers, and the outbox.
5. Commit. Any failure leaves nothing behind. No network call happens inside.

Races are settled by the order in which the server commits. A withdrawal that arrives after the commit opens the help path.

## Request

DRAFT → ACTIVE ⇄ PAUSED → WITHDRAWN, FULFILLED or ARCHIVED. A material edit retires its open plans and invitations.

## Offline intent, on the device

NOT_SENT → SENDING → ACKNOWLEDGED, REFUSED or UNKNOWN. UNKNOWN always refreshes before retrying, and cancelling comes before accepting. The words "agreed" or "accepted" appear only after ACKNOWLEDGED.

## Errors

| Code | Retry? | What the rider sees | Safe next step |
|---|---|---|---|
| PLAN_CHANGED | No | This plan has changed | See differences |
| EXPIRED | No | This offer has ended | Keep berth or search |
| MEMBERSHIP_REVOKED | No | You no longer have access to this journey | Help |
| STALE_SNAPSHOT | After refresh | Information has moved on | Refresh |
| REVIEW_REQUIRED | No | Waiting for the review step | Wait or withdraw |
| HANDOVER_DISPUTED | No | Someone needs help with this change | Help |
| IDEMPOTENCY_CONFLICT | No | That action was already used | Refresh |
| RATE_LIMITED | Later | Too many tries | Wait |
| NOT_AVAILABLE | No | This is not available | Back |

NOT_AVAILABLE is used for blocks, other people's plans and missing items alike, so it reveals nothing.
