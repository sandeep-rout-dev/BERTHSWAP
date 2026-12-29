# Algorithm design

Built so far: two-person swaps, and finding every loop of up to four. Choosing the best set comes in Phase 4. Background is in [algorithm research](research/ALGORITHM_RESEARCH.md).

## From chart to swaps

1. **Refuse bad input.** A chart with a clash, or a bad or repeated request, stops everything.
2. **Keep live riders.** Not eligible, no request, or an expired request: the rider does not appear.
3. **Draw arrows.** Asha → Dev means Asha would take Dev's berth. An arrow needs all of: same coach, same journey, no contact block, a berth she accepts, and no worse than now. If it changes nothing for her, she must have offered to help.
4. **Make pairs.** Arrows both ways, with at least one rider gaining.
5. **Choose pairs** by one of the methods below. A rider is used once.
6. **Check** with `packages/checker`.

A rider's ranks run from 0 (favourite) to 5. Gain is the rank they have now minus the new one.

`proposeLoop` is the only way to make a swap, so an invitation, the board and automatic matching follow the same rules. Its refusal never says why. `explainArc` does say why, so it is for tests and staff only.

## Methods

| Method | Picks first |
|---|---|
| No swap | Nothing |
| First come | The pair that would form earliest as requests arrive |
| Greedy | Most people improved, then the largest total gain |
| Ranked | The pair whose less happy rider is happiest |

These are for comparison. Each always finds at least half as many swaps as the best possible, because it never leaves a possible pair unused. None is guaranteed to be best.

## Finding loops

1. **Drop riders who cannot be in a loop.** Tarjan's method splits riders into groups who can all reach each other by following arrows. Every loop lies inside one group.
2. **Search from each rider in turn**, visiting only riders with a later booking ID. Each loop is then found once, named from its lowest ID. The same riders in the opposite direction form a different loop.
3. **Check every pair in the loop** for contact blocks, not only neighbours. At least one rider must gain.
4. **Pairs first, then threes, then fours.**

**Limits.** Each group may keep 100,000 loops. If a length does not fit, that length is searched again with an even share for each starting rider, so the first few riders cannot use up the space. The result then says which lengths are incomplete. A time limit is available but off by default, because it can make two runs differ.

**What the result admits.** `complete` covers loops up to four only. `longerLoopsPossible` says that some group is large enough for longer ones, which are never searched. So "no swap of up to four people" can be claimed when complete; "no swap is possible" cannot.

**Cost.** Splitting into groups is linear in riders plus arrows. With `n` riders who each accept about `d` berths, finding loops takes up to about `n × d³` steps, and the number of fours grows as fast.

## The checker

It works from the raw chart and requests, repeats the rules in its own code, and seats the whole train again leg by leg. It shares only types and the list of coach layouts with the rest. A mistake in a layout would therefore not be caught by it.

## Cost

Comparing riders takes time proportional to the square of the largest group sharing a coach and journey, so at most 72 × 72 per coach. Sorting pairs comes on top.
