import { CLASSES } from './api.ts';
import type { Word } from './words.ts';

/** A plan for a ticket. It stays on this device. IRCTC has no way to receive it in a link, so the passenger pastes it there. */
export interface TripPlan { readonly from: string; readonly to: string; readonly day: string; readonly class: string; readonly quota: string; readonly train: string }
/** As IRCTC writes them, so that they can be found in its list. */
export const QUOTAS = ['GENERAL', 'TATKAL', 'PREMIUM TATKAL', 'LADIES', 'LOWER BERTH/SR.CITIZEN', 'PERSON WITH DISABILITY'] as const;
export const ANY = 'All Classes';
export const EMPTY_PLAN: TripPlan = { from: '', to: '', day: '', class: '', quota: QUOTAS[0], train: '' };

/** Up to five letters are taken for a station code. Anything longer is a name. */
export const place = (s: string): string => { const t = s.trim().replace(/\s+/g, ' '); return /^[a-z]{1,5}$/i.test(t) ? t.toUpperCase() : t; };
export const swapped = (p: TripPlan): TripPlan => ({ ...p, from: p.to, to: p.from });
/** The first thing that is wrong, or null. */
export function check(p: TripPlan, today: string): Word | null {
  const from = place(p.from), to = place(p.to);
  return !from ? 'needFrom' : !to ? 'needTo' : from.toLowerCase() === to.toLowerCase() ? 'samePlace' : !p.day || p.day < today ? 'pastDay' : p.train.trim() && !/^\d{5}$/.test(p.train.trim()) ? 'badTrain' : null;
}
/** In the order of IRCTC's own search form, seen on 2 January 2027. */
export const toPaste = (p: TripPlan): [Word, string][] => [['from', place(p.from)], ['to', place(p.to)], ['day', p.day.split('-').reverse().join('/')], ['klass', CLASSES[p.class] ?? ANY], ['quota', p.quota], ...(p.train.trim() ? [['train', p.train.trim()] as [Word, string]] : [])];
