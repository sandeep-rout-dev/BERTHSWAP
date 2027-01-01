/** What one passenger said. Each person counts once, with the latest thing they said. */
export interface Said { readonly value: string; readonly at: number }
export interface Agreed { readonly value: string; /** How many said this. */ readonly people: number; /** When it was last said. */ readonly at: number; /** Others say something else, and they are not few. */ readonly disputed: boolean }
export const HOUR = 3_600_000, DAY = 24 * HOUR;
/** The age after which something is no longer believed. */
export const TRUSTED = { ORDER: 2 * DAY, SIDE: 60 * DAY, STOP: 60 * DAY, STATUS: 6 * HOUR, CROWD: 2 * HOUR, USUAL: 14 * DAY, LATE: 3 * HOUR, PLATFORM: 3 * HOUR } as const;

/** What most people say, leaving out what is too old or from the future. A tie is settled by nobody: it is marked as disputed. */
export function agree(said: readonly Said[], now: number, oldest: number): Agreed | null {
  const count = new Map<string, { people: number; at: number }>(); for (const s of said) { if (s.at > now || now - s.at > oldest) continue; const c = count.get(s.value) ?? { people: 0, at: 0 }; count.set(s.value, { people: c.people + 1, at: Math.max(c.at, s.at) }); }
  const [first, second] = [...count].sort(([a, x], [b, y]) => y.people - x.people || y.at - x.at || (a < b ? -1 : 1)); return first ? { value: first[0], people: first[1].people, at: first[1].at, disputed: second !== undefined && second[1].people * 2 >= first[1].people } : null;
}
/** The middle of what people measured, so that one wild answer cannot move it far. */
export function middle(said: readonly Said[], now: number, oldest: number): { value: number; people: number; at: number } | null { const fresh = said.filter((s) => s.at <= now && now - s.at <= oldest && Number.isFinite(Number(s.value))), v = fresh.map((s) => Number(s.value)).sort((a, b) => a - b); return v.length ? { value: (v[Math.floor((v.length - 1) / 2)]! + v[Math.ceil((v.length - 1) / 2)]!) / 2, people: v.length, at: Math.max(...fresh.map((s) => s.at)) } : null; }
