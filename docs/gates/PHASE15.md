# Phase 15 gate report: BerthSwap becomes a travel helper

1 January 2027. The owner asked for BerthSwap itself to be rebuilt with many more features, from a design brief of their own. The private trial waits until the owner has people. **Nothing is online and no money was spent.**

1. **Files.** `packages/guide`, `apps/real/src/guide.ts`, migration 003, the website in `apps/real/web`, `docs/TRAVEL_HELPER.md`.
2. **What it adds.** Five parts: find your coach, swap a berth, report a problem, book on IRCTC, help. English and Hindi, opens without a connection, and looking things up needs no account.
3. **Changed from the brief, with reasons.** The engine's side is kept per platform, not per station, because the other side of a track turns left and right round. Sign-in is by e-mail, which costs nothing. Three invented stations stand in for real ones, which someone must measure.
4. **Tests.** All 1,198 pass here and from a clean copy, all 24 saved cases match, and the 8 phone tests pass. The walking direction is proved for every engine side, train length, coach and position, for trains that turn round, and from both sides of one track.
5. **Trying to break it.** 20 deliberate bugs. 15 were noticed at first, 19 after more tests. The last changes nothing.
6. **Real problems found and fixed.** A report of where the train stopped was still used after people corrected the engine's side. Stops remembered where the train began, which is wrong when it has more coaches the next day. Pages were sent without compression.
7. **A wrong claim, caught.** A draft said that official apps do not show coach positions. RailOne does. The comparison now says so.
8. **Release vetoes.** None open.
9. **Known limits.** Nearly every real train is empty until passengers add it. No real station is mapped. Nobody has tried it on a real platform. Swapping is in English only, and all Hindi is an unreviewed draft. Speed on a real 3G phone was not measured; the page is under 110 KB. Food prices, crowding, delays and waiting lists are not built.
10. **Next.** The owner chooses: crowding, which needs nothing bought; a data provider for delays; or the private trial. **Approval:** given by the owner on 1 January 2027. They named no other choice, so crowding, the suggested one, comes next.
