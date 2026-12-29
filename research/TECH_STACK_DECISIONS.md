# Technology choices

Checked 2026-12-30. These are recommendations until Phase 0 is approved.

## What is on this computer

Node 26.14, npm 11.21, Python 3.14, Java 25, Flutter 3.44.6, Git and the GitHub CLI are installed. **Docker, PostgreSQL and pnpm are not.** The project folder sits inside OneDrive.

## Recommendation

| Part | Choice | Why | Main alternative |
|---|---|---|---|
| Language | TypeScript throughout | One domain model, engine and API contract shared by web, staff, mobile and simulator | Python API with separate clients |
| Engine | Pure TypeScript package with no dependencies | Listing every loop in a full 72-berth coach took 15 ms (p95) in the probe | Rust, only if Phase 4 misses its budgets |
| API | NestJS, modular monolith | Role guards and modules fit the five roles; named in the spec | FastAPI: good, but duplicates the domain model |
| Database | PostgreSQL | It can refuse overlapping berth ranges by itself and check at commit time | SQLite: easy setup, but lacks range exclusion constraints and serialises writers, so it would hide the races we must test |
| Live updates | Server-sent events with a replay cursor | Traffic is mostly server to client | WebSocket, if Phase 7 shows a need |
| Passenger web | Next.js, installable PWA | Real HTML for screen readers and the public explainer | Flutter web |
| Staff | Separate Next.js app | Keeps staff code out of the passenger bundle | Route in the same app |
| Mobile (R2) | React Native with Expo | Shares TypeScript code; uses native controls | Flutter |
| Tests | Vitest, fast-check, Playwright | Unit, property and browser tests in one language | |
| Oracle | OR-Tools or HiGHS in Python, test folder only | Independent of the engine | |
| Repository | npm workspaces | Already used in your TIME-TRAVEL-EDITOR project; no pnpm needed | |

Redis, Kafka, microservices and Kubernetes are not needed.

## Flutter or React Native

| Question | Flutter | React Native |
|---|---|---|
| Installed here | Yes | Needs Expo |
| Share the engine and contracts | No, unless rewritten in Dart or called remotely | Yes |
| Screen readers | Own semantics layer; on web it is [opt-in](https://docs.flutter.dev/ui/accessibility/web-accessibility) | Uses [native accessibility settings](https://reactnative.dev/docs/accessibility) |
| Passenger website | Flutter's [own FAQ](https://docs.flutter.dev/platform-integration/web/faq) says it is not suited to static, text-rich pages | Separate Next.js site either way |
| Offline storage | Capable | Capable |

React Native is the better fit because the website is TypeScript and the consent rules must behave identically. If you know Flutter well and not React, that could reverse the choice. It only takes effect in Phase 9b, so it can wait.

## The database overlap guard

PostgreSQL's [range types](https://www.postgresql.org/docs/current/rangetypes.html) use the same half-open form as the spec, and an exclusion constraint can reject two overlapping ranges for the same berth. Marked deferrable, it checks at commit, so a loop can rearrange berths mid-transaction. Even if the engine has a bug, the database refuses a double booking. This must be proved in Phase 7.

## Getting PostgreSQL

Either install PostgreSQL for Windows or install Docker Desktop. A native install is lighter and is what I recommend. It is not needed until Phase 7.

OneDrive can lock or sync build files while tools are writing them. Moving the repository to a folder such as `C:\dev\berthswap` before Phase 1 avoids that.

## Proposed repository

```
apps/       web, staff, api, mobile (R2)
packages/   domain, engine, simulator, contracts, ui-text
tests/      fixtures, properties, races, oracle, e2e
benchmarks/ research/ docs/
```

## Size and cost

| Phase | Size | Phase | Size |
|---|---|---|---|
| 1 Domain and simulator | M | 7 Consent and backend | L |
| 2 Baselines | S | 8 Offline | M |
| 3 Cycles | S | 9 Passenger web, then mobile | XL |
| 4 Selection | M | 10 Staff | M |
| 5 Journey timeline | M | 11 Assurance | L |
| 6 Groups and explanations | M | 12 Release | S |

S is up to about 1,000 lines including tests, M up to 3,000, L up to 6,000, XL more. These are planning guesses. Local development needs no paid service. Hosting prices were not checked and will be before Phase 12.
