import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { check } from '@berthswap/checker';
import { matchBest } from '@berthswap/engine';
import { oracleCases } from '../src/oracle-cases.ts';

const answers: Record<string, number[]> = JSON.parse(readFileSync(new URL('../../../tests/oracle/answers.json', import.meta.url), 'utf8'));
const cases = oracleCases();
test('every oracle case has a saved answer, and nearly all were fully solved', () => {
  expect(Object.keys(answers).sort()).toEqual(cases.map((c) => c.id).sort());
  expect(Object.values(answers).filter((a) => a.length === 3).length).toBeGreaterThan(150);
});
test.each(cases.map((c) => [c.id, c] as const))('%s: agrees with the outside solver', (id, { input, maxLength }) => {
  const r = matchBest(input, { maxLength });
  if (!r.ok) throw new Error(id);
  const { improved, totalGain, moves } = r.value.score;
  // An answer is shorter when the outside solver ran out of time; only the goals it proved are compared.
  const [people, gain, idle] = answers[id]!;
  if (people !== undefined) { expect(improved).toBe(people); expect(r.value.bound).toBeGreaterThanOrEqual(people); }
  if (gain !== undefined) { expect(totalGain).toBeLessThanOrEqual(gain); if (r.value.fullyProven) expect(totalGain).toBe(gain); }
  if (idle !== undefined && r.value.fullyProven) expect(moves - improved).toBe(idle);
  expect(check(input, r.value.swaps)).toEqual([]);
});
