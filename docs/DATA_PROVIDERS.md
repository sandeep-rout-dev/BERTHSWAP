# Who could give us delays and platform changes

Read on 2 January 2027 from each company's own public pages. **Nobody signed up, nothing was paid, no data was fetched, and no provider is chosen.** That needs the owner's yes.

## The short answer

**Do not buy yet.** Two companies sell what we need for about ₹700 to ₹1,000 a month. Neither says that the railway allows it, and neither says fully where its data comes from. Ask both one question first. The letter is below.

No official data service for other apps was found. The railway's own live service is [NTES](https://enquiry.indianrail.gov.in/), and no public terms for reusing its data were found either. That does not prove that there are none.

## The two candidates

| | [RailCore](https://railcore.tech/developers) | [RailRadar](https://railradar.in/docs) |
|---|---|---|
| Who runs it | Not named. India, e-mail contacts only | Orthar Technologies, run by a named founder. No postal address shown |
| Linked to the railway | No, it says so | No, it says so |
| **Where live data comes from** | "Sources we do not control". Not named | GPS from its own users on the train, and "public railway feeds" that are not named |
| Free plan | 500 requests a month, 100 a day. Testing and personal projects | 500 a month. Non-commercial use |
| Cheapest paid plan | ₹699 a month, 40,000 requests | ₹999 a month, 30,000 requests. First month ₹499 |
| Next plan | ₹2,499, 1,50,000 requests | ₹2,999, 1,00,000 requests |
| Tax | Not stated | Its pages disagree: one says 18% GST is added, another says none is |
| Delay and expected times | Yes | Yes |
| Expected platform | Yes | Yes |
| Cancelled or diverted | Yes | Yes |
| Coach order | Yes, from the engine | Yes, and the coach's place on the platform |
| Tells us when something changes | Not stated. We would have to keep asking | Not stated. We would have to keep asking |
| Showing it in our app | Allowed | Allowed |
| Keeping it | Live data 24 hours, timetables 30 days | Not stated |
| Promise that it works | None | None |
| Notice before it stops | 30 days | Not promised on ordinary plans |

Pages used: RailCore [prices](https://railcore.tech/pricing), [terms](https://railcore.tech/legal/api-terms), [live train](https://railcore.tech/docs/api/live-train), [coach order](https://railcore.tech/docs/api/coach-position). RailRadar [prices](https://railradar.in/pricing), [terms](https://railradar.in/terms), [about](https://railradar.in/about).

**Ruled out:** a cheap [Apify tool](https://apify.com/krawlo/indian-railways-realtime-api). It calls itself official, links to a project named "scraper", and advertises getting past blocks. Our rules forbid that. Buying scraped data would break the same rule.

## How many trains a plan could follow

Our server would ask once every 5 minutes for each train that somebody is watching, and share the answer with everyone on that train. One train followed all day is 288 requests, or 8,640 in 30 days.

| Plan | Trains followed day and night |
|---|---|
| RailCore ₹699 | 4.6 |
| RailCore ₹2,499 | 17 |
| RailRadar ₹999 | 3.5 |
| RailRadar ₹2,999 | 11 |

So the cheapest plan is enough for a trial on a few trains, and far from enough for a national app. One 24-hour journey needs 288 requests, which a free plan of 500 would cover at RailRadar. RailCore's free plan allows 100 a day, or once every 15 minutes.

## The question to ask both

The owner sends this, or not. It has not been sent.

> Hello. I am building a small, free travel app for train passengers in India, and I am considering your API for live delays and expected platforms. Before I use it:
>
> 1. Where does your live running and platform data come from? Is any of it taken from NTES, IRCTC or RailOne pages or apps?
> 2. Do you have permission from Indian Railways or CRIS to supply it to others? Can you share something in writing?
> 3. May a private test with about 20 invited people use the free plan?
> 4. How long may we keep the data, and must we name you as the source?
> 5. What is the full monthly price with tax?

**How to decide.** Yes, if the data is permitted, or comes only from passengers' own phones. No, if it is taken from railway pages without permission, or if they will not say. If both are acceptable, RailCore has the clearer rules on keeping data and on notice. RailRadar says more about who it is, and gives the coach's place on the platform.

## What can be built without any provider

Passengers on the train already know that it is late. "We left Cuttack 40 minutes late" and "it is now platform 3" can be reported the same way as coach orders and crowding, shown with how many said so and when, next to a link to the official enquiry. It costs nothing and breaks no rule. It has the usual weakness: it is empty until people use it. It is suggested as the next step.

Later, a provider fits behind the same small door, `Provider` in `packages/guide`.
