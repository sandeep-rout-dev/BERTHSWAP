/** Starts the demo server on this computer only. */
import pg from 'pg';
import { buildApp, migrate } from './index.ts';
import { startLocalPostgres } from './local-postgres.ts';

const own = process.env['DATABASE_URL'];
const local = own ? null : await startLocalPostgres('dev');
const db = new pg.Pool({ connectionString: own ?? local!.url, max: 10 });
await migrate(db);
const app = buildApp({ db, now: () => new Date() });
const address = await app.listen({ host: '127.0.0.1', port: Number(process.env['PORT'] ?? 4310) });
console.log(`SIMULATION: made-up trains and riders. Not a railway service.\nServer ready at ${address}/v1/health. Press Ctrl+C to stop.`);
const timer = setInterval(() => { app.sweep().catch(() => process.stderr.write('Housekeeping failed; it will be tried again.\n')); }, 30_000);
let stopping = false;
const stop = async () => { if (stopping) return; stopping = true; clearInterval(timer); await app.close(); await db.end(); await local?.stop(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
