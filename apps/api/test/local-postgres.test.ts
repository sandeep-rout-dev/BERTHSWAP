import { existsSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, expect, test } from 'vitest';
import { folderFor, startLocalPostgres, stopLocalPostgres } from '../src/local-postgres.ts';

const name = `test-start-${process.pid}`;
afterAll(async () => { await stopLocalPostgres(name).catch(() => {}); for (const end of ['', '.log']) rmSync(folderFor(name) + end, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); });
const ask = async (url: string, sql: string) => { const c = new pg.Client(url); await c.connect(); try { return (await c.query(sql)).rows; } finally { await c.end(); } };

test('starts, keeps its data, shares a running copy, and starts again after a program that was killed', async () => {
  const one = await startLocalPostgres(name); await ask(one.url, 'create table kept (n int)');
  const shared = await startLocalPostgres(name); expect(shared.url).toBe(one.url); await shared.stop(); expect(await ask(one.url, 'select 1 as x')).toEqual([{ x: 1 }]);
  await one.stop(); await one.stop();
  // Another program starts it and dies without tidying up.
  const src = new URL('../src/local-postgres.ts', import.meta.url).href;
  const dead = spawnSync(process.execPath, ['--input-type=module', '-e', `const m = await import(${JSON.stringify(src)}); await m.startLocalPostgres(${JSON.stringify(name)}); process.kill(process.pid, 'SIGKILL');`], { cwd: fileURLToPath(new URL('..', import.meta.url)), timeout: 60_000 });
  expect(dead.error).toBeUndefined();
  const again = await startLocalPostgres(name); expect(await ask(again.url, 'select * from kept')).toEqual([]);
  expect(await stopLocalPostgres(name)).toBe(true); expect(existsSync(`${folderFor(name)}/postmaster.pid`)).toBe(false);
}, 180_000);
