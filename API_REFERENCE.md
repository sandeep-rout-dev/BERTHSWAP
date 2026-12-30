# API reference

Everything is under `/v1`, on made-up data only. Start it with `npm run server`; it listens on this computer only. The exact input rules are the schemas in [app.ts](apps/api/src/app.ts).

**Signing in.** Send `Authorization: Bearer <token>`. A session lasts 12 hours. The person is always taken from the token, never from the request body.

**Making a change.** Send an `Idempotency-Key` of 8 to 100 letters, digits, `-` or `_`. Repeating the same call returns the same answer. The same key with different content is refused. Decisions and readiness also need `If-Match: "<plan version>"`.

Every answer has `X-Server-Time`, so a device with a wrong clock can still show the right deadline.

## Demo and sign-in

| Route | Does |
|---|---|
| `GET /health` | Service and database state |
| `POST /demo/sessions` | Makes an isolated demo from a `case` or `seed`. Returns staff tokens and riders' demo codes, once |
| `POST /auth/otp`, `GET /demo/otp-inbox`, `POST /auth/verify`, `POST /auth/sign-out` | Practice sign-in. Codes last 5 minutes; three requests per 10 minutes; five guesses |
| `POST /journey-claims` | Reference **and** personal code give access to one journey |

## Riders

| Route | Does |
|---|---|
| `GET /me/journeys`, `GET /runs/{id}/layout`, `GET /journeys/{id}/timeline` | Own journeys, coach layout, ticket beside agreed berth |
| `POST /requests`, `GET /requests`, `PATCH /requests/{id}` | Actions: PUBLISH, PAUSE, RESUME, EDIT, WITHDRAW, ARCHIVE |
| `GET /matches`, `POST /watches`, `GET /watches`, `DELETE /watches/{id}` | Up to three choices now; one message later if something becomes possible |
| `GET /plans`, `GET /plans/{id}` | Own view of a proposal |
| `POST /plans/{id}/decisions` | `accept`, `decline` or `withdraw` |
| `POST /plans/{id}/readiness` | The last person's readiness commits the change |
| `POST /plans/{id}/handover-reports` | `MOVED`, `NOT_MOVED` or `NEEDS_HELP` |
| `POST /invites`, `POST /invites/redeem` | A code that works once, for 10 minutes |
| `POST /parties`, `/parties/{id}/invites`, `/goals`, `/leave` | Travelling together |
| `GET /events?after=cursor`, `GET /inbox`, `PATCH /inbox/{id}`, `POST /inbox/clear` | `refresh: true` means start again from a fresh read |
| `POST /me/preferences`, `POST /me/alerts` | Stop all approaches for the trip; how to be alerted, with quiet hours |
| `POST /matches/ask` | Ask for the possible swap that gives one berth |
| `POST /board/search`, `GET /board/{id}?page=`, `POST /board/ask` | Coarse list of requests in the same coach; pages of one search stay the same for five minutes |
| `POST /blocks`, `POST /reports`, `GET /cases`, `POST /cases/{id}/appeal` | Contact limits and help |
| `GET /sharing`, `POST /sharing`, `POST /sharing/revoke`, `GET /shared/{token}` | Trip stage only. A new link ends the one before |
| `GET /parties`, `POST /parties/{id}/polls`, `POST /polls/{id}/vote` | The rider's own group, and opinions in it |
| `GET /rooms/{id}`, `POST /rooms/{id}/join`, `/messages`, `/report` | Chat for a plan or a group. `join` sets `OFF`, `PRESETS` or `TEXT` |
| `GET /journeys/{id}/travel` | Where the made-up train is |
| `POST /plans/{id}/feedback` | `GOOD`, `MIXED` or `BAD`, private |
| `DELETE /me` | Removes the rider's data and says what is kept |

## Simulated staff

| Role | Routes |
|---|---|
| Operator | `POST /runs/{id}/match`, `/mode`, `/changes`, `/travel`, `/memberships/revoke`, `GET /staff/results`, `POST /staff/optimize`, `GET /staff/optimize/{id}`, and its `/explain` and `/send` |
| All | `GET /staff/desk`: the train and this role's queue |
| Reviewer | `GET /reviews`, `POST /reviews/{plan}/decision`, `POST /staff/plans/{id}/view` (needs a reason, which is recorded; compares berths stop by stop), `POST /staff/plans/{id}/dry` (tries a combination, saves nothing), `/repair` (looks for a replacement) and `/repair/send` |
| Reviewer, moderator | `POST /staff/desk/{id}` (`TAKE`, `RELEASE`, `DONE`), `/notes`, `GET /staff/desk/{id}/history` |
| Reviewer, operator | `GET /staff/coach` |
| Moderator | `GET /cases`, `POST /cases/{id}/resolve`, `POST /staff/cases/{id}/export` |
| Auditor | `GET /audit` |

To anyone else these routes look as if they do not exist.

## Refusals

Each has `code`, `retry`, `next`, and `message` in English and Hindi. The Hindi is a draft that no person has reviewed.

| Code | HTTP | Retry |
|---|---|---|
| PLAN_CHANGED, EXPIRED, IDEMPOTENCY_CONFLICT, DUPLICATE_REQUEST, HANDOVER_DISPUTED, REVIEW_REQUIRED | 409 | No |
| STALE_SNAPSHOT | 409 | After refreshing |
| RUN_FROZEN | 409 | Later |
| MEMBERSHIP_REVOKED | 403 | No |
| NOT_AVAILABLE | 404 | No. Used alike for blocks, other people's things and missing things |
| RATE_LIMITED | 429 | Later |
| TEXT_NOT_ALLOWED, CANNOT_CHECK, EXCLUDED_ALL, ALREADY_SUITS, NOT_ELIGIBLE | 422 | No |
| BAD_REQUEST, NOT_SYNTHETIC, TOO_LARGE, UNAUTHENTICATED, INTERNAL | 400, 400, 413, 401, 500 | See `retry` |

## Different from the specification

- `GET /matches` finds the journey from the session, or takes `?journey=`.
- Events are read by cursor. Polling proved enough for the website, so there is no live stream.
- Plans also accept `withdraw` through the same decisions route.
