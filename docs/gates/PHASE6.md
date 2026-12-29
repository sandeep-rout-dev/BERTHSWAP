# Phase 6 gate report: groups, preferences and explanations

30 December 2026. Phase 5 was approved by the user on the same day.

1. **Files.** `party.ts` and `preferences.ts` in domain; `groups.ts`, `explain.ts` and `audit.ts` in the engine; `party.ts` in the checker; `npm run explain`, `audit`, `bench:groups` and `best -- --families`; `benchmarks/phase6.csv`.
2. **Working.**
   - **Preferences.** Each wish is required, preferred or irrelevant, and is read back in plain words. If a required wish cannot be checked, such as a quiet berth, the request is refused with the reason. Private notes never enter a request.
   - **Groups.** A party lists its goals in order. Up to three swaps form a package that happens entirely or not at all. A member moves for the party only if they agreed. Nobody ends up further away, and locked pairs stay in one bay.
   - **Explanations.** Riders see their own change, how many people must agree, and up to three choices with "keep my berth" first. They never see anyone else's name, berth or wishes.
   - **Near miss.** Suggests the smallest change among those the rider called flexible. It stays silent if fewer than three berths would be involved.
   - **For staff.** What forcing a particular swap would cost others, and a fairness audit that hides groups under five.
   - **Ties.** Among equally good results, longer waits come first, then shorter walks.
3. **Tests.** All 735 pass. Groups matched a separate search of every possible reseating on 1,200 random cases. 30 bugs were put in on purpose: 17 were caught at first. Nine more were caught after direct tests of bad packages were added. The last four change nothing, because another rule covers them.
4. **Invariant violations.** None. The separate checker passed all 480 benchmark results. Consent invariants (8 to 12) need Phase 7.
5. **Families.** 72 riders, one full coach, 30 made-up trains per row. About 18 parties booked together and 17 of them started apart:

   | Opted in | Wishes | Parties brought closer | Improved, families respected | Improved, everyone treated alone |
   |---|---|---|---|---|
   | 50% | Balanced | 2.6 | 18.5 | 25.7 |
   | 50% | Mostly lower | 2.1 | 14.7 | 17.6 |
   | 100% | Balanced | 7.5 | 48.0 | 54.6 |
   | 100% | Mostly lower | 7.2 | 40.7 | 38.1 |

   "Improved" includes every member of a party that was brought closer.

   **Keeping families together has a cost.** Party members are held back from ordinary swaps, so fewer people are usually helped. Joining a party should therefore be a clear choice, not automatic.
6. **Proof and speed.** With half opted in, the result was proved best on 23 and 22 of 30 trains. **With everyone opted in, on none**: there are too many combinations to try, and the result says "best found". That takes 0.2 to 0.6 seconds typically and 2.4 at worst, which **misses the 1-second target** for one coach.
7. **Fairness audit.** Whole-coach choice narrowed the gap between wishes compared with first come, first served in every setting where a gap could be measured, for example from 26 to 10 percentage points. This is one measure on invented wishes, not a promise of fairness.
8. **Screenshots and cost.** No screen yet. Run `npm run explain -- --journeys FULL`. Nothing paid.
9. **Known limits.**
   - Everyone in a party must share the same journey. Two parties cannot trade within one loop.
   - "Together" means the same bay. The layout has no checked data on which berths touch.
   - Window, aisle, quiet, door and direction wishes cannot be checked on this layout.
   - Children and other dependants stay out of swapping; a guardian process needs Phase 7.
   - Saving scarce options (G2) needs riders arriving over time, so it moves to Phase 11.
10. **Next.** Phase 7: consent, the database and the server.
11. **Approval.** Approved by the user on 30 December 2026.
