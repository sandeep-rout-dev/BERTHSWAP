# Phase 8 gate report: offline use and poor connections

30 December 2026. Phase 7 was approved by the user on the same day.

1. **Files.** `packages/client`, `OFFLINE.md`, five offline test files, `npm run walkthrough:offline`.
2. **Working.** A device keeps a read-only copy with its age, saves decisions made without a connection, and settles them safely afterwards. The website and the mobile app will share this code.
3. **Tests.** All 859 pass. All of these ran on the real server:
   - **D08:** version 3 accepted offline, with the phone's clock 20 minutes slow. It never counts for version 4.
   - Every order of accept, withdraw, revise, reconnect and expiry (120), twice: with no connection, and with lost answers.
   - 60 random journeys of 12 steps, with lost answers, doubled messages and the app being closed.
   - An acceptance stuck in the network that arrives after a cancellation or a revision.
   - 22 bugs were put in on purpose: 17 caught at first, all 22 after five tests of awkward timing were added.
4. **Invariant violations.** None. In every run, nothing was accepted that the rider had not pressed for that exact version, no cancelled acceptance stood on a plan that could still go ahead, and the phone never claimed an answer the server did not have.
5. **Data use.** When nothing has changed, looking for news is one small request. After a change, the phone reads everything again: about five requests, plus one for each journey and plan.
6. **Screenshots and cost.** No screen yet. Nothing paid.
7. **Known limits.**
   - Only decisions can be saved for later. Making or changing a request needs a connection.
   - Storage is in memory for now. Real phone and browser storage, the screen lock and request time limits come with the apps in Phase 9.
   - Tested with a simulated bad connection, not on a real train or phone.
   - The Hindi wording is a draft that nobody has reviewed.
8. **Next.** Phase 9a: the passenger website, where two people can complete a swap from two browsers.
9. **Approval.** Waiting for the user.
