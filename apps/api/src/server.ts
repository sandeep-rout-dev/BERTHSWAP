/** Starts the demo server on this computer only. */
import pg from 'pg';
import { buildApp, loadSite, migrate } from './index.ts';
import { startLocalPostgres } from './local-postgres.ts';

const own = process.env['DATABASE_URL'], hosted = process.env['HOSTED'] === 'yes';
// A hosted server is reachable by anyone, so it must never fall back to the practice database and its known password.
if (hosted && !own) throw new Error('HOSTED=yes needs DATABASE_URL.');
const local = own ? null : await startLocalPostgres('dev');
const db = new pg.Pool({ connectionString: own ?? local!.url, max: 10 });
// Without this, a database that restarts would take the whole server down with it. The next request simply connects again.
db.on('error', () => process.stderr.write('The database closed a connection.\n'));
await migrate(db);
const site = await loadSite();
const app = buildApp({ db, now: () => new Date(), site, hosted });
const address = await app.listen({ host: process.env['HOST'] ?? (hosted ? '0.0.0.0' : '127.0.0.1'), port: Number(process.env['PORT'] ?? 4310) });
console.log(`SIMULATION: made-up trains and riders. Not a railway service.\n${hosted ? `Hosted. HTTPS must be added in front of ${address}.` : site.has('/') ? `Website: ${address}\nPractice control room: ${address}/control` : `Server only: ${address}/v1/health. Run "npm start" for the website.`}\nPress Ctrl+C to stop.`);
const timer = setInterval(() => { app.sweep().catch(() => process.stderr.write('Housekeeping failed; it will be tried again.\n')); }, 30_000);
let stopping = false;
const stop = async () => { if (stopping) return; stopping = true; clearInterval(timer); await app.close(); await db.end(); await local?.stop(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
