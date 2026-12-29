/** Small seeded generator (FNV-1a into mulberry32). Repeatable, not for security. */
export interface Rng { next(): number; int(below: number): number; pick<T>(from: readonly T[]): T; chance(p: number): boolean; shuffle<T>(items: readonly T[]): T[] }

export function createRng(seed: string): Rng {
  let s = 2166136261;
  for (let i = 0; i < seed.length; i++) s = Math.imul(s ^ seed.charCodeAt(i), 16777619);
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (below: number) => Math.floor(next() * below);
  return {
    next, int, chance: (p) => next() < p,
    pick: (from) => from[int(from.length)]!,
    shuffle: (items) => {
      const a = [...items];
      for (let i = a.length - 1; i > 0; i--) { const j = int(i + 1); [a[i], a[j]] = [a[j]!, a[i]!]; }
      return a;
    },
  };
}
