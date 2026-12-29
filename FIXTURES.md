# Fixtures and tests

Calls are A to E, numbered 0 to 4. Resources are r1 to r8 and are not real berth numbers. An arrow means "accepts that holder's resource". Nothing is implied beyond what is listed. Spec section A7 is the full wording.

| Case | Setup | Expected | Phase |
|---|---|---|---|
| D01 | Asha r1→r2, Dev r2→r1, both [0,4) | One pair. No change after one acceptance. Two changes together after all gates | 2, 7 |
| D02 | A→B→C→A | Pairs: 0. Engine: 3. One decline changes nothing | 3 |
| D03 | A↔B and A→C→D→E→A | Pair-first: 2. Exact: 4. B stays | 4 |
| D04 | A r1 [0,4); B r2 [0,2); C r2 [2,4) | R1 rejects. Lab allows [0,2) only with A's return to r1 | 5 |
| D05 | r1 used on [0,2) and [2,4), then second starts at 1 | First legal. Second refused before optimising | 1 |
| D06 | A and B locked; two pairs needed together | Any decline leaves both unapplied | 6, 7 |
| D07 | Two plans need one actor and leg | At most one commit in every event order | 7 |
| D08 | Offline accept v3, then v4 | v3 cannot approve v4 | 8 |
| D09 | Renumbering, removed stop or revocation before commit | Freeze and revalidate. No stale commit | 7 |
| D10 | Same train on adjacent dates; repeated station | Kept apart by run and call | 1 |
| D11 | A blocked B; C joins both | No plan. Nothing revealed | 3, 7 |
| D12 | One moved, one cannot, one offline | DISPUTED. No reversal | 7, 10 |
| D13 | Watch matches, expires, duplicate alert arrives | One inbox item at most | 7, 9 |
| D14 | Bad layout, file, claim or dependant | Manual review or explore only | 1, 9 |
| D15 | No partners, or budget exhausted | Two different screens | 4, 9 |
| D16 | Two languages, keyboard, screen reader, large text | Same meaning for both | 9 |

## Scenario manifests (spec section 12)

Easy pairs · three-way only · four-way only · none feasible · overlapping journeys · separate journeys · later reservation conflict · family · protected berth · declines · timeouts · offline acceptance · duplicate messages · conflicting plans. Each stores its seed, parameters, layout version and expected result.

## Test ID prefixes

| Prefix | Covers | Prefix | Covers |
|---|---|---|---|
| D | Cases above | INV-P | Twelve invariants |
| AUTH, ROLE | Sign-in, permissions | PRIV, SEC | Privacy, abuse |
| SAFE | Safety and moderation | COPY | Wording, no official or money claims |
| COMP | Journey companion | LAY | Coach templates |
| API, STM, OUT, ERR, VER | Service contract | OPS | Staff tools |
| ORA, BEN, FUZZ, CYC, OBJ, DEC | Engine quality | ACC, UI | Accessibility, layout |
| G, INN, FAIR | Experiments | DEMO, DOC, DOD, GATE, ORIG, VETO | Release evidence |

[TRACEABILITY.csv](TRACEABILITY.csv) says what each test must show.
