# Benchmarks

`npm run bench` writes [phase2.csv](phase2.csv): four methods, 36 settings, 30 seeds each. Run it with nothing else busy.

- **All riders and wishes are invented.** "Improved" means a simulated preference, not a satisfied person.
- It counts proposals. Nobody has declined yet; that comes in Phase 7.
- Mixed journeys use one spare coach at 72 riders and above, so everyone fits. Do not compare them directly with full journeys.
- `ms` covers reading requests, building arrows and choosing pairs. It excludes generating the train and the checker. The first method in each setting also pays for checking the chart, so No swap can look slow.
- `not_generated` counts seeds that could not be built. It is reported, never hidden.
