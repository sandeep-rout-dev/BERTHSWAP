# Threat model

**Protects:** consent, membership, private preferences, assignment integrity and personal safety.
**Trust boundaries:** device to server; passenger to staff; engine to database; simulator operator to everything else.

| # | Threat | Main control | Test |
|---|---|---|---|
| T1 | Fake journey claim | Scoped entitlement; a reference alone gives nothing | access.test.ts F019 |
| T2 | Impersonation | Actor comes only from the session; codes carry no reusable identity | access.test.ts; attack.test.ts with forged sign-ins |
| T3 | Stalking | No directory; coarse location; no manifest | attack.test.ts: what every role hears |
| T4 | Finding riders by repeated queries | Small-count suppression, query limits, one generic refusal | passenger.test.ts: under three never listed |
| T5 | Harassment | Presets first, mute, block, trip-wide opt-out | rooms.test.ts, journeys.test.ts F139 |
| T6 | Coercion | No penalty, private decline, holdout never named, discreet exit | rules.test.ts, shared-phone.test.ts: the holdout is never named |
| T7 | Social engineering, links and files in chat | Links and contacts blocked; no attachments | rooms.test.ts: 20 refused messages; audit.test.ts: nothing in a message runs |
| T8 | Payment solicitation | No money features; phrases flagged for review | rooms.test.ts; attack.test.ts: no field for money exists |
| T9 | Booking reference leak | Synthetic only; never logged or placed in a URL | access.test.ts; attack.test.ts: log and answers |
| T10 | Account takeover | Short tokens, throttled codes, device sign-out | access.test.ts: guesses, expiry, sign-out |
| T11 | Spam and bots | Request, invitation and watch limits | access.test.ts, rooms.test.ts: limits |
| T12 | Insider misuse | Scoped roles, reason required, read-only auditor | staff.test.ts: reason, record, no names |
| T13 | Unauthorized staff access | Separate app and server-side role check | access.test.ts, staff.test.ts, optimize.test.ts: every role on every staff route |
| T14 | Replayed offline consent | Version, digest, deadline and idempotency key | offline*.test.ts |
| T15 | Race conditions | Ordered locks, re-read, database overlap guard | plans.test.ts; attack.test.ts: many devices at once |
| T16 | Hostile import file | Local isolation, size and type limits, no active content | logic.test.ts: 13 bad files and random damage |
| T17 | Data left on a shared phone | Clear on sign-out; Back shows nothing | shared-phone.test.ts, phone.test.ts |
| T18 | Hidden block revealed | Same answer as "no match" | journeys.test.ts, explain.test.ts |
| T19 | Mistaken for an official service | Persistent label; own visual identity | words.test.ts and the label test on every screen |
| T20 | False sense of rescue | No simulated dispatch; official routes labelled | words.test.ts, logic.test.ts: danger always gives real numbers |

**Remaining risks.** A determined person on the same train can still see who sits where. Text filters miss things. Two colluding accounts can compare what each sees. None of these is fully solved by software, so they belong in the published limitations.

## Attacks run in Phase 11

`attack.test.ts` sends about 7,000 requests to every route as every role, built from each route's own rules and then spoiled. After each round it checks that nobody shares a berth and that no berth changed without a commit, consent and review.

**Found and fixed:** text holding a zero character made the server fail on several routes. Nothing leaked and nothing was changed, but it could have been used to fill the log. Such text is now refused at the door. The first version of the attack missed this, because it rarely got past the first check.

**Not done:** a review by an outside specialist, tests under heavy load, and encryption in transit, which the host must add.

**Added in Phase 12:** on a public address, one visitor cannot use up everyone's demos or pretend to be many, and a restarted database no longer stops the server (`hosted.test.ts`).
