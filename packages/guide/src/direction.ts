/**
 * Which way to walk to a coach. All left and right is as seen standing on that platform, facing its track.
 * From the other side of the same track it is the other way round, so it is always kept for one platform, never for a whole station.
 */
export type Side = 'LEFT' | 'RIGHT';
export const other = (s: Side): Side => (s === 'LEFT' ? 'RIGHT' : 'LEFT');
/** About one coach, in metres. The engine is counted as one more. */
export const COACH_M = 24;
export const trainLength = (coaches: number) => (coaches + 1) * COACH_M;

/** Coaches counted from the engine, at stop number `stop`, for a train that turns round at some stops. At such a stop the order is the one it leaves with. */
export const orderAt = (fromOrigin: readonly string[], turnsAt: readonly number[], stop: number): string[] => (turnsAt.filter((t) => t > 0 && t <= stop).length % 2 ? [...fromOrigin].reverse() : [...fromOrigin]);

/** Where the middle of a coach is, in metres from the left end of the platform. `index` 0 is the coach next to the engine. */
export const coachAt = (engine: Side, trainLeft: number, coaches: number, index: number): number => { const fromEngine = (index + 1.5) * COACH_M; return engine === 'LEFT' ? trainLeft + fromEngine : trainLeft + trainLength(coaches) - fromEngine; };
/** The other way round: where the train's left end must be, if this coach stood at `at`. */
export const trainLeftFrom = (engine: Side, coaches: number, index: number, at: number): number => at - coachAt(engine, 0, coaches, index);

/** Trains stop by their front, and may have more or fewer coaches tomorrow. So the front is what is remembered. */
export const frontOf = (engine: Side, trainLeft: number, coaches: number): number => (engine === 'LEFT' ? trainLeft : trainLeft + trainLength(coaches));
export const trainLeftOf = (engine: Side, front: number, coaches: number): number => (engine === 'LEFT' ? front : front - trainLength(coaches));

export interface Walk { readonly way: Side | 'HERE' | 'TO_ENGINE' | 'TO_TAIL'; readonly coaches: number; readonly metres: number }
/** From a place on the platform to a coach. */
export function walk(from: number, to: number): Walk { const d = to - from, far = Math.abs(d); return far <= COACH_M / 2 ? { way: 'HERE', coaches: 0, metres: 0 } : { way: d < 0 ? 'LEFT' : 'RIGHT', coaches: Math.max(1, Math.round(far / COACH_M)), metres: Math.round(far / 10) * 10 }; }
/** From one coach to another, when the train is standing there. Without the engine's side, only "towards the engine" can be said, so nothing else is. */
export function walkAlong(engine: Side | null, from: number, to: number): Walk { const n = Math.abs(to - from), forward = to < from; return n === 0 ? { way: 'HERE', coaches: 0, metres: 0 } : { way: engine === null ? (forward ? 'TO_ENGINE' : 'TO_TAIL') : forward ? engine : other(engine), coaches: n, metres: Math.round((n * COACH_M) / 10) * 10 }; }

const ENGINE = /^(ENG|ENGINE|LOCO|L|E)$/;
/** Reads a coach order as people type it: "ENG-SLR-GS-S1-S2". If the engine is written last, the list is turned round. Null if it cannot be understood. */
export function readOrder(text: string): string[] | null {
  const all = text.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean); if (ENGINE.test(all.at(-1) ?? '') && !ENGINE.test(all[0] ?? '')) all.reverse(); if (ENGINE.test(all[0] ?? '')) all.shift();
  return all.length >= 1 && all.length <= 30 && all.every((c) => /^[A-Z]{1,4}\d{0,2}$/.test(c) && !ENGINE.test(c)) && new Set(all.filter((c) => /\d/.test(c))).size === all.filter((c) => /\d/.test(c)).length ? all : null;
}
