# Phase 17 gate report: what should food cost

1 January 2027. The owner approved Phase 16 and named no other choice. Measuring a station needs a person on the platform, so food prices came next. **Nothing is online and no money was spent.**

1. **Files.** `packages/guide/src/food.ts`, `Handover.tsx`, `words.ts`, `docs/TRAVEL_HELPER.md`.
2. **What it adds.** On the Report page: three confirmed prices with date and source, a check of what was asked, and one tap to put it in the complaint. English and draft Hindi, and it works without a connection.
3. **Changed from the brief, with reasons.** The brief asked for common items from IRCTC's published menu. The current IRCTC file is blank, so only prices that could be confirmed elsewhere are shown: two sizes of water and the standard veg meal.
4. **Tests.** All 1,221 pass here and from a clean copy, all 24 saved cases match, and the 8 phone tests pass. Two earlier rounds did not pass. In the first, three sets ran at once and the computer ran short of memory. In the second, one test on the clean copy, where the demo server loses its database, ran out of time once. It then passed alone three times, in the full set, and three times on a busy computer. This phase did not change that server. The cause was not found.
5. **Trying to break it.** 13 deliberate bugs. All were noticed.
6. **A mistake avoided.** IRCTC's older list, from 2017, is still online and readable. Its prices are far too low now, and using them would have accused honest vendors.
7. **Release vetoes.** None open.
8. **Known limits.** The railway's own circular was not seen, only reports that quote the ministry. All three prices were announced more than a year ago, and the page says so. No newer ones were found. No tea, breakfast or non-veg prices. The Hindi is an unreviewed draft.
9. **Next.** The owner chooses: a photo of a rate list for more prices; one real station measured; a data provider for delays; or the private trial. **Approval:** given by the owner on 2 January 2027. They named no other choice, so the comparison of data providers comes next.
