"""Outside check on the engine, for tests only. Finds loops itself, then solves with HiGHS.

Reads {id, maxLength, riders: [holder], arcs: [[from, to, gain]], blocks: [[holder, holder]]} lines and
writes {id, score: [people, gain, idle]} lines. Goals are solved one at a time, in order.
A score is shorter when the time limit was reached: only the goals listed were proved.
"""
import json
import sys

import highspy
import numpy as np

SECONDS = 12  # per goal


def loops(n, out, holders, blocked, longest):
    found = []

    def clash(path, x):
        return any(holders[p] == holders[x] or frozenset((holders[p], holders[x])) in blocked for p in path)

    def walk(path, gains):
        for nxt, gain in out[path[-1]].items():
            if nxt == path[0]:
                total = gains + [gain]
                if len(path) > 1 and any(g > 0 for g in total):
                    found.append((tuple(path), sum(g > 0 for g in total), sum(total), sum(g == 0 for g in total)))
            elif nxt > path[0] and nxt not in path and len(path) < longest and not clash(path, nxt):
                walk(path + [nxt], gains + [gain])

    for start in range(n):
        walk([start], [])
    return found


def solve(case):
    holders = case["riders"]
    out = [dict() for _ in holders]
    for a, b, gain in case["arcs"]:
        out[a][b] = gain
    items = loops(len(holders), out, holders, {frozenset(b) for b in case["blocks"]}, case["maxLength"])
    if not items:
        return [0, 0, 0]
    people = sorted(set(holders))
    rows = [[] for _ in people]
    where = {h: i for i, h in enumerate(people)}
    for c, (path, *_rest) in enumerate(items):
        for r in path:
            rows[where[holders[r]]].append(c)
    rows = [r for r in rows if r]
    goals = [np.array([it[k] for it in items], dtype=float) for k in (1, 2, 3)]
    fixed, score = [], []
    for k, goal in enumerate(goals):
        if k == 2 and not goal.any():
            score.append(0)
            break
        h = highspy.Highs()
        h.setOptionValue("output_flag", False)
        h.setOptionValue("mip_rel_gap", 0.0)
        h.setOptionValue("mip_abs_gap", 0.5)
        h.setOptionValue("threads", 1)
        h.setOptionValue("time_limit", float(SECONDS))
        lp = highspy.HighsLp()
        lp.num_col_ = len(items)
        lp.num_row_ = len(rows) + len(fixed)
        lp.col_cost_ = goal
        lp.col_lower_ = np.zeros(len(items))
        lp.col_upper_ = np.ones(len(items))
        lp.sense_ = highspy.ObjSense.kMinimize if k == 2 else highspy.ObjSense.kMaximize
        lp.integrality_ = [highspy.HighsVarType.kInteger] * len(items)
        lp.row_lower_ = np.array([-highspy.kHighsInf] * len(rows) + [v for _, v in fixed], dtype=float)
        lp.row_upper_ = np.array([1.0] * len(rows) + [highspy.kHighsInf] * len(fixed), dtype=float)
        starts, index, value = [0], [], []
        for r in rows:
            index += r
            value += [1.0] * len(r)
            starts.append(len(index))
        for g, _ in fixed:
            index += range(len(items))
            value += g.tolist()
            starts.append(len(index))
        lp.a_matrix_.format_ = highspy.MatrixFormat.kRowwise
        lp.a_matrix_.start_ = np.array(starts)
        lp.a_matrix_.index_ = np.array(index)
        lp.a_matrix_.value_ = np.array(value, dtype=float)
        h.passModel(lp)
        h.run()
        if h.getModelStatus() == highspy.HighsModelStatus.kTimeLimit:
            break  # keep the goals already solved; the rest stay unknown
        if h.getModelStatus() != highspy.HighsModelStatus.kOptimal:
            raise RuntimeError(f"{case['id']}: {h.getModelStatus()}")
        best = round(h.getInfo().objective_function_value)
        score.append(best)
        fixed.append((goal, best))
    return score


for line in sys.stdin:
    if line.strip():
        case = json.loads(line)
        print(json.dumps({"id": case["id"], "score": solve(case)}), flush=True)
