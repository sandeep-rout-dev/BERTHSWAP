import type { Lang } from '@berthswap/passenger';

/** How the site looks on this device. It says nothing about who uses it, so it stays after signing out. */
export interface Look { lang: Lang; theme: 'auto' | 'light' | 'dark' | 'contrast'; size: 'normal' | 'large' | 'largest' }
const KEY = 'berthswap-look';
const pick = <T extends string>(v: unknown, all: readonly T[]): T => (all.includes(v as T) ? (v as T) : all[0]!);
export function loadLook(): Look {
  let x: Partial<Look> = {};
  try { x = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Look>; } catch { /* Unreadable settings are the same as none. */ }
  return { lang: x.lang === 'en' || x.lang === 'hi' ? x.lang : navigator.language.startsWith('hi') ? 'hi' : 'en', theme: pick(x.theme, ['auto', 'light', 'dark', 'contrast']), size: pick(x.size, ['normal', 'large', 'largest']) };
}
export function applyLook(l: Look, keep = true): void {
  Object.assign(document.documentElement.dataset, { theme: l.theme, size: l.size });
  document.documentElement.lang = l.lang;
  if (keep) try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* Private windows may refuse. */ }
}
