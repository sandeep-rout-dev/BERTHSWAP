import { beforeEach, describe, expect, test } from 'vitest';
import { Device, MemoryStore, type Reply, type Send } from '../src/index.ts';

function setup() {
  const s = { down: false, loseReply: false, handover: true, reply: null as Reply | null, sent: [] as any[] };
  const send: Send = async (r) => {
    if (s.down) throw new Error('network');
    if (r.method !== 'GET') { s.sent.push(structuredClone(r)); if (s.loseReply) throw new Error('network'); return s.reply ?? { status: 201, body: { caseId: 'c1' } }; }
    const body = r.path === '/me/journeys' ? { journeys: [{ journeyId: 'a1' }] } : r.path.startsWith('/journeys/') ? {} : r.path === '/plans' ? { plans: [{ id: 'p1' }] }
      : r.path.startsWith('/plans/') ? { id: 'p1', version: 1, state: 'HANDOVER_PENDING', ...(s.handover && { handover: { phrase: 'blue kite', code: '1234', myReport: 'UNKNOWN', by: null } }) }
      : r.path.startsWith('/events') ? { events: [], cursor: 1, refresh: false } : { items: [], requests: [], cases: [] };
    return { status: 200, body, serverTime: 1000 };
  };
  const store = new MemoryStore(); let n = 0;
  return { s, store, d: new Device({ store, send, now: () => 1000, newId: () => `key-00000${n++}` }) };
}
let t: ReturnType<typeof setup>;
beforeEach(async () => { t = setup(); await t.d.signIn('token'); await t.d.sync(); });
const everything = async () => JSON.stringify(await Promise.all((await t.store.keys()).map((k) => t.store.get(k))));

describe('The handover card', () => {
  test('its phrase and code are never kept on the device', async () => {
    expect(await everything()).not.toMatch(/blue kite|1234/);
    expect((await t.d.view()).plans[0]).toMatchObject({ handover: { myReport: 'UNKNOWN' } });
  });
  test('it needs a fresh read', async () => {
    expect(await t.d.handover('p1')).toMatchObject({ phrase: 'blue kite', code: '1234' });
    t.s.down = true;
    expect(await t.d.handover('p1')).toBeNull();
    expect((await t.d.view()).online).toBe(false);
  });
});

describe('Actions that need a connection', () => {
  test('are sent once with a key, then everything is read again', async () => {
    expect(await t.d.act('POST', '/watches', { a: 1 })).toEqual({ ok: true, body: { caseId: 'c1' } });
    expect(t.s.sent).toHaveLength(1);
    expect(t.s.sent[0]).toMatchObject({ method: 'POST', path: '/watches', token: 'token', body: { a: 1 }, headers: { 'idempotency-key': expect.stringMatching(/^[\w-]{8,}$/) } });
  });
  test('tell a refusal apart from no answer', async () => {
    t.s.reply = { status: 404, body: { code: 'NOT_AVAILABLE' } };
    expect(await t.d.act('POST', '/x', {})).toMatchObject({ ok: false, why: 'NOT_AVAILABLE' });
    t.s.down = true;
    expect(await t.d.act('POST', '/x', {})).toEqual({ ok: false, why: 'NEEDS_CONNECTION' });
  });
  test('repeating after a lost answer uses the same key, so it can only happen once', async () => {
    t.s.loseReply = true; expect(await t.d.act('POST', '/requests', { b: 1 })).toEqual({ ok: false, why: 'NEEDS_CONNECTION' });
    t.s.loseReply = false; await t.d.act('POST', '/requests', { b: 1 }); await t.d.act('POST', '/requests', { b: 1 });
    const keys = t.s.sent.map((x) => x.headers['idempotency-key']);
    expect(keys[1]).toBe(keys[0]); expect(keys[2]).not.toBe(keys[1]);
  });
  test('reading something extra never signs the rider out by mistake', async () => {
    expect(await t.d.read('/cases')).toMatchObject({ cases: [] });
    t.s.down = true; expect(await t.d.read('/cases')).toBeNull(); expect((await t.d.view()).signedIn).toBe(true);
  });
});

describe('Asking for help', () => {
  test('is kept on the device without a connection, then sent once', async () => {
    t.s.down = true; await t.d.help({ kind: 'SAFETY', text: 'Please call' });
    expect((await t.d.view()).help).toMatchObject([{ kind: 'SAFETY', state: 'SAVED' }]);
    t.s.down = false; await t.d.sync(); await t.d.sync();
    expect(t.s.sent.filter((x) => x.path === '/reports')).toHaveLength(1);
    expect((await t.d.view()).help).toEqual([]);
  });
  test('a lost answer is repeated with the same key', async () => {
    t.s.loseReply = true; await t.d.help({ kind: 'OTHER', text: 'x' }); t.s.loseReply = false; await t.d.sync();
    const keys = t.s.sent.map((x) => x.headers['idempotency-key']); expect(keys).toHaveLength(2); expect(keys[1]).toBe(keys[0]);
  });
  test('a refused report stays visible instead of disappearing', async () => {
    t.s.reply = { status: 429, body: { code: 'RATE_LIMITED' } }; await t.d.help({ kind: 'OTHER', text: 'x' });
    expect((await t.d.view()).help).toMatchObject([{ state: 'SAVED' }]);
    t.s.reply = { status: 400, body: { code: 'BAD_REQUEST' } }; await t.d.sync();
    expect((await t.d.view()).help).toMatchObject([{ state: 'REFUSED' }]);
  });
  test('signing out removes it', async () => { t.s.down = true; await t.d.help({ kind: 'OTHER', text: 'secret words' }); await t.d.signOut(); expect(await everything()).not.toContain('secret words'); });
});
