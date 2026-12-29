import type { MatchInput } from '@berthswap/domain';
import { DEFAULT_PARAMS, createRng, generateWorld, worldMatchInput, type SimParams } from '@berthswap/simulator';

export interface OracleCase { readonly id: string; readonly maxLength: number; readonly input: MatchInput }

/** Problems also solved by an outside solver: sparse to dense, with helpers, blocks and shorter loop limits. */
export function oracleCases(): OracleCase[] {
  const make = (id: string, over: Partial<SimParams>, helperShare: number, blockCount: number, maxLength: number): OracleCase => {
    const world = generateWorld({ ...DEFAULT_PARAMS, ...over, seed: `oracle-${id}` });
    if (!world.ok) throw new Error(`${id}: ${world.problems[0]!.message}`);
    const input = worldMatchInput(world.value, { helperShare });
    const rng = createRng(`blocks-${id}`);
    const who = input.requests.map((r) => r.holder);
    const blocks = who.length < 2 ? [] : Array.from({ length: blockCount }, () => rng.shuffle(who).slice(0, 2) as [string, string]);
    return { id, maxLength, input: { ...input, blocks } };
  };
  const cases: OracleCase[] = [];
  for (let k = 0; k < 160; k++) {
    const riders = [10, 20, 30, 45][k % 4]!;
    cases.push(make(`small-${k}`, { riders, optIn: k % 3 ? 1 : 0.6, journeys: k % 5 ? 'FULL' : 'MIXED', wishes: k % 2 ? 'MOSTLY_LOWER' : 'BALANCED' }, [0, 0.5, 1][k % 3]!, k % 7, [4, 4, 3, 2][(k >> 2) % 4]!));
  }
  for (let k = 0; k < 20; k++) cases.push(make(`coach-${k}`, { riders: 72, journeys: 'FULL', optIn: k < 14 ? 0.5 : 0.75, wishes: k % 2 ? 'MOSTLY_LOWER' : 'BALANCED' }, k % 4 === 3 ? 0.5 : 0, k % 5, 4));
  return cases;
}
