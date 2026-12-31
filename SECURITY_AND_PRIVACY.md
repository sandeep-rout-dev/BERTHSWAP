# Security and privacy

What is built after Phase 9b. The wider picture is in the [threat model](THREAT_MODEL.md) and [data lifecycle](DATA_LIFECYCLE.md).

| Risk | What the server does |
|---|---|
| Pretending to hold a booking | Needs the reference and a personal code. Wrong code and unknown booking look the same |
| Real booking numbers | Refused, never repeated or logged |
| Acting as someone else | The person comes only from the session. Every change checks membership again inside the transaction |
| Reaching staff tools | Role checked on every route; others see "not available" |
| Staff seeing too much | Riders are "Rider A" and "Rider B". Moderators see the report, not the reporter. Opening a full plan needs a reason and is recorded |
| Staff doing too much | Approval runs the full rules check. Staff cannot answer for a rider, move anyone, or edit notes or the record |
| Unwanted contact in chat | Closed until everyone in the plan opens it; anyone can close it, report a message or block. Links, contact details, money and booking numbers are refused by pattern |
| Chat or votes taken as consent | Nothing reads them. Only the Accept button with its exact version counts |
| A harmful ticket file | Read on the device only, 64 KB at most, and refused if it holds anything a demo ticket never has |
| A lost phone | The key is in protected storage, backups are off, and the screen is covered in the background |
| Learning about others | Riders see only their own berths and a head count. Ended plans never say who ended them. Blocks look like nobody being there |
| Old or repeated consent | Bound to version, digest, train revision, deadline and person. Each key works once |
| Double booking | Run lock, separate checker, then a database rule |
| Rewriting history | Tickets, chart revisions and the audit trail refuse edits |
| Guessing codes | Five guesses per sign-in code; limits on claims, invitations and reports |
| Stolen database | Tokens, personal codes, invitations and share links are stored only as fingerprints. Practice sign-in codes are readable for 5 minutes, because the practice inbox shows them |
| Oversized or odd input | 32 KB limit; unknown fields refused; every value checked by schema; queries never built from text a person typed |
| Caches | Every answer says `no-store`. The offline copy holds only the site itself |
| Finding a person through the board | Berth type and a third of the coach only; fewer than three results are never listed; results belong to one rider and end after five minutes |
| Scripts from outside, or the site inside another page | Refused by the page's own rules |
| Someone using the phone next | Sign-out clears everything in every tab; optional sign-out after five quiet minutes |

## Kept for how long

| Data | Ends |
|---|---|
| Sign-in codes | 5 minutes |
| Invitations | 10 minutes |
| Sessions | 12 hours |
| A demo and everything in it | 24 hours after it was last used |
| A rider's requests, watches, messages, links and sessions | At once, on `DELETE /me` |
| Reports, and the record that a made-up rider agreed or declined | Until the demo ends; the rider is told |

## Real trips

The separate app in `apps/real` keeps fingerprints of the e-mail address and PNR, made with a key that is not in the database. Those who ask for e-mails have their address kept too, locked with the same key. Sign-in uses a cookie that page scripts cannot read. Trips are removed four days after travel. The secret key is in `apps/real/local.key`, which is never put in version control. Its local database uses a known password and listens only to this computer, so it must not be used for a trial.

## Not done yet

- No encryption in transit of its own. On this computer the server listens only to this computer. When hosted, the host must add HTTPS; browsers are then told to use nothing else. See [HOSTING.md](docs/HOSTING.md).
- Limits are counted in memory, so they restart with the server and do not cover a second one.
- Anyone who can create a demo gets its staff tokens. That is right for a sandbox and wrong for anything else.
- Whoever holds an unlocked phone can read what is on it until sign-out.
- No outside security review.
