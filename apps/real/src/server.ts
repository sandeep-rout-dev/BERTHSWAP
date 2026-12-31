/** Real trips. On this computer by default; at a public address only as a private trial, and only when nothing is missing. */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { loadSite, migrate, startLocalPostgres } from '@berthswap/api/shared';
import { buildReal } from './app.ts';
import { brevo, type Mail } from './mail.ts';
import { readSettings } from './settings.ts';

const settings = process.env['HOSTED'] ? readSettings(process.env) : null;
if (settings && !settings.ok) { console.error(`This may not start at a public address yet. Missing or wrong:\n  ${settings.missing.join('\n  ')}`); process.exit(1); }
const h = settings?.ok ? settings.value : null, keyFile = fileURLToPath(new URL('../local.key', import.meta.url));
if (!h && !existsSync(keyFile)) writeFileSync(keyFile, randomBytes(32).toString('hex'), { mode: 0o600 });
const local = h ? null : await startLocalPostgres('real');
if (local) { const admin = new pg.Client(local.url); await admin.connect(); if (!(await admin.query("select 1 from pg_database where datname='real_trips'")).rowCount) await admin.query('create database real_trips'); await admin.end(); }
const db = new pg.Pool({ connectionString: h ? h.database : local!.url.replace(/\/postgres$/, '/real_trips'), max: 10 });
db.on('error', () => process.stderr.write('The database closed a connection.\n'));
await migrate(db, new URL('../migrations/', import.meta.url));
const show: Mail = async (to, subject, text) => { console.log(`\n--- E-mail to ${to} (not really sent) ---\n${subject}\n${text}\n---`); };
const app = buildReal({ db, now: () => new Date(), key: h ? h.key : readFileSync(keyFile, 'utf8').trim(), site: await loadSite(fileURLToPath(new URL('../web/dist/', import.meta.url))), mail: h ? brevo({ apiKey: h.brevoKey, from: h.from }) : show, ...(h && { hosted: { proxies: h.proxies }, invited: true, address: h.address, contact: h.contact }) });
const address = await app.listen({ host: h ? process.env['HOST'] ?? '0.0.0.0' : '127.0.0.1', port: h ? h.port : Number(process.env['PORT'] ?? 4320) });
console.log(h ? 'BerthSwap private trial. New people need an invitation. Not a railway service.' : `BerthSwap, real trips: ${address}\nNot a railway service. Only this computer can open it. E-mails appear here.\nPress Ctrl+C to stop.`);
let sweeping = false, stopping = false;
const timer = setInterval(() => { if (sweeping) return; sweeping = true; app.sweep().catch(() => process.stderr.write('Housekeeping failed; it will be tried again.\n')).finally(() => { sweeping = false; }); }, 15_000);
const stop = async () => { if (stopping) return; stopping = true; clearInterval(timer); await app.close(); await db.end(); await local?.stop(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
