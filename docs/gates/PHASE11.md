# Phase 11 gate report: proof, attacks and experiments

30 December 2026. Phase 10b was approved by the user on the same day.

1. **Files.** `docs/RESULTS.md`, `BENCHMARK_METHODOLOGY.md`, `research/JOURNEY_PROOF_DESIGN.md`, `packages/lab/src/final.ts`, `bench-final.ts`, `bench-bets.ts`, `bench-final-time.ts`, ten result files in `benchmarks`, `attack.test.ts`, `adversarial.test.ts`, `audit.test.ts`.
2. **The main answer.** On 900 made-up trains never used before, choosing for the whole coach was never behind simple pairing, and helped 10 to 42% more people than the best pairs in ordinary full coaches. **But when one in five refuses, circles without repair do worse than pairs. With repair they win again.** Repair is built in.
3. **Tests.** All 1,093 pass, and the 8 phone tests. New ones:
   - about 7,000 hostile requests to every route as every role;
   - many devices pressing everything at once;
   - a whole journey heard by every role, to see that nobody receives what is not theirs;
   - 4,000 damaged trains, and wishes extreme enough to give 100,000 circles;
   - every button, link and field on every screen, to see that none is dead.
   - 18 of the server's own protections switched off one at a time: 16 noticed at first, and all 18 after two tests were added.
4. **Invariant violations.** None in 3,500 benchmark runs, and none after any attack.
5. **Real problems found and fixed.** Text holding a zero character made the server fail on several routes. Nothing leaked or changed. It is now refused for every route in one place.
6. **Mistakes in my own experiments, caught and corrected.** Two experiments compared answers that were secretly the same. The first attack was too shallow to find the crash above.
7. **Speed.** 9 of 760 timed runs missed their target, all in trains where everyone asks. Six of them were one full coach with balanced wishes, out of 100 such runs. Trains where half the riders ask never came close.
8. **Release vetoes.** None open: no berth held twice, no old consent used, nothing official-looking, no access without permission, no half change, no invented number, no known critical problem.
9. **Known limits.** No real people, no outside security specialist, no test under heavy load. The outcome test assumes that people refuse equally often whatever the size of the circle. People who want a lower berth are helped least.
10. **Next.** Phase 12, the last: packaging the public demo. **Approval:** waiting for the user.
