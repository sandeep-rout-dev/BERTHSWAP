# Phase 10a gate report: the practice staff workspace, and R1

30 December 2026. Phase 9a was approved by the user on the same day.

1. **Files.** `apps/web/src/staff.tsx`, `apps/api/src/staff.ts`, migration 003, `STAFF.md`, `LIMITATIONS.md`, [the R1 check](R1_CHECK.md). Start with `npm start`, then open the practice control room.
2. **Working.** Four made-up roles, each with its own workspace: a reviewer approves, rejects or suggests another combination; a moderator answers reports; an operator pauses or changes the train; an auditor reads the record. Riders get a case number and may appeal once.
3. **Tests.** All 971 pass. They cover:
   - every staff route against every role;
   - the reviewer's stop-by-stop comparison against a separate count in a busy coach, including riders who get on later;
   - **D12** end to end: help asked for, answered, appealed, with nobody moved back;
   - every staff screen through an automatic accessibility checker, in three colour schemes and three widths.
   - 30 bugs put in on purpose: 21 caught at first and 29 after new tests. The last changes nothing today, because every swap covers the rest of the journey.
4. **Invariant violations.** None.
5. **Real problems found and fixed.**
   - A reviewer could approve a plan that no longer held. The final change would have refused it, but the approval now does too.
   - A reviewer could suggest a new plan while matching was paused.
   - On the passenger site, an open "Accept exactly this plan?" question vanished when another rider answered.
   - The database could be called broken when the computer was only busy.
   - Moderators received the reporter's label, which they do not need.
   - Buttons that were switched off could not be read, on the passenger site too.
6. **R1.** Every promise of the first usable demonstration is met on this computer. Before showing it to others, a fluent person should review the Hindi, and the user should confirm the look.
7. **Cost.** Nothing paid. Screens can be seen with `npm start`.
8. **Known limits.** Staff pages are in English only, with one person per role. The full coach optimizer, explanations against alternatives and repair plans belong to 10b. All limits are in [LIMITATIONS.md](../../LIMITATIONS.md).
9. **Next.** Phase 9b: the mobile app, swaps of three and four people for riders, family groups and chat.
10. **Approval.** Waiting for the user.
