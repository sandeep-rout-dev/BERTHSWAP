export interface Trip { id: string; train: string; day: string; board: string; alight: string; class: string; coach: string; berth: number; kind: string; mode: string; wantKinds: string[]; wantCoach: string | null; wantNear: number | null; agreed: boolean }
export interface Plan { id: string; trip: string; state: 'ASKING' | 'AGREED' | 'ENDED'; reason: string | null; byApp: boolean; iAsked: boolean; expiresAt: string; people: number; yes: number; myAnswer: string | null; myOutcome: string | null; get: { coach: string | null; kind: string | null; berth: number | null } }
export interface About { invited: boolean; contact: string }
export interface Me { today: string; alerts: boolean; trips: Trip[]; plans: Plan[]; reports: { number: number; about: string; answer: string | null; at: string }[] }
export interface Person { ref: string; coach: string; kind: string; asked: boolean }

export class Refused extends Error { readonly code: string; constructor(code: string, message: string) { super(message); this.code = code; } }
export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch(`/api${path}`, { method, credentials: 'same-origin', signal: AbortSignal.timeout(15_000), ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }); } catch { throw new Refused('OFFLINE', 'No connection. Nothing was sent. Try again when you have a signal.'); }
  const x = await r.json().catch(() => null) as { code?: string; message?: string } | null;
  if (!r.ok || !x) throw new Refused(x?.code ?? 'INTERNAL', x?.message ?? 'Something went wrong. Nothing was changed.');
  return x as T;
}
export const KINDS: Record<string, string> = { LOWER: 'Lower (LB)', MIDDLE: 'Middle (MB)', UPPER: 'Upper (UB)', SIDE_LOWER: 'Side lower (SL)', SIDE_MIDDLE: 'Side middle (SM)', SIDE_UPPER: 'Side upper (SU)' };
export const CLASSES: Record<string, string> = { SL: 'Sleeper (SL)', '3A': 'AC 3 tier (3A)', '3E': 'AC 3 economy (3E)', '2A': 'AC 2 tier (2A)', '1A': 'AC first (1A)' };
/** The usual type for a number in sleeper and 3A. Only a suggestion: the ticket decides. */
export const usual = (travelClass: string, n: number) => ((travelClass === 'SL' || travelClass === '3A') && n >= 1 && n <= 80 ? ['SIDE_UPPER', 'LOWER', 'MIDDLE', 'UPPER', 'LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER'][n % 8]! : null);
export const kind = (k: string | null) => (k ? KINDS[k]! : '');
export const date = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export const time = (t: string) => new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
