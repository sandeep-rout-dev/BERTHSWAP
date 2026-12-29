import type { Chart } from './chart.ts';
import { describeBerth, findLayout, type Berth, type BerthKind } from './layout.ts';
import { WORST_RANK, type RequestOption } from './request.ts';
import { fail, ok, problem, type Result } from './result.ts';
import { runId } from './route.ts';
import { resourceId } from './timeline.ts';

export type Level = 'REQUIRED' | 'PREFERRED' | 'IRRELEVANT';
export interface PreferenceForm {
  readonly berth?: { readonly kinds: readonly BerthKind[]; readonly level: Level };
  /** Within this many bays of a berth, such as a companion's. */
  readonly near?: { readonly berth: number; readonly bays: number; readonly level: Level };
  /** Wishes our coach layouts cannot answer. */
  readonly location?: { readonly wish: 'QUIET' | 'NEAR_DOOR' | 'NEAR_TOILET' | 'FACING_FORWARD' | 'WINDOW' | 'AISLE'; readonly level: Level };
  /** Willing to take a berth that is just as good, to help others. */
  readonly helper?: boolean;
  /** Stays on the rider's own device. Never copied into a request. */
  readonly privateNote?: string;
}
export interface CompiledPreferences {
  readonly options: readonly RequestOption[]; readonly currentRank: number; readonly neutralHelper: boolean;
  /** What will be asked for, in plain words. */
  readonly preview: readonly string[];
  /** Anything set aside, and why. */
  readonly notes: readonly string[];
}

const words = (k: string) => k.toLowerCase().replaceAll('_', ' ');
const list = (all: readonly string[]) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} or ${all.at(-1)}`);

/** Turns a rider's wishes into the exact berths they would accept. A berth's rank is how many preferences it misses. */
export function compilePreferences(chart: Chart, allocationId: string, form: PreferenceForm): Result<CompiledPreferences> {
  const a = chart.allocations.find((x) => x.id === allocationId);
  const coach = chart.coaches.find((c) => c.physicalId === a?.coachId);
  const layout = coach && findLayout(coach);
  const mine = layout?.ok && a?.berthNumber ? describeBerth(layout.value, a.berthNumber) : null;
  if (!a || !layout?.ok || !mine?.ok) return fail(problem('NOT_AVAILABLE', 'This is not available.'));
  const { berth, near, location } = form;
  const notes: string[] = [];
  if (location && location.level !== 'IRRELEVANT') {
    if (location.level === 'REQUIRED') return fail(problem('CANNOT_CHECK', `We cannot check "${words(location.wish)}" on this coach layout, so we will not guess.`));
    notes.push(`We cannot check "${words(location.wish)}" on this coach layout, so it was set aside.`);
  }
  const target = near && near.level !== 'IRRELEVANT' ? describeBerth(layout.value, near.berth) : null;
  if (target && !target.ok) return target;

  /** Preferences missed, or null when something required is missed. */
  const misses = (b: Berth): number | null => {
    let missed = 0;
    const tests: [Level, boolean][] = [];
    if (berth) tests.push([berth.level, berth.kinds.includes(b.kind)]);
    if (near && target?.ok) tests.push([near.level, Math.abs(b.bay - target.value.bay) <= near.bays]);
    for (const [level, met] of tests) { if (met || level === 'IRRELEVANT') continue; if (level === 'REQUIRED') return null; missed++; }
    return missed;
  };
  const currentRank = misses(mine.value) ?? WORST_RANK;
  const ranks = new Map<number, string[]>();
  let possible = 0;
  for (const b of layout.value.berths) {
    const rank = misses(b);
    if (rank === null) continue;
    possible++;
    if (b.number === mine.value.number || rank > currentRank || (rank === currentRank && !form.helper)) continue;
    ranks.set(rank, [...(ranks.get(rank) ?? []), resourceId(runId(chart.run), coach!.physicalId, b.number)]);
  }
  if (!possible) return fail(problem('EXCLUDED_ALL', 'These choices leave no berth on this coach. Change one of them, or keep your berth.'));
  if (!ranks.size) return fail(problem('ALREADY_SUITS', 'Your present berth already fits these wishes as well as any other.'));

  const say = (level: Level, must: string) => (level === 'REQUIRED' ? `The new berth must be ${must}.` : `You would prefer it to be ${must}.`);
  const preview = [
    ...(berth && berth.level !== 'IRRELEVANT' ? [say(berth.level, list(berth.kinds.map(words)))] : []),
    ...(near && near.level !== 'IRRELEVANT' ? [say(near.level, near.bays ? `within ${near.bays} bay${near.bays > 1 ? 's' : ''} of berth ${near.berth}` : `in the same bay as berth ${near.berth}`)] : []),
    'It must be in your own coach, for the rest of your journey.',
    form.helper ? 'You are also willing to take a berth that is just as good, if it helps someone.' : 'We will only suggest a berth you like better than your present one.',
  ];
  return ok({ options: [...ranks].sort(([x], [y]) => x - y).map(([rank, resources]) => ({ rank, resources })), currentRank, neutralHelper: form.helper ?? false, preview, notes });
}
