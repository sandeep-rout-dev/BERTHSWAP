# Phase 7 gate report: consent, database and server

30 December 2026. Phase 6 was approved by the user on the same day.

1. **Files.** `apps/api` (server, database tables, tests), `plan.ts` in domain, `API_REFERENCE.md`, `SECURITY_AND_PRIVACY.md`, `OPERATIONS_RUNBOOK.md`, `npm run server` and `npm run walkthrough`.
2. **Working, through the real server and database.**
   - Practice sign-in, claiming a journey, requests, watches, invitations, parties, blocks, reports, companion links and deletion.
   - A plan from proposal, through each person's acceptance, practice review and readiness, to a commit that changes every berth together.
   - Handover reports. One problem, or silence past the deadline, makes the plan DISPUTED. It is never reversed or called complete.
   - Simulated operator, reviewer, moderator and auditor roles.
3. **Tests.** All 814 pass, 72 of them against PostgreSQL.
   - All 24 orders of last readiness, withdrawal and expiry for two competing plans end legally (D07). Random races also ran at the same moment.
   - A commit was broken on purpose at three points. Nothing was left behind.
   - Every backup check in the commit was tested by changing the database behind the server's back.
   - 29 bugs were put in on purpose: 21 caught at first, 28 after more tests. The last changes nothing, because the separate checker stops the same problem.
   - The final clean-copy run found that the database could refuse to start after an abrupt stop. It now shuts down properly and recovers when a program is killed; a test covers this.
   - **Two mistakes of mine, now fixed.** The first bug hunt was invalid: its runs timed out and were counted as caught. It was thrown away and repeated. And invitation codes and share links were being kept in plain text with remembered replies.
4. **Invariant violations.** None. All twelve invariants are now tested.
5. **Speed.** 30 runs of D01 without network time, in milliseconds, median / p95: post a request and match 20 / 27; accept 11 / 18; final commit 29 / 48.
6. **Screenshots.** No screen yet. `npm run walkthrough` prints the whole story.
7. **Cost.** Nothing paid. Nothing installed on the computer; PostgreSQL adds about 110 MB to `node_modules`.
8. **Changed from the plan.** Fastify replaces NestJS (D-35). PostgreSQL runs from the project (D-36).
9. **Known limits.**
   - Not built yet: chat rooms, private outcome feedback, a browsable board with pages, copying a request to a later trip.
   - The server treats journeys as whole. Swapping once the train is moving works in the engine, but the server has no train position yet.
   - Children and other dependants stay excluded. There is no guardian process.
   - Demos close by time, not when the train arrives.
   - Limits on repeated tries are kept in memory, for one server only. There is no HTTPS, because it listens only on this computer.
   - The Hindi error messages are drafts that nobody has reviewed.
   - In a two-person plan, a rider can always guess who declined.
10. **Next.** Phase 8: working safely with a poor or missing connection.
11. **Approval.** Approved by the user on 30 December 2026.
