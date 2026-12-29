# BerthSwap P5: Phase 0 report

30 December 2026. No application code was written. One small research script was, and it is labelled as throwaway.

## Summary

BerthSwap is feasible as a simulated product. **Multi-way berth exchange is not a new idea**, so the case for the project has to rest on correctness and evidence.

1. **A student project already does three- and four-way swaps.** YatSwap (October 2026) finds loops of two to four riders and regroups families. Another, Train Seat Exchange, contains a solver-based global selection function.
2. **The gap is in safety and proof.** In the YatSwap files read, matching ignores boarding and alighting stations, the choice of loops is greedy, the search stops at 5,000 loops without saying so, and the final berth changes are written one at a time.
3. **Multi-way exchange helps, within limits.** On synthetic data it served about 3 to 20 percent more riders than the best possible pairing, depending on the setting. When most riders want a lower berth, about 10 of 57 got a better berth at all.
4. **The law allows mutual exchange on the same train**, but says nothing about apps, chains or cross-coach swaps. No rule was found that requires staff approval.
5. **No official coach drawing was found.** The first layout can only be labelled as third-party corroborated.

**Recommendation:** proceed to Phase 1 with one 3A coach, using the defaults in [DECISIONS.md](../DECISIONS.md).

## Starting point

There was no BerthSwap repository, so nothing existing was changed. The spec is stored unchanged in [docs/MASTER_SPEC_v3.md](../docs/MASTER_SPEC_v3.md). Ten places where it disagrees with itself are resolved in [DECISIONS.md](../DECISIONS.md).

## Competitors

The [matrix](COMPETITOR_FEATURE_MATRIX.csv) has 95 capabilities from 28 products or alternatives, plus one lead that could not be found.

| Decision | Count | | Decision | Count |
|---|---|---|---|---|
| Improve | 39 | | Exclude | 19 |
| Match | 13 | | External handoff | 7 |
| Safe substitute | 14 | | Unresolved | 3 |

In scope: 66. Implemented and demonstrated: **0 of 66**. Handoffs are not counted as implemented.

### Closest products

Y = documented or seen in source. P = partly. – = not found in the material reviewed, which does not prove it is absent.

| Feature | Simply-Swap | SeatBadlo | SeatSwap Global | Yatrikin | Seat Trade | YatSwap | Train Seat Exch. | CoachAlign |
|---|---|---|---|---|---|---|---|---|
| Request posting | Y | Y | Y | Y | Y | Y | Y | – |
| Request discovery | Y | Y | Y | P | Y | P | Y | – |
| One-to-one matching | Y | Y | P | P | P | Y | Y | – |
| Group coordination | P | P | P | P | P | Y | Y | Y |
| Multi-way exchange | – | – | – | – | – | Y | Y | – |
| Whole-coach optimization | – | – | – | – | – | P | P | – |
| Whole-train optimization | – | – | – | – | – | P | P | – |
| Different boarding/alighting | – | – | – | – | – | – | – | – |
| Berth/seat preferences | Y | Y | Y | P | Y | Y | Y | P |
| Family consolidation | P | P | P | – | P | Y | Y | Y |
| Accessibility preferences | – | P | – | – | – | P | – | P |
| Privacy controls | – | P | P | P | P | Y | – | Y |
| Consent workflow | P | Y | P | P | Y | Y | P | P |
| Staff console | – | – | – | – | – | – | – | – |
| Chart integration | – | – | – | – | P | – | P | – |
| Offline mode | – | – | P | P | – | – | – | P |
| Chat, report, block | – | P | – | Y | P | Y | P | – |
| Notifications | – | P | Y | P | – | P | Y | – |
| Coach layout | – | P | – | P | – | Y | Y | Y |
| Train status | – | – | – | Y | P | – | – | – |
| Audit trail | – | – | – | – | – | – | – | – |
| Published benchmarks | – | – | – | – | – | – | – | – |

None of these has a verified official integration. RailOne, IRCTC Rail Connect and NTES are official but show no passenger-to-passenger exchange in the pages read.

### Status of each product

| Status | Products |
|---|---|
| Listed in a store | SeatBadlo, SeatSwap Global, Yatrikin, Seat Trade, Train Berth Exchange, Seat Swap, swapR, TrainShare |
| Prototype source available | YatSwap, RailMatte, Train Seat Exchange, CoachAlign and several smaller projects |
| Announced, no listing found | Simply-Swap |
| Not found | OMitra, Train Noticeboard |
| Service quality or real matches verified | None. No app was installed or run |

**TrainShare is a new and serious entrant.** This co-passenger app (10K+ downloads, 4.5 stars) shows voluntary seat exchange as new in its 29 December 2026 update. It says berth numbers stay private until both agree, and that no money is involved. Private, consent-based one-to-one swapping is therefore not unique to BerthSwap either.

Name clashes: "SeatBadlo" is both the Play Store app and an unrelated GitHub project. "Seat Trade" calls itself SeatMate inside its listing. "Berth Swap" appears in the text of Train Berth Exchange, so **the name BerthSwap is close to one already in use**. Check this before a public launch.

On journey stations: the unrelated GitHub SeatBadlo project tells riders to "check the overlap" when stations differ, but still offers the match. No reviewed project was seen checking later occupants leg by leg.

RailMatte's description claims multi-passenger cycles, but its README and matching file show only one-to-one matching.

### Changes since the spec was written

| Evidence | Spec says | Now |
|---|---|---|
| E2 SeatBadlo | OTP; eight languages; optional incentives | Listing says Google sign-in, PDF or image import and 11 languages. No incentive text found. Its website still describes OTP and PNR entry |
| E4 SeatSwap Global | Trains and other transport | Six categories including cinema and concerts |
| E5 Yatrikin | Swaps, polls, alarm, SOS | Also undo, live talks and a doctor request; now 1.1.4 |
| E6 RailOne | Service overview | Link works; 4.76 crore downloads as of 2 August 2026 |
| E7 Railways Act | India Code PDF | Link now redirects to the India Code home page. Text confirmed on the Railway Claims Tribunal site |

### Search scope

- **Pass 1:** web searches, three Play Store searches (one in Hindi), three App Store searches, seven GitHub searches. It added Simply-Swap, SeatBadlo, SeatSwap Global, Yatrikin, Seat Trade, Train Berth Exchange, Seat Swap, swapR and the GitHub projects.
- **Pass 2:** nine more Play Store searches with different terms, including Tamil and transliterated Hindi. A text scan of 132 listings from the searches found one more berth-exchange app, TrainShare.
- **Blind spots:** apps not installed, screens behind sign-in, Telegram and WhatsApp groups, academic project archives, most regional languages, products withdrawn from stores, and GitHub projects with few keywords. Coverage is not complete.

## Rules

Details, dates and uncertainty are in the [rules register](RAILWAY_RULES_REGISTER.csv).

**Confirmed from an official or official-hosted source**
- A named ticket is only for that person, but "mutual transfer of a seat or berth by passengers travelling by the same train" is not prevented ([Act, section 53](https://claims.indianrail.gov.in/railway_act_1989.pdf)).
- Lower-berth quotas, automatic allotment and disability quotas ([PIB, December 2025](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2199435)).

**Reported, primary text not read**
- Sleeping hours of 22:00 to 06:00, [upheld by the Madras High Court](https://www.livelaw.in/high-court/madras-high-court/madras-high-court-railway-manual-provision-sleeping-time-restriction-challenge-dismissed-557123).
- RAC sharing of side-lower berths, chart timing and boarding-point changes. Sources disagree on chart timing.

**Not found:** staff powers over mutual exchange, any staff-approval requirement, and the rules for quota berths after an exchange. The railway manual pages were offline.

## Coach layout

Third-party diagrams agree that a 3A bay has eight berths: 1 and 4 lower, 2 and 5 middle, 3 and 6 upper, 7 side lower, 8 side upper. LHB 3A is drawn with 72 berths and ICF with 64. The ICF 3A drawing places 7 and 8 at opposite ends, so direction stays "unknown" in our map.

MVP: 3A LHB, 72 berths. Everything else shows "unsupported layout".

## Hypotheses

| | Hypothesis | Evidence so far | Against | Decision |
|---|---|---|---|---|
| A | Whole-coach choice beats separate matches | Probe: more served | Small when demand is one-sided | Pursue |
| B | Three- and four-way loops help | Probe: won in 2 to 30 of 30 one-coach seeds, depending on opt-in and wishes | More people must agree | Pursue, R2 |
| C | Journey legs can be handled safely | Clear model; leg-by-leg checks not seen in competitors | Returns are complex | Pursue; partial journeys in lab |
| D | Compatibility can be verified | One layout corroborated | No official drawing | Pursue narrowly |
| E | Transparent fairness helps | Literature supports explicit trade-offs | No guarantee possible | Pursue as an audit |
| F | Groups can be brought together | Two projects attempt it | A step-by-step plan can strand someone | Pursue as one package |
| G | Staff tools help | Plausible | Needs railway permission | Simulate only |
| H | Plans can be repaired after a decline | Known from kidney exchange | Consent never carries over | Pursue |
| I | Offline can be safe | Standard techniques | Clock and delivery uncertainty | Pursue |
| J | Reasons can be shown | Simple for small cases | Must not expose others | Pursue |
| K | Privacy lowers harassment | Competitors expose contacts or seats | People can see each other on the train | Pursue |
| L | Membership can be shown without a PNR | Mock works | A real check needs authority | Mock; design only |
| M | Agreement and chart can be kept distinct | Several apps state this well | Riders may still confuse them | Pursue |

## Added opportunities

Seven additions are ranked in [BACKLOG.md](../BACKLOG.md). Four matter most:

- **Ask card.** Plan a polite in-person request even if nobody else uses the app. CoachAlign already does this; ours would add the leg check and no-pressure wording.
- **Fast exact ceiling.** For berth-type wishes, calculate in milliseconds the most riders any set of loops could help.
- **Decision certificate.** Export a small file that anyone can replay to check a result.
- **Overlap guard.** Let the database itself refuse a double booking.

## Feasibility

| Target | View |
|---|---|
| One coach, 72 riders | Realistic within 1 second. Listing all loops took 15 ms; proving the best choice is not yet measured |
| Whole train, same-coach swaps | Realistic: about ten separate coach problems |
| Whole train, cross-coach | Uncertain: loop lists overflow. Lab only |

These come from one synthetic model on this computer. Method and limits are in [ALGORITHM_RESEARCH.md](ALGORITHM_RESEARCH.md).

## Proposed MVP

One route, one 3A LHB coach, direct swaps with identical journeys, a passenger website, a simulated staff workspace, English and Hindi, and fixtures D01 to D16 as they apply. Multi-way matching is built and tested before this but switched on in R2.

**Phase 1 delivers:** route calls and legs, the 3A template, bookings from a seed, and a timeline that rejects overlaps. It proves D05, D10, D14 and the berth calculator.

## Unresolved

1. Official coach drawing, or a photo of berth plates.
2. Legal and railway-domain review before any live use.
3. Primary text of the sleeping-hours, RAC and chart circulars.
4. Women-only matching: a real safety need that requires sensitive data.
5. Real demand. No passengers have been interviewed.
6. The project name.

## Gate report

| Item | Status |
|---|---|
| Files created | This package; see [README](../README.md) |
| Working features | None, by design |
| Tests | Probe self-check: 1,500 of 1,500 cases passed |
| Invariant violations | Not applicable until Phase 1 |
| Benchmarks | Research probe only |
| Screenshots | None |
| Cost | No paid services used |
| Known limits | Blind spots and unresolved items above |
| Next | Phase 1 |
| Approval | **Waiting for you** |
