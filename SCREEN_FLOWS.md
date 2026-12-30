# Screen flows

Every screen carries the active journey, the age of the connection and the label **Simulation: not a railway service**.

| Destination | Screens | Spec |
|---|---|---|
| Journey | Explainer, sample journey, sign-in, search, claim, ticket and agreed seat, timeline, coach map and list | J01, J02, J07 |
| Find | Quick, Smart, invitation, results, watches, manage posts | J03 |
| Requests | Comparison, decision, readiness, handover, group | J04 to J07 |
| Inbox | Alerts, digest, quiet hours | J03 |
| Help | Report, block, official routes, delete my data | J07 |
| Staff (separate app) | Queues, plan review, station slider, incidents, audit | J08 |

Everything above is built. See [WEBSITE.md](WEBSITE.md), [STAFF.md](STAFF.md), and [PHONE.md](PHONE.md) for the same tasks on a phone.

## The ten app modes in spec section 10

Quick Swap, Smart Swap and Preference Assist are in Find. Multi-Way, Family Reunite and Masked Communication are in Requests. Journey Hub and Seat Explorer are in Journey. Notifications are in Inbox. Offline status is on every screen.

## Decision screen, narrow

```
SIMULATION · 12:04 synced 20 s ago
Coach B2 · Call A to Call E

On your ticket     B2-3   Upper
If you accept      B2-1   Lower
For                whole journey, one move
Others             1 other rider must agree
Review             prototype staff step
Offer ends         12:14

[ Accept this plan ]
[ Keep my berth ]
[ Decide later ]
Keeping your berth has no penalty.
```

## Results on desktop

```
Filters         | List of options      | Details of the one selected
berth type      | > Option 1  Lower    | your before and after
moves           |   Option 2  Side     | legs, moves, trade-offs
freshness       | Coach map (same set) | search: complete / limited
```

## Main path

```
Explainer → sample or sign in → choose run and call → claim fixture
 → ticket view → Quick request → preview → publish
 → match found, or one of five empty states
 → compare → accept, keep or later
 → everyone accepts → staff review → readiness → server commits
 → handover card → done, or incident and help
```

## Empty states

| State | What it says | Next step |
|---|---|---|
| No partner yet | Nobody compatible so far | Watch, or keep berth |
| Choices exclude everything | Your settings rule out every option | Review settings |
| Search incomplete | We stopped at a limit; there may be more | Search again |
| Stale | This may be out of date | Refresh |
| Closed | This journey has ended | View history |

## D02, three-way exchange

```mermaid
sequenceDiagram
  participant A as Rider A
  participant B as Rider B
  participant C as Rider C
  participant S as Server
  participant R as Reviewer (simulated)
  S-->>A: Plan v1, own change only
  S-->>B: Plan v1, own change only
  S-->>C: Plan v1, own change only
  A->>S: Accept v1 with digest
  B->>S: Accept v1 with digest
  Note over S: PARTIALLY_ACCEPTED, nothing changed
  C->>S: Accept v1 with digest
  S->>R: Review exact v1
  R->>S: Approve v1 with reason
  S-->>A: Ready check
  S-->>B: Ready check
  S-->>C: Ready check
  A->>S: Ready
  B->>S: Ready
  C->>S: Ready
  S->>S: One transaction, three changes, audit, outbox
  S-->>A: Committed. Handover card on request
```

If anyone declines before the commit, nothing changes and nobody is told who declined.

## D12, handover that goes wrong

```mermaid
sequenceDiagram
  participant A as Rider A
  participant B as Rider B
  participant C as Rider C
  participant S as Server
  participant R as Reviewer (simulated)
  S->>S: COMMITTED, then HANDOVER_PENDING
  A->>S: I've moved
  B->>S: I need help, cannot move
  Note over C,S: C disconnects, so C is unknown
  S->>S: DISPUTED, prompts stop
  S-->>A: Help available, original ticket shown
  S-->>B: Help available, no order to move
  S->>R: Incident with three separate reports
  R->>S: Resolution note with reason
  Note over S: No automatic reversal. A new plan needs new consent
```
