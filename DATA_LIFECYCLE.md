# Data lifecycle

Synthetic data only. Durations are product choices, configurable, and tested with a fake clock. They are not legal advice.

| Data | Purpose | Who can read it | Kept for | Deleted when | Backups | Test |
|---|---|---|---|---|---|---|
| Demo session and pseudonym | Keep actors separate | The actor; simulator operator | 24 h inactive | Expiry, sign-out or delete | None in the demo | PRIV-04 |
| One-time code | Mock sign-in | Local simulator inbox | 5 min | Used or expired | Never | AUTH-01 |
| Booking fixture | Prove demo membership | The actor; assigned reviewer | Life of the scenario | Reset | Fixture file only | AUTH-02 |
| Imported file | Fill the form | The device only | Moments | Immediately after parsing | Never | IMP-01 |
| Preferences and private reasons | Matching | The actor; engine sees limits, not reasons | Trip end | Trip end or delete | None | PRIV-03 |
| Plans, decisions, readiness | Consent record | Each actor's own view; reviewer | Life of the scenario | Reset | None | D07 |
| Allocation, assignment, observations | Show what happened | Own rows; reviewer | Life of the scenario | Reset | None | D12 |
| Invitation | Join a party or swap | Whoever holds it, once | 10 min or trip end | Used or expired | Never | INV-01 |
| Room messages | Coordination | Room members | Trip end | Trip close | None | SAFE-01 |
| Companion link and access history | Share coarse stage | Owner; viewer sees the stage only | Owner's expiry | Revoke or trip end | None | COMP-03 |
| Report and evidence | Safety | Moderator, with a reason | 30 days, proposed | Expiry after closure | Kept apart | SAFE-02 |
| Audit event | Accountability | Auditor, redacted | Life of the scenario | Reset | None | AUD-01 |
| Logs | Fault finding | Developer | 7 days, proposed | Rotation | None | PRIV-05 |

**Deletion.** `DELETE /me` ends sessions, revokes links, withdraws open requests and removes preferences. If a report must be kept for its stated period, the rider is told so.

**On the device.** Sign-out clears storage and service-worker caches. Private responses are never placed in a shared cache.

**Never collected.** Real PNRs or tickets, phone numbers, legal names, birth dates, medical details, inferred traits, background location, tracking SDK data.
