# Decisions

Status: Phase 0 and these defaults were **approved** on 30 December 2026. The spec is in [docs/MASTER_SPEC_v3.md](docs/MASTER_SPEC_v3.md).

## Where the spec disagrees with itself

Section A wins over Section B; the stricter safety rule wins over both.

| ID | Conflict | Resolution |
|---|---|---|
| D-01 | A uses `/v1`, `plans` and one `decisions` route; B14 uses `/api/v1`, `proposals` and separate accept, decline and withdraw routes | Use A's interface |
| D-02 | A1 hides other riders' exact berths; the B7.8 example lists all of them | Each rider sees only their own before and after; staff see the full mapping |
| D-03 | B8 has an ABORTED state and no readiness or handover states | Use A6's states; an abort is recorded as WITHDRAWN, EXPIRED, STALE or REJECTED |
| D-04 | B11 lets staff edit a proposal; J08 says a revision restarts consent | Staff can suggest a revision, which creates a new version |
| D-05 | B8 commits after approval; A6 adds a readiness check | Follow A6 |
| D-06 | B6 lists seated-class preferences; the MVP template has only berths | Window and aisle wait for a seated template |
| D-07 | B7.6 describes a group plan as a sequence of steps; J06 forbids a first step that depends on a later one | One indivisible package |
| D-08 | R1 needs both the web app (Phase 9) and staff tools (Phase 10), but R2 also lives in those phases | Split them: 9a and 10a deliver R1, 9b and 10b deliver R2. Phase numbers stay the same |
| D-09 | Phase 3 and 4 build multi-way matching before R1, which only offers direct swaps | Build it, test it, and keep it behind a flag until R2. The public three-person example uses it in the sandbox |
| D-10 | B21 requires a verified coach layout; no official drawing was found | See D-14 |

## Design decisions

| ID | Decision | Reason |
|---|---|---|
| D-11 | TypeScript monorepo, pure engine package, PostgreSQL | [Technology choices](research/TECH_STACK_DECISIONS.md) |
| D-12 | React Native for R2, not started before Phase 9b | Shares the engine and contracts |
| D-13 | Same coach, same class, identical intervals first | Spec A5; also keeps each problem near 72 riders |
| D-14 | First template: 3A LHB, 72 berths, labelled "third-party corroborated, not official" | Best-supported layout found. A photo of a coach's berth plates would upgrade it |
| D-15 | RAC and disability-quota berths are ineligible | Shared or protected accommodation |
| D-16 | No age, gender, pregnancy or disability weighting | Spec 4.2, 6 and 6.1. Riders may set private limits instead |
| D-17 | Staff review is on by default in the demo and labelled a prototype policy | No rule requiring it was found |
| D-18 | Truncated searches always say so | The probe showed a cap can hide almost every match |
| D-19 | Node runs TypeScript directly; no build step yet | Fewer parts. Revisit for the website |
| D-20 | One clash refuses the whole chart | Safest start. Phase 5 may isolate a coach once independence is proved |
| D-21 | Protected berths and unverified dependants are separate blocked states, beyond the seven in J01 | They need different advice |
| D-22 | The repository stays in OneDrive. *Replaced: by 31 December 2026 it had been moved out* | Moving was offered; the user approved without asking for it |
| D-23 | A direct invitation that fails says only "not available" | A reason could reveal a block or private wishes |
| D-24 | Riders with no request are never matched, even if a swap looks harmless | Willingness is never assumed |
| D-25 | Loop limits apply per group and are shared between riders | A single limit let the first few riders use all the space |
| D-26 | No time limit by default | The same input must give the same answer |
| D-27 | One exact method with a budget, for small and large trains alike | It proved the best on every benchmark train, so a separate rough method is not needed |
| D-28 | More riders improved always comes before more gain | Specification A5; the trade-off is reported |
| D-29 | Decision certificates hold the whole made-up chart | Evaluators need it; passengers must never receive one |
| D-30 | Part-journey swaps stay a lab experiment | They need everyone to go back on time, and help little unless nearly all agree |
| D-31 | A swap uses the longest shared stretch, not a shorter one | Fewer changes for the same people; shorter options could be studied later |
| D-32 | Joining a party is always a clear choice, never assumed from a shared booking | Members are held back from ordinary swaps, which usually helps fewer people |
| D-33 | A near miss needs at least three possible berths before anything is said | Fewer could point at one person |
| D-34 | Saving scarce options (G2) is studied in Phase 11 | It only makes sense when riders arrive over time |
| D-35 | Fastify instead of NestJS | NestJS needs a compile step this project does not have. Fastify checks input by schema and is much smaller |
| D-36 | PostgreSQL runs from node_modules, with its files in the temporary folder | Nothing to install, and OneDrive cannot lock them. Settles O-3 |
| D-37 | One lock per run instead of many small locks | Simple and safe. Runs are independent, so it does not slow other demos |
| D-38 | A declined berth is not offered to that rider again on the trip | No repeated pressure |
| D-39 | Clients read events by cursor; no live stream yet | Enough for the demo; revisit in Phase 9 |
| D-40 | One saved choice per plan; a newer one replaces the older | An old acceptance can then never follow a cancellation |
| D-41 | Requests cannot be made offline yet | They are not urgent, and stale wishes would need checking anyway |
| D-42 | React with Vite instead of Next.js; the server offers the built site | One address and one process. Nothing here needs a server that draws pages |
| D-43 | The website asks for news instead of holding a stream open | Simple, survives bad connections, and one small request when nothing changed |
| D-44 | Fewer than three board results are never listed | A narrow filter could otherwise point at one person. They still take part in automatic matching |
| D-45 | A practice control room stands in for staff until 10a | One person can finish the demo alone. It is a separate page, so the passenger pages hold no staff tools |
| D-46 | Hindi is complete but marked as a draft | Safety and consent wording needs a person to review it before R1 |
| D-47 | Staff pages share the website's folder and address, but are a separate page with separate code | A second app would repeat the build and the connection code. A test checks that passenger pages hold no staff code |
| D-48 | An approval runs the full rules check | Before, only the commit did, so a reviewer could approve something that would then fail |
| D-49 | Moderators no longer receive the reporter's label | They do not need it to answer |
| D-50 | A copy of a case leaves out the rider's own words | Names in free text cannot be found reliably, and a wrong guess would expose someone |
| D-51 | Staff pages are in English only | They are practice tools; riders' pages come first |
| D-52 | The phone app has its own install and is built from a temporary copy | 500 extra packages would slow everyone down, and OneDrive's file marks stop the phone tools |
| D-53 | Shared words and rules live in one package | The website and the phone can never say different things about consent |
| D-54 | Chat opens to the lowest level everyone allows | One person's wish not to talk always wins |
| D-55 | Messages are never translated by machine | A wrong translation about a swap could mislead. Ready-made messages are translated by hand |
| D-56 | No further languages until a person can review them | Consent and safety wording must be right |
| D-57 | The train moves on a practice clock that the control room starts | The made-up dates are not today's, and a demo should not take a day |
| D-58 | An optimizer answer is refused if anything behind it changed | Better to work it out again than to ask people about something that no longer holds |
| D-59 | A repair looks at the riders connected to the broken plan, and no further | Riders with no path of possible exchanges between them cannot affect one another, which Phase 4 tested |
| D-60 | Blocks are never mentioned to staff in an explanation | A swap that a block prevents is simply not listed |
| D-61 | Looking again after a refusal is part of the product, not an extra | Without it, circles of three and four do worse than pairs once one in five refuses |
| D-62 | No waiting to gather requests, no stored backups, no rare-option rule | Each was measured and did not earn its place |
| D-63 | The rule that nobody ends up worse off stays | Dropping it would help almost nobody more |
| D-64 | Text the database cannot hold is refused for every route in one place | A crash was found this way; one check cannot be forgotten on a new route |
| D-65 | The showcase runs wholly in the browser, with the real engine | It can be hosted as plain files, stores nothing and cannot be misused. The full demo needs a server someone looks after |
| D-66 | No women-only option | It needs sensitive data and a legal and safety review. Block, no-chat and quiet mode cover part of the need without either. Settles O-4 |
| D-67 | No thank-you card | A swap should leave nobody feeling they owe something. Private feedback exists |
| D-68 | A public address is a separate mode, `HOSTED=yes` | Stricter limits would get in the way on one's own computer, and looser ones would be unsafe in public |
| D-69 | Nothing is published without the owner's clear yes | Publishing cannot be fully undone |
| D-70 | Real trips are a separate app with its own database | The owner asked on 31 December 2026 for real passengers. This replaces "made-up data only" for that app alone. The demo keeps the rule |
| D-71 | The PNR is asked for, and only a fingerprint is kept | The owner asked for it. It cannot be checked without the railway, and IRCTC warns against sharing it, so it is never stored or shown |
| D-72 | Only the same train, date, stations and class can swap | Without the railway's chart we cannot see who booked a berth from a later station |
| D-73 | People type train and station codes from their ticket | No up-to-date official timetable with a clear licence was found |
| D-74 | No chat, no names, no contact details | Fewer ways to be harassed, and less to protect |
| D-75 | The real app refuses a public address. *Replaced by D-76* | A trial needs e-mail, someone answering reports, and a legal check first |
| D-76 | At a public address it is a private trial only, by invitation | Someone can answer 20 people's reports by hand, not a thousand |
| D-77 | E-mails are off until someone turns them on | A mediator must be able to reach people, but keeping an address is their choice |
| D-78 | Running the service is done in the terminal, not on a web page | A page for staff could be attacked |
| D-79 | Brevo for e-mail and Render for hosting, if the owner agrees | The cheapest that work without a domain and stay awake. Nothing has been bought |
| D-80 | BerthSwap becomes a travel helper, with swapping as one part | The owner's choice on 1 January 2027, rather than a second app |
| D-81 | Left and right belong to one platform | From the other side of the same track they change places. A station-wide answer would send half the people the wrong way |
| D-82 | Coach orders come from passengers, until a provider is chosen | No free official source was found. An honest "nobody has told us" is better than a guess |
| D-83 | Saved journeys are in the browser's simple storage, not IndexedDB | Five small entries. The larger tool would add code and no benefit |
| D-84 | Sign-in by e-mail, not phone code | It exists already and costs nothing per message |
| D-85 | Crowding is shown for each coach, for 2 hours, with the brief's average over recent days beside it | One number for a whole train hides the coach with space. A coach changes at every stop, so an old answer would mislead |
| D-86 | One person gives one crowding answer for a train, and a new one replaces it | A person is in one coach. It also stops one account from painting a whole train |
| D-87 | Only three food prices, each with its source and date | They were the only ones that current sources agreed on. An old or doubtful price would send passengers into unfair arguments |
| D-88 | No live-data provider until one says where its data comes from | Two were compared. Neither states a permission from the railway. Buying scraped data would break our own rule against scraping |
| D-89 | The date of a train is the day it leaves its first station | Trains with one number run every day, and a night train overlaps with the next one. Any other date would mix two trains |
| D-90 | Delays are shown as what happened at a station, with no arrival time for the reader | A guess could make someone miss the train |
| D-91 | Each booking detail is copied by itself, the first station at once | The brief said to copy everything together. IRCTC has separate boxes, so one long text cannot be pasted there |

## Open

| ID | Question | Needed by | Default if unanswered |
|---|---|---|---|
| O-1 | Can you photograph berth plates in a 3A LHB coach? | Phase 1 | Keep the "not official" label |
| O-2 | Do you prefer Flutter? | Settled | React Native, as recommended |
| O-3 | PostgreSQL install or Docker? | Settled | Neither: see D-36 |
| O-4 | Is a women-only option wanted, given the sensitive data it needs? | Settled | Not built: see D-66 |
| O-6 | Who can review the Hindi wording, above all consent and safety? | R1 | Stays marked as a draft |
| O-5 | Who can review the legal and railway-domain questions? | Before any live use | Synthetic demo only |
| O-7 | Publish the showcase, the full demo, both or neither? | Settled | The showcase only, by the owner's choice on 31 December 2026 |
| O-8 | Is the name BerthSwap free to use? | Before any wider launch | One web search found no train app or company of that name. Trademark registers were not searched |
