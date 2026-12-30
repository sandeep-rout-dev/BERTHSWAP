import { Device, type Reply, type Request, type Store } from '@berthswap/client';

/** The device's own storage. Everything in it is removed when the rider signs out. */
class BrowserStore implements Store {
  private open = new Promise<IDBDatabase>((yes, no) => { const r = indexedDB.open('berthswap', 1); r.onupgradeneeded = () => r.result.createObjectStore('all'); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
  private async run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const t = (await this.open).transaction('all', mode), r = work(t.objectStore('all'));
    return new Promise((yes, no) => { t.oncomplete = () => yes(r.result); t.onabort = t.onerror = () => no(t.error); });
  }
  get = (key: string) => this.run('readonly', (s) => s.get(key));
  set = async (key: string, value: unknown) => { await this.run('readwrite', (s) => s.put(value, key)); };
  delete = async (key: string) => { await this.run('readwrite', (s) => s.delete(key)); };
  keys = async () => (await this.run('readonly', (s) => s.getAllKeys())).map(String);
}

const WAIT_MS = 10_000;
/** Rejects when no answer came in time, which never tells us whether the request arrived. */
export async function send({ method, path, token, headers, body }: Request): Promise<Reply> {
  const r = await fetch(`/v1${path}`, { method, headers: { ...headers, ...(token && { authorization: `Bearer ${token}` }), ...(body !== undefined && { 'content-type': 'application/json' }) }, ...(body !== undefined && { body: JSON.stringify(body) }), signal: AbortSignal.timeout(WAIT_MS), credentials: 'omit', cache: 'no-store' });
  const at = Date.parse(r.headers.get('x-server-time') ?? '');
  return { status: r.status, body: await r.json(), ...(Number.isFinite(at) && { serverTime: at }) };
}
export const ask = (method: 'GET' | 'POST', path: string, body?: unknown) => send({ method, path, token: null, headers: {}, ...(body !== undefined && { body }) });

export const store: Store = new BrowserStore();
export const device = new Device({ store, send, now: () => Date.now(), newId: () => crypto.randomUUID() });
