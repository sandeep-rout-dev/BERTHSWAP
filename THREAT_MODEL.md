# Threat model

**Protects:** consent, membership, private preferences, assignment integrity and personal safety.
**Trust boundaries:** device to server; passenger to staff; engine to database; simulator operator to everything else.

| # | Threat | Main control | Test |
|---|---|---|---|
| T1 | Fake journey claim | Scoped entitlement; a reference alone gives nothing | AUTH-02 |
| T2 | Impersonation | Actor comes only from the session; codes carry no reusable identity | API-05 |
| T3 | Stalking | No directory; coarse location; no manifest | PRIV-01 |
| T4 | Finding riders by repeated queries | Small-count suppression, query limits, one generic refusal | PRIV-01 |
| T5 | Harassment | Presets first, mute, block, trip-wide opt-out | SAFE-01 |
| T6 | Coercion | No penalty, private decline, holdout never named, discreet exit | D02, SAFE-02 |
| T7 | Social engineering, links and files in chat | Links and contacts blocked; no attachments | SAFE-01 |
| T8 | Payment solicitation | No money features; phrases flagged for review | COPY-02 |
| T9 | Booking reference leak | Synthetic only; never logged or placed in a URL | PRIV-02 |
| T10 | Account takeover | Short tokens, throttled codes, device sign-out | AUTH-01 |
| T11 | Spam and bots | Request, invitation and watch limits | SEC-02 |
| T12 | Insider misuse | Scoped roles, reason required, read-only auditor | ROLE-02 |
| T13 | Unauthorized staff access | Separate app and server-side role check | ROLE-01 |
| T14 | Replayed offline consent | Version, digest, deadline and idempotency key | D08 |
| T15 | Race conditions | Ordered locks, re-read, database overlap guard | D07, INN-B2 |
| T16 | Hostile import file | Local isolation, size and type limits, no active content | IMP-01 |
| T17 | Data left on a shared phone | Clear on sign-out; Back shows nothing | G9-01 |
| T18 | Hidden block revealed | Same answer as "no match" | D11 |
| T19 | Mistaken for an official service | Persistent label; own visual identity | COPY-01 |
| T20 | False sense of rescue | No simulated dispatch; official routes labelled | SAFE-04 |

**Remaining risks.** A determined person on the same train can still see who sits where. Text filters miss things. Two colluding accounts can compare what each sees. None of these is fully solved by software, so they belong in the published limitations.
