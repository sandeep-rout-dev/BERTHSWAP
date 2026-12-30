import { describe, expect, test } from 'vitest';
import { buildTimeline, parseChart, resourceId, runId, type MatchInput, type SwapRequest } from '@berthswap/domain';
import { buildGraph, findLoops, matchBest } from '@berthswap/engine';
import { CASES, DEFAULT_PARAMS, createRng, generateWorld, worldMatchInput } from '@berthswap/simulator';
import { check } from '../src/index.ts';

const JUNK: readonly unknown[] = [null, undefined, '', 'x', '\u0000', -1, 0, 1.5, 1e9, NaN, Infinity, true, [], {}, 'DEMO-000001', 'rider-a', 'coach-1', { __proto__: null }];
/** Changes one to three places anywhere in a chart: a value, a missing field, a repeated or a dropped entry. */
function damage(chart: unknown, rng: ReturnType<typeof createRng>): unknown {
  const c = structuredClone(chart) as any;
  for (let n = 1 + rng.int(3); n > 0; n--) {
    let at = c; for (;;) { const keys = Object.keys(at); if (!keys.length) break; const k = rng.pick(keys), v = at[k]; if (v && typeof v === 'object' && rng.chance(0.8)) { at = v; continue; }
      const how = rng.int(4); if (how === 0) delete at[k]; else if (how === 1 && Array.isArray(at)) at.push(structuredClone(at[Number(k)])); else if (how === 2 && Array.isArray(at)) at.splice(Number(k), 1); else at[k] = rng.pick(JUNK); break; }
  }
  return c;
}
describe('Damaged train data', () => {
  test('never crashes the reader, and whatever it lets through is a train the checker also accepts', () => {
    const rng = createRng('damage'), sources = CASES.flatMap((c) => c.charts.map((x) => x.chart)); let accepted = 0, refused = 0;
    for (let i = 0; i < 4000; i++) {
      const p = parseChart(damage(rng.pick(sources), rng)); if (!p.ok) { refused++; expect(p.problems.length).toBeGreaterThan(0); for (const x of p.problems) expect(x.message).not.toMatch(/undefined|\[object/); continue; }
      const t = buildTimeline(p.value); if (!t.ok) { refused++; continue; } accepted++;
      const { route, allocations } = p.value; for (const a of allocations) { expect(a.board).toBeGreaterThanOrEqual(0); expect(a.alight).toBeLessThan(route.calls.length); expect(a.board).toBeLessThan(a.alight); } expect(check({ chart: p.value, requests: [], blocks: [], now: 0 }, [])).toEqual([]);
    }
    expect(refused).toBeGreaterThan(1500); expect(accepted).toBeGreaterThan(100);
  });
});
describe('Extreme wishes', () => {
  const full = () => { const w = generateWorld({ ...DEFAULT_PARAMS, seed: 'extreme', riders: 72, journeys: 'FULL', optIn: 1 }); if (!w.ok) throw new Error(); return worldMatchInput(w.value); };
  const all = (i: MatchInput, wish: (r: SwapRequest, berths: string[]) => SwapRequest): MatchInput => { const run = runId(i.chart.run), berths = i.chart.allocations.map((a) => resourceId(run, a.coachId!, a.berthNumber!)); return { ...i, requests: i.requests.map((r) => wish(r, berths)) }; };
  test('everyone would take any berth: hundreds of thousands of circles, still answered, honest and valid', () => {
    const i = all(full(), (r) => ({ ...r, currentRank: 1, options: [{ rank: 0, kinds: ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'] }] })), g = buildGraph(i); if (!g.ok) throw new Error(); const l = findLoops(g.value), r = matchBest(i); if (!r.ok) throw new Error(); expect(l.loops.length).toBeGreaterThanOrEqual(100_000); expect(l.complete).toBe(false); expect(r.value.score.improved).toBe(i.requests.length); expect(r.value.primaryProven).toBe(true); expect(check(i, r.value.swaps)).toEqual([]);
  });
  test('everyone wants the same single berth: at most one circle, and nobody else is promised it', () => {
    const base = full(), mine = base.requests[0]!.allocationId, at = base.chart.allocations.findIndex((a) => a.id === mine), i = all(base, (r, b) => ({ ...r, currentRank: 1, options: [{ rank: 0, resources: [b[at]!] }] })), kinds = (['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'] as const).filter((k) => { const g = buildGraph(base); return g.ok && g.value.riders.get(mine)!.kind !== k; }), r = matchBest({ ...i, requests: i.requests.map((x) => (x.allocationId === mine ? { ...x, options: [{ rank: 0, kinds }] } : x)) }); if (!r.ok) throw new Error(); expect(r.value.swaps).toHaveLength(1); expect(r.value.score.improved).toBe(2);
  });
  test('repeated, foreign and contradictory requests are refused as a whole', () => { const i = full(), one = i.requests[0]!; for (const requests of [[one, one], [{ ...one, allocationId: 'alloc-999' }], [{ ...one, holder: 'rider-other' }], [{ ...one, options: [{ rank: 0, resources: ['other-train/coach-1/1'] }] }], [{ ...one, options: [{ rank: -1, kinds: ['LOWER' as const] }] }]]) { const r = matchBest({ ...i, requests: [...i.requests.slice(1), ...requests] }); expect(r.ok && r.value.swaps.some((s) => s.participants.includes('alloc-999') || s.moves.some((m) => m.holder === 'rider-other' || m.to.startsWith('other-train')))).toBeFalsy(); if (requests.length === 2) expect(r.ok).toBe(false); } });
});
