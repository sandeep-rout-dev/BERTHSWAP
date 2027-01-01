# BerthSwap (P5)

A simulated, consent-based berth exchange for train journeys. It is not a railway service and does not change tickets.

**Status:** all phases, 0 to 12, are built and approved. **[Try the showcase](https://sandeep-rout-dev.github.io/BERTHSWAP/)**: four puzzles solved live in your browser. The full demo is not online.

**Main finding, on made-up trains:** choosing swaps for the whole coach helps more people than pairing them up, but only if broken plans are repaired. Without repair, bigger circles fall apart too often and simple pairs do better. See the [results](docs/RESULTS.md).

**See it in five minutes:** run `npm start` and open `http://127.0.0.1:4310/replay`. The [walkthrough](docs/WALKTHROUGH.md) says what to show and say.

```
npm install
npm start                 # the website, the control room and the staff workspace, on this computer only
npm run real              # the travel helper: find your coach, swap berths, report, on this computer only
npm run build:showcase    # the showcase alone, as plain files for any host
npm run walkthrough       # two riders swap berths through the real server
npm run walkthrough:offline  # a rider accepts in a tunnel while the plan changes
npm run server            # the demo server, on this computer only
npm run demo              # a made-up train: who holds each berth on each leg
npm run match             # four ways of making two-person swaps, compared
npm run loops             # every possible swap of two, three and four people
npm run best              # simple pairing against the best choice for the whole train
npm run explain           # what one rider would see
npm run audit             # who was helped, by what they asked for
npm run case -- D05       # one written case, expected beside actual
npm run check             # types, tests and saved cases
npm run check:mobile      # the phone app: types, build and tests
npm run reset             # write the saved cases again
npm run bench:final       # the final comparison, about 3 minutes
npm run bench:bets        # the research bets, about 1 minute
npm run bench:time        # speed and memory, about 7 minutes, with nothing else busy
npm run bench             # about 40 seconds; run it with nothing else busy
npm run bench:loops       # about 80 seconds; the same applies
npm run bench:best        # about 50 seconds; the same applies
npm run bench:journeys    # about 65 seconds; the same applies
npm run bench:groups      # about 85 seconds; the same applies
```

Needs Node 24 or newer. The browser tests use the Chrome or Edge already on the computer. To keep families together: `npm run best -- --journeys FULL --families`. To try the part-journey experiment: `npm run best -- --journeys MIXED --lab part`. To change the train: `npm run demo -- --seed anything --riders 72 --journeys FULL`.

Start with the [Phase 0 report](research/PHASE0_REPORT.md). Track every requirement in [TRACEABILITY.csv](TRACEABILITY.csv).

| Topic | File |
|---|---|
| Scope and releases | [PRODUCT_SCOPE.md](PRODUCT_SCOPE.md) |
| Structure and data | [ARCHITECTURE.md](ARCHITECTURE.md), [DATA_MODEL.md](DATA_MODEL.md), [RAILWAY_RULES.md](RAILWAY_RULES.md) |
| Latest gate report | [PHASE15.md](docs/gates/PHASE15.md), [R1 check](docs/gates/R1_CHECK.md) |
| Website and staff | [WEBSITE.md](WEBSITE.md), [STAFF.md](STAFF.md) |
| Phone app | [PHONE.md](PHONE.md) |
| **The travel helper** (not online) | [TRAVEL_HELPER.md](docs/TRAVEL_HELPER.md), swapping: [REAL_TRIPS.md](docs/REAL_TRIPS.md), [private trial](docs/TRIAL.md), [draft railway proposal](docs/RAILWAY_PROPOSAL.md) |
| Showing and hosting it | [WALKTHROUGH.md](docs/WALKTHROUGH.md), [HOSTING.md](docs/HOSTING.md), [CV.md](CV.md) |
| Limits | [LIMITATIONS.md](LIMITATIONS.md) |
| Server | [API_REFERENCE.md](API_REFERENCE.md), [SECURITY_AND_PRIVACY.md](SECURITY_AND_PRIVACY.md), [OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md) |
| Offline use | [OFFLINE.md](OFFLINE.md) |
| Order of work | [BACKLOG.md](BACKLOG.md) |
| Decisions and open questions | [DECISIONS.md](DECISIONS.md) |
| Screens and sequences | [SCREEN_FLOWS.md](SCREEN_FLOWS.md) |
| States and errors | [STATE_TRANSITIONS.md](STATE_TRANSITIONS.md) |
| Test cases | [FIXTURES.md](FIXTURES.md) |
| Threats and data | [THREAT_MODEL.md](THREAT_MODEL.md), [DATA_LIFECYCLE.md](DATA_LIFECYCLE.md) |
| Ideas explained simply | [LEARN.md](LEARN.md) |
| Competitors | [COMPETITOR_FEATURE_MATRIX.csv](research/COMPETITOR_FEATURE_MATRIX.csv) |
| Rules | [RAILWAY_RULES_REGISTER.csv](research/RAILWAY_RULES_REGISTER.csv) |
| Algorithm as built | [ALGORITHM_DESIGN.md](ALGORITHM_DESIGN.md) |
| Results | [RESULTS.md](docs/RESULTS.md), [how they were measured](BENCHMARK_METHODOLOGY.md) |
| Algorithm research | [ALGORITHM_RESEARCH.md](research/ALGORITHM_RESEARCH.md) |
| Technology | [TECH_STACK_DECISIONS.md](research/TECH_STACK_DECISIONS.md) |
| Users and risks | [USER_RESEARCH_AND_RISK_REGISTER.md](research/USER_RESEARCH_AND_RISK_REGISTER.md) |
| Original spec | [MASTER_SPEC_v3.md](docs/MASTER_SPEC_v3.md) |

Rerun the research probe with `node research/probes/cycle_growth.mjs`, or add `--selftest` to check it.
