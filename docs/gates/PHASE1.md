# Phase 1 gate report: domain model and simulator

30 December 2026. Phase 0 was approved by the user on the same day.

1. **Files.** `packages/domain`, `packages/simulator`, `fixtures` (24 saved cases), `ARCHITECTURE.md`, `DATA_MODEL.md`, `RAILWAY_RULES.md`.
2. **Working.** Routes and runs with day offsets and repeated stations; half-open journeys; the 72-berth 3A LHB template; berth timelines; nine eligibility states; coach rename and removal checks; repeatable made-up trains; mock booking lookup and claim; cases D01 to D16 and S01 to S07.
3. **Tests.** 206 pass. 19 bugs were put in on purpose and all were caught. The stated best results in every case were confirmed by brute force.
4. **Invariant violations.** None. 1,000 random small charts were accepted exactly when no berth or rider was used twice, and 200 random settings produced only legal charts or a clear refusal.
5. **Timing.** 30 seeds, Ryzen 7 8840HS, Node 26.14, full journeys, milliseconds, median / p95 / max:

   | Riders | Generate | Read and build timeline | Eligibility for everyone |
   |---|---|---|---|
   | 72 | 0.4 / 1.4 / 3.5 | 0.3 / 0.9 / 1.9 | 0.2 / 0.4 / 0.5 |
   | 720 | 9.1 / 25.7 / 33.3 | 3.1 / 12.0 / 12.5 | 9.4 / 32.6 / 55.9 |

6. **Screenshots.** None; there is no screen yet. Run `npm run demo`.
7. **Cost.** Nothing paid.
8. **Known limits.** No matching, consent, database or website. Only one real layout, not official. A missed stop is not simulated yet. A clash anywhere on a chart stops matching for the whole train. The 16 cases are written down, but only D05, D10 and the chart part of D14 are fully provable now.
9. **Next.** Phase 2: four ways of making two-person swaps, and an independent checker.
10. **Approval.** Approved by the user on 30 December 2026.
