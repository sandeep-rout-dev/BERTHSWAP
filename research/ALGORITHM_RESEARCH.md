# Algorithm research

Checked 2026-12-30. Related: [report](PHASE0_REPORT.md), [fixtures](../FIXTURES.md), [decisions](../DECISIONS.md).

## 1. The problem in one paragraph

Each rider holds one berth for a range of route legs and says which other berths they would accept. A valid exchange is a loop: everyone in it takes the berth of the next person. We want the best set of loops that do not share a rider or a berth-leg, without leaving anyone worse off, displaced or surprised.

## 2. Formal model

- **Leg:** the half-open step `[i, i+1)` between two consecutive route calls. Calls are numbered by occurrence, so a repeated station is two calls.
- **Right:** (run, layout version, resource, leg, allocation, holder, eligibility).
- **Arc `i → j`:** rider `i` accepts `j`'s resource on every affected leg, and every hard gate passes.
- **Candidate `c`:** a loop of 2, 3 or 4 riders, or an indivisible bundle of loops.
- **Choice:** `x[c] ∈ {0,1}`.
- **Constraints:** for each rider, the chosen candidates touching them sum to at most 1. For each resource-leg, the same. Contact blocks are checked for every pair in a candidate, not only neighbours.
- **Objective v1, compared in order:** more improved riders; more complete group goals; greater bounded preference gain; fewer handovers; less verified walking; longer capped wait; seeded tie order.

### Invariants (tested as INV-P1 to INV-P12)

1. No rider appears twice in a cycle.
2. No berth has two occupants on any leg.
3. No rider holds two berths on any leg.
4. Journey intervals are respected.
5. Every move is compatible.
6. No berth repeats in a cycle.
7. All affected reservations are conflict-free.
8. Nobody is committed without their own consent.
9. One decline prevents any partial commit.
10. Expired plans cannot commit.
11. A changed plan needs fresh consent.
12. Repair does not touch unrelated confirmed plans.

## 3. What the literature says

| Source | What it gives us | What it does not give us |
|---|---|---|
| [Abraham, Blum, Sandholm 2007](https://www.dcs.gla.ac.uk/~pat/jchoco/kidneyExchange/papers/abs07.pdf) | Choosing loops with a length cap of 3 or more is NP-complete in general. The "one variable per cycle" model is the basis of our selection step. | Journey legs, consent, groups |
| [Dickerson et al. 2016](https://arxiv.org/abs/1606.01623) | Compact models that avoid listing every cycle, and matching that allows for later failure | A solver-free implementation |
| [McElfresh and Dickerson](https://arxiv.org/abs/1702.08286) | A fairness rule that is strict about priority until the efficiency cost becomes too high | A reason to use demographic classes; we will not |
| [Zhang, Dai, Li](https://arxiv.org/abs/2503.06431) | Recourse after a member of a cycle drops out (read as a search summary, not in full) | Fresh-consent rules |
| [Schlotter, Biró, Fleiner](https://arxiv.org/abs/2110.06875) | Several questions about stable outcomes ("the core") of a housing market are NP-hard | A length-capped method for us |
| [Berriaud, Constantinescu, Wattenhofer](https://arxiv.org/abs/2305.09549) | Seating problems become polynomial when people fall into a bounded number of classes. This supports the class idea in section 5. | Our objective: they model who sits beside whom |
| Top Trading Cycles (Shapley and Scarf) | A classic no-money exchange that keeps everyone at least as well off | It ignores loop length, so a loop may be too long to coordinate. We use it as a lab comparison only. |

No paper on multi-way train berth exchange was found in the searches run. That is a statement about these searches, not a novelty claim.

## 4. Does multi-way exchange help? A first measurement

The throwaway script [cycle_growth.mjs](probes/cycle_growth.mjs) generates synthetic riders who care only about berth type, all on one interval. Full output: [PROBE_RESULTS.csv](PROBE_RESULTS.csv). Its self-check compared the pair matching and the bounds with brute force on 1,500 small random cases and found no disagreement.

Machine: Ryzen 7 8840HS, Node 26.14. Means over 30 seeds unless noted.

| Wishes | Berths | Opt-in | Riders asking | Best with pairs only | Up to four-way (at least) | Seeds where multi-way won |
|---|---|---|---|---|---|---|
| Balanced | 72 | 25% | 17.6 | 11.1 | 13.3 | 23 of 30 |
| Balanced | 72 | 100% | 72.0 | 62.1 | 68.1 | 30 of 30 |
| Mostly want lower | 72 | 25% | 13.7 | 1.7 | 2.0 | 5 of 30 |
| Mostly want lower | 72 | 100% | 56.8 | 8.9 | 10.0 | 22 of 30 |
| Mostly want lower | 720 pooled | 50% | 282.2 | 36.8 | 43.4 | 5 of 5 |

**What this shows**

- Multi-way exchange beats the best possible pairing in both settings. The gain in average riders served ran from about 3 percent (720 balanced, already nearly all matched) to about 20 percent. The smallest one-sided case served under one rider either way, so its percentage means nothing.
- When most people want a lower berth, **most riders still get nothing**: about 10 of 57 in the full-coach case. An optimizer cannot create lower berths. The limit is how many lower-berth holders are willing to move.
- With few riders on the app, there is little to optimize.

**What this does not show.** The wish patterns are invented, not surveyed. Bay, adjacency, walking, blocks, groups and unequal journeys are missing. These figures must never be quoted as satisfaction or real-world results.

### Growth in the number of cycles

A full coach with balanced wishes has a median of 285 pairs, 2,889 triples and 48,638 four-way loops. Listing them took 15 ms (p95). With 720 riders pooled at 50 percent opt-in, every balanced run hit the 300,000-loop cap.

The cap is dangerous. A simple "stop at the cap, then take shortest first" method served 3.2 riders where at least 350 were possible, because the list only covered the first few riders. Truncation must therefore be reported, and large pools need a method that does not depend on listing everything.

## 5. Opportunity: a fast exact ceiling

If riders care only about berth type, on the same interval, with no personal exclusions, then riders with the same "have" and "want" are interchangeable. The question becomes a flow between five berth types.

- Any balanced flow between `k` types splits into loops of at most `k` types. In a 3A coach, `k = 5`, so only loops through all five types need more than four people.
- The best possible count for loops of any length is then a small circulation problem. It took under 5 ms for 720 berths in the probe.

**Use.** It is a proven upper bound for the exact search, a quick quality check for the heuristic, and an honest basis for saying "no longer chain would have helped".

**Limits.** Bay, adjacency, blocks and unequal intervals break the interchangeability. With those present it remains an upper bound if each wish is first relaxed to the berth types it allows, because extra rules only remove options. It may then be loose. We make no claim that the idea is new.

## 6. Proposed engine

1. Build rights and arcs with fail-closed gates.
2. Split into strongly connected components (Tarjan).
3. List loops of 2, 3 and 4 in canonical order, per component, with counters for every limit.
4. Validate each candidate on the full timeline; bundle group packages.
5. Compute the type-flow ceiling.
6. Warm start with a deterministic greedy choice.
7. Improve by bounded swaps; run branch-and-bound while the budget lasts.
8. Stop when the ceiling is met or time runs out, and record which.
9. Replay the chosen set with a separate checker that shares no code with step 1.

**Complexity.** SCC is linear in riders plus arcs. Listing is up to `O(n · d³)` for out-degree `d`. Exact selection is exponential in the worst case, so it always runs with a budget and a valid fallback.

**Same-coach default.** With same-coach swaps, a ten-coach train is ten independent problems of about 72 riders. That makes the whole-train target realistic. Cross-coach pooling is where size becomes a problem, and it stays in the lab.

**Oracle.** OR-Tools or HiGHS, in the test folder only, on small instances.

## 7. Experiment cards

Shared assumptions: synthetic data, saved seeds, held-out seeds for reporting, zero invariant violations required. Shared limitation: simulated preferences are not human satisfaction.

### Research directions (spec section 17)

| # | Question | Literature | Baseline | Formulation and data | Metrics | Pass / fail |
|---|---|---|---|---|---|---|
| X1 | Can loops be combined safely with journey legs? | Interval scheduling; Abraham 2007 | Overlap-only matching | Leg-indexed rights with returns; mixed journeys | Future conflicts, riders served | Pass: zero conflicts and more riders than identical-interval only |
| X2 | Can we update after a decline without a full rerun? | Zhang et al. | Full recompute | Recompute the affected component | Time, equality with full run | Pass: same result on every seed, and faster |
| X3 | Which fairness order works best? | McElfresh and Dickerson | Count only | Lexicographic, max-min, weighted | Served, worst-off, wait | Pass: a clear trade-off table; no fairness guarantee claimed |
| X4 | Can voluntary past choices improve ranking? | To be reviewed | Stated ranks | Explicit opt-in only | Accept rate in simulation | Fail if any inferred sensitive trait is needed |
| X5 | Which plans survive late changes? | Dickerson 2016 | Nominal choice | Scenario replay | Share still feasible | Pass: better survival at a stated cost |
| X6 | Can queued actions ever double-commit? | Idempotency practice | Naive replay | Enumerate event orders | Illegal outcomes | Pass: zero across all orders |
| X7 | Do group plans stay feasible throughout? | Exchange bundles | Independent steps | Indivisible package | Half-moved groups | Pass: zero half-moved groups |
| X8 | Can riders and staff understand the reason for a choice? | To be reviewed | Generic text | Forced-candidate rerun | Agreement with enumeration | Pass: every reason verified |
| X9 | Can same-journey membership be shown with less data? | To be reviewed | Booking lookup | Mock credential; design only | Data disclosed | Pass: no reference revealed |
| X10 | Does the optimizer favour some preference groups? | McElfresh and Dickerson | Pairwise | Outcome by stated preference | Served rate by group | Pass: gaps reported, including bad ones |

### Product bets (spec G1 to G10)

| Bet | Simplest comparison | Counterexample to include | Keep it if |
|---|---|---|---|
| G1 Near miss | Generic empty result | Repeated queries reveal one person | Real recoveries with no disclosure |
| G2 Preserve scarce options | No tie-break | Saving one option lowers total served | Fewer riders with no option at no primary loss |
| G3 Private backup | Full recompute | Backup already stale | Faster with zero stale consents |
| G4 Return plan | Overlap only | Return berth taken downstream | Zero future conflicts |
| G5 Worst member | Average distance | Better average, one member stranded | Hard bound always holds |
| G6 Rehearsal | Nominal choice | Renumbered coach | Clearer survival data |
| G7 Quiet mode | All alerts | Opt-out on a second device | Fewer interruptions for a small match loss |
| G8 Explain choice | No reason | Capped search | Agrees with enumeration |
| G9 Shared phone | Normal session | Back button after sign-out | Zero leftover data |
| G10 Waiting | Immediate pairing | Sparse train where waiting only delays | Benefit at a stated delay, else stay immediate |

### Added by this research

| Bet | Simplest comparison | Counterexample | Keep it if |
|---|---|---|---|
| INN-1 Type-flow ceiling | Loose count bound | Adjacency wishes make it loose | It closes the search sooner |
| INN-3 Flexible helpers | No helpers | Helpers feel pressured | More served with no rise in repeat requests |
| INN-6 Adoption curve | One opt-in rate | Skewed demand flattens it | Always published |

## 8. What came of the experiments (Phase 11)

Numbers are in [RESULTS.md](../docs/RESULTS.md).

| | Outcome |
|---|---|
| X1 Loops with journey legs | Built and proved in Phase 5. Ignoring legs double-books 5 to 9 berths a train on average |
| X2 Update after a decline | Built in Phase 10b: only the connected riders are searched again. Separate groups give the same answer as the whole, tested in Phase 4 |
| X3 Which fairness order | Partly. The order "most people first, then gain, then fewest moves" was kept. Shares by group are reported. Max-min and weighted orders were not built |
| X4 Learning from past choices | Not attempted. It needs real history, which this project must not invent |
| X5, G6 Plans that survive changes | Measured. Choosing among equally good answers cannot improve survival here, because every trip is its own separate problem |
| X6, X7 No double commit, no half-moved group | Passed in every run |
| X8, G8 Reasons | Agrees with trying every set on 60 coaches |
| X9 Less data at entry | [Design](JOURNEY_PROOF_DESIGN.md) only |
| X10 Who is favoured | Reported, including the bad part: people who want lower berths are helped least |
| G2 Rare options, G3 backups, G10 waiting | Dropped, with reasons |
