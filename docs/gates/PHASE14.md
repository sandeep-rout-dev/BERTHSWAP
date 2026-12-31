# Phase 14 gate report: ready for a private trial

31 December 2026. Phase 13 was approved by the owner on the same day. **Nothing is online, no account was created and no money was spent.** No real passenger has used it.

1. **Files.** In `apps/real`: `mail.ts`, `settings.ts`, `admin.ts`, `Legal.tsx`, migration 002, `trial.test.ts`. Also `docs/TRIAL.md` and `deploy/render.yaml`.
2. **What it adds.**
   - E-mails when someone asks, when all agree, and when a swap is called off. Off until a person turns them on. They never name the train or berth.
   - Invitations: only people with a code can join.
   - A public start that names everything missing and refuses until it is right.
   - Privacy notes and terms in plain words, marked as not checked by a lawyer.
   - Reports, invitations and the trial's numbers in the terminal. The numbers name nobody.
   - A guide: costs, set-up, what to do each day, when to stop, and what counts as working, decided beforehand.
3. **Costs compared.** About $7 for a one-month trial: Render for the website, its free database, and Brevo's free e-mail. Prices come from search results of today and must be checked before paying.
4. **Tests.** All 1,162 pass here and from a clean copy, all 24 saved cases match, and the 8 phone tests pass.
5. **Trying to break it.** 20 deliberate bugs. 17 were noticed at first. One more is after a stronger test. The other two change nothing, because another check does the same job.
6. **Rehearsal.** Started in public mode on this computer, with a database from Phase 13. The old account was kept. A visitor's invented address was ignored.
7. **Problems found and fixed.** In the demo: after making a new "follow my trip" link, a quick press on Stop ended only the old link, and the new one stayed live. Stop now ends every link. Reading the terms while signing in lost the code. My test for the trial's numbers would not have noticed a yes counted twice. My speed test from Phase 13 failed once when the computer was busy; it now measures the work done, not the time that passes.
8. **Release vetoes.** None open for a trial on this computer.
9. **Known limits.** Never run at a real host, and no e-mail was ever really sent. The settings file for the host is untried. Without an own domain, e-mails may land in spam. English only. No lawyer and no outside security specialist has looked at it.
10. **Next.** Phase 15: the trial itself. It needs the owner to open accounts at Brevo and Render, to pay about $7, to invite people, and to answer reports. **Approval:** given by the owner on 31 December 2026. It covers the preparation. Putting it online is asked separately.
