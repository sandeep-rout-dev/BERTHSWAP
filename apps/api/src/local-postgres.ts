import { execFile, spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import pg from 'pg';

const run = promisify(execFile);
const USER = 'postgres';
/** Not a secret: this server listens only on this computer and holds only made-up data. */
const PASSWORD = 'local-demo-only';
const urlFor = (port: number) => `postgres://${USER}:${PASSWORD}@127.0.0.1:${port}/postgres`;
export const folderFor = (name: string) => join(tmpdir(), `berthswap-pg18-${name}`);

/** PostgreSQL's own programs, from this project's node_modules. */
async function programs(): Promise<{ pg_ctl: string; initdb: string }> {
  const system = process.platform === 'win32' ? 'windows' : process.platform;
  try { return await import(`@embedded-postgres/${system}-${process.arch}`); } catch { throw new Error(`There is no bundled PostgreSQL for ${system}-${process.arch}. Set DATABASE_URL to use your own.`); }
}
const freePort = () => new Promise<number>((done, stop) => {
  const s = createServer();
  s.once('error', stop);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => done(port)); });
});
/** Asks until the database answers. A busy computer can make it slow, which is not the same as nobody being there: `gone` is told apart at once. */
const answers = async (port: number, { seconds, gone = false }: { seconds: number; gone?: boolean }) => {
  for (const end = Date.now() + seconds * 1000; ;) {
    const c = new pg.Client({ connectionString: urlFor(port), connectionTimeoutMillis: 5000 });
    try { await c.connect(); await c.end(); return true; } catch (e) {
      c.end().catch(() => {});
      if ((gone && (e as { code?: string }).code === 'ECONNREFUSED') || Date.now() >= end) return false;
      await new Promise((r) => setTimeout(r, 250));
    }
  }
};
const portOf = (dir: string) => { const pid = join(dir, 'postmaster.pid'); return existsSync(pid) ? Number(readFileSync(pid, 'utf8').split('\n')[3]) : 0; };

/** Asks PostgreSQL to close properly. Killing it can leave a helper process that blocks the next start. */
export async function stopLocalPostgres(name: string): Promise<boolean> {
  const dir = folderFor(name);
  if (!portOf(dir)) return false;
  await run((await programs()).pg_ctl, ['stop', '-D', dir, '-m', 'fast', '-w', '-t', '30'], { windowsHide: true });
  return true;
}

/**
 * Starts PostgreSQL from node_modules. Nothing is installed on the computer.
 * Its files live in the system's temporary folder, because a syncing folder such as OneDrive would lock them.
 */
export async function startLocalPostgres(name: string): Promise<{ url: string; stop: () => Promise<void> }> {
  const dir = folderFor(name);
  // One may already be running, from another window or after a crash. Share it, and leave stopping it to whoever started it.
  const old = portOf(dir);
  if (old && await answers(old, { seconds: 15, gone: true })) return { url: urlFor(old), stop: async () => {} };

  const { pg_ctl, initdb } = await programs();
  if (!existsSync(join(dir, 'PG_VERSION'))) {
    const secret = `${dir}.password`;
    writeFileSync(secret, `${PASSWORD}\n`);
    try { await run(initdb, ['-D', dir, '-U', USER, `--pwfile=${secret}`, '--auth=scram-sha-256', '--encoding=UTF8', '--locale=C'], { windowsHide: true }); } finally { rmSync(secret, { force: true }); }
  }
  const port = await freePort();
  // Tests throw their data away, so they need not wait for the disk. Other databases do.
  const flags = [`-p ${port}`, '-c listen_addresses=127.0.0.1', '-c max_connections=200', ...(name.startsWith('test') ? ['-c fsync=off', '-c synchronous_commit=off', '-c full_page_writes=off'] : [])];
  const log = `${dir}.log`;
  // pg_ctl leaves the server running on its own, so its output must go to a file and not to us.
  const code = await new Promise<number | null>((done) => { spawn(pg_ctl, ['start', '-D', dir, '-l', log, '-w', '-t', '60', '-o', flags.join(' ')], { stdio: 'ignore', windowsHide: true }).on('close', done).on('error', () => done(1)); });
  if (code !== 0 || !await answers(port, { seconds: 45 })) {
    const why = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').slice(-3).join('\n') : 'No log was written.';
    throw new Error(`The local database did not start.\n${why}\nIf an old database process is stuck, restart the computer or delete ${dir}. It holds only made-up data.`);
  }
  return { url: urlFor(port), stop: async () => { await stopLocalPostgres(name); } };
}
