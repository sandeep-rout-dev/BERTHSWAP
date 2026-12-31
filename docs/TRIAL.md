# The private trial

10 to 20 people you know, on one train. **Nothing here has been done yet.** Each step that costs money, creates an account or puts something online is the owner's to do or to approve.

## What it costs

Looked up on 31 December 2026, from search results. **Check the current price before paying.**

| | Choice | Price | Know this |
|---|---|---|---|
| Website | [Render](https://render.com/pricing), always on, Singapore | About $7 a month | The free one sleeps after 15 minutes, so e-mails would stop and the first visitor would wait about a minute |
| Database | Render, free | $0 | [Deleted after 30 days](https://render.com/docs/free), and no backups. Trips are deleted days after travel anyway, so this is enough for one trial and nothing more |
| E-mail | [Brevo](https://help.brevo.com/hc/en-us/articles/208580669), free | $0, 300 a day | Without your own domain it sends from a stand-in address, so messages may land in spam. Tell people to look there |
| Your own domain | Later | Varies | Needed before a public launch |

Also looked at: Railway, about $5 a month plus use. Resend, which without a domain can only write to your own address.

## First, find the people

Do this before opening accounts or paying. The free database lasts only 30 days from the moment it is made, and without people there is nothing to try.

1. Choose one train and one date that several people you know will take, for example home at a holiday. They must have the **same train, date, stations and class**, or the app cannot match them.
2. Ask at least 10 of them. All must be 18 or older. Use the message below.
3. Go on when 10 have said yes. Set the site up about a week before the journey, not earlier.

## Setting it up

1. Read the [privacy notes](../apps/real/web/src/Legal.tsx) as they appear on the site. Change what is not true for you. Show them to a lawyer if you can. A trial with people you know is a smaller risk than strangers, but the law still applies.
2. Create the Brevo account, verify a sender address, and make an API key.
3. Make the secret key: `npm run real:admin -- key`. Keep a copy in a password manager.
4. In Render, make a Blueprint from `deploy/render.yaml`. It asks for the settings. Until they are all right, the server refuses to start and lists what is missing. For `SITE_ADDRESS`, use the address Render shows. For `PROXIES`, start with 1.
5. **Check `PROXIES`.** Open `<your site>/api/address` on a phone using mobile data, and compare it with what a "what is my IP" site shows. If they differ, raise `PROXIES` by one and try again. If it is wrong, visitors are counted as one person, or can pretend to be many.
6. In Render's shell: `npm run real:admin -- invite 20 14` makes one invitation for 20 people, good for 14 days.
7. Try it yourself first, with two e-mail addresses, from sign-in to an agreed swap to deleting everything.

## During the trial

| Every day | How |
|---|---|
| Read and answer reports | `npm run real:admin`, then `npm run real:admin -- answer 1001 Your answer` |
| Close an account | `npm run real:admin -- close 1001 What you tell the person who reported it` |
| See the numbers | `npm run real:admin -- numbers` |

**Stop at once** if someone felt unsafe, if two people were sent to one berth, if a private detail was seen by the wrong person, or if a TTE objected. In Render, suspend the service. Tell everyone to use their own berths.

## What to tell people

> I'm testing a small app that asks people on our train if they'd like to swap berths. It isn't from the railway. You'll need your ticket. It asks for your PNR but doesn't store the number. Your ticket doesn't change, the TTE decides, and you can say no to anything. Tell me what went wrong, not only what went well.

## What counts as working

Decide before you start, so that the result cannot be bent afterwards.

| Question | Go on if |
|---|---|
| Did people get answers? | At least half of the questions were answered in time |
| Did swaps happen on the train? | At least 2 were agreed, and people said they were done |
| Was anyone put at risk or upset? | No |
| Would they use it again? | At least 6 in 10 say yes when you ask them |

With so few people, these show whether it can work at all, not how well.

## Afterwards

Write the numbers in [RAILWAY_PROPOSAL.md](RAILWAY_PROPOSAL.md), also the bad ones. Then delete the service and the database.
