# Phase 13 gate report: real trips

31 December 2026. The owner approved this phase, asked for the PNR to be included, and asked that the app act as a mediator: it checks whether the other person is interested. **Nothing is online, no money was spent, and no real passenger has used it.**

1. **Files.** `apps/real` (server, website, database tables, tests), `docs/REAL_TRIPS.md`, `docs/RAILWAY_PROPOSAL.md` (a draft, not sent).
2. **What it does.** Real train, date, stations, coach, berth and PNR. It finds swaps of two to four people and asks each privately. Anyone can also ask one person. Berth numbers appear only when all agree.
3. **From the owner's list of passenger problems.** Built: split berths, with "near this berth"; a wake-up reminder; which official help to use. The rest needs railway data or is a separate project. Reasons are in `REAL_TRIPS.md`.
4. **From the later steps, done early.** Pause, block, report, answering reports, closing an account, automatic deletion, limits.
5. **Tests.** All 1,147 pass here and from a clean copy, all 24 saved cases match, and the 8 phone tests pass. 29 of them are for real trips, three of those in real browsers.
6. **Trying to break it.** 28 deliberate bugs. 17 of the first 27 were noticed at first. After more tests, all are, except two that change nothing because a second check does the same job.
7. **Real problems found and fixed.**
   - Trips with a completed swap would never have been deleted.
   - If someone left, their swap partner would not have been told.
   - A full train of people asking froze the server for five seconds. It now takes under half a second.
   - A rare berth type could be left out of every group on a very full train.
   - A misshapen address made the server fail.
   - A row of the requirement list was broken by a comma, and a test of the demo failed by chance about once in many runs, because a random ID contained "bad".
   - My own tests would not have noticed if any code let someone sign in.
8. **The original rules.** "Made-up data only" and "mock PNR" no longer hold for this app, by the owner's decision (D-70, D-71). All the others do: no scraping, no railway link pretended, no money, consent from each person, never a half change.
9. **Known limits.** Berths and PNRs are not checked. English only. No e-mail is sent yet, so codes appear in the terminal. Nobody outside has reviewed the law or the security.
10. **Next.** Phase 14: what a private trial needs, above all sending e-mail and a safe host. That needs the owner to choose and pay for a service. **Approval:** given by the owner on 31 December 2026.
