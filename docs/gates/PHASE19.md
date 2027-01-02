# Phase 19 gate report: delays and platform changes, told by passengers

2 January 2027. Chosen by the owner. **Nothing is online, nothing was bought, and no data provider is used.**

1. **Files.** `packages/guide/src/late.ts`, `apps/real/src/guide.ts`, migration 005, `Coach.tsx`, `words.ts`, `Legal.tsx`.
2. **What it adds.** Passengers say how late the train was at a station, and which platform was announced. Others see it with how many said so and when. English and draft Hindi.
3. **Real problem found and fixed.** The page asked for a "Date" without saying which. For a train that runs through the night, two different trains with the same number could be mixed up. This already affected coach orders and crowding since Phases 15 and 16. The date is now the day the train leaves its first station, and the page says so. Trains that started three days ago can also be looked up; before, it was two.
4. **Tests.** All 1,236 pass here and from a clean copy, all 24 saved cases match, and the 8 phone tests pass.
5. **Trying to break it.** 20 deliberate bugs. All were noticed.
6. **Release vetoes.** None open.
7. **Known limits.** Empty until passengers use it. Someone who ignores the note beside the date can still pick the wrong day. A few people working together could give a false delay or platform, so the page keeps saying to check the board. No alert is sent while the page is closed. It does not find the next train after a missed connection. The Hindi is an unreviewed draft.
8. **Next.** The owner chooses: the private trial; a photo of a food rate list; one real station measured; sending the question in `docs/DATA_PROVIDERS.md`; or sharing a journey with family, which needs a privacy decision. **Approval:** given by the owner on 2 January 2027.
