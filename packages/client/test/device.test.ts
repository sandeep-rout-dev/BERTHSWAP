import { beforeEach, describe, expect, test } from 'vitest';
import { Device, MemoryStore, WORDS, type Reply, type Send } from '../src/index.ts';

const PLAN = { id: 'p1', version: 3, digest: 'd3', state: 'PROPOSED', runRevision: 1, myDecision: null as string | null, ready: false, expiresAt: '2027-01-10T09:00:00.000Z', view: { from: { berth: 1 }, to: { berth: 2 } } };
/** A pretend server whose answers the test sets. */
function setup() {
  const s = { extra: null as any, plan: { ...PLAN } as any, now: Date.parse('2027-01-10T08:00:00Z'), device: Date.parse('2027-01-10T08:00:00Z'), sent: [] as any[], fail: null as null | 'before' | 'after', reply: null as Reply | null, refresh: false, events: [] as any[], cursor: 5, status: 200 };
  const send: Send = async (r) => {
    if (s.fail === 'before') throw new Error('network');
    const ok = (body: unknown): Reply => ({ status: 200, body, serverTime: s.now });
    if (r.method === 'GET') {
      if (s.status !== 200) return { status: s.status, body: { code: 'UNAUTHENTICATED' }, serverTime: s.now };
      if (r.path === '/me/journeys') return ok({ journeys: [{ journeyId: 'alloc-1' }] });
      if (r.path.startsWith('/journeys/')) return ok({ ticket: { berth: 1 }, agreed: [{ berth: 1 }] });
      if (r.path === '/plans') return ok({ plans: [s.plan, s.extra].filter(Boolean).map((p) => ({ id: p.id, version: p.version })) });
      if (r.path.startsWith('/plans/')) return ok(structuredClone(r.path.endsWith('p2') ? s.extra : s.plan));
      if (r.path.startsWith('/events')) return ok({ events: s.events, cursor: s.cursor, refresh: s.refresh });
      return ok({ items: [], requests: [] });
    }
    s.sent.push(structuredClone(r));
    const answer = s.reply ?? ok({ state: 'PARTIALLY_ACCEPTED', committed: false });
    if (answer.status === 200 && (r.body as any)?.decision === 'accept') s.plan.myDecision = 'ACCEPTED';
    if (answer.status === 200 && ['decline', 'withdraw'].includes((r.body as any)?.decision)) s.plan = { id: 'p1', version: s.plan.version, state: 'ENDED', reason: 'NO_LONGER_AVAILABLE' };
    if (s.fail === 'after') throw new Error('network');
    return answer;
  };
  const store = new MemoryStore();
  const open = () => new Device({ store, send, now: () => s.device, newId: (() => { let n = 0; return () => `intent-key-${Date.now()}-${n++}`; })() });
  return { s, store, open };
}
let t: ReturnType<typeof setup>, d: Device;
beforeEach(async () => { t = setup(); d = t.open(); await d.signIn('token-1'); await d.sync(); });
const pending = async () => (await d.view()).pending;

describe('reading without a connection', () => {
  test('keeps the last information and says how old it is', async () => {
    t.s.fail = 'before'; t.s.device += 7 * 60_000; await d.sync();
    const v = await d.view(); expect(v).toMatchObject({ online: false, ageMinutes: 7 }); expect(v.plans[0]).toMatchObject({ id: 'p1' }); expect(v.journeys[0]!.ticket).toEqual({ berth: 1 });
  });
  test('survives closing and reopening the app', async () => { t.s.fail = 'before'; d = t.open(); const v = await d.view(); expect(v.signedIn).toBe(true); expect(v.plans).toHaveLength(1); });
  test('a refresh that breaks half way changes nothing', async () => {
    const before = await d.view(); let n = 0; const real = (d as any).send; (d as any).send = async (r: any) => { if (++n > 3) throw new Error('network'); return real(r); };
    t.s.events = [{ id: 6 }]; t.s.plan.version = 4; await d.sync(); expect((await d.view()).plans).toEqual(before.plans);
  });
  test('uses the server’s clock for deadlines, even when the phone’s clock is wrong', async () => {
    t.s.device -= 20 * 60_000; await d.sync(); expect((await d.view()).plans[0]!.minutesLeft).toBe(60); expect((await d.view()).serverNow).toBe(t.s.now);
    t.s.fail = 'before'; t.s.device += 61 * 60_000; expect((await d.view()).plans[0]).toMatchObject({ minutesLeft: 0, canAccept: false });
    expect(await d.decide('p1', 'accept')).toEqual({ ok: false, why: 'EXPIRED' });
  });
});

describe('deciding without a connection', () => {
  test('an offline acceptance is saved, and never called agreed', async () => {
    t.s.fail = 'before'; await d.sync(); expect(await d.decide('p1', 'accept')).toMatchObject({ ok: true });
    const [p] = await pending(); expect(p).toMatchObject({ action: 'accept', state: 'NOT_SENT', label: 'SAVED_NOT_SENT' });
    for (const w of [WORDS.SAVED_NOT_SENT, WORDS.CHECKING]) expect(w.en).not.toMatch(/\b(accepted|agreed)\b(?! yet)/i);
    expect(t.s.sent).toEqual([]);
  });
  test('it is sent once the connection returns, after a fresh look at the plan', async () => {
    t.s.fail = 'before'; await d.decide('p1', 'accept'); t.s.fail = null; await d.sync();
    expect(t.s.sent).toHaveLength(1); expect(t.s.sent[0]).toMatchObject({ body: { decision: 'accept', planDigest: 'd3', seenRunRevision: 1 }, headers: { 'if-match': '"3"' } }); expect((await pending())[0]!.state).toBe('ACKNOWLEDGED');
  });
  test('D08: acceptance of version 3 is never sent for version 4', async () => {
    t.s.fail = 'before'; await d.decide('p1', 'accept'); t.s.fail = null; t.s.plan = { ...PLAN, version: 4, digest: 'd4' }; await d.sync();
    expect(t.s.sent).toEqual([]); expect((await pending())[0]).toMatchObject({ state: 'REFUSED', reason: 'PLAN_CHANGED' }); expect((await d.view()).plans[0]).toMatchObject({ version: 4, canAccept: true });
  });
  test.each([['the plan ended', { state: 'ENDED', reason: 'NO_LONGER_AVAILABLE' }, 'ENDED'], ['its time ran out', { state: 'ENDED', reason: 'TIME_ENDED' }, 'EXPIRED'], ['the train changed', { runRevision: 2 }, 'LOOK_AGAIN']])('nothing is sent when %s', async (_n, over, reason) => {
    t.s.fail = 'before'; await d.decide('p1', 'accept'); t.s.fail = null; Object.assign(t.s.plan, over); await d.sync(); expect(t.s.sent).toEqual([]); expect((await pending())[0]).toMatchObject({ state: 'REFUSED', reason });
  });
  test('changing your mind before anything was sent sends nothing at all', async () => {
    t.s.fail = 'before'; await d.decide('p1', 'accept'); expect(await d.decide('p1', 'withdraw')).toMatchObject({ ok: true }); t.s.fail = null; await d.sync(); expect(t.s.sent).toEqual([]); expect(await pending()).toEqual([]);
  });
  test('declining offline replaces an unsent acceptance', async () => { t.s.fail = 'before'; await d.decide('p1', 'accept'); await d.decide('p1', 'decline'); t.s.fail = null; await d.sync(); expect(t.s.sent.map((x) => x.body.decision)).toEqual(['decline']); });
  test('pressing accept twice makes one intent', async () => { t.s.fail = 'before'; await d.decide('p1', 'accept'); await d.decide('p1', 'accept'); expect(await pending()).toHaveLength(1); });
  test('readiness cannot be saved for later', async () => { t.s.plan.state = 'READY_CHECK'; await d.sync(); t.s.fail = 'before'; expect(await d.ready('p1')).toEqual({ ok: false, why: 'NEEDS_CONNECTION' }); expect(await pending()).toEqual([]); });
});

describe('when the answer is lost', () => {
  test('it says it is unknown, looks first, and does not send again if the server has it', async () => {
    t.s.fail = 'after'; await d.decide('p1', 'accept'); expect((await pending())[0]).toMatchObject({ state: 'UNKNOWN', label: 'CHECKING' });
    t.s.fail = null; await d.sync(); expect(t.s.sent).toHaveLength(1); expect((await pending())[0]!.state).toBe('ACKNOWLEDGED');
  });
  test('if the server does not have it, the same key is used again', async () => {
    t.s.fail = 'after'; await d.decide('p1', 'accept'); t.s.plan.myDecision = null; t.s.fail = null; await d.sync();
    expect(t.s.sent).toHaveLength(2); expect(t.s.sent[1].headers['idempotency-key']).toBe(t.s.sent[0].headers['idempotency-key']);
  });
  test('F123: cancelling goes first, and the doubtful acceptance is never sent again', async () => {
    t.s.fail = 'after'; await d.decide('p1', 'accept'); t.s.fail = 'before'; await d.decide('p1', 'withdraw');
    t.s.plan.myDecision = null; t.s.fail = null; await d.sync(); expect(t.s.sent.map((x) => x.body.decision)).toEqual(['accept', 'withdraw']);
  });
  test('a withdrawal is not promised until the server answers', async () => { t.s.plan.myDecision = 'ACCEPTED'; await d.sync(); t.s.fail = 'before'; await d.decide('p1', 'withdraw'); expect((await pending())[0]!.label).toBe('CANCEL_NOT_SENT'); expect(WORDS.CANCEL_NOT_SENT.en).toMatch(/not reached/i); });
  test('closing the app while sending is treated as unknown, not as unsent', async () => {
    t.s.fail = 'before'; await d.decide('p1', 'accept'); const key = (await t.store.keys()).find((k) => k.includes('intent'))!; await t.store.set(key, { ...(await t.store.get(key)) as object, state: 'SENDING' });
    d = t.open(); expect((await pending())[0]!.state).toBe('UNKNOWN');
  });
});

describe('awkward timing', () => {
  /** Holds back the first request that matches until `release` is called. */
  const hold = (match: (r: any) => boolean) => { let release = () => {}, reached = () => {}; const gate = new Promise<void>((r) => { release = r; }), at = new Promise<void>((r) => { reached = r; }); let used = false; const real = (d as any).send; (d as any).send = async (r: any) => { if (!used && match(r)) { used = true; reached(); await gate; } return real(r); }; return { release: () => release(), at }; };
  test('with two plans, the cancellation goes before the acceptance even if it was chosen later', async () => {
    t.s.extra = { ...PLAN, id: 'p2', digest: 'x2', myDecision: 'ACCEPTED' }; t.s.refresh = true; await d.sync(); t.s.fail = 'before'; await d.decide('p1', 'accept'); t.s.device += 1000; await d.decide('p2', 'withdraw'); t.s.fail = null; await d.sync();
    expect(t.s.sent.map((x) => [x.path.split('/')[2], x.body.decision])).toEqual([['p2', 'withdraw'], ['p1', 'accept']]);
  });
  test('accepting is not possible while a cancellation is in doubt', async () => { t.s.plan.myDecision = 'ACCEPTED'; await d.sync(true); t.s.fail = 'after'; await d.decide('p1', 'withdraw'); expect((await pending())[0]!.state).toBe('UNKNOWN'); expect(await d.decide('p1', 'accept')).toEqual({ ok: false, why: 'CHECKING' }); });
  test('changing your mind while the acceptance is being sent leaves only the cancellation', async () => {
    const g = hold((r) => r.body?.decision === 'accept'); const accepting = d.decide('p1', 'accept'); await g.at; const cancelling = d.decide('p1', 'withdraw'); await new Promise((r) => setTimeout(r, 5)); g.release(); await accepting; await cancelling;
    expect((await pending()).map((p) => p.action)).toEqual(['withdraw']); expect(t.s.sent.at(-1).body.decision).toBe('withdraw');
  });
  test('a slow read for one person neither shows up for the next nor signs them out', async () => {
    t.s.refresh = true; const g = hold((r) => r.path === '/plans'); const slow = d.sync(); await g.at; await d.signIn('token-2'); g.release(); await slow;
    const v = await d.view(); expect(v).toMatchObject({ signedIn: true, plans: [], journeys: [] }); expect(await t.store.get('session')).toBe('token-2');
  });
  test('a sync begun by one person never sends the next person’s choices', async () => {
    t.s.fail = 'before'; await d.decide('p1', 'accept'); t.s.fail = null; const saved = await t.store.get((await t.store.keys()).find((k) => k.startsWith('intent:'))!);
    const g = hold((r) => r.path === '/requests'); const slow = d.sync(); await g.at; await d.signIn('token-2'); await t.store.set('cache', { journeys: [], plans: [t.s.plan], inbox: [], requests: [], cursor: 5 }); await t.store.set('intent:next', { ...(saved as object), id: 'next' }); g.release(); await slow;
    expect(t.s.sent).toEqual([]);
  });
});

describe('answers from the server', () => {
  const refuse = (status: number, code: string) => { t.s.reply = { status, body: { code }, serverTime: t.s.now }; };
  test('a refusal is final and shown', async () => { refuse(409, 'PLAN_CHANGED'); await d.decide('p1', 'accept'); expect((await pending())[0]).toMatchObject({ state: 'REFUSED', reason: 'PLAN_CHANGED' }); t.s.reply = null; await d.sync(); expect(t.s.sent).toHaveLength(1); });
  test.each([[429, 'RATE_LIMITED'], [409, 'RUN_FROZEN']])('%s %s waits and tries again later', async (status, code) => { refuse(status, code); await d.decide('p1', 'accept'); expect((await pending())[0]!.state).toBe('NOT_SENT'); t.s.reply = null; await d.sync(); expect((await pending())[0]!.state).toBe('ACKNOWLEDGED'); });
  test('a server fault is unknown, not a refusal', async () => { refuse(500, 'INTERNAL'); await d.decide('p1', 'accept'); expect((await pending())[0]!.state).toBe('UNKNOWN'); });
  test('losing access removes private data and unsent actions', async () => {
    t.s.fail = 'before'; await d.decide('p1', 'accept'); t.s.fail = null; t.s.status = 401; await d.sync();
    expect(await d.view()).toMatchObject({ signedIn: false, plans: [], journeys: [], pending: [] }); expect(t.s.sent).toEqual([]); expect(await t.store.keys()).toEqual([]);
  });
});

describe('sharing a phone, and saving data', () => {
  test('signing out clears everything even with no connection', async () => { t.s.fail = 'before'; await d.decide('p1', 'accept'); await d.signOut(); expect(await t.store.keys()).toEqual([]); expect((await d.view()).signedIn).toBe(false); });
  test('actions saved by one person are never sent for the next', async () => { t.s.fail = 'before'; await d.decide('p1', 'accept'); await d.signIn('token-2'); t.s.fail = null; await d.sync(); expect(t.s.sent).toEqual([]); });
  test('a slow refresh cannot bring back data after sign-out', async () => {
    let release = () => {}; const gate = new Promise<void>((r) => { release = r; }); const real = (d as any).send; (d as any).send = async (r: any) => { await gate; return real(r); };
    t.s.events = [{ id: 9 }]; const s = d.sync(); await new Promise((r) => setTimeout(r, 5)); const out = d.signOut(); release(); await s; await out; expect(await t.store.keys()).toEqual([]);
  });
  test('when nothing happened, checking costs one small request', async () => { const paths: string[] = []; const real = (d as any).send; (d as any).send = (r: any) => { paths.push(r.path); return real(r); }; await d.sync(); expect(paths).toEqual(['/events?after=5']); });
  test('an event gap forces a full refresh', async () => { const paths: string[] = []; const real = (d as any).send; (d as any).send = (r: any) => { paths.push(r.path); return real(r); }; t.s.refresh = true; await d.sync(); expect(paths).toContain('/plans/p1'); });
  test('two syncs at once share one', async () => { let n = 0; const real = (d as any).send; (d as any).send = (r: any) => { n++; return real(r); }; await Promise.all([d.sync(), d.sync(), d.sync()]); expect(n).toBe(1); });
  test('it waits longer after each failure, up to a minute, and recovers', async () => {
    t.s.fail = 'before'; const waits = []; for (let i = 0; i < 9; i++) { await d.sync(); waits.push((await d.view()).nextTryMs); }
    expect(waits.slice(0, 3)).toEqual([2000, 4000, 8000]); expect(Math.max(...waits)).toBe(60_000); t.s.fail = null; await d.sync(); expect((await d.view()).nextTryMs).toBe(15_000);
  });
});
