# Results

Everything here is made up: trains, riders, wishes and answers. The numbers show how the methods behave. They say nothing about how many real people would be satisfied. Every table comes from a file in [benchmarks](../benchmarks/README.md) that anyone can make again. How it was measured is in [BENCHMARK_METHODOLOGY.md](../BENCHMARK_METHODOLOGY.md).

## The question: does choosing for the whole coach beat pairing people up?

**On paper, yes. In practice, only if broken plans are repaired.**

### If everyone says yes

Average riders helped per train, over 30 trains.

| 72 riders | Asking | First come | Best pairs | Up to 3 | **Up to 4** | Any length |
|---|---|---|---|---|---|---|
| Few ask (25%) | 14.0 | 7.4 | 7.6 | 10.4 | **10.8** | 10.8 |
| Half ask | 29.4 | 19.7 | 20.8 | 24.8 | **24.9** | 24.9 |
| All ask, mostly for lower berths | 54.1 | 31.1 | 32.5 | 39.1 | **39.1** | 39.2 |
| All ask, balanced wishes | 57.5 | 46.4 | 50.0 | 55.0 | **55.0** | 55.0 |
| Built to mislead simple pairing | 70.0 | 28.0 | 28.0 | 28.0 | **56.0** | 56.0 |

Choosing for the whole coach was never behind on any of the 900 trains compared. Most of the extra help comes from circles of three. Allowing circles of any length would add almost nothing.

### If some people say no, or do not answer

Everyone in a circle must agree, so a bigger circle breaks more easily. "Repaired" means the search ran again, up to three times, without those who said no.

| Wishes, all ask | Say no or nothing | Pairs, once | Up to 4, once | Pairs, repaired | Up to 3, repaired | **Up to 4, repaired** |
|---|---|---|---|---|---|---|
| Balanced | 0% | 48.9 | 53.8 | 48.9 | 53.8 | **53.8** |
| Balanced | 10% | 39.9 | 36.6 | 42.5 | 46.6 | **47.1** |
| Balanced | 20% | 31.8 | 24.5 | 37.1 | 40.7 | **41.5** |
| Balanced | 35% | 20.3 | 12.3 | 27.6 | 32.3 | **32.6** |
| Mostly lower | 0% | 33.4 | 39.9 | 33.4 | 39.7 | **39.9** |
| Mostly lower | 10% | 27.5 | 28.2 | 29.5 | 34.4 | **35.2** |
| Mostly lower | 20% | 21.9 | 18.6 | 25.5 | 29.7 | **30.7** |
| Mostly lower | 35% | 16.0 | 9.9 | 20.2 | 23.8 | **24.9** |

**Without repair, big circles lose.** With one in five refusing, one round of circles up to four helped fewer people than plain pairs, and sometimes fewer than first come, first served. With repair they win again. This is why BerthSwap looks again after a refusal, and why circles of three are nearly as good a choice as four: with repair the two are within about one rider of each other.

## How many people need to take part?

One coach of 72.

| Riders who ask | Balanced: askers helped | Trains with nobody helped | Mostly lower: askers helped | Trains with nobody helped |
|---|---|---|---|---|
| 5% | 35% | 17 of 30 | 21% | 24 of 30 |
| 10% | 51% | 9 of 30 | 31% | 13 of 30 |
| 20% | 66% | 3 of 30 | 49% | 2 of 30 |
| 35% | 83% | 0 of 30 | 61% | 0 of 30 |
| 50% | 85% | 0 of 30 | 64% | 0 of 30 |
| 75% | 90% | 0 of 30 | 67% | 0 of 30 |
| 100% | 94% | 0 of 30 | 71% | 0 of 30 |

With one rider in twenty asking, more than half of the trains help nobody. That is the main risk to the idea, and no matching method removes it. If a third of the other riders with no wish of their own offer to help, a few more are served, mostly where lower berths are scarce.

## Speed

| Riders | Situation | Runs | Median | 95 in 100 | Slowest | Target | Over |
|---|---|---|---|---|---|---|---|
| 72 | Few ask (25%) | 100 | 1.4 ms | 5.6 ms | 12.1 ms | 1 s | 0 |
| 72 | Half ask | 100 | 6.7 ms | 21.9 ms | 85.2 ms | 1 s | 0 |
| 72 | All ask, mostly for lower berths | 100 | 67.6 ms | 367.3 ms | 1294.9 ms | 1 s | 1 |
| 72 | All ask, balanced wishes | 100 | 279.4 ms | 1247.6 ms | 2266.9 ms | 1 s | 6 |
| 72 | Built to mislead simple pairing | 100 | 8.3 ms | 17.4 ms | 57.3 ms | 1 s | 0 |
| 720 | Few ask (25%) | 12 | 27.8 ms | 52.7 ms | 52.7 ms | 5 s | 0 |
| 720 | Half ask | 12 | 256.5 ms | 404.2 ms | 404.2 ms | 5 s | 0 |
| 720 | All ask, mostly for lower berths | 12 | 2418.1 ms | 4883.2 ms | 4883.2 ms | 5 s | 0 |
| 720 | All ask, balanced wishes | 12 | 3641.0 ms | 5079.6 ms | 5079.6 ms | 5 s | 1 |
| 720 | Built to mislead simple pairing | 12 | 43.8 ms | 84.6 ms | 84.6 ms | 5 s | 0 |

Most runs meet the targets of 1 second for a coach and 5 seconds for ten coaches. A full coach where everyone asks for anything missed it in 6 of 100 runs. Other programs were using about two thirds of this computer at the time, so these are not best-case numbers. Peak memory was 457 MB.

## What each rule is worth

| Without this | What happens on a full coach |
|---|---|
| "Nobody ends up worse off" | Almost no gain: 53.9 better off instead of 54.2 with balanced wishes, and 2.7 people made worse off with mostly lower wishes. The rule is close to free |
| Checking journeys leg by leg | It appears to help 45.3 instead of 30.8, but double-books 9.4 berths along the way |
| Keeping families in mind | Families end up 0.1 net closer instead of 9.7, while 54.2 riders are helped instead of 35.7. This is a real trade, so joining a group is always a choice |
| Repair | See the table above |
| Saving choices offline | With one rider in ten losing connection and one in five refusing, 36.9 helped instead of 41.5 |
| Staying in one coach | Allowing a neighbouring coach raises help on two coaches from 50.4 to 53.6. It stays an experiment: it adds walking and confusion for a few percent |

## Who is helped

Nothing personal exists to compare, so this looks only at what people asked for. All ask, mostly for lower berths:

| First wish | Asked | First come | Up to 4 |
|---|---|---|---|
| Lower | 1132 | 45% | 60% |
| Middle | 163 | 87% | 98% |
| Side lower | 188 | 72% | 93% |
| Upper | 184 | 86% | 98% |

People who want a lower berth are helped least, because there are too few. Choosing for the whole coach helps every group more than first come, first served, but the gap between groups stays. No fairness guarantee is claimed.

## Where the engine does not help

- **Hardly anyone asks.** Below about 16 riders with a quarter asking, it is usually the same as pairing.
- **No repair.** See above.
- **Scarce berths.** No method creates lower berths.
- **Gathering requests.** Waiting 10, 30 or 60 minutes to match in batches helped fewer people in every setting tested, because some gave up meanwhile.

## Research bets

| Bet | Result | Decision |
|---|---|---|
| G2 Keep rare options open for those left behind | Better on 74 of 800 trains, worse on 7, by at most a fifth of a rider on average | Dropped: not worth the extra rule |
| G3 A backup worked out before anyone refuses | As good as working it out again only if nothing else changed. After four other riders left, most backups were out of date. Working it out again took under a millisecond | Dropped |
| G6 Rehearse changes to the train, and choose what survives best | Shows what each change would cost. But an equally good choice that survives better **cannot exist** here: riders only swap with others making the same trip, so every best choice helps equally many on each trip | Rehearsal is useful to read; choosing by it is dropped |
| G10 Gather requests before matching | Worse everywhere | Dropped: match at once |

An earlier version of G2 and G6 compared answers that were secretly the same, and showed "no difference". That was a fault in the experiment, not a finding. It was caught because the result was too neat.
