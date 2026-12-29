# Algorithm design

Built so far: two-person swaps, finding every loop of up to four, and choosing the best set for the whole train. Background is in [algorithm research](research/ALGORITHM_RESEARCH.md).

## From chart to swaps

1. **Refuse bad input.** A chart with a clash, or a bad or repeated request, stops everything.
2. **Keep live riders.** Not eligible, no request, or an expired request: the rider does not appear.
3. **Draw arrows.** Asha → Dev means Asha would take Dev's berth. An arrow needs all of: same coach, same remaining journey, no contact block, a berth she accepts, and no worse than now. If it changes nothing for her, she must have offered to help.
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

## Choosing the best set

Loops overlap, so each rider can use only one. Goals, in strict order:

1. more riders improved, counting every member of a party that is brought closer;
2. more parties brought closer;
3. more total gain;
4. fewer extra changes of berth, including going back;
5. for exact ties, longer waits and shorter walks (without parties) or closer parties (with them);
6. a seeded order, recorded in the result.

The proof covers goals 1 to 4. Goal 5 is applied afterwards, within a small budget, and can never change them.

**Step 1: a ceiling.** Forget the limit of four and ask for the best exchange with loops of any length. That is a classic assignment problem, solved exactly by the Hungarian method. No set of short loops can beat it.

**Step 2: cut long loops.** The ceiling's answer usually contains long loops. If two riders in one accept each other's destination equally, the loop can be cut in two at no cost. This often reaches the ceiling at once, and the answer is then proved best.

**Step 3: improve and prove.** Otherwise, each rider gets a price, starting from the ceiling's own proof. A loop is worth its value minus its riders' prices. Adjusting prices (Lagrangian relaxation) lowers the ceiling for loops of up to four and suggests better sets. One-for-several replacement improves them further.

**Step 4: exact search.** Whatever gap is left is the most a better answer could waste. Any loop that wastes more is ruled out at once. A branch-and-bound search tries the rest. The final arithmetic uses whole numbers only, so the proof has no rounding error.

**What is claimed**

| Field | Means |
|---|---|
| `ceiling` | No loops of any length can improve more riders |
| `bound` | No loops up to the length limit can improve more riders |
| `primaryProven` | The number of riders improved is proved to be the most possible |
| `fullyProven` | So are total gain and needless moves |
| `exit` | Why it stopped |

If the loop search was cut short, only the any-length ceiling may support a claim.

**Separate groups.** Riders in different coaches, or with different journeys, are solved apart. If one person has bookings in two groups, those groups are solved together, so nobody is used twice.

**Cost.** Exact choice is exponential in the worst case. The search therefore has a step budget, and always returns a valid answer with its bound. Steps are counted rather than seconds, so the same input gives the same answer.

The specification suggested greedy plus local search for large trains. The method above does that and also proves how good the result is. The "type-flow ceiling" idea (INN-1) became the assignment ceiling, which also handles wishes for particular berths.

## Journeys that differ

**Normal rule.** A swap needs identical *remaining* journeys: from the train's position, or a later boarding stop, to the same stop. Two riders who boarded at different places can therefore swap once both are on board.

**Part-journey experiment (lab, off).** The loop exchanges berths only on the longest stretch that everyone in it shares, `[latest start, earliest end)`. A rider who travels on goes back to their own berth when the stretch ends.

*Why no later booking is touched.* On the shared stretch, the same berths are used by the same people in a different order. Outside it, everyone is in the berth on their ticket. So on every leg each berth is used exactly as the chart allows. The checker does not trust this argument; it seats the whole train again.

It is refused unless all of these hold:

- every rider in the loop agreed to part-journey swaps;
- the stretch lasts at least 45 minutes, and at least as long as each rider asked;
- nobody makes more changes than they allowed (going back is the second);
- if anyone goes back, the last leg lasts at least 10 minutes.

Gain is reduced to the share of the journey covered, rounded down, but never below 1. The two time limits are guesses to be tested with people.

**Ceiling.** It uses the stretch each pair shares, which is never shorter than what a larger loop shares. It may be too high, never too low.

**Other coaches (lab, off).** Same class, and no more coaches away than the rider accepted.

## Parties

A party's members never take part in ordinary swaps. They move only in a **package**: one to three loops, decided together, committed together. Each party gets at most one package per round. A package is allowed when:

- nobody is blocked from anybody else in it, across all its loops;
- the two members furthest apart end up no further apart, and the party meets at least as good a goal on its own list as before;
- locked pairs share a bay afterwards;
- an all-or-none party has every member moving;
- a member who gains nothing personally agreed to move for the party, **and** the package really brings it closer. Otherwise it must be a single loop with ordinary personal gains.

This replaces the specification's sequence of steps (B7.6) with an indivisible package (J06), so nobody can be stranded halfway. See D-07.

Packages and ordinary loops then compete in the same exact search. A party takes one extra slot, which is how "at most one package" is enforced.

**Limits.** Every combination is tried when that takes at most 60,000 steps per party. Beyond that, only promising combinations are tried, bay by bay, and the result is never called proved.

**Ceiling.** Each member of a party that could still be brought closer counts as improved. That is often too high, and no price proof is given, so certificates with parties say NEEDS_SEARCH.

## Decision certificate

`npm run best -- --save file` writes the input, the swaps and the ceiling's prices. `npm run verify -- file` checks it **without the engine**: it reruns the checker, adds up the score, and confirms that the prices prove the ceiling. When the score equals the ceiling, the file alone proves nobody could improve more riders. Otherwise it says a search is needed.

It contains the whole made-up chart, so it is for evaluators and never for passengers.

## Outside solver

180 problems were also solved with HiGHS, which finds the loops separately. See [tests/oracle](tests/oracle/README.md).

## The checker

It works from the raw chart and requests, repeats the rules in its own code, and seats the whole train again leg by leg. It shares only types and the list of coach layouts with the rest. A mistake in a layout would therefore not be caught by it.

## Cost

Comparing riders takes time proportional to the square of the largest group sharing a coach and journey, so at most 72 × 72 per coach. Sorting pairs comes on top.
