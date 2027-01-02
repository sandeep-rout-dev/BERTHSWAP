import type { Store } from './store.ts';
import type { Label } from './words.ts';

export interface Request { readonly method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; readonly path: string; readonly token: string | null; readonly headers: Readonly<Record<string, string>>; readonly body?: unknown }
export interface Reply { readonly status: number; readonly body: unknown; /** The server's clock, in milliseconds. */ readonly serverTime?: number }
/** Rejects when no answer came back. That never tells us whether the request arrived. */
export type Send = (r: Request) => Promise<Reply>;

export type Action = 'accept' | 'decline' | 'withdraw';
export type IntentState = 'NOT_SENT' | 'SENDING' | 'UNKNOWN' | 'ACKNOWLEDGED' | 'REFUSED';
/** Something the rider chose, tied to the exact plan they were looking at. `id` is also the idempotency key. */
interface Intent { readonly id: string; readonly planId: string; readonly version: number; readonly digest: string; readonly runRevision: number; readonly action: Action; readonly order: number; readonly state: IntentState; readonly reason?: string; /** An acceptance of this same version may have reached the server, from this choice or one it replaced. Only the server can undo that. */ readonly mayStand?: boolean }
interface PlanCopy { readonly id: string; readonly version: number; readonly state: string; readonly reason?: string; readonly digest?: string; readonly runRevision?: number; readonly myDecision?: string | null; readonly expiresAt?: string; readonly changedFields?: readonly string[]; readonly [more: string]: unknown }
/** A call for help. Kept here until demo support has it. */
interface HelpNote { readonly id: string; readonly kind: string; readonly text: string; readonly planId?: string; readonly order: number; readonly state: 'SAVED' | 'REFUSED' }
export interface Handover { readonly phrase: string; readonly code: string; readonly myReport: string; readonly by: string | null }
export type Acted = { readonly ok: true; readonly body: unknown } | { readonly ok: false; readonly why: string; readonly body?: unknown };
interface JourneyCopy { readonly journeyId: string; readonly ticket?: unknown; readonly agreed?: unknown; readonly [more: string]: unknown }
interface Cache { readonly journeys: readonly JourneyCopy[]; readonly plans: readonly PlanCopy[]; readonly inbox: readonly unknown[]; readonly requests: readonly unknown[]; readonly cursor: number }
interface Clock { readonly syncedAt: number; readonly offset: number }

export interface View {
  readonly signedIn: boolean; readonly online: boolean;
  /** Minutes since the device last heard from the server, or null if it never has. */
  readonly ageMinutes: number | null; readonly nextTryMs: number;
  /** The best guess of the server's time now, whatever the device's own clock says. */
  readonly serverNow: number;
  readonly journeys: readonly JourneyCopy[];
  readonly plans: readonly (PlanCopy & { readonly minutesLeft: number | null; readonly canAccept: boolean })[];
  readonly inbox: readonly unknown[]; readonly requests: readonly unknown[];
  readonly help: readonly { readonly id: string; readonly kind: string; readonly text: string; readonly state: HelpNote['state'] }[];
  readonly pending: readonly { readonly planId: string; readonly version: number; readonly action: Action; readonly state: IntentState; readonly reason?: string; readonly label: Label }[];
}
export type Outcome = { readonly ok: true } | { readonly ok: false; readonly why: string };

const EMPTY: Cache = { journeys: [], plans: [], inbox: [], requests: [], cursor: -1 };
const OPEN = ['PROPOSED', 'PARTIALLY_ACCEPTED'];
const LIVE = [...OPEN, 'ALL_PASSENGERS_ACCEPTED', 'STAFF_REVIEW_PENDING', 'APPROVED', 'READY_CHECK'];
const UNSETTLED: readonly IntentState[] = ['NOT_SENT', 'SENDING', 'UNKNOWN'];
const TRY_LATER = ['RATE_LIMITED', 'RUN_FROZEN'];
const CALM_MS = 15_000;
class SignedOut extends Error {}

/**
 * One rider's phone. It keeps a read-only copy of what the server last said, and a short list of choices not yet settled.
 *
 * Rules that must always hold:
 * - the server decides; a saved choice is never shown as agreed;
 * - a choice is sent only for the exact plan version the rider saw, and only after looking at the plan again;
 * - cancelling goes before accepting, and a cancelled acceptance is never sent again;
 * - when no answer came back, we say so and look before repeating, always with the same key;
 * - signing out removes everything, with or without a connection.
 */
export class Device {
  private readonly store: Store;
  private readonly send: Send;
  private readonly now: () => number;
  private readonly newId: () => string;
  private online = false;
  private failures = 0;
  private running: Promise<void> | null = null;
  private readonly inFlight = new Set<string>();
  /** Keys of actions whose answer was lost, so that trying again can never do it twice. */
  private readonly unanswered = new Map<string, string>();

  constructor({ store, send, now, newId }: { store: Store; send: Send; now: () => number; newId: () => string }) { this.store = store; this.send = send; this.now = now; this.newId = newId; }

  // --- Signing in and out ---
  async signIn(token: string): Promise<void> { if (await this.token() !== token) await this.wipe(); await this.store.set('session', token); }
  async signOut(): Promise<void> {
    const token = await this.token();
    await this.wipe();
    // Best effort: without a connection the server's own session ends by itself within 12 hours.
    if (token) await this.send({ method: 'POST', path: '/auth/sign-out', token, headers: {}, body: {} }).catch(() => {});
  }
  private token = async () => ((await this.store.get('session')) as string | undefined) ?? null;
  private async wipe(): Promise<void> { for (const k of await this.store.keys()) await this.store.delete(k); this.online = false; this.failures = 0; this.unanswered.clear(); }

  // --- What to show ---
  async view(): Promise<View> {
    const cache = await this.cache(), clock = (await this.store.get('clock')) as Clock | undefined;
    const intents = await this.intents();
    const server = clock ? this.now() + clock.offset : this.now();
    const label = (i: Intent): Label => i.state === 'NOT_SENT' ? (i.action === 'accept' ? (i.mayStand ? 'CHECKING' : 'SAVED_NOT_SENT') : 'CANCEL_NOT_SENT') : i.state === 'ACKNOWLEDGED' ? (i.action === 'accept' ? 'RECEIVED' : 'CANCELLED') : i.state === 'REFUSED' ? 'NOT_USED' : 'CHECKING';
    return {
      signedIn: (await this.token()) !== null, online: this.online, serverNow: server, ageMinutes: clock ? Math.max(0, Math.floor((this.now() - clock.syncedAt) / 60_000)) : null,
      nextTryMs: this.failures ? Math.min(60_000, 1000 * 2 ** this.failures) : CALM_MS, journeys: cache.journeys, inbox: cache.inbox, requests: cache.requests,
      plans: cache.plans.map((p) => { const minutesLeft = p.expiresAt ? Math.max(0, Math.floor((Date.parse(p.expiresAt) - server) / 60_000)) : null; return { ...p, minutesLeft, canAccept: this.acceptable(p, server) }; }),
      help: (await this.notes()).map(({ id, kind, text, state }) => ({ id, kind, text, state })),
      pending: intents.map((i) => ({ planId: i.planId, version: i.version, action: i.action, state: i.state, ...(i.reason !== undefined && { reason: i.reason }), label: label(i) })),
    };
  }
  private acceptable = (p: PlanCopy, server: number) => OPEN.includes(p.state) && p.myDecision !== 'ACCEPTED' && p.expiresAt !== undefined && Date.parse(p.expiresAt) > server;

  // --- Choosing ---
  /** Saves the choice at once, then tries to send it. `ok` means saved, not agreed. */
  async decide(planId: string, action: Action): Promise<Outcome> {
    const p = (await this.cache()).plans.find((x) => x.id === planId), clock = (await this.store.get('clock')) as Clock | undefined;
    if (!p || !clock) return { ok: false, why: 'NOT_AVAILABLE' };
    if (p.state === 'ENDED') return { ok: false, why: p.reason === 'TIME_ENDED' ? 'EXPIRED' : 'ENDED' };
    const old = (await this.intents()).filter((i) => i.planId === planId), open = old.filter((i) => UNSETTLED.includes(i.state));
    if (open.some((i) => i.action === action)) return { ok: true };
    const doubtfulCancel = open.some((i) => i.action !== 'accept' && i.state !== 'NOT_SENT');
    if (action === 'accept') {
      if (doubtfulCancel) return { ok: false, why: 'CHECKING' };
      if (p.myDecision === 'ACCEPTED') return { ok: true };
      if (!this.acceptable(p, this.now() + clock.offset)) return { ok: false, why: OPEN.includes(p.state) ? 'EXPIRED' : 'ENDED' };
    }
    const unsentAccept = open.some((i) => i.action === 'accept' && i.state === 'NOT_SENT');
    const mayStand = old.some((i) => i.version === p.version && (i.mayStand || (i.action === 'accept' && ['SENDING', 'UNKNOWN', 'ACKNOWLEDGED'].includes(i.state))));
    // A newer choice replaces every older one for this plan, so an old acceptance can never be sent after a cancellation.
    for (const i of old) await this.store.delete(`intent:${i.id}`);
    if (action === 'withdraw' && unsentAccept && !mayStand && p.myDecision !== 'ACCEPTED') return { ok: true };
    const intent: Intent = { id: this.newId(), planId, version: p.version, digest: p.digest ?? '', runRevision: p.runRevision ?? 0, action, order: this.now(), state: 'NOT_SENT', ...(mayStand && { mayStand }) };
    await this.store.set(`intent:${intent.id}`, intent);
    // A sync already under way may have read the list before this was added, so wait for it and run another.
    await this.running;
    await this.sync();
    return { ok: true };
  }

  /** Being ready means right now, so it is never saved for later and never repeated by the device. */
  async ready(planId: string): Promise<Outcome> {
    await this.running;
    await this.sync(true);
    if (!this.online) return { ok: false, why: 'NEEDS_CONNECTION' };
    const p = (await this.cache()).plans.find((x) => x.id === planId), token = await this.token();
    if (!p || !token || p.state !== 'READY_CHECK') return { ok: false, why: 'NOT_AVAILABLE' };
    let r: Reply;
    try { r = await this.send({ method: 'POST', path: `/plans/${planId}/readiness`, token, headers: { 'idempotency-key': this.newId(), 'if-match': `"${p.version}"` }, body: { planDigest: p.digest } }); } catch { this.online = false; return { ok: false, why: 'UNKNOWN' }; }
    await this.sync(true);
    return r.status === 200 ? { ok: true } : { ok: false, why: codeOf(r) };
  }

  // --- Everything that needs a connection ---
  /** Reads one thing now. Null when it could not be read. */
  async read(path: string): Promise<unknown> {
    const token = await this.token();
    if (!token) return null;
    try { const r = await this.send({ method: 'GET', path, token, headers: {} }); return r.status === 200 ? r.body : null; } catch { this.online = false; return null; }
  }
  /** The words riders use to find each other. Only ever read fresh, and never kept. */
  async handover(planId: string): Promise<Handover | null> { const h = ((await this.read(`/plans/${planId}`)) as { handover?: Partial<Handover> } | null)?.handover; return h?.phrase ? (h as Handover) : null; }
  /** Does something that cannot wait for later. If the answer is lost, the same action again uses the same key. */
  async act(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<Acted> {
    const token = await this.token(), what = `${method} ${path} ${JSON.stringify(body)}`, key = this.unanswered.get(what) ?? this.newId();
    if (!token) return { ok: false, why: 'UNAUTHENTICATED' };
    this.unanswered.set(what, key);
    let r: Reply;
    try { r = await this.send({ method, path, token, headers: { 'idempotency-key': key }, ...(body !== undefined && { body }) }); } catch { this.online = false; return { ok: false, why: 'NEEDS_CONNECTION' }; }
    if (r.status < 500) this.unanswered.delete(what);
    await this.running;
    await this.sync(true);
    return r.status < 300 ? { ok: true, body: r.body } : { ok: false, why: codeOf(r), body: r.body };
  }

  // --- Asking for help ---
  /** Saved first, then sent. It stays on the device until demo support has it. */
  async help({ kind, text, planId }: { kind: string; text: string; planId?: string }): Promise<void> {
    const note: HelpNote = { id: this.newId(), kind, text, ...(planId !== undefined && { planId }), order: this.now(), state: 'SAVED' };
    await this.store.set(`help:${note.id}`, note);
    await this.running;
    await this.sync();
  }
  dismissHelp = (id: string): Promise<void> => this.store.delete(`help:${id}`);
  private async notes(): Promise<HelpNote[]> { const all: HelpNote[] = []; for (const k of (await this.store.keys()).filter((x) => x.startsWith('help:'))) { const n = (await this.store.get(k)) as HelpNote | undefined; if (n) all.push(n); } return all.sort((a, b) => a.order - b.order); }
  private async sendHelp(token: string): Promise<void> {
    for (const { id, kind, text, planId, state } of await this.notes()) {
      if (state !== 'SAVED' || await this.token() !== token) continue;
      const r = await this.send({ method: 'POST', path: '/reports', token, headers: { 'idempotency-key': id }, body: { kind, text, ...(planId !== undefined && { planId }) } });
      const key = `help:${id}`;
      if (r.status < 300) await this.store.delete(key);
      else if (r.status !== 401 && r.status < 500 && !TRY_LATER.includes(codeOf(r))) { const n = await this.store.get(key) as HelpNote | undefined; if (n) await this.store.set(key, { ...n, state: 'REFUSED' } satisfies HelpNote); }
    }
  }

  // --- Talking to the server ---
  /** Looks first, then settles saved choices. Calls made while one is running share it. */
  sync(full = false): Promise<void> {
    this.running ??= this.run(full).finally(() => { this.running = null; });
    return this.running;
  }
  private async run(full: boolean): Promise<void> {
    const token = await this.token();
    if (!token) return;
    try {
      const waiting = (await this.intents()).some((i) => UNSETTLED.includes(i.state));
      await this.refresh(token, full || waiting);
      if (waiting && await this.settle(token)) await this.refresh(token, true);
      await this.sendHelp(token);
      this.online = true;
      this.failures = 0;
    } catch (e) {
      if (e instanceof SignedOut) { if (await this.token() === token) await this.wipe(); return; }
      this.online = false;
      this.failures++;
    }
  }

  /** Reads everything, then saves it in one step, so a broken connection never leaves a mixture. */
  private async refresh(token: string, full: boolean): Promise<void> {
    const old = await this.cache();
    let offset = 0;
    const get = async <T>(path: string): Promise<T> => {
      const r = await this.send({ method: 'GET', path, token, headers: {} });
      if (r.status === 401 || r.status === 403) throw new SignedOut();
      if (r.status !== 200) throw new Error(`Read failed: ${r.status}`);
      if (r.serverTime !== undefined && Number.isFinite(r.serverTime)) offset = r.serverTime - this.now();
      return r.body as T;
    };
    const news = await get<{ events: unknown[]; cursor: number; refresh: boolean }>(`/events?after=${Math.max(0, old.cursor)}`);
    let next: Cache = { ...old, cursor: news.cursor };
    if (full || old.cursor < 0 || news.refresh || news.events.length) {
      const { journeys } = await get<{ journeys: JourneyCopy[] }>('/me/journeys');
      const withSeats: JourneyCopy[] = [];
      for (const j of journeys) withSeats.push({ ...j, ...(await get<object>(`/journeys/${j.journeyId}/timeline`)) });
      const { plans } = await get<{ plans: { id: string }[] }>('/plans');
      const copies: PlanCopy[] = [];
      for (const p of plans.slice(-10)) copies.push(withoutPhrase(await get<PlanCopy>(`/plans/${p.id}`)));
      next = { journeys: withSeats, plans: copies, inbox: (await get<{ items: unknown[] }>('/inbox')).items, requests: (await get<{ requests: unknown[] }>('/requests')).requests, cursor: news.cursor };
    }
    // Someone may have signed out while we were reading. Their data must not come back.
    if (await this.token() !== token) return;
    await this.store.set('cache', next);
    await this.store.set('clock', { syncedAt: this.now(), offset } satisfies Clock);
    if (await this.token() !== token) await this.wipe();
  }

  /** Decides what to do with each saved choice, now that we have looked. Returns whether anything was sent. */
  private async settle(token: string): Promise<boolean> {
    const plans = new Map((await this.cache()).plans.map((p) => [p.id, p]));
    const todo = (await this.intents()).filter((i) => UNSETTLED.includes(i.state)).sort((a, b) => Number(a.action === 'accept') - Number(b.action === 'accept') || a.order - b.order);
    let sent = false;
    for (const i of todo) {
      const fate = judge(i, plans.get(i.planId));
      if (fate !== 'SEND') { await this.mark(i, fate.state, fate.reason); continue; }
      if (await this.token() !== token) return sent;
      await this.mark(i, 'SENDING');
      this.inFlight.add(i.id);
      let r: Reply;
      try {
        r = await this.send({ method: 'POST', path: `/plans/${i.planId}/decisions`, token, headers: { 'idempotency-key': i.id, 'if-match': `"${i.version}"` }, body: { decision: i.action, planDigest: i.digest, seenRunRevision: i.runRevision } });
      } catch (e) { await this.mark(i, 'UNKNOWN'); throw e; } finally { this.inFlight.delete(i.id); }
      sent = true;
      const code = codeOf(r);
      if (r.status === 200) await this.mark(i, 'ACKNOWLEDGED');
      else if (r.status === 401) throw new SignedOut();
      else if (r.status >= 500) await this.mark(i, 'UNKNOWN');
      else if (TRY_LATER.includes(code)) await this.mark(i.action === 'accept' && i.state !== 'NOT_SENT' ? { ...i, mayStand: true } : i, 'NOT_SENT');
      else await this.mark(i, 'REFUSED', code);
    }
    return sent;
  }

  // --- Storage ---
  private cache = async (): Promise<Cache> => ((await this.store.get('cache')) as Cache | undefined) ?? EMPTY;
  private async intents(): Promise<Intent[]> {
    const all: Intent[] = [];
    for (const k of (await this.store.keys()).filter((x) => x.startsWith('intent:'))) { const i = (await this.store.get(k)) as Intent | undefined; if (i) all.push(i.state === 'SENDING' && !this.inFlight.has(i.id) ? { ...i, state: 'UNKNOWN' } : i); }
    return all.sort((a, b) => a.order - b.order);
  }
  /** Updates a choice only if it is still wanted: the rider may have replaced it meanwhile. */
  private async mark(i: Intent, state: IntentState, reason?: string): Promise<void> {
    const key = `intent:${i.id}`;
    if (await this.store.get(key)) await this.store.set(key, { ...i, state, ...(reason !== undefined && { reason }) } satisfies Intent);
  }
}

/** The phrase works only between the people in one handover, so it is not left lying on a phone. */
const withoutPhrase = (p: PlanCopy): PlanCopy => { const h = p['handover'] as Handover | undefined; return h ? { ...p, handover: { myReport: h.myReport, by: h.by } } : p; };
const codeOf = (r: Reply): string => { const b = r.body as { code?: unknown } | null; return typeof b?.code === 'string' ? b.code : 'UNKNOWN'; };

/** The heart of safe replay: what a saved choice is worth against the plan as it is now. */
function judge(i: Intent, p: PlanCopy | undefined): 'SEND' | { readonly state: IntentState; readonly reason?: string } {
  const accept = i.action === 'accept';
  if (!p || p.state === 'ENDED') return accept ? { state: 'REFUSED', reason: p?.reason === 'TIME_ENDED' ? 'EXPIRED' : 'ENDED' } : { state: 'ACKNOWLEDGED' };
  if (p.version !== i.version || p.digest !== i.digest) return { state: 'REFUSED', reason: 'PLAN_CHANGED' };
  if (!accept) return LIVE.includes(p.state) || p.state === 'HANDOVER_PENDING' ? 'SEND' : { state: 'ACKNOWLEDGED' };
  if (p.myDecision === 'ACCEPTED') return { state: 'ACKNOWLEDGED' };
  if (p.runRevision !== i.runRevision) return { state: 'REFUSED', reason: 'LOOK_AGAIN' };
  return OPEN.includes(p.state) ? 'SEND' : { state: 'REFUSED', reason: 'ENDED' };
}
