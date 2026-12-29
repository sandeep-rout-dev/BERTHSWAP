import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { buildTimeline, eligibilityOf, parseChart, type Allocation } from '@berthswap/domain';
import { CASES, SCENARIO_TYPES, fixtureFiles, type Case } from '../src/index.ts';

/** Brute force written only for this test: the most riders served by loops up to `max` long. */
function best(c: Case, max: number): number {
  const chart = parseChart(c.charts[0]!.chart);
  if (!chart.ok || !buildTimeline(chart.value).ok) return 0;
  const who = new Map<string, Allocation>();
  for (const a of chart.value.allocations) { const e = eligibilityOf(chart.value, a.id); if (e.ok && e.value.eligible) who.set(a.holder.slice(6), a); }
  const same = (x: string, y: string) => who.get(x)!.board === who.get(y)!.board && who.get(x)!.alight === who.get(y)!.alight;
  const arcs = c.wants.filter(([x, y]) => who.has(x) && who.has(y) && same(x, y));
  const loops: string[][] = [];
  const walk = (path: string[]) => {
    for (const [x, y] of arcs) {
      if (x !== path.at(-1)) continue;
      if (y === path[0] && path.length > 1) loops.push(path);
      else if (y > path[0]! && !path.includes(y) && path.length < max) walk([...path, y]);
    }
  };
  for (const r of who.keys()) walk([r]);
  const allowed = loops.filter((l) => !c.blocks.some(([x, y]) => l.includes(x) && l.includes(y)));
  const pick = (i: number, used: string[]): number => i === allowed.length ? used.length
    : Math.max(pick(i + 1, used), allowed[i]!.some((r) => used.includes(r)) ? 0 : pick(i + 1, [...used, ...allowed[i]!]));
  return pick(0, []);
}

describe('written test cases', () => {
  test('D01 to D16 all exist, with unique IDs', () => {
    const ids = CASES.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(Array.from({ length: 16 }, (_, i) => `D${String(i + 1).padStart(2, '0')}`)));
    expect(new Set(ids).size).toBe(ids.length);
  });
  test('SIM-03: all fourteen scenario types are covered', () => {
    expect(SCENARIO_TYPES).toHaveLength(14);
    expect(SCENARIO_TYPES.filter((t) => !CASES.some((c) => c.covers.includes(t)))).toEqual([]);
  });
  test.each(CASES.map((c) => [c.id, c] as const))('%s: each chart is accepted or refused as written', (_id, c) => {
    for (const { chart, expect: want } of c.charts) {
      const parsed = parseChart(chart);
      const t = parsed.ok ? buildTimeline(parsed.value) : parsed;
      expect(t.ok ? 'ACCEPTED' : t.problems[0]!.code).toBe(want);
    }
  });
  test.each(CASES.map((c) => [c.id, c] as const))('%s: the stated best results are true by brute force', (_id, c) => {
    expect({ pairs: best(c, 2), upTo4: best(c, 4) }).toEqual(c.served);
  });
  test('wishes, blocks and events name riders who exist', () => {
    for (const c of CASES) {
      const names = new Set(c.charts.flatMap((x) => x.chart.allocations.map((a) => a.holder.slice(6))));
      for (const n of [...c.wants.flat(), ...c.blocks.flat(), ...c.events.flatMap((e) => (e.rider ? [e.rider] : []))]) expect([c.id, names.has(n)]).toEqual([c.id, true]);
    }
  });
  test('three-way-only and four-way-only are really only that', () => {
    const get = (t: (typeof SCENARIO_TYPES)[number]) => CASES.filter((c) => c.covers.includes(t));
    for (const c of get('THREE_WAY_ONLY')) expect([best(c, 2), best(c, 3)]).toEqual([0, 3]);
    for (const c of get('FOUR_WAY_ONLY')) expect([best(c, 3), best(c, 4)]).toEqual([0, 4]);
  });
});
test('saved fixture files match the code, with none missing or left over', () => {
  const dir = new URL('../../../fixtures/', import.meta.url);
  const files = fixtureFiles();
  expect(readdirSync(dir).sort()).toEqual(Object.keys(files).sort());
  for (const [name, text] of Object.entries(files)) expect(readFileSync(new URL(name, dir), 'utf8')).toBe(text);
});
