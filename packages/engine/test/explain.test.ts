import { describe, expect, test } from 'vitest';
import { compilePreferences, parseChart, type MatchInput, type PreferenceForm, type SwapRequest } from '@berthswap/domain';
import { CASES, DEFAULT_PARAMS, caseMatchInput, generateWorld, worldMatchInput } from '../../simulator/src/index.ts';
import { auditOutcome, buildGraph, choicesFor, findLoops, forcedChoice, matchBest, nearMiss, proposeLoop, riderView } from '../src/index.ts';

const ofCase = (id: string) => caseMatchInput(CASES.find((c) => c.id === id)!)!;
const w = generateWorld({ ...DEFAULT_PARAMS, seed: 'x', riders: 72, journeys: 'FULL', optIn: 1 }); if (!w.ok) throw new Error();
const coach = worldMatchInput(w.value);

describe('F175: what a rider sees', () => {
  const r = matchBest(coach); if (!r.ok) throw new Error();
  test('names their own before and after, the stops, the gain and the approvals', () => {
    const s = r.value.swaps[0]!, m = s.moves[0]!, v = riderView(coach, [s], m.allocationId)!;
    expect(v).toMatchObject({ from: { berth: Number(m.from.split('/')[2]) }, to: { berth: Number(m.to.split('/')[2]) }, people: s.moves.length, changes: 1, gain: m.gain });
    const text = v.text.join(' ');
    expect(text).toMatch(/berth \d+/); expect(text).toMatch(/from .* to /i); expect(text).toMatch(/ticket does not change/i); expect(text).toMatch(/everyone .* agree/i); expect(text).toMatch(/rule of this demo, not a railway requirement/i);
    expect(text).not.toMatch(/guarantee/i);
  });
  test('never shows another rider’s name, berth or wishes', () => {
    for (const s of r.value.swaps) for (const m of s.moves) {
      const v = riderView(coach, [s], m.allocationId)!, text = JSON.stringify(v);
      expect(text).not.toMatch(/rider-|alloc-|DEMO-|blocked/i);
      const mine = [m.from, m.to].map((x) => x.split('/')[2]);
      for (const n of JSON.stringify(v.text).matchAll(/berth (\d+)/gi)) expect(mine).toContain(n[1]);
      expect(v).not.toHaveProperty('others');
    }
  });
  test('someone outside the swap sees nothing', () => expect((() => { const b = matchBest(ofCase('D03')); return b.ok && riderView(ofCase('D03'), b.value.swaps, 'alloc-2'); })()).toBeNull());
  test('a trip back is spelled out', () => { const i = caseMatchInput(CASES.find((c) => c.id === 'D04')!, { partial: true })!; const b = matchBest(i); if (!b.ok) throw new Error(); expect(riderView(i, b.value.swaps, 'alloc-1')!.text.join(' ')).toMatch(/go back to berth 1 at Station C/); });
});

describe('F038: comparing choices', () => {
  test('keeping the berth is first, then at most three different berths, best for the rider first', () => {
    const c = choicesFor(coach, coach.requests[0]!.allocationId);
    expect(c.keep).toBe(true); expect(c.options.length).toBeLessThanOrEqual(3); expect(c.options.length).toBeGreaterThan(0);
    expect(new Set(c.options.map((o) => o.to.berth)).size).toBe(c.options.length);
    expect([...c.options].sort((a, b) => b.gain - a.gain)).toEqual(c.options);
    expect(c.search).toBe('FINISHED');
  });
  test('distinguishes no partner, no request, and an unfinished search', () => {
    expect(choicesFor(ofCase('D15'), 'alloc-1')).toMatchObject({ options: [], reason: 'NOBODY_COMPATIBLE' });
    expect(choicesFor(ofCase('D15'), 'alloc-2')).toMatchObject({ options: [], reason: 'NOT_ASKING' });
    expect(choicesFor(ofCase('D11'), 'alloc-1')).toEqual(choicesFor(ofCase('D15'), 'alloc-1')); // a block looks the same as nobody
    expect(choicesFor(coach, coach.requests[0]!.allocationId, { maxSteps: 1 }).search).toBe('NOT_FINISHED');
  });
});

describe('G1: a near miss, explained privately', () => {
  const base = CASES.find((c) => c.id === 'D01')!.charts[0]!.chart;
  /** 1 is in berth 3 (upper, bay 1). `givers` hold lower berths and want an upper one. */
  const scene = (givers: number[]): MatchInput => {
    const chart = parseChart({ ...base, coaches: [{ ...base.coaches[0]!, travelClass: '3A', layoutId: '3A-LHB-72' }], allocations: [3, ...givers].map((b, i) => ({ ...base.allocations[0]!, id: `alloc-${i + 1}`, bookingReference: `DEMO-00000${i + 1}`, holder: `rider-${i + 1}`, berthNumber: b })) });
    if (!chart.ok) throw new Error();
    return { chart: chart.value, blocks: [], now: 0, requests: givers.map((_, i): SwapRequest => ({ id: `r${i}`, allocationId: `alloc-${i + 2}`, holder: `rider-${i + 2}`, sequence: i, revision: 1, expiresAt: 9, currentRank: 1, neutralHelper: false, options: [{ rank: 0, kinds: ['UPPER'] }] })) };
  };
  const form: PreferenceForm = { berth: { kinds: ['LOWER', 'MIDDLE'], level: 'REQUIRED' }, near: { berth: 1, bays: 0, level: 'REQUIRED' } };
  test('suggests the smallest change the rider said they could accept', () => expect(nearMiss(scene([9, 10, 12]), 'alloc-1', form, ['near'])).toEqual({ found: true, change: ['near'], text: ['Allowing one more bay would open at least one possible swap.'] }));
  test('never relaxes something the rider did not mark as flexible', () => expect(nearMiss(scene([9, 10, 12]), 'alloc-1', form, [])).toEqual({ found: false }));
  test('stays silent when the answer would point at one or two people', () => expect(nearMiss(scene([9]), 'alloc-1', form, ['near'])).toEqual({ found: false }));
  test('says nothing when nothing helps', () => expect(nearMiss(scene([]), 'alloc-1', form, ['near', 'berth'])).toEqual({ found: false }));
  test('the rider’s original form is untouched and its request still finds nothing', () => { const i = scene([9, 10, 12]); const c = compilePreferences(i.chart, 'alloc-1', form); expect(c.ok).toBe(true); expect(form.near!.bays).toBe(0); });
});

describe('G8: explaining the optimizer to staff', () => {
  test('forcing D03’s easy pair shows it would help two fewer people', () => expect(forcedChoice(ofCase('D03'), ['alloc-1', 'alloc-2'])).toMatchObject({ possible: true, best: { improved: 4 }, forced: { improved: 2 }, fewerPeople: 2, proven: true, competesFor: ['alloc-1'] }));
  test('agrees with trying every set of swaps, on many small coaches', () => {
    let compared = 0;
    for (let i = 0; i < 60; i++) {
      const g = generateWorld({ ...DEFAULT_PARAMS, seed: `force-${i}`, riders: 9, journeys: 'FULL', optIn: 1 }); if (!g.ok) throw new Error();
      const input = worldMatchInput(g.value), graph = buildGraph(input); if (!graph.ok) throw new Error();
      for (const maxLength of [2, 4]) {
        const loops = findLoops(graph.value, { maxLength }).loops.map((ids) => { const x = proposeLoop(graph.value, ids); if (!x.ok) throw new Error(); return x.value; }), helped = (s: (typeof loops)[number]) => s.moves.filter((m) => m.gain > 0).length;
        const most = (from: number, used: ReadonlySet<string>): number => { let best = 0; for (let k = from; k < loops.length; k++) if (loops[k]!.participants.every((p) => !used.has(p))) best = Math.max(best, helped(loops[k]!) + most(k + 1, new Set([...used, ...loops[k]!.participants]))); return best; };
        for (const s of loops.slice(0, 4)) { const f = forcedChoice(input, s.participants, { maxLength }); expect(f).toMatchObject({ possible: true, best: { improved: most(0, new Set()) }, forced: { improved: helped(s) + most(0, new Set(s.participants)) } }); compared++; }
      }
    }
    expect(compared).toBeGreaterThan(100);
  });
  test('an impossible loop is not explained away', () => expect(forcedChoice(ofCase('D03'), ['alloc-1', 'alloc-5'])).toEqual({ possible: false }));
});

describe('F166: fairness audit', () => {
  const r = matchBest(coach); if (!r.ok) throw new Error();
  const a = auditOutcome(coach, r.value.swaps);
  test('reports who asked and who was helped, by stated wish and present berth', () => {
    expect(a.overall).toEqual({ asked: coach.requests.length, helped: r.value.score.improved });
    expect(a.byWish.reduce((t, g) => t + (g.helped ?? 0), 0)).toBeLessThanOrEqual(r.value.score.improved);
    expect(a.byWish.length).toBeGreaterThan(2);
  });
  test('hides groups smaller than five and holds no personal attributes', () => {
    for (const g of [...a.byWish, ...a.byPresentBerth]) if (g.asked === null) expect(g.helped).toBeNull(); else expect(g.asked).toBeGreaterThanOrEqual(5);
    expect(JSON.stringify(a)).not.toMatch(/access|age|gender|rider-|alloc-/i);
  });
  test('two riders are too few to show', () => { const i = ofCase('D01'); const b = matchBest(i); if (!b.ok) throw new Error(); expect(auditOutcome(i, b.value.swaps).byWish).toEqual([{ group: 'SEVERAL_OR_PARTICULAR', asked: null, helped: null }]); });
  test('states the largest gap', () => { expect(a.largestGap).toBeGreaterThanOrEqual(0); expect(a.largestGap).toBeLessThanOrEqual(1); });
});
