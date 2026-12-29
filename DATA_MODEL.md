# Data model

Types live in [packages/domain/src](packages/domain/src). Database tables come in Phase 7.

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
| Assignment | Who sits where in the demo, per leg | Only by a committed plan (Phase 7) |
| Handover observation | What one rider reported | Added, never rewritten (Phase 7) |

## Who can take part

Only `CONFIRMED` is eligible. Blocked states: `PENDING_ALLOCATION`, `CANCELLED`, `SHARED_ACCOMMODATION`, `UNSUPPORTED_LAYOUT`, `MISSING_COACH`, `CONFLICTING_CLAIM`, `PROTECTED_ACCOMMODATION` and `DEPENDANT_UNVERIFIED`. Each has a reason and a next step, and none mentions another rider.

A leg with no booking is `NO_BOOKING_SEEN`. It is never called free and never offered.

When a coach is renamed without a verified mapping, removed, or given a new layout, it is `FROZEN`.
