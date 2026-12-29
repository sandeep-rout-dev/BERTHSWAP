export interface Problem {
  readonly code: string;
  /** Safe to show and log: never repeats the refused value. */
  readonly message: string;
  readonly path?: string;
  readonly subjects?: readonly string[];
  readonly legs?: readonly number[];
}
export type Result<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly problems: readonly Problem[] };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = (...problems: Problem[]): Result<never> => ({ ok: false, problems });
export const problem = (code: string, message: string, path?: string): Problem => (path === undefined ? { code, message } : { code, message, path });

export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}
export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const isText = (v: unknown, pattern: RegExp): v is string => typeof v === 'string' && pattern.test(v);
export const isWhole = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
