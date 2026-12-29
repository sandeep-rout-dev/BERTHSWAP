# Phase 2 gate report: two-person swaps

30 December 2026. Phase 1 was approved by the user on the same day.

1. **Files.** `packages/engine`, `packages/checker`, `packages/lab` (commands and benchmark), swap requests in `domain` and `simulator`, `benchmarks`, `ALGORITHM_DESIGN.md`.
2. **Working.** Swap requests with ranked choices; safety gates; willing helpers; four methods; one validator for invitations, the board and automatic matching; a separate checker; `npm run match`; methods shown beside each written case.
3. **Tests.** All 312 pass. 24 bugs were put in on purpose. 17 were caught at first. Five more showed gaps in the tests, which were filled, and are now caught. The last two change nothing: one rule is enforced twice, and one sorting order gives the same answer both ways round.
4. **Invariant violations.** None. The checker passed every result: 150 random trains in the tests and 4,320 benchmark runs. Consent invariants (8 to 12) need Phase 7.
5. **Benchmark.** Averages over 30 seeds, full journeys, everyone opted in. All riders are invented.

   | Riders | Wishes | Asking | First come | Greedy | Ranked |
   |---|---|---|---|---|---|
   | 72 | Balanced | 57.5 | 44.8 | 43.7 | 42.6 |
   | 72 | Mostly lower | 54.8 | 29.9 | 28.6 | 28.1 |
   | 720 | Balanced | 577.0 | 454.3 | 443.2 | 437.1 |
   | 720 | Mostly lower | 550.8 | 303.5 | 290.2 | 285.1 |

   Figures are riders improved. **First come often serves more people than Greedy** (21 of 36 settings; Greedy led in 2 and 13 tied). Greedy gives a larger total gain. The slowest single run took 88.95 ms.
6. **Screenshots.** None; there is no screen yet. Run `npm run match` or `npm run case -- D01`.
7. **Cost.** Nothing paid.
8. **Known limits.** Two-person swaps only, same coach, identical whole journeys. None of the methods is the best possible; Phase 4 measures how far off they are. D01 is proved up to the proposal; consent and commit are Phase 7. When journeys vary, far fewer riders match. Half the simulated riders have a second choice, so these figures cannot be compared with the Phase 0 probe.
9. **Next.** Phase 3: three- and four-way loops.
10. **Approval.** Approved by the user on 30 December 2026.
