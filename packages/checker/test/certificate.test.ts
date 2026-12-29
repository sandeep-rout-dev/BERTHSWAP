import { describe, expect, test } from 'vitest';
import { CASES, DEFAULT_PARAMS, caseMatchInput, generateWorld, worldMatchInput } from '../../simulator/src/index.ts';
import { certify } from '../../engine/src/index.ts';
import { verifyCertificate } from '../src/index.ts';

const copy = (x: unknown) => JSON.parse(JSON.stringify(x));
const ofCase = (id: string) => copy(certify(caseMatchInput(CASES.find((c) => c.id === id)!)!));
const world = generateWorld({ ...DEFAULT_PARAMS, riders: 72, journeys: 'FULL' });
if (!world.ok) throw new Error();
const coach = copy(certify(worldMatchInput(world.value)));

describe('decision certificates', () => {
  test('a saved certificate passes on its own, and proves a coach result without rerunning the search', () => {
    expect(verifyCertificate(ofCase('D01'))).toEqual({ valid: true, problems: [], proof: 'PROVED_HERE' });
    expect(verifyCertificate(coach)).toMatchObject({ valid: true, problems: [], proof: 'PROVED_HERE' });
  });
  test('it does not claim to prove more than the file shows', () => {
    // The block makes the ceiling higher than the truth, so only a search can settle this one.
    expect(verifyCertificate(ofCase('S07'))).toEqual({ valid: true, problems: [], proof: 'NEEDS_SEARCH' });
  });
  test('it is labelled as simulated and names its versions', () => expect(coach).toMatchObject({ format: 'berthswap-certificate-1', simulated: true, engine: expect.any(String), policy: 'demo-1', seed: expect.any(String), maxLength: 4 }));
  const edit = (f: (c: any) => void) => { const c = ofCase('D03'); f(c); return verifyCertificate(c); };
  test.each<[string, (c: any) => void, string]>([
    ['a better score than the swaps give', (c) => { c.score.improved = 5; }, 'WRONG_SCORE'],
    ['a changed total gain', (c) => { c.score.totalGain = 9; }, 'WRONG_SCORE'],
    ['a bound below the score', (c) => { c.bound = 3; }, 'BAD_BOUND'],
    ['a bound above the ceiling', (c) => { c.bound = 99; }, 'BAD_BOUND'],
    ['a move to another berth', (c) => { c.swaps[0].moves[0].to = c.swaps[0].moves[0].from; }, 'SWAPS_REJECTED'],
    ['a missing move', (c) => { c.swaps[0].moves.pop(); }, 'SWAPS_REJECTED'],
    ['a ceiling lowered to match a worse answer', (c) => { c.ceiling = 2; }, 'BAD_CEILING'],
    ['prices lowered along with the ceiling', (c) => { c.ceiling = 0; c.swaps = []; c.score = { improved: 0, groups: 0, totalGain: 0, moves: 0 }; for (const g of c.ceilingProof) { g.give = g.give.map(() => 0); g.take = g.take.map(() => 0); } }, 'BAD_CEILING'],
    ['a rider left out of the ceiling proof', (c) => { c.ceilingProof[0].riders.pop(); c.ceilingProof[0].give.pop(); c.ceilingProof[0].take.pop(); }, 'BAD_CEILING'],
    ['a price that is not a number', (c) => { c.ceilingProof[0].give[0] = null; }, 'BAD_CEILING'],
    ['a different chart', (c) => { c.input.chart.allocations[0].alight = 3; }, 'SWAPS_REJECTED'],
    ['a removed simulation label', (c) => { c.simulated = false; }, 'NOT_A_CERTIFICATE'],
  ])('catches %s', (_n, f, code) => { const r = edit(f); expect(r.valid).toBe(false); expect(r.problems).toContain(code); });
  test.each([null, 'x', [], {}, { format: 'berthswap-certificate-1', simulated: true }, { format: 'berthswap-certificate-1', simulated: true, input: { chart: null }, swaps: [null], ceilingProof: 3 }])('refuses %j without crashing', (x) =>
    expect(verifyCertificate(x)).toEqual({ valid: false, problems: ['NOT_A_CERTIFICATE'], proof: 'NOTHING' }));
});
