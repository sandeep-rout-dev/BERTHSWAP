# Phase 10b gate report: optimizing a coach, explaining it and repairing plans

30 December 2026. Phase 9b was approved by the user on the same day.

1. **Files.** `apps/api/src/optimize.ts`, migration 005, the Optimize and Who is helped pages in `apps/web/src/staff.tsx`, `STAFF.md`.
2. **Working.**
   - The practice operator can optimize a coach in the specification's nine steps: look, connect, list every circle, choose, check a second way, explain, ask, review and change.
   - For any swap, chosen or left out, the page says what fixing it first would cost everybody else.
   - When a plan breaks, the reviewer can look for a replacement among the riders it could still concern. Everyone is asked again from the beginning.
3. **Tests.** All 1,071 pass, and the 8 phone tests. They cover:
   - **OPS-06:** from looking to changed berths in the browser, with one rider on a phone-sized screen;
   - explanations compared with trying every set of swaps on 60 small coaches;
   - a repair in a coach of 60, after which every unrelated plan was exactly as before;
   - answers refused after a rider paused, opted out, blocked someone, or the train changed.
   - 26 bugs put in on purpose: 19 caught at first and 25 after new tests. The last changes nothing, because a second check does the same job.
4. **Invariant violations.** None. Looking and explaining created no plan.
5. **Speed.** Five made-up full coaches, 72 riders all asking: 0.8 to 0.9 seconds each, and the number helped was proved the most possible every time. Explaining one choice took about as long. Measured once on this computer, with other programs running.
6. **Real problems found and fixed.** The list of swaps left out closed itself every few seconds.
7. **Cost.** Nothing paid.
8. **Known limits.**
   - Repairs are for demos where automatic matching is off. When it is on, the server already looks again by itself.
   - After berths have changed, nothing is repaired automatically. The riders would have to ask again.
   - On a full coach, the list of circles stops at a limit. The proof of the best number does not depend on that list.
   - A backup worked out in advance of a refusal (bet G3) moves to Phase 11, where it can be measured against this repair.
9. **Next.** Phase 11: benchmarks, security and abuse tests, and the remaining research bets.
10. **Approval.** Waiting for the user.
