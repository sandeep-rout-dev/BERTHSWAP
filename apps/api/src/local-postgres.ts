import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';

const USER = 'postgres';
/** Not a secret: this server listens only on this computer and holds only made-up data. */
const PASSWORD = 'local-demo-only';
const urlFor = (port: number) => `postgres://${USER}:${PASSWORD}@127.0.0.1:${port}/postgres`;

const freePort = () => new Promise<number>((done, stop) => {
  const s = createServer();
  s.once('error', stop);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => done(port)); });
});
const answers = async (port: number) => { const c = new pg.Client({ connectionString: urlFor(port), connectionTimeoutMillis: 1500 }); try { await c.connect(); await c.end(); return true; } catch { return false; } };

/**
 * PostgreSQL from this project's node_modules. Nothing is installed on the computer.
 * Its files live in the system's temporary folder, because a syncing folder such as OneDrive would lock them.
 */
export async function startLocalPostgres(name: 'test' | 'dev'): Promise<{ url: string; stop: () => Promise<void> }> {
  const dir = join(tmpdir(), `berthswap-pg18-${name}`);
  const pid = join(dir, 'postmaster.pid');
  if (existsSync(pid)) {
    // One is already running, perhaps from another window. Share it, and leave stopping it to whoever started it.
    const port = Number(readFileSync(pid, 'utf8').split('\n')[3]);
    if (port && await answers(port)) return { url: urlFor(port), stop: async () => {} };
  }
  const port = await freePort();
  // Tests throw their data away, so they need not wait for the disk. The dev database does.
  const flags = name === 'test' ? ['-c', 'fsync=off', '-c', 'synchronous_commit=off', '-c', 'full_page_writes=off'] : [];
  const db = new EmbeddedPostgres({ databaseDir: dir, user: USER, password: PASSWORD, port, persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'listen_addresses=127.0.0.1', '-c', 'max_connections=200', ...flags], onLog: () => {}, onError: () => {} });
  if (!existsSync(join(dir, 'PG_VERSION'))) await db.initialise();
  await db.start();
  return { url: urlFor(port), stop: () => db.stop() };
}
