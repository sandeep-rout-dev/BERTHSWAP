# Architecture

What exists after Phase 6. Later parts are described in [technology choices](research/TECH_STACK_DECISIONS.md).

| Package | Job | Depends on |
|---|---|---|
| `packages/domain` | The rules: routes, runs, journeys, layouts, charts, berth timelines, eligibility | Nothing |
| `packages/engine` | Decides who could swap, finds loops, forms family packages, chooses the best set and explains it | `domain` |
| `packages/checker` | Second opinion on proposals and saved decisions; shares no matching code | Types and layouts from `domain` |
| `packages/simulator` | Made-up worlds, requests, mock bookings, written cases | `domain` |
| `packages/lab` | Command line and benchmark | All of the above |

**One way in.** Untrusted data enters only through `parseChart`. It drops unknown fields, reports every problem and repairs nothing. A chart that passes is frozen.

**Then the timeline.** `buildTimeline` refuses the whole chart if any berth or rider is used twice on a leg. Matching will only ever receive a timeline that passed.

**No build step.** Node runs the TypeScript directly. `npm run check` runs types, tests and saved cases.
