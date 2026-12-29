import type { Allocation, Bundle, MatchInput, Swap, SwapRequest } from '@berthswap/domain';
import { check } from './check.ts';
import { checkParties } from './party.ts';
import { reader } from './read.ts';

export interface CertificateVerdict {
  readonly valid: boolean; readonly problems: readonly string[];
  /** PROVED_HERE: the file alone proves nobody could improve more riders. NEEDS_SEARCH: the swaps are valid, but only rerunning the search can show they are best. */
  readonly proof: 'PROVED_HERE' | 'NEEDS_SEARCH' | 'NOTHING';
}
const refuse = (...problems: string[]): CertificateVerdict => ({ valid: false, problems, proof: 'NOTHING' });

/**
 * Checks a saved decision without the engine.
 * The ceiling is proved by prices: if every allowed move costs at least 1 when the rider gains and at least 0 otherwise,
 * and staying put costs at least 0, then no exchange of any length can improve more riders than all the prices added up.
 */
export function verifyCertificate(file: unknown): CertificateVerdict {
  try { return judge(file as Certificate); } catch { return refuse('NOT_A_CERTIFICATE'); }
}

interface Certificate {
  readonly format: string; readonly simulated: boolean; readonly input: MatchInput; readonly swaps: readonly Swap[]; readonly bundles: readonly Bundle[];
  readonly score: { readonly improved: number; readonly groups: number; readonly totalGain: number; readonly moves: number };
  readonly bound: number; readonly ceiling: number;
  readonly ceilingProof: readonly { readonly riders: readonly string[]; readonly give: readonly number[]; readonly take: readonly number[] }[];
}

function judge(c: Certificate): CertificateVerdict {
  if (c.format !== 'berthswap-certificate-1' || c.simulated !== true || c.input.chart.simulated !== true || !Array.isArray(c.swaps) || !Array.isArray(c.bundles) || !Array.isArray(c.ceilingProof)) return refuse('NOT_A_CERTIFICATE');
  const problems: string[] = [];
  if (check(c.input, c.swaps, c.bundles).length) problems.push('SWAPS_REJECTED');
  const moves = c.swaps.flatMap((s) => s.moves);
  const closer = checkParties(c.input, c.swaps, c.bundles).closer;
  const together = new Set(c.input.parties?.filter((p) => closer.has(p.id)).flatMap((p) => p.members));
  const improved = new Set([...moves.filter((m) => m.gain > 0).map((m) => m.allocationId), ...together]).size;
  if (c.score.improved !== improved || c.score.groups !== closer.size || c.score.totalGain !== moves.reduce((t, m) => t + m.gain, 0) || c.score.moves !== moves.reduce((t, m) => t + m.handovers, 0)) problems.push('WRONG_SCORE');
  // Prices prove the ceiling only when there are no parties; with parties, only the search can.
  const priced = !c.input.parties?.length;
  if (priced && !ceilingHolds(c)) problems.push('BAD_CEILING');
  if (!(c.bound >= improved && c.bound <= c.ceiling)) problems.push('BAD_BOUND');
  if (problems.length) return refuse(...problems);
  return { valid: true, problems, proof: priced && improved === c.ceiling ? 'PROVED_HERE' : 'NEEDS_SEARCH' };
}

function ceilingHolds({ input, ceiling, ceilingProof }: Certificate): boolean {
  const { berthOf, rankFor, mayTakePart, stretch, coachAllowed } = reader(input);
  const requests = new Map(input.requests.map((r) => [r.allocationId, r]));
  const live = input.chart.allocations.flatMap((a): { a: Allocation; r: SwapRequest }[] => { const r = requests.get(a.id); return r && r.holder === a.holder && r.expiresAt > input.now && mayTakePart(a) ? [{ a, r }] : []; });
  const price = new Map<string, { give: number; take: number }>();
  let total = 0;
  for (const g of ceilingProof) for (const [i, id] of g.riders.entries()) {
    const [give, take] = [g.give[i], g.take[i]];
    if (!Number.isInteger(give) || !Number.isInteger(take) || price.has(id)) return false;
    price.set(id, { give: give!, take: take! });
    total += give! + take!;
  }
  if (total !== ceiling || live.some(({ a }) => !price.has(a.id))) return false;
  // A price below zero on someone who is not taking part would lower the total for no reason.
  const taking = new Set(live.map(({ a }) => a.id));
  for (const [id, p] of price) if (!taking.has(id) || p.give + p.take < 0) return false;
  const together = (x: string, y: string) => x !== y && !input.blocks.some(([p, q]) => (p === x && q === y) || (p === y && q === x));
  for (const { a, r } of live) for (const { a: b, r: s } of live) {
    if (!together(a.holder, b.holder) || !coachAllowed(a, r, b) || stretch([{ a, r }, { a: b, r: s }]).wrong.length) continue;
    const gain = r.currentRank - rankFor(r, berthOf(b), b);
    if (gain < 0 || (gain === 0 && !r.neutralHelper)) continue;
    if (price.get(a.id)!.give + price.get(b.id)!.take < (gain > 0 ? 1 : 0)) return false;
  }
  return true;
}
