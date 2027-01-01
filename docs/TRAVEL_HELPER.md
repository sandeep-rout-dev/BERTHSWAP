# The travel helper

On 1 January 2027 the owner asked for BerthSwap to be rebuilt with more of what passengers need, so that it can stand beside the railway's own apps. Berth swapping is now one of five parts. It is **not a railway service and not online**. Run it with `npm run real`, then open `http://127.0.0.1:4320`.

## What works now

| Part | What it does | Needs an account |
|---|---|---|
| **Find coach** | Says which way to walk, how far, and draws the train. Shows lifts, stairs, water and more on the platform, and whether they work | No, only to add something |
| **How full is it?** | Part of Find coach. Four levels for each coach, shown on the drawing, and what is usual on earlier days | No, only to answer |
| **Swap berth** | Asks people on the same trip if they would swap. See [REAL_TRIPS.md](REAL_TRIPS.md) | Yes |
| **Report** | Writes the complaint. The passenger sends it on Rail Madad | No |
| **Book** | A card with the plan, and a plain link to IRCTC | No |
| **Help** | Which official help to use; 139 and 112 | No |

English and Hindi, except swapping, which stays in English until someone has reviewed the Hindi for giving consent. All the Hindi is a draft. It opens without a connection, and journeys looked up before still work.

## Why passengers give the coach order

There is no free official source that other programs may use. So passengers type what the station board shows, and everyone else on that train sees it. **On the first day nearly every train is empty**, and the page says so. This is the main weakness, as with swapping: it needs people. A paid source can be added behind one small door, `Provider` in `packages/guide`, without changing the rest.

## Rules against sending people the wrong way

- Left and right are kept **for one platform**, never for a whole station. From the other side of the same track they change places.
- If passengers disagree about the engine's side, or the order was seen at another station where the train may since have turned round, it does not say left or right. It says "towards the engine".
- If nobody has said where the train stops, it only answers from "next to coach S3".
- Where the **engine** stood is remembered, not where the train began, because trains grow and shrink.
- Each fact shows how many people said it and when. One person's word is marked as such.
- Old reports fade: how full a coach is after 2 hours, lifts after 6 hours, coach orders after 2 days, sides and stopping places after 60 days.
- Three people can hide something that is not there. One person can add 40 things a day.
- "Check the station display board" is always visible.

## How full each coach is

- A passenger in the coach taps one of four: seats free, seats full, people standing, packed.
- The middle answer is shown, with how many people said it and when. Between two, the fuller one. Answers far apart are marked.
- **One person is in one coach.** A new answer replaces the old one, so nobody can fill a whole train with false answers.
- General coaches are all called GS. They are told apart by their place from the engine, and only at the station where that was counted, because the train may turn round.
- "Usually" needs at least two earlier days. Each day counts once. It looks back 14 days.
- It can be answered only for a train that is already running.
- It says nothing about safety, and it does not find anyone a seat.

## Compared with the official apps

| | Official apps | Here |
|---|---|---|
| Tickets, PNR status, live running | Yes | **No.** Linked, never copied |
| Coach order | **Yes.** [RailOne](https://apps.apple.com/in/app/railone/id6473384334) has a "Coach Position Finder", with the railway's own data | Only when a passenger has typed it. Theirs is better |
| Left or right, and how far, from where you stand | Not found | Yes, when passengers have told us |
| Is the lift working now | Not found | Yes, when passengers have told us |
| How full each coach is | Not looked up | Yes, when passengers in it have told us |
| Swap berths by agreement | Not found in the official apps. Some small apps do it | Yes, when others on the trip use it |
| Works without signal | Not checked | Yes, for journeys opened before |

Looked up on 1 January 2027 in store pages and news, not by using the apps. "Not found" does not prove that it is missing.

It cannot replace them. It helps with what happens on the platform and in the coach.

## What comes next

Each needs the owner's yes.

| Next | Needs |
|---|---|
| Food prices, to spot overcharging | Someone to copy the official price list by hand, with its date |
| Delays, platform changes, the next train if a connection is missed | A data provider. [RailRadar](https://railradar.in/docs) offers live status and timetables; its price, its terms and whether it gives coach orders were not found. Ask before choosing |
| Chance that a waiting-list ticket is confirmed | Past data that we do not have. A guess would harm people |
| Share my journey, live | Works without a provider only if the phone shares its place. Needs a privacy decision |
| Three real stations, measured | Someone on the platform. One coach is about 30 steps |
