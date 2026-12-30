# Benchmarks

**Final results, on trains never used while building:** `final-*.csv` and `bets-*.csv`. They are explained in [RESULTS.md](../docs/RESULTS.md) and [BENCHMARK_METHODOLOGY.md](../BENCHMARK_METHODOLOGY.md). Everything below was made during the earlier phases.

`npm run bench` writes [phase2.csv](phase2.csv): four methods, 36 settings, 30 seeds each. Run it with nothing else busy.

`npm run bench:loops` writes [phase3.csv](phase3.csv): loops found, 48 settings, 30 seeds each. `reach` columns count riders who appear in at least one loop, which is not how many can be served together. Its `ms` covers only the loop search. Twenty loops per seed go to the checker.

`npm run bench:best` writes [phase4.csv](phase4.csv) (riders improved by five methods on 780 trains, and how many were proved best) and [phase4-time.csv](phase4-time.csv) (time to choose, run alone).

`npm run bench:journeys` writes [phase5.csv](phase5.csv): riders with different journeys. `part_30` and `part_100` are the share of riders who agree to part-journey swaps. The `careless` columns count what goes wrong when overlapping riders swap and keep the new berth to the end, judged one swap at a time.

`npm run bench:groups` writes [phase6.csv](phase6.csv): the same trains with families respected and with everyone treated alone. `could_be_closer` counts parties with some package on its own; several may need the same berths. The `gap` columns are the largest difference in share helped between wishes, over all 30 seeds; 0.00 can mean only one group was large enough to show.

For `phase2.csv`:

- **All riders and wishes are invented.** "Improved" means a simulated preference, not a satisfied person.
- It counts proposals. Nobody has declined yet; that comes in Phase 7.
- Mixed journeys use one spare coach at 72 riders and above, so everyone fits. Do not compare them directly with full journeys.
- `ms` covers reading requests, building arrows and choosing pairs. It excludes generating the train and the checker. The first method in each setting also pays for checking the chart, so No swap can look slow.
- `not_generated` counts seeds that could not be built. It is reported, never hidden.
