# For a CV

Only measured results. Everything was measured on made-up trains. Each number is worked out again from its file by `records.test.ts`, so a wrong one fails the checks.

## One line

BerthSwap: a simulated, consent-based exchange of train berths, with a custom engine that finds swaps among up to four people and proves its answers.

## Points to choose from

- Built a matching engine without optimization libraries. On 900 unseen made-up trains it was never behind the best pairing, and helped **10 to 42% more** riders in full coaches. [final-methods.csv](benchmarks/final-methods.csv)
- Found that bigger circles do worse than pairs once people refuse: **24.5 against 31.8** riders helped per train when one in five says no. Searching again after a refusal turned that into **41.5 against 37.1**. [final-realized.csv](benchmarks/final-realized.csv)
- Chose swaps for a full 72-berth coach with balanced wishes in a median of **279 ms**; **9 of 760** timed runs missed their target. [final-time.csv](benchmarks/final-time.csv)
- Measured the main weakness openly: with 5% of riders asking, **17 of 30** trains helped nobody. [final-adoption.csv](benchmarks/final-adoption.csv)
- Made every change all or nothing: a swap needs a fresh yes from each rider to the exact plan, a second check by separate code, and a database rule that refuses two people in one berth. [plans.test.ts](apps/api/test/plans.test.ts), [checker.test.ts](packages/checker/test/checker.test.ts)

## Skills shown

TypeScript, React, React Native, PostgreSQL, Fastify, graph algorithms, branch and bound, offline-first design, property-based and browser testing, accessibility.

## Before you use this

- This file says what the project does. It does not say who did what. Add your own part in your own words, and claim only what you can explain. [LEARN.md](LEARN.md) covers the ideas.
- Say "simulated". Do not say that passengers used it, that a railway approved it, or that it satisfied anybody.
- The Android app was built but never run on a phone, so do not claim more.
