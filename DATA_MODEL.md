# Data model

Types live in [packages/domain/src](packages/domain/src). Tables are in [001_initial.sql](apps/api/migrations/001_initial.sql).

| Thing | Identified by | Note |
|---|---|---|
| Train run | Service number, origin date, instance | `D9001@2027-01-10#1`. Only demo numbers are accepted |
| Route call | Position on the route | A station visited twice is two calls |
| Leg | Its first call | Leg `i` runs from call `i` to call `i + 1` |
| Journey | `[board, alight)` | Touching journeys do not overlap |
| Coach | Physical ID | The displayed name can change; the physical ID does not |
| Berth resource | Run, physical coach, berth number | |

## Three separate records

| Record | Says | Can change? |
|---|---|---|
| Allocation | What the ticket says | Never |
| Assignment | Who sits where in the demo, per leg | Only by a committed plan |
| Handover observation | What one rider reported | The latest report is kept; every one is in the audit trail |

## In the database

- One **run** is one isolated demo. Deleting it deletes everything in it.
- `allocations`, `run_charts` and `audit` refuse edits and deletes. A new train revision is a new `run_charts` row.
- `assignments` has two rules checked when a transaction is saved: no berth has two riders on a leg, and no rider has two berths. Shared (RAC) berths are exempt from the first and never take part in swaps.
- A new version of a plan is a new `plans` row with its own members and decisions. Consent is never copied.
- `outbox` is written in the same transaction as the change it reports.

## A rider's journey

`itineraryOf` lists one rider's berths stop by stop, the next change, and when they must be back in their own berth. It holds nobody else's details.

## Who can take part

Only `CONFIRMED` is eligible. Blocked states: `PENDING_ALLOCATION`, `JOURNEY_DISRUPTED` (the train skips their stop), `CANCELLED`, `SHARED_ACCOMMODATION`, `UNSUPPORTED_LAYOUT`, `MISSING_COACH`, `CONFLICTING_CLAIM`, `PROTECTED_ACCOMMODATION` and `DEPENDANT_UNVERIFIED`. Each has a reason and a next step, and none mentions another rider.

A leg with no booking is `NO_BOOKING_SEEN`. It is never called free and never offered.

When a coach is renamed without a verified mapping, removed, or given a new layout, it is `FROZEN`.

## Added with the website

- `board_searches`: one rider's search result, kept five minutes so that pages do not shift. It names bookings, so only the coarse part leaves the server.
- `memberships.alerts`: how a rider wants alerts for this trip, with quiet hours.

## Added with the staff workspace

- `desk`: who is handling a plan or a case, and whether an ended one was put away.
- `desk_notes`: staff notes. Write-once.
- `cases`: may also be `APPEALED`, with the rider's words. The number riders and staff see comes from the case's own ID.

## Added for travelling together

- `room_members`, `messages`: how far each person lets chat go, and what was written. Deleted when the trip ends.
- `polls`, `votes`: opinions inside a group. Nothing else reads them.
- `feedback`: one private answer per person and plan. Staff see totals of five or more.
- `runs.travel`: when the practice train started, and its speed.
- `shares.opened_at`: when a companion link was opened, the last 19 times.

## Added for optimizing

- `optimizations`: one answer of the optimizer, the fingerprint of what it rested on, and the plans it became. It names bookings, so staff see only the berths in it.
