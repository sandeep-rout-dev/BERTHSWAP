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

## Found after approval, 2 January 2027

While the trial guide was being updated, the random offline test found a real fault in the demo's website and phone app. It had been there since offline use was added on 30 December 2026.

- **What could happen.** Someone accepted, and the reply was lost on the way back. Without a signal they then declined, accepted again and cancelled. The phone had forgotten that the first acceptance might have arrived, so it dropped the cancellation without telling the server. **The first acceptance still counted.** That breaks the rule that nobody is held to something they cancelled.
- **Two more ways into the same fault** were found: a reply that arrived before the connection dropped, and a retry while the server was busy.
- **The fix.** A new choice remembers that an earlier acceptance of the same plan may have reached the server. The cancellation is then always sent, and the phone says "we do not know" instead of "not sent".
- **Tests.** Every order of four choices is now tried after each kind of connection, not only random ones.
- **Not affected.** The real-trips app, which saves no choices for later, and the online showcase, which has none. A phone app built before this date still has the fault.
- Also: the trial now counts, without names, how often passengers tell each other things. Six waits in tests were too short on a busy computer.
- **Result.** All 1,244 tests pass here and from a clean copy, with the 24 saved cases and the 8 phone tests. 1,800 longer random journeys also passed.
