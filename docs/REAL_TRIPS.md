# Real trips

This page is about swapping berths, one part of the [travel helper](TRAVEL_HELPER.md).

A second, separate app in `apps/real`. Real people add a real trip, and the app asks others on the same trip if they would swap. **It is not a railway service, and it is not online.** It is ready for a [private trial](TRIAL.md), which needs the owner's yes. At a public address it starts only when nothing is missing, and only invited people can join.

```
npm run real              # opens on this computer only: http://127.0.0.1:4320
npm run real:admin        # read reports, make invitations, see the numbers
```

On your computer, e-mails are not really sent. They appear in the terminal. To try it as two people, use two browsers or a private window.

## How it works

1. Someone adds a trip from their ticket: PNR, train, date, stations, class, coach and berth.
2. They say which berth types they would accept, or which coach, or whose bay they want to be near. Or that they are happy, but may be asked.
3. The app looks for two to four people who suit each other, and asks each of them. Anyone can also ask one person directly: "Are you interested?"
4. Until everyone says yes, each sees only the coach and berth type. Then the berth number appears.
5. Tickets never change. The TTE decides on the train.

## The PNR

| | |
|---|---|
| Asked for | Yes, by the owner's decision |
| Checked with the railway | **No.** Only the railway can do that, and the page says so |
| What it does | Keeps one PNR to one train and six people, which makes false entries harder |
| Kept | Only a scrambled fingerprint made with a secret key. The number itself is never stored or shown |

IRCTC has warned passengers about giving a PNR to unofficial platforms. Some people will rightly hesitate. Asking for it should be looked at again in the trial and by a lawyer.

## What keeps people safe

- Only people on exactly the same train, date, stations and class meet, so nobody takes a berth that someone else booked from a later station.
- One "no" ends it for all, and names nobody. A question unanswered in time ends by itself.
- The database refuses two agreed swaps for one person, or one berth promised twice.
- No name or phone number is stored. An e-mail address is kept only for those who ask for e-mails, locked with a key outside the database. There is no chat.
- Pause, block, report, and delete everything. Trips go four days after travel.
- Whoever runs the service answers reports, and can close an account.

## Not ready for strangers

| Needed | Who |
|---|---|
| An e-mail service, a host and its secret settings | Built and tested here. The owner opens the accounts and pays: see [TRIAL.md](TRIAL.md) |
| Someone who reads reports every day | The owner |
| Privacy notice, terms, and a check of India's data protection law and railway rules | A lawyer |
| A security review by someone else | A specialist |
| Hindi and other languages | Built, then read by a person |

**Berths are not checked.** Someone can type a false berth. The worst result is that two people do not meet, and each keeps their own berth.

## Steps to a launch

Each needs the owner's clear yes.

1. **Private trial.** 10 to 20 people who know each other, on one train. Count: how many asked, how many got an answer, how many swapped, what the TTE said, what went wrong.
2. **Decide.** Go on only if at least some swaps worked, nobody was put at risk, and people say they would use it again.
3. **Public, one route.** Then more.
4. **The railway.** Send the [proposal](RAILWAY_PROPOSAL.md) with the trial's real numbers.

## Other problems passengers have

From the owner's list, 31 December 2026.

| Problem | Decision |
|---|---|
| Split berths | This is the purpose of the app |
| Sleeping past your station | Built: a reminder that rings while the page is open |
| Theft, dirt, overcharging, crowding by people without reservations | Built: which official help to use |
| Finding your coach | Built: [Find coach](TRAVEL_HELPER.md). It says what passengers saw, and never guesses |
| Late trains, platform changes | Link to the official enquiry. A guess could make someone miss a train |
| Waiting list chances, backup routes, less crowded coaches | Later: see [what comes next](TRAVEL_HELPER.md). Each needs live railway data or permission. The matching here does not need them |
| Tatkal rush | No. Tools that speed up booking are part of the problem |
| Fares and delays in other countries, lifts and ramps | Separate projects with other data |
