import { deepFreeze, fail, ok, problem, type Problem, type Result } from './result.ts';

export type BerthKind = 'LOWER' | 'MIDDLE' | 'UPPER' | 'SIDE_LOWER' | 'SIDE_UPPER';
export interface Berth { readonly number: number; readonly kind: BerthKind; readonly bay: number; readonly orientation: 'UNKNOWN' }
export interface Provenance {
  readonly level: 'OFFICIAL' | 'THIRD_PARTY_CORROBORATED' | 'SYNTHETIC';
  readonly label: string; readonly source: string; readonly checked: string;
}
export interface LayoutTemplate { readonly id: string; readonly revision: number; readonly travelClass: string; readonly name: string; readonly provenance: Provenance; readonly berths: readonly Berth[] }

/** Lists berths bay by bay. Used only by the templates below; it is not a rule for other coaches. */
const bays = (count: number, pattern: readonly BerthKind[]): Berth[] =>
  Array.from({ length: count }, (_, b) => pattern.map((kind, i): Berth => ({ number: b * pattern.length + i + 1, kind, bay: b + 1, orientation: 'UNKNOWN' }))).flat();
const BAY_OF_EIGHT: readonly BerthKind[] = ['LOWER', 'MIDDLE', 'UPPER', 'LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'];

export const LHB_3A: LayoutTemplate = deepFreeze({
  id: '3A-LHB-72', revision: 1, travelClass: '3A', name: '3A, LHB build, 72 berths',
  provenance: {
    level: 'THIRD_PARTY_CORROBORATED', label: 'Third-party corroborated, not official',
    source: 'https://erail.in/info/classes-3a-3-tier-ac', checked: '2026-12-30',
  },
  berths: bays(9, BAY_OF_EIGHT),
});
/** Resources r1 to r8 of the written test cases. */
export const FIXTURE_LAYOUT: LayoutTemplate = deepFreeze({
  id: 'FIXTURE-8', revision: 1, travelClass: 'FIXTURE', name: 'Eight-berth test coach',
  provenance: { level: 'SYNTHETIC', label: 'Invented for tests', source: 'FIXTURES.md', checked: '2026-12-30' },
  berths: bays(1, BAY_OF_EIGHT),
});
export const LAYOUTS: readonly LayoutTemplate[] = Object.freeze([LHB_3A, FIXTURE_LAYOUT]);

export function validateLayout(l: LayoutTemplate): Result<LayoutTemplate> {
  const problems: Problem[] = [];
  if (new Set(l.berths.map((b) => b.number)).size !== l.berths.length) problems.push(problem('DUPLICATE_BERTH', 'A berth number appears twice.'));
  if (!l.berths.length) problems.push(problem('EMPTY_LAYOUT', 'A layout needs berths.'));
  return problems.length ? { ok: false, problems } : ok(l);
}

/** Exact match only: an unknown class, build or revision is refused, never approximated. */
export function findLayout(q: { travelClass: string; layoutId: string; layoutRevision: number }): Result<LayoutTemplate> {
  const found = LAYOUTS.find((l) => l.id === q.layoutId && l.revision === q.layoutRevision && l.travelClass === q.travelClass);
  return found ? ok(found) : fail(problem('UNSUPPORTED_LAYOUT', 'We do not have a checked layout for this coach.'));
}
export function describeBerth(l: LayoutTemplate, number: number): Result<Berth> {
  const berth = l.berths.find((b) => b.number === number);
  return berth ? ok(berth) : fail(problem('UNKNOWN_BERTH', 'That number is not on this coach layout.'));
}
