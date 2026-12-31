import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export type Mail = (to: string, subject: string, text: string) => Promise<void>;
const lockKey = (key: string) => createHash('sha256').update(`mailbox:${key}`).digest();
/** Locks an address. The same address looks different every time, and a changed one cannot be opened. */
export function lockAddress(key: string, address: string): string { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', lockKey(key), iv), body = Buffer.concat([c.update(address, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url'); }
export function openAddress(key: string, locked: string): string { const b = Buffer.from(locked, 'base64url'), d = createDecipheriv('aes-256-gcm', lockKey(key), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); }

/** Sends through Brevo's web address, because many hosts block ordinary mail ports. Plain text only: no tracking pictures or links. */
export function brevo({ apiKey, from, fetcher = fetch }: { apiKey: string; from: string; fetcher?: typeof fetch }): Mail {
  return async (to, subject, text) => {
    const r = await fetcher('https://api.brevo.com/v3/smtp/email', { method: 'POST', signal: AbortSignal.timeout(10_000), headers: { 'api-key': apiKey, accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify({ sender: { name: 'BerthSwap', email: from }, to: [{ email: to }], subject, textContent: text }) });
    // The answer may repeat the address, so only the number is reported.
    if (!r.ok) throw new Error(`The mail service answered ${r.status}.`);
  };
}
