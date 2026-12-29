# Phase 3 gate report: loops of three and four

30 December 2026. Phase 2 was approved by the user on the same day.

1. **Files.** `packages/engine/src/loops.ts` with tests, `npm run loops`, `npm run bench:loops`, `benchmarks/phase3.csv`.
2. **Working.** Every loop of two, three or four riders is found, checked and given one name. Riders who cannot be in any loop are dropped first. A limit is always reported and shared between riders. Each candidate records its berths and legs, versions, benefit, approvals and expiry.
3. **Tests.** All 348 pass. The finder matched a separate brute-force search on 1,000 random groups, with blocks and helpers. 18 bugs were put in on purpose: 16 were caught at once, one showed a missing test, now added, and one changes nothing because another rule covers it.
4. **Invariant violations.** None. The separate checker passed all 18,951 loops sampled from the benchmark. Consent invariants (8 to 12) need Phase 7.
5. **Benchmark.** 48 settings, 30 seeds each. All riders are invented. Full journeys:

   | Riders | Wishes | Opted in | Pairs | Threes | Fours | Time, median / p95 / max (ms) |
   |---|---|---|---|---|---|---|
   | 72 | Balanced | 25% | 9 | 19 | 43 | 0.1 / 0.2 / 0.3 |
   | 72 | Balanced | 100% | 163 | 1,588 | 19,801 | 7.8 / 15.6 / 17.1 |
   | 72 | Mostly lower | 100% | 133 | 1,009 | 11,385 | 4.2 / 6.3 / 7.7 |
   | 720 | Balanced | 100% | 1,598 | 16,108 | 205,258 | 167 / 301 / 404 |

   Counts are medians. Riders with **at least one possible swap**, on average, in one coach:

   | Wishes | Opted in | Asking | Pairs only | Up to three | Up to four |
   |---|---|---|---|---|---|
   | Balanced | 25% | 14.3 | 10.2 | 12.8 | 13.0 |
   | Mostly lower | 25% | 13.1 | 7.4 | 9.8 | 10.1 |
   | Mostly lower | 100% | 55.4 | 51.0 | 55.4 | 55.4 |

   This counts riders who appear in some loop, **not** riders who can all be served together. Three-way loops add the most when few people take part. Four-way loops add little beyond that.
6. **Limits.** The search may keep 100,000 loops per group. No benchmark train reached it. In the worst case, a full coach where everyone accepts every berth, it was reached: all pairs, 97,444 threes and no fours, in 109 ms (median) and 203 ms (slowest), with every rider still covered and the result marked incomplete.
7. **Screenshots and cost.** No screen yet. Nothing paid.
8. **Known limits.** Finding loops is not choosing them: the best set comes in Phase 4. Same coach and identical journeys only. Loops of five or more are never looked for. When a limit is hit, the share per rider is even but the choice within a share follows booking order.
9. **Next.** Phase 4: choose the best set of loops, with an exact method, a fast method and an outside solver used only in tests.
10. **Approval.** Approved by the user on 30 December 2026.
