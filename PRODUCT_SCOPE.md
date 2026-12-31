# Product scope

**Promise.** A rider can privately say what would help, see what a change costs, find willing partners, decide without pressure, and always know which plan is current. The original ticket stays visible and unchanged. Doing nothing is the default.

**Who it is for.** Split families and groups; riders hoping for a different berth; riders happy to help; and, in the demo, a simulated journey reviewer.

**What it is not.** It is not a ticketing service, an official railway product, a marketplace, a passenger directory or an emergency service.

## Releases

| | R1, usable demonstration | R2, full product | Lab |
|---|---|---|---|
| Exchange | Direct swap, same coach, identical journeys | Three- and four-way, group packages | Cross-coach, partial journeys, robustness |
| Clients | Passenger web, installable; staff web | Native mobile added | Flagged, never default |
| Trust | Consent, readiness, atomic result, incident path | Rooms, moderation, translation | |
| Journey | Ticket, timeline, coach map, watches | Import, travel panel, alarm, companion link | |
| Languages | English, Hindi | Tamil, Telugu, Kannada, Malayalam, Gujarati, Marathi | |

## Definition of done

**Every feature:** a real handler, stored state, an access check, loading, empty, error, stale and success views, reviewed copy, an event trail, an automated test and a repeatable demonstration.

**R1:** two people complete D01 from separate browsers; a reviewer approves it; D07 to D15 pass; the MVP list in spec section 21 is evidenced; a clean machine can start, seed and reset it with documented commands; no veto is open.

**R2:** every R2 tracker row is demonstrated on web and mobile, or has a documented equivalent; benchmarks and gaps are published; the advanced list in section 21 is evidenced.

**Lab:** an experiment card with a result, including failures. A lab result does not appear in the default journey.

**Release vetoes:** overlapping assignment, stale consent, accidental official claim, unauthorized access, silent partial update, fabricated evidence, or an unresolved critical incident.

## Left out for good

Tickets, fares, waiting-list predictions and vacant berths. Payments, tips, bidding and paid visibility. Public ratings, trust scores and badges. A list of passengers, or contact details shown to others. Broadcast calls for help. Blockchain. Flights, buses, cinemas, talks, weather and other things unrelated to a berth. The reasons are in the [competitor matrix](research/COMPETITOR_FEATURE_MATRIX.csv).
