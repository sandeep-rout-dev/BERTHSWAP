# Phase 12 gate report: release

31 December 2026. Phase 11 was approved by the user on the same day. **Nothing was put online during this phase.** The owner chose to publish the showcase after approving it.

1. **Files.** `packages/showcase`, the page `/replay`, `docs/HOSTING.md`, `docs/WALKTHROUGH.md`, `CV.md`, a picture in `ARCHITECTURE.md`, `hosted.test.ts`, `replay.test.ts`, `showcase.test.ts`, `records.test.ts`.
2. **What it adds.**
   - Four written cases solved live in the browser by the real engine, with what was expected beside what came out, and a replay button.
   - A saved decision that anyone can change and check again.
   - The same page as plain files, which need no server.
   - A stricter mode for a public address.
3. **Tests.** All 1,117 pass here and from a clean copy, all 24 saved cases match, and the 8 phone tests pass.
4. **Trying to break it.** Twenty deliberate bugs: 16 noticed at first. One gap was real and is closed: the "Same?" column could have been made to always say yes. The other three changed nothing on their own, because another protection does the same job. A hosted start, and going back to the Phase 11 version, were rehearsed on this computer.
5. **Real problems found and fixed.**
   - A restart of the database took the whole server down.
   - Moving quickly between screens could start several endless chains of checks for news, on the website and the phone app.
   - While the coach map was on its way, riders were told that the coach has no layout.
   - Behind a hosting service, all visitors would have counted as one.
   - The new page said the careless swap goes "back again". It does not, and that is the point of the example. Seen by eye, not by a test; there is a test now.
6. **Findings rechecked.** All 96 competitor findings have one decision and a proof that a test opens. OMitra was found after all: an app from about 2015 with a noticeboard for swaps. The railway's new booking site is reported to let people state a berth preference since July 2026, which may reduce the need for swapping.
7. **Rules.** All 25 rules of the specification, section 23:

| Rules | Kept by |
|---|---|
| 1, 2, 23, 25 Inspect first, phase by phase, keep what works, stop at gates | Gate reports 1 to 12, version history |
| 3 to 6 No scraping, no private railway addresses, no pretended links, made-up data only | Everything is generated; official sites are plain links; real booking numbers are refused |
| 7 to 10 Tickets untouched, no money, no personal data, no guessing about people | `attack.test.ts`, `words.test.ts` |
| 11 to 15 Own consent, never a half change, full recheck, fresh consent, offline is not agreed | `plans.test.ts`, `offline*.test.ts`, database rules |
| 16 to 18 Staff approval is a setting, never called law; uncertain rules stay uncertain | `RAILWAY_RULES.md`, wording tests |
| 19, 20 Own engine; a solver only to check answers | `tests/oracle` |
| 21, 22 No invented numbers; core rules tested | `records.test.ts`, benchmark files |
| 24 No needless infrastructure | One server, one database |

8. **Release vetoes.** None open: no berth held twice, no old consent used, nothing official-looking, no access without permission, no half change, no invented number, no known critical problem.
9. **Known limits.** Hosting was only rehearsed on one computer. The phone app was never run on a phone. Hindi, law, security and accessibility were not reviewed by a person. No passenger was asked. See [LIMITATIONS.md](../../LIMITATIONS.md) and the 20 tracker rows marked "partly done", "waiting for reviewers" or "not started". One more, a pilot with a railway, is outside this project.
10. **Next.** This was the last phase. Open for the owner: whether to publish, and what. **Approval:** given by the user on 31 December 2026. It covers the phase, not publishing.
