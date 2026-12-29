# The ideas behind BerthSwap, in plain English

**Directed preference graph.** Draw a dot for each rider. Draw an arrow from Asha to Dev if Asha would take Dev's berth. The arrow says nothing about whether Dev would take hers.

**Strongly connected component (SCC).** A group of dots where you can follow arrows from anyone to anyone else and back. Every exchange loop lies inside one such group, so the rest can be ignored.

**Cycle enumeration.** Listing the loops. A→B→A is a pair swap. A→B→C→A is a three-way exchange. The number of loops grows very fast: one full synthetic coach had about 49,000 four-way loops.

**Cycle packing.** Choosing loops that do not share a rider. Taking the first good loop can block a better set. In fixture D03, the obvious pair helps two people, while the better choice helps four.

**Branch and bound.** Try a choice, work out the best that could still follow, and abandon it if even that cannot beat the best answer so far.

**Heuristic search.** A fast method that finds good answers without proving they are the best. We say "best found", never "best possible", unless it is proved.

**Interval overlap.** A trip from call 0 to call 2 is written `[0,2)`: it includes the leg starting at 0 and stops just before 2. Another trip `[2,4)` touches it but does not overlap, so both can use the same berth.

**Time-expanded scheduling.** Treat each berth on each leg as a separate item. This catches the rider who boards later and already owns that berth.

**Objective function.** The rule for what "better" means. Ours compares goals in order, starting with how many people are improved. It does not add unlike things together.

**Pareto improvement.** At least one person is better off and nobody is worse off.

**Package.** Several exchanges tied together so that all happen or none do. A family of three may need two swaps to sit together; doing only one could leave them worse off.

**Optimality gap.** The distance between our answer and the proven best, or a proven ceiling.

**Atomic commit and idempotency.** Atomic: every berth change in a plan is saved together, or none is. Idempotent: pressing Accept twice on a bad connection counts once.
