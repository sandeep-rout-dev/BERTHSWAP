# Architecture

```mermaid
flowchart TB
  subgraph People
    R[Riders: website or phone app]
    S[Practice staff: separate page]
    V[Visitors: showcase]
  end
  R -->|choices, saved offline if needed| API
  S -->|approve, freeze, answer reports| API
  subgraph API[apps/api: one server, one address]
    C[Consent, review, commit]
  end
  API --> E[engine: finds the best swaps]
  API --> K[checker: second opinion, shares no matching code]
  API --> DB[(PostgreSQL: refuses two riders in one berth)]
  E --> D[domain: routes, berths, rules]
  K --> D
  V -->|no server at all| E
  V --> K
```

What exists after Phase 12. Later parts are described in [technology choices](research/TECH_STACK_DECISIONS.md).

| Package | Job | Depends on |
|---|---|---|
| `packages/domain` | The rules: routes, runs, journeys, layouts, charts, berth timelines, eligibility | Nothing |
| `packages/engine` | Decides who could swap, finds loops, forms family packages, chooses the best set and explains it | `domain` |
| `packages/checker` | Second opinion on proposals and saved decisions; shares no matching code | Types and layouts from `domain` |
| `packages/simulator` | Made-up worlds, requests, mock bookings, written cases | `domain` |
| `apps/api` | The demo server: sign-in, consent, commit, staff tools, housekeeping | Everything except `lab`, plus Fastify and PostgreSQL |
| `packages/client` | What a phone or browser remembers, and safe replay of saved decisions | Nothing |
| `apps/web` | Four separate pages: the passenger website, the practice control room, the practice staff workspace and the showcase | `client`, `domain`, saved cases, React |
| `packages/passenger` | The passenger's words in both languages, and rules for forms, comparisons, the guide, reminders and the demo ticket file | `domain` |
| `apps/mobile` | The phone app. It has its own install and is built from a copy in the temporary folder | `client`, `passenger`, React Native, Expo |
| `packages/showcase` | Four written cases worked out live, and the certificate check, for a browser with no server | `domain`, `engine`, `checker`, `client`, `simulator` |
| `packages/lab` | Command line and benchmark | All of the above |

**One way in.** Untrusted data enters only through `parseChart`. It drops unknown fields, reports every problem and repairs nothing. A chart that passes is frozen.

**Then the timeline.** `buildTimeline` refuses the whole chart if any berth or rider is used twice on a leg. Matching will only ever receive a timeline that passed.

**One change at a time per run.** Every change locks its run first. That gives a stable lock order for free, keeps event numbers in order, and settles races by who got the lock.

**Commit.** Only the last readiness check commits. The server then reads everything again, asks the separate checker, writes all berths at once, and saves the audit record, cancelled offers and events in the same transaction. If the checker and the engine were both wrong, the database still refuses.

**One check, three uses.** `whyNot` decides whether a plan could be carried out now. The reviewer's page shows its answer, an approval needs it, and the commit repeats it.

**Look, then send.** The optimizer's answer is saved with a fingerprint of everything it rested on. Sending works that fingerprint out again and refuses if it differs.

**One address.** The server also offers the built website, so there is no second server and no access from other sites to allow.

**One build step.** Node runs the TypeScript directly; only the website is built, by Vite. `npm run check` runs types, tests and saved cases.
