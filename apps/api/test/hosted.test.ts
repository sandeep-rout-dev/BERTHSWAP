import { randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, expect, inject, test, vi } from 'vitest';
import { MOST_DEMOS, buildApp, loadSite, migrate, type App } from '../src/index.ts';

const name = `t_${randomUUID().replaceAll('-', '')}`, url = inject('pgUrl'); let app: App, db: pg.Pool;
beforeAll(async () => { const a = new pg.Client(url); await a.connect(); await a.query(`create database ${name}`); await a.end(); db = new pg.Pool({ connectionString: url.replace(/\/postgres$/, `/${name}`) }); await migrate(db); app = buildApp({ db, now: () => new Date(), site: await loadSite(), hosted: true }); });
afterAll(async () => { await app.close(); await db.end(); const a = new pg.Client(url); await a.connect(); await a.query(`drop database ${name} with (force)`); await a.end(); });
const make = (from: string) => app.inject({ method: 'POST', url: '/v1/demo/sessions', payload: { case: 'D01' }, headers: { 'x-forwarded-for': from } });

test('browsers are told to stay on HTTPS, for pages and for answers', async () => { for (const u of ['/', '/v1/health']) expect((await app.inject({ method: 'GET', url: u })).headers['strict-transport-security']).toContain('max-age='); });
test('one visitor cannot use up the demos of the others, nor pretend to be many by inventing addresses', async () => {
  const got = []; for (let i = 0; i < 12; i++) got.push((await make('203.0.113.7')).statusCode); expect(got.filter((x) => x === 201)).toHaveLength(10); expect(got.at(-1)).toBe(429); expect((await make('203.0.113.8')).statusCode).toBe(201);
  // Only the last address was added by the hosting service. Anything before it came from the visitor and is not believed.
  expect((await make('198.51.100.1, 203.0.113.7')).statusCode).toBe(429);
});
test('there is a limit to how many demos can exist at all', async () => { await db.query('insert into runs (id, seed, revision, policy, created_at, last_active_at, ends_at) select gen_random_uuid(), $1, 1, $2, now(), now(), now() from generate_series(1, $3::int)', ['fill', {}, MOST_DEMOS]); expect((await make('203.0.113.99')).statusCode).toBe(429); });
test('a hosted server refuses to start on the practice database', () => { const { DATABASE_URL: _d, ...env } = process.env, r = spawnSync(process.execPath, [fileURLToPath(new URL('../src/server.ts', import.meta.url))], { env: { ...env, HOSTED: 'yes' }, encoding: 'utf8', timeout: 20_000 }); expect(r.status).not.toBe(0); expect(r.stderr).toContain('needs DATABASE_URL'); });
test('the real hosted server starts, and carries on after its database drops every connection', async () => {
  // Its own database, so that cutting the connections disturbs no other test here.
  const own = `${name}_live`, a = new pg.Client(url); await a.connect(); await a.query(`create database ${own}`);
  const child = spawn(process.execPath, [fileURLToPath(new URL('../src/server.ts', import.meta.url))], { env: { ...process.env, HOSTED: 'yes', HOST: '127.0.0.1', PORT: '0', DATABASE_URL: url.replace(/\/postgres$/, `/${own}`) } }); let said = ''; child.stdout.on('data', (d) => { said += d; }); child.stderr.on('data', (d) => { said += d; });
  try {
    await vi.waitFor(() => expect(said).toMatch(/127\.0\.0\.1:\d+/), 20_000); const at = said.match(/http:\/\/127\.0\.0\.1:\d+/)![0], look = async () => (await fetch(`${at}/v1/health`)).status;
    expect(await look()).toBe(200); expect(said).toContain('SIMULATION'); expect(said).toContain('HTTPS must be added');
    expect((await a.query('select pg_terminate_backend(pid) from pg_stat_activity where datname = $1', [own])).rowCount).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 500)); expect(child.exitCode, said).toBeNull(); expect(await look()).toBe(200);
  } finally { if (child.exitCode === null) { const gone = new Promise((r) => child.once('exit', r)); child.kill(); await gone; } await a.query(`drop database ${own} with (force)`); await a.end(); }
}, 40_000);
