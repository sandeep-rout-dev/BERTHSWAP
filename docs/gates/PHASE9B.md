# Phase 9b gate report: the phone app, circles, groups and chat

30 December 2026. Phase 10a was approved by the user on the same day.

1. **Files.** `apps/mobile`, `packages/passenger`, `apps/api/src/rooms.ts` and `travel.ts`, migration 004, `PHONE.md`.
2. **Working.**
   - A phone app that does the passenger's main tasks. One rider in the app and one on the website finish a swap together.
   - Swaps of three and four people, shown as a picture and as a list. Two swaps tied together for a group.
   - Groups by invitation, with polls, notes and a private chat. Chat about a plan opens only when everyone allows it.
   - A moving practice train with a reminder, a companion link that shows one word about the trip, a small guide, a polite card for people without the app, and import of a demo ticket file.
3. **Tests.** @TESTS@
4. **Invariant violations.** None. Votes, messages, notes and files changed no plan and no berth.
5. **Real problems found and fixed.**
   - Two swaps tied together were described as one circle.
   - On a shared phone, opening the app counted as a touch, so it would never have signed out.
   - A chosen chat setting or vote did not show until the server had answered.
   - The website and the phone could have drifted apart in wording. Both now read it from one package.
6. **Android file.** @ANDROID@
7. **Cost.** Nothing paid.
8. **Known limits.**
   - Not tried on a real phone, an emulator or an iPhone.
   - The chat filter works by pattern. It stops links, numbers, money and booking numbers, but clever wording can pass. People can report a message, or turn chat off.
   - The reminder works only while the site or app is open.
   - Tamil, Telugu, Kannada, Malayalam, Gujarati and Marathi are **not added**. The specification asks for reviewed wording for safety and consent, and nobody has reviewed even the Hindi. Adding six more unreviewed languages would make that worse.
   - Children's bookings stay out of swaps. There is no reviewed way to confirm a guardian.
9. **Next.** Phase 10b: the full "optimize coach" view, explaining a choice against its alternatives, and repair plans for staff.
10. **Approval.** Waiting for the user.
