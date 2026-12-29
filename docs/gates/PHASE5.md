# Phase 5 gate report: journeys that differ

30 December 2026. Phase 4 was approved by the user on the same day.

1. **Files.** `journey.ts` in domain, `window.ts` in the engine, separate rules in the checker, `npm run best -- --lab part`, `npm run bench:journeys`, `benchmarks/phase5.csv`.
2. **Working.**
   - **Normal rules:** once the train is moving, riders whose *remaining* journeys are identical can swap. Everything else is unchanged.
   - **Lab, off by default:** swapping for the stretch everyone in the loop shares, then going back. Each rider must have agreed, and can limit the number of changes and the shortest time worth it. A wish can be limited to certain legs, such as the night.
   - **Lab, off by default:** swapping with nearby coaches of the same class.
   - Each rider's journey berth by berth, with their next change and when they must be back. Stops the train skips.
3. **Tests.** All 659 pass. The best choice matched a third, separate statement of the rules on 1,500 random groups; about 300 of those used part of a journey. All 24 bugs put in on purpose were caught. The 180 outside-solver answers still match.
4. **Invariant violations.** None. The separate checker, and a full seating of the train, passed all 1,080 benchmark results. Consent invariants (8 to 12) need Phase 7.
5. **What the experiment adds.** One coach's worth of riders (72), 30 made-up trains, everyone opted in:

   | Journeys | Wishes | Asking | Normal | 30% agree to part journeys | All agree | Changes of berth, normal → all |
   |---|---|---|---|---|---|---|
   | Mixed | Balanced | 57.9 | 27.6 | 30.2 | 44.7 | 27.6 → 53.5 |
   | Mixed | Mostly lower | 55.1 | 19.8 | 21.4 | 30.9 | 19.8 → 36.2 |
   | Short | Mostly lower | 54.2 | 14.2 | 14.6 | 18.9 | 14.2 → 20.7 |

   It could help many more riders, **but only if nearly everyone agrees**, and it nearly doubles the moving about. At 30 percent agreement the benefit is small.
6. **Why the checks matter.** Matching riders whose journeys merely overlap, and letting them keep the new berth, looks fine until someone else boards. With 72 riders, mixed journeys and balanced wishes, of 20.3 such pair swaps per train, 5.0 double-booked a berth and 6.2 put someone in a berth with no booking for them. BerthSwap refuses all of these.
7. **Speed.** Up to 72 riders: 0.2 seconds at most. 144 riders: 1.1 seconds at most. Another project was using the processor heavily during these runs, so true times are probably shorter.
8. **Screenshots and cost.** No screen yet. Nothing paid.
9. **Known limits.**
   - A part-journey swap depends on everyone going back on time. A rider who will not move back is a real problem that no algorithm solves. It stays a lab feature.
   - The 45-minute minimum, and 10 minutes to go back, are guesses. Nobody has been asked.
   - One clash still refuses the whole train's chart. That is the safe choice for now.
   - Walking distance between coaches is counted in coaches only.
10. **Next.** Phase 6: family groups, wider preferences and explanations.
11. **Approval.** Approved by the user on 30 December 2026.
