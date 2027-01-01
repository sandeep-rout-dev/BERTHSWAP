import { TRUSTED } from './agree.ts';
import { readOrder } from './direction.ts';

/** From emptiest to fullest: seats free, all seats taken, people standing, hard to get in. */
export const CROWDS = ['SEATS', 'FULL', 'STANDING', 'PACKED'] as const;
export type Crowd = (typeof CROWDS)[number];
export interface CrowdNow { readonly level: Crowd; readonly people: number; readonly at: number; /** Answers are two or more steps apart. */ readonly mixed: boolean }
export interface CrowdUsual { readonly level: Crowd; readonly days: number; readonly people: number }
/** One earlier day alone says nothing about what is usual. */
export const USUAL_DAYS = 2;

/** The middle answer. Between two, the fuller one: finding space is a better surprise than finding none. */
const mid = (ranks: readonly number[]): Crowd => CROWDS[[...ranks].sort((a, b) => a - b)[Math.floor(ranks.length / 2)]!]!;
const rank = (c: Crowd) => CROWDS.indexOf(c);

export function crowdNow(said: readonly { readonly value: Crowd; readonly at: number }[], now: number): CrowdNow | null {
  const fresh = said.filter((s) => s.at <= now && now - s.at <= TRUSTED.CROWD), ranks = fresh.map((s) => rank(s.value));
  return fresh.length ? { level: mid(ranks), people: fresh.length, at: Math.max(...fresh.map((s) => s.at)), mixed: Math.max(...ranks) - Math.min(...ranks) >= 2 } : null;
}
/** Each day counts once, so that one busy day with many reports does not decide for all. */
export function crowdUsual(said: readonly { readonly day: string; readonly value: Crowd }[]): CrowdUsual | null {
  const days = new Map<string, number[]>(); for (const s of said) days.set(s.day, [...(days.get(s.day) ?? []), rank(s.value)]);
  return days.size >= USUAL_DAYS ? { level: mid([...days.values()].map((r) => rank(mid(r)))), days: days.size, people: said.length } : null;
}
/** One coach name as written on the coach, or null. */
export const readCoach = (text: string): string | null => { const t = text.trim(); return /^[a-z0-9]+$/i.test(t) ? readOrder(t)?.[0] ?? null : null; };
