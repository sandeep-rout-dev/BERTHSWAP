# Phase 4 gate report: choosing the best set of swaps

30 December 2026. Phase 3 was approved by the user on the same day.

1. **Files.** `ceiling.ts`, `pack.ts` and `best.ts` in the engine, `certificate.ts` in the checker, `tests/oracle`, `npm run best`, `verify`, `oracle` and `bench:best`, two benchmark files.
2. **Working.** The best set of swaps for a whole train, with proof or an honest limit; a ceiling for loops of any length; a decision file that can be checked without the engine.
3. **Tests.** All 599 pass. The chooser matched brute force on 1,500 random groups for all three goals. With shortcuts, steps or loops switched off, 2,000 more groups produced no false claim. HiGHS, an outside solver, agreed on riders improved in **180 of 180** problems.
   - HiGHS settled all three goals for 176. The engine matched 171. In the other 5 it was slightly short on gain or needless moves, and had not claimed to be best on those.
   - 22 bugs were put in on purpose. 12 of the first 21 were missed, because quick steps hid the exact search. New tests now catch 18 of the 22. Three of the rest cannot make an answer or claim wrong. The last guards the "fully proven" label in a case the tests do not reach.
   - The new tests also exposed a real flaw, now fixed: the same riders won every exact tie.
4. **Invariant violations.** None. The separate checker passed all five methods on 780 trains. Consent invariants (8 to 12) need Phase 7.
5. **Does choosing for the whole coach help?** Yes, on made-up data. Average riders improved, 30 trains per row, seeds not used while building:

   | One coach, full journeys | Asking | Greedy pairs | Best pairs | Up to three | Up to four | Ceiling |
   |---|---|---|---|---|---|---|
   | Balanced, 50% opted in | 29.3 | 19.3 | 20.9 | 25.1 | 25.1 | 25.1 |
   | Balanced, 100% | 58.5 | 44.7 | 49.5 | 55.2 | 55.2 | 55.2 |
   | Mostly lower, 25% | 14.4 | 5.1 | 5.1 | 6.8 | 7.2 | 7.2 |
   | Mostly lower, 50% | 28.0 | 13.1 | 14.3 | 18.5 | 18.8 | 18.9 |
   | Mostly lower, 100% | 55.1 | 29.3 | 32.1 | 38.8 | 39.0 | 39.0 |

   - Riders improved was proved best on all 780 trains.
   - Up to four beat the best possible pairs by about 12 to 41 percent in these rows.
   - Going from three to four adds little. Loops longer than four would add almost nothing.
   - **Where it does not help:** with few riders asking, most trains gain nothing. At 16 riders, 25% opted in and mostly lower wishes, it beat pairs on 1 of 30 trains.
6. **Speed.** Milliseconds, median / p95 / slowest. No run went over budget.

   | Riders | Opted in | Balanced | Mostly lower | Budget |
   |---|---|---|---|---|
   | 72 | 100% | 93 / 685 / 704 | 43 / 300 / 582 | 1,000 |
   | 720 | 50% | 93 / 233 / 233 | 66 / 134 / 134 | 5,000 |
   | 720 | 100% | 1,489 / 2,865 / 2,865 | 1,006 / 2,343 / 2,343 | 5,000 |

   Only 6 to 10 trains were timed at 720 riders. Ryzen 7 8840HS, Node 26.14. Another project was using the processor heavily during these runs, so true times are probably shorter.
7. **Screenshots and cost.** No screen yet. Nothing paid. HiGHS is installed only in an ignored test folder.
8. **Known limits.**
   - Proposals only. Every member of a loop must agree, and larger loops are more likely to fail. That cost is **not** in these figures; it comes with consent in Phase 7.
   - Same coach and identical journeys only. Group goals, walking and waiting time are not in the objective yet.
   - Simulated wishes are not surveyed wishes, so these percentages must not be quoted as real-world results.
9. **Next.** Phase 5: riders with different boarding and alighting stations.
10. **Approval.** Approved by the user on 30 December 2026.
