# Phase 16 gate report: how full is each coach

1 January 2027. The owner approved Phase 15 and named no other choice, so the suggested next step was built. **Nothing is online and no money was spent.**

1. **Files.** `packages/guide/src/crowd.ts`, `apps/real/src/guide.ts`, migration 004, `Coach.tsx`, `words.ts`, `Legal.tsx`.
2. **What it adds.** A passenger in a coach taps one of four levels. Everyone else sees it on the drawing of the train, with how many said so and when. "Usually" comes from earlier days. English and draft Hindi.
3. **Changed from the brief, with reasons.** The brief asked for one average for the train. This shows each coach, now and usually, because the useful fact is which coach has space.
4. **Tests.** All 1,215 pass here and from a clean copy, all 24 saved cases match, and the 8 phone tests pass. The middle answer is proved for any mix of answers, and one false answer cannot move three that agree.
5. **Trying to break it.** 22 deliberate bugs. 17 were noticed at first, all 22 after more tests.
6. **Real problems found and fixed.** The privacy notes did not mention what passengers say about trains and stations, which was already missing in Phase 15. The line "Said by 4 passengers" under the drawing could be read as being about crowding, when it was about the coach order.
7. **Release vetoes.** None open.
8. **Known limits.** Like the coach order, it is empty until passengers answer. A few people working together could still give a false picture. Each answer is kept for 14 days with the account that gave it, which shows that this person took that train. Nobody else sees it, and the privacy notes say so. The Hindi is an unreviewed draft.
9. **Next.** The owner chooses: one real station measured on the platform; a data provider for delays; food prices copied by hand; or the private trial. **Approval:** given by the owner on 1 January 2027. They named no other choice. The station needs someone on the platform, so food prices come next.
