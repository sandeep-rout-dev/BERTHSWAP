import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { Device, type Reply, type Request, type Store } from '@berthswap/client';

const PREFIX = 'berthswap:', SECRET = 'berthswap.session', web = Platform.OS === 'web';
/** The sign-in key goes into the phone's protected storage; the rest is ordinary app data. Signing out empties both. */
class PhoneStore implements Store {
  async get(key: string) { if (key === 'session' && !web) return (await SecureStore.getItemAsync(SECRET)) ?? undefined; const v = await AsyncStorage.getItem(PREFIX + key); return v === null ? undefined : (JSON.parse(v) as unknown); }
  async set(key: string, value: unknown) { if (key === 'session' && !web) await SecureStore.setItemAsync(SECRET, String(value), { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }); else await AsyncStorage.setItem(PREFIX + key, JSON.stringify(value)); }
  async delete(key: string) { if (key === 'session' && !web) await SecureStore.deleteItemAsync(SECRET); else await AsyncStorage.removeItem(PREFIX + key); }
  async keys() { const all = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX)).map((k) => k.slice(PREFIX.length)); return !web && (await SecureStore.getItemAsync(SECRET)) !== null ? [...all, 'session'] : all; }
}
/** The demo server on the computer this phone is plugged into. The browser test build uses its own address instead. */
export const SERVER = web ? '' : 'http://127.0.0.1:4310';
const WAIT_MS = 10_000;
export async function send({ method, path, token, headers, body }: Request): Promise<Reply> {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), WAIT_MS);
  try {
    const r = await fetch(`${SERVER}/v1${path}`, { method, headers: { ...headers, ...(token && { authorization: `Bearer ${token}` }), ...(body !== undefined && { 'content-type': 'application/json' }) }, ...(body !== undefined && { body: JSON.stringify(body) }), signal: stop.signal });
    const at = Date.parse(r.headers.get('x-server-time') ?? '');
    return { status: r.status, body: (await r.json()) as unknown, ...(Number.isFinite(at) && { serverTime: at }) };
  } finally { clearTimeout(timer); }
}
export const ask = (method: 'GET' | 'POST', path: string, body?: unknown) => send({ method, path, token: null, headers: {}, ...(body !== undefined && { body }) });
export const newId = () => Crypto.randomUUID();
export const store: Store = new PhoneStore();
export const device = new Device({ store, send, now: () => Date.now(), newId });
/** Settings of this phone, not of a person: they stay after signing out. */
export const remember = { get: async (k: string) => AsyncStorage.getItem(`look:${k}`), set: async (k: string, v: string | null) => (v === null ? AsyncStorage.removeItem(`look:${k}`) : AsyncStorage.setItem(`look:${k}`, v)) };
