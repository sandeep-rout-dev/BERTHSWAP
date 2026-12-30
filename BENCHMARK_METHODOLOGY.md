# How the benchmarks are made

| Command | Writes | Takes about |
|---|---|---|
| `npm run bench:final` | `final-methods.csv`, `final-realized.csv`, `final-adoption.csv`, `final-ablations.csv` | 3 minutes |
| `npm run bench:bets` | `bets-*.csv`, `final-fairness.csv` | 1 minute |
| `npm run bench:time` | `final-time.csv` | 7 minutes; run it with nothing else busy |

The older `phase*.csv` files were made while building and are kept for the record.

## Rules

- **Unseen trains.** Every seed begins with `final-`. None was used before Phase 11, and nothing in the engine was changed after seeing these results.
- **30 trains per setting**, more where runs are quick. A train that cannot be made is counted in `not_generated`, never hidden.
- **Same trains for every method** in a row, so differences are not luck of the draw.
- **Every result is replayed** by the separate checker. One failure makes the command fail.
- **"Helped"** means a rider gets a berth they ranked above their own. It is a made-up wish, not a satisfied person.

## The trains

| Shape | Meaning |
|---|---|
| SPARSE | A quarter of riders ask; wishes balanced |
| TYPICAL | Half ask |
| HUB | All ask, 80% of them first for a lower or side lower berth, so many want the same few |
| DENSE | All ask; wishes balanced |
| ADVERSARIAL | Groups of five built so that the obvious pair blocks a circle of four |

Sizes: 8, 16, 32, 72, 144 and 720 riders. One coach holds 72. Unless said otherwise, everyone travels the whole way.

## What the outcome test assumes

- Each rider either accepts everything they are offered, or refuses, or stays silent. Refusing and silence are equally likely.
- Someone who refused or stayed silent is not asked again. The real server is milder: it only avoids offering them the same berth.
- Refusing does not depend on the size of the circle or on how good the offer is. Real people may well differ.
- "Repaired" allows three more rounds.

## What is not measured

- Real people: their wishes, patience, honesty and willingness to move.
- A server under load from many users. Times cover the engine alone, on one computer.
- The slowest 1 in 100 for 720 riders: with 12 runs, `p95`, `p99` and the slowest are the same number.
