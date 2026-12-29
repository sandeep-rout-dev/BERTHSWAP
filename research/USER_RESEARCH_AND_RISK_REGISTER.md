# User research and risks

**No passengers were interviewed.** This page uses public listings and reviews, so it shows what products say and a few people's complaints. It does not measure demand.

## What riders appear to need

| Need | Evidence | Confidence |
|---|---|---|
| Sit with family or group | Named first in most products reviewed; the stated reason for Simply-Swap | Good that it is common; size unknown |
| Get a lower berth | Named by most products reviewed | Same |
| Know whether anyone else is there | A [SeatBadlo review](https://play.google.com/store/apps/details?id=in.seatbadlo) from September 2026 objects that the app never says whether other requests exist | One review |
| A dependable start | Two October 2026 reviews of the same app report sign-in and request-creation failures | Two reviews |
| A partner on the same train | SeatBadlo's own FAQ says few users on a train is the main reason swaps do not happen | Good; the company's own statement |

**The hard tension.** Riders want to see activity, but showing small counts can expose individuals. Proposed answer: show coarse bands such as "some requests" above a threshold, and one neutral message below it. Test in Phase 9a.

## Interview plan, before R1 copy is final

Five to eight adults who recently travelled in a reserved coach, plus one or two people with railway operations experience. Ask about their last swap, what made it awkward, what they would never share, and how they react to the decision screen. Do not collect names, ticket numbers or health details. This needs you, since I cannot recruit or interview people.

## Risks

| # | Risk | Likelihood | Impact | Response | Owner phase |
|---|---|---|---|---|---|
| K1 | Too few users on one train | High | High | Ask card; publish the adoption curve; no claim of demand | 9, 11 |
| K2 | Lower berths are scarce, so most requests fail | High | High | Say so plainly; flexible-helper mode; never pressure | 6, 9 |
| K3 | People think it is official | Medium | High | Persistent label, own identity, no staff imitation | 9, 10 |
| K4 | Law or procedure misread | Medium | High | Synthetic only; reviewer before live use | 0, 12 |
| K5 | Coach layout wrong | Medium | High | Provenance label, unsupported state, photo check | 1 |
| K6 | Double booking from a bug | Low | Critical | Separate checker and database guard | 4, 7 |
| K7 | Search takes too long | Medium | Medium | Budgets, ceiling, honest status | 4 |
| K8 | A silent cap hides matches | Medium | High | Report truncation; per-component limits | 3 |
| K9 | Harassment or stalking | Medium | Critical | No directory, no contacts, block and report | 7, 9 |
| K10 | Pressure on a rider to move | Medium | High | No penalty, no naming, keep is default | 9 |
| K11 | Physical handover fails after commit | Medium | High | DISPUTED path, ticket always shown | 7, 10 |
| K12 | Scope too large to finish | High | High | R1 split first; every gate usable | All |
| K13 | Poor translation of consent text | Medium | High | Human review for safety and consent copy | 9 |
| K14 | OneDrive interferes with builds | Medium | Low | Move the repository before Phase 1 | 1 |
| K15 | Competitors ship similar features | High | Medium | Compete on proof, not on feature names | 11 |
