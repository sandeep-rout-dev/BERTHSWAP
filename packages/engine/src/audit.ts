import type { MatchInput, Swap } from '@berthswap/domain';
import { buildGraph } from './graph.ts';

export const SMALLEST_GROUP = 5;
export interface AuditRow { readonly group: string; readonly asked: number | null; readonly helped: number | null }
/** Who asked and who was helped, using only what riders chose to state about berths. Small groups are hidden. This measures; it does not promise fairness. */
export interface Audit {
  readonly overall: { readonly asked: number; readonly helped: number };
  readonly byWish: readonly AuditRow[]; readonly byPresentBerth: readonly AuditRow[];
  /** Largest difference in the share helped between two groups that are shown, by wish. */
  readonly largestGap: number;
}
export function auditOutcome(input: MatchInput, swaps: readonly Swap[]): Audit {
  const g = buildGraph(input);
  const riders = g.ok ? [...g.value.riders.values()] : [];
  const helped = new Set(swaps.flatMap((s) => s.moves).filter((m) => m.gain > 0).map((m) => m.allocationId));
  const table = (name: (r: (typeof riders)[number]) => string): AuditRow[] => [...Map.groupBy(riders, name)].sort(([a], [b]) => (a < b ? -1 : 1)).map(([group, all]) =>
    all.length < SMALLEST_GROUP ? { group, asked: null, helped: null } : { group, asked: all.length, helped: all.filter((r) => helped.has(r.allocation.id)).length });
  const byWish = table((r) => { const top = [...r.request.options].sort((a, b) => a.rank - b.rank)[0]; return top?.kinds?.length === 1 ? top.kinds[0]! : top ? 'SEVERAL_OR_PARTICULAR' : 'PARTY_ONLY'; });
  const shares = byWish.flatMap((r) => (r.asked ? [r.helped! / r.asked] : []));
  return { overall: { asked: riders.length, helped: riders.filter((r) => helped.has(r.allocation.id)).length }, byWish, byPresentBerth: table((r) => r.kind), largestGap: shares.length ? Math.max(...shares) - Math.min(...shares) : 0 };
}
