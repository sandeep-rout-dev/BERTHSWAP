import { TRUSTED } from './agree.ts';

export interface Late { readonly station: string; readonly minutes: number; readonly people: number; readonly at: number; /** Answers are more than half an hour apart. */ readonly mixed: boolean }

/** How late the train was, station by station, the newest first. It says what happened there, and never guesses when the train comes here. */
export function lateNow(said: readonly { readonly station: string; readonly minutes: number; readonly at: number }[], now: number): Late[] {
  const by = new Map<string, { minutes: number[]; at: number }>(); for (const s of said) { if (s.at > now || now - s.at > TRUSTED.LATE) continue; const b = by.get(s.station) ?? { minutes: [], at: 0 }; by.set(s.station, { minutes: [...b.minutes, s.minutes], at: Math.max(b.at, s.at) }); }
  // The middle answer. Between two, the smaller delay: waiting is better than missing the train.
  return [...by].map(([station, b]) => { const m = b.minutes.sort((x, y) => x - y); return { station, minutes: m[Math.floor((m.length - 1) / 2)]!, people: m.length, at: b.at, mixed: m.at(-1)! - m[0]! > 30 }; }).sort((x, y) => y.at - x.at || (x.station < y.station ? -1 : 1)).slice(0, 3);
}
export const split = (minutes: number): [hours: number, minutes: number] => [Math.floor(minutes / 60), minutes % 60];
