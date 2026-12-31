import { describe, expect, test } from 'vitest';
import { decision, judge, laterRider, settle, showAll, threeWay, trap, tunnel } from '../src/index.ts';

describe('F128: the four showcase cases, worked out live', () => {
  test('each gives what was written down before the engine existed', async () => { const all = await showAll(); expect(all.map((s) => [s.id, s.matches])).toEqual([['D02', true], ['D03', true], ['D04', true], ['D08', true]]); });
  test('D02 and D03: the numbers and the seats agree', () => { expect(threeWay().sides!.map((s) => s.helped)).toEqual([0, 3]); expect(threeWay().sides![1]!.after.map((r) => r.legs[0])).toEqual([['C'], ['A'], ['B']]); expect(trap().sides!.map((s) => s.helped)).toEqual([2, 4]); expect(trap().sides![1]!.after[1]).toEqual({ berth: 2, legs: [['B'], ['B'], ['B'], ['B']] }); });
  test('D04: only the careless way clashes, and it clashes with the person who gets on later', () => { const [careless, rule, lab] = laterRider().sides!; expect([careless!.clashes, rule!.clashes, lab!.clashes]).toEqual([2, 0, 0]); expect(careless!.after[1]!.legs).toEqual([['A'], ['A'], ['A', 'C'], ['A', 'C']]); expect(careless!.swaps.join()).not.toContain('back again'); expect(careless!.swaps.join()).toContain('and stay'); expect(rule!.swaps).toEqual([]); expect(lab!.after[1]!.legs).toEqual([['A'], ['A'], ['C'], ['C']]); expect(lab!.swaps[0]).toContain('back again'); });
  test('D08: the old yes is never used, and the phone says so at every step', async () => { const s = (await tunnel()).steps!; expect(s.map((x) => x.server)).toEqual(['Version 3. Nobody has accepted.', 'Version 3. Nobody has accepted.', 'Version 3. Nobody has accepted.', 'Version 4. Nobody has accepted.', 'Version 4. Nobody has accepted.', 'Version 4. Accepted: version 4']); expect(s[2]!.shown).toMatch(/nothing is agreed yet/); expect(s[4]!.shown).toMatch(/was not used/); });
  test('a wrong answer is called wrong', () => { const { matches: _m, ...c } = threeWay(); expect(settle(c).matches).toBe(true); expect(settle({ ...c, actualNumbers: [0, 2] }).matches).toBe(false); expect(settle({ ...c, actualNumbers: [] }).matches).toBe(false); });
  test('riders are named the same way everywhere, and never mixed up with stops', async () => { for (const s of await showAll()) { expect(s.expected).not.toMatch(/(^|[;.] )[a-e] |\br\d/); expect(s.stops).toEqual(['1', '2', '3', '4', '5']); } });
  test('running it again gives the same', async () => expect(JSON.stringify(await showAll())).toBe(JSON.stringify(await showAll())));
});
describe('F217: a decision anyone can check', () => {
  test('a saved decision passes, and any change to it is noticed', () => {
    for (const id of ['D02', 'D03'] as const) { const text = JSON.stringify(decision(id)); expect(judge(text)).toMatchObject({ valid: true, proof: 'PROVED_HERE' }); for (const [a, b] of [['"improved":', '"improved":1'], ['"to":"', '"to":"x'], ['"gain":1', '"gain":2'], ['"simulated":true', '"simulated":false']] as const) expect(judge(text.replace(a, b)).valid, a).toBe(false); }
    for (const t of ['', '{}', 'null', '[]', '{"format":"berthswap-certificate-1"}']) expect(judge(t).valid).toBe(false);
  });
});
