# Phase 20 gate report: booking a ticket

2 January 2027. Asked for by the owner: a booking option that opens IRCTC with the trip's details. **Nothing is online and no money was spent.**

1. **Files.** `apps/real/web/src/booking.ts`, `Handover.tsx`, `Coach.tsx`, `words.ts`.
2. **What it adds.** A full booking form, a button that opens IRCTC, and a copy button for each detail in IRCTC's own order. Planning the way back takes one tap. English and draft Hindi.
3. **Not as asked, with reasons.** IRCTC does not arrive filled in. No way to do that through a link was found, the owner's own brief forbids guessing one, and only licensed partners may book for people.
4. **Tests.** All 1,249 pass here and from a clean copy, all 24 saved cases match, and the 8 phone tests pass.
5. **Trying to break it.** 9 deliberate bugs. 8 were noticed at first, all 9 after one more test.
6. **Release vetoes.** None open.
7. **Known limits.** No real booking was made. Station codes were not tried on IRCTC's page. IRCTC can change its form at any time. The Hindi is an unreviewed draft.
8. **Next.** As before: the private trial, one real station, or a photo of a food rate list. **Approval:** given by the owner on 2 January 2027.
