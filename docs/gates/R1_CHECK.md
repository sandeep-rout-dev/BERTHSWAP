# R1 release check

30 December 2026. R1 is the first usable demonstration. This checks the definition in [PRODUCT_SCOPE.md](../../PRODUCT_SCOPE.md).

## What R1 promised

| Promise | Result | Proof |
|---|---|---|
| Two people complete D01 from separate browsers | Met | `swap.test.ts` |
| A reviewer approves it | Met | `staff.test.ts` in the browser |
| D07 to D15 pass | Met | Table below |
| The minimum list in the specification, section 21 | Met | Table below |
| A clean machine can start, seed and reset it | Met | A fresh copy was installed, checked and started with the commands in the README |
| No release veto is open | Met | Table below |

## D07 to D15

| Case | Proof |
|---|---|
| D07 Races for one rider | `plans.test.ts`, every order |
| D08 Old yes, new plan | `offline*.test.ts`, `rules.test.ts` in the browser |
| D09 Train changes before the commit | `plans.test.ts` |
| D10 Same train, two dates | `route.test.ts`, `words.test.ts` |
| D11 A block inside a circle | `journeys.test.ts`, `loops.test.ts` |
| D12 Handover goes wrong | `plans.test.ts`, and end to end with moderator and appeal in `staff.test.ts` |
| D13 Late, doubled alert | `find.test.ts` |
| D14 Bad or unsupported input | `eligibility.test.ts`, `cases.test.ts`, `rules.test.ts` |
| D15 No match, or search not finished | `find.test.ts` |

## The minimum list

| Item | Where |
|---|---|
| Mock data clearly labelled | Label on every screen, tested on each |
| A coach layout | 3A, 72 berths. **Agrees with third-party sources, not verified officially**, and says so |
| Berth calculator | Journey and Look around |
| Journey intervals, pairs, two-way check | `domain`, `engine`, `checker` |
| Consent states and all-or-nothing commit | `plan.ts`, `plans.ts`, plus database rules |
| Passenger site and simulated staff console | `npm start` |
| Audit log | Write-once, shown to the auditor |
| Tests for the core rules | See the gate report |
| No scraping and no false claims | No outside requests at all, tested in the browser |

## Release vetoes

| Veto | State |
|---|---|
| Two people in one berth | None in any run; refused by the checker and by the database |
| Consent used for something else | None; bound to one version |
| Looking official by accident | Wording tests, label tests, own look |
| Access without permission | Every route tested against every role |
| Half a change | None, with failures forced at three points |
| Made-up evidence | Every number comes from a command in the repository |
| Open critical problem | None known |

## Open before anyone else is shown R1

1. **A fluent person should review the Hindi**, above all consent and safety. Until then the site says it is a draft.
2. **The user should look at it** and confirm that it does not resemble IRCTC or RailOne.

These need people. Neither is a veto for use on this computer.
