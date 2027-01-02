# The travel helper

On 1 January 2027 the owner asked for BerthSwap to be rebuilt with more of what passengers need, so that it can stand beside the railway's own apps. Berth swapping is now one of five parts. It is **not a railway service and not online**. Run it with `npm run real`, then open `http://127.0.0.1:4320`.

## What works now

| Part | What it does | Needs an account |
|---|---|---|
| **Find coach** | Says which way to walk, how far, and draws the train. Shows lifts, stairs, water and more on the platform, and whether they work | No, only to add something |
| **How full is it?** | Part of Find coach. Four levels for each coach, shown on the drawing, and what is usual on earlier days | No, only to answer |
| **Is it on time?** | Part of Find coach. How late passengers say the train was, and a warning when they say the platform changed | No, only to answer |
| **Swap berth** | Asks people on the same trip if they would swap. See [REAL_TRIPS.md](REAL_TRIPS.md) | Yes |
| **Report** | Writes the complaint. The passenger sends it on Rail Madad | No |
| **What should food cost?** | Part of Report. Three confirmed prices, and a check of what was asked | No |
| **Book** | A booking form. IRCTC opens, and each detail is ready to paste there | No |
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

## Delays and platform changes

- A passenger says how late the train was at a station, or which platform was announced at theirs. No company supplies this, and nothing is copied from the railway.
- It shows **what happened at that station**, how many said so and when. It never guesses when the train reaches you, because trains make up time.
- Between two answers the smaller delay is shown, because waiting is better than missing the train. Answers more than half an hour apart are marked.
- A changed platform is shown above the walking direction, because left and right depend on it. The page never switches by itself. If passengers disagree, it says to listen for the announcement.
- Both are gone after 3 hours. Nobody is alerted while the page is closed.
- The official enquiry is linked beside it.

**Which date?** A train belongs to the day it leaves its **first** station. A night train can reach you the next day, while the next day's train with the same number is already running behind it. The page now says this beside the date. Trains that started up to three days ago can be looked up.

## Booking a ticket

1. The passenger fills in the trip here: from, to, date, class, quota, and the train if they know it. Mistakes are found before IRCTC opens.
2. **Book on IRCTC** opens the official site in a new tab, with the first station already copied.
3. Back here, each detail has its own copy button, in the order of IRCTC's form and with its way of writing the date.

**Why it is not filled in automatically.** No way was found to give IRCTC these details in a link. Only IRCTC and its licensed partners may sell tickets, and filling in its pages for people is against our rules. IRCTC has [a policy for partners](https://contents.irctc.co.in/en/New_B2C_Policy.pdf), with fees and an agreement. That would be a business decision, not a programming one.

Checked on IRCTC's own page on 2 January 2027, without signing in: the link opens its search form, the order and the date format match, and a station name brings up its list to choose from. Station codes and a real booking were not tried. The plan stays on the device, and only the number of taps is counted.

## Food prices

Copied by hand on 1 January 2027, and only where the source names the Ministry of Railways.

| Item | Train | Station | Announced | Read in |
|---|---|---|---|---|
| Water, 1 litre | ₹14 | ₹14 | 20 September 2025 | [All India Radio](https://www.newsonair.gov.in/railways-reduces-prices-of-packaged-drinking-water-under-gst-benefit) |
| Water, 500 ml | ₹9 | ₹9 | 20 September 2025 | The same |
| Standard veg meal | ₹80 | ₹70 | 4 July 2025 | [The Uttam Hindu](https://www.theuttamhindu.com/india/irctc-food-prices-railway-ministry-479962), quoting the ministry's post. Two other papers give the same |

- **Nobody here has seen the railway's own circular.** IRCTC's list for ordinary trains is now a blank page, two railway sites did not answer, and its menu site has an expired certificate. An older IRCTC list still online dates from 2017, with a veg meal at ₹50. It was not used.
- Tea, coffee, breakfast, janta meal, egg and chicken meals, and biryani are left out, because the sources were old or did not agree. A wrong price could start an unfair quarrel with a vendor.
- A price announced more than a year ago is marked as old. By January 2027 all three are.
- It says "more than the price we know", never that someone broke the law.
- To change a price, edit `packages/guide/src/food.ts`, its date and its link together. A test holds the same figures, so that no price changes by accident.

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
| More food prices: tea, breakfast, janta meal, egg and chicken meals | A clear photo of the rate list in a train's pantry car or at a station stall, with its date |
| Delays, platform changes, the next train if a connection is missed, from a provider | An answer about where the data comes from, then the owner's yes. Two were compared in [DATA_PROVIDERS.md](DATA_PROVIDERS.md) |
| Chance that a waiting-list ticket is confirmed | Past data that we do not have. A guess would harm people |
| Share my journey, live | Works without a provider only if the phone shares its place. Needs a privacy decision |
| Three real stations, measured | Someone on the platform. One coach is about 30 steps |
