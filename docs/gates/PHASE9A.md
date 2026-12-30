# Phase 9a gate report: the passenger website

30 December 2026. Phase 8 was approved by the user on the same day.

1. **Files.** `apps/web`, `WEBSITE.md`, `apps/api/src/board.ts` and `site.ts`, migration 002. Start it with `npm start`.
2. **Working.** Two people in two browsers complete a swap from sign-in to "Finished". One person can do it alone, with the computer as the other rider. English and Hindi, phone to desktop, with or without a connection.
3. **Tests.** All 936 pass, 33 of them in a real browser on the finished site. They cover:
   - **D01 and D16:** one rider by mouse in English, the other by keyboard only, in Hindi, at the largest text size on a 360-pixel phone screen.
   - **D08, D12, D13 and D15**, and a shared phone.
   - Every screen through an automatic accessibility checker, in light, dark and high contrast.
   - 36 bugs put in on purpose: 33 caught at first. New tests catch two of the rest. The last changes nothing, because a second check does the same job.
4. **Invariant violations.** None. No berth changed before everybody was ready, and no ticket card changed.
5. **Real problems found and fixed.**
   - A shared phone reopened after its quiet time showed the last rider's journey for a moment.
   - The language could change in the instant a question opened.
   - The handover words kept working after the handover was over.
   - The browser tests were first run on a development version of the site. They now build the real one.
6. **Size and cost.** A first visit is about 104 KB. Nothing paid. Screens can be seen with `npm start`.
7. **Known limits.**
   - The Hindi is a draft that nobody has reviewed.
   - Nobody who uses a screen reader has tried it, and it has not been used on a real phone or train.
   - Family groups, chat, the companion link and more languages are not here. They belong to 9b.
   - The practice control room stands in for the staff website.
   - The address of the IRCTC site did not answer an automatic check. All official addresses are checked again at release.
8. **Changed from the plan.** Vite instead of Next.js (D-42), and asking for news instead of a live stream (D-43).
9. **Next.** Phase 10a: the staff website, where a reviewer approves plans and handles a handover that went wrong. Then the R1 check.
10. **Approval.** Waiting for the user.
