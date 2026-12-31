/** Real trips, on this computer only. A public address is refused until the owner approves that step. */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { loadSite, migrate, startLocalPostgres } from '@berthswap/api/shared';
import { buildReal } from './app.ts';

if (process.env['HOSTED'] || process.env['HOST']) throw new Error('Real trips may not be put online yet. See docs/REAL_TRIPS.md.');
const keyFile = fileURLToPath(new URL('../local.key', import.meta.url));
if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(32).toString('hex'), { mode: 0o600 });
const local = await startLocalPostgres('real'), admin = new pg.Client(local.url);
await admin.connect(); if (!(await admin.query("select 1 from pg_database where datname='real_trips'")).rowCount) await admin.query('create database real_trips'); await admin.end();
const db = new pg.Pool({ connectionString: local.url.replace(/\/postgres$/, '/real_trips'), max: 10 });
db.on('error', () => process.stderr.write('The database closed a connection.\n'));
await migrate(db, new URL('../migrations/', import.meta.url));
const site = await loadSite(fileURLToPath(new URL('../web/dist/', import.meta.url)));
const app = buildReal({ db, now: () => new Date(), key: readFileSync(keyFile, 'utf8').trim(), site, send: async (email, code) => { console.log(`\nSign-in code for ${email}: ${code}\n(No e-mail is sent yet. The code appears only here.)`); } });
const address = await app.listen({ host: '127.0.0.1', port: Number(process.env['PORT'] ?? 4320) });
console.log(`BerthSwap, real trips: ${address}\nNot a railway service. Only this computer can open it.\nPress Ctrl+C to stop.`);
const timer = setInterval(() => { app.sweep().catch(() => process.stderr.write('Housekeeping failed; it will be tried again.\n')); }, 30_000);
let stopping = false;
const stop = async () => { if (stopping) return; stopping = true; clearInterval(timer); await app.close(); await db.end(); await local.stop(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
