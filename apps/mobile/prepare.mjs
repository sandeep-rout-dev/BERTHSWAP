// Copies the phone app and the packages it shares to a short path outside any synced folder, and installs it there.
// OneDrive marks files in a way the phone build tools cannot read, and Android builds fail on long Windows paths.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url)), here = join(root, 'apps/mobile');
export const folder = join(tmpdir(), 'bs-phone'), app = join(folder, 'apps/mobile');
export function run(command, args, options = {}) {
  const r = spawnSync(command, args, { cwd: app, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, NODE_ENV: 'production', EXPO_NO_TELEMETRY: '1', CI: '1' }, ...options });
  if (r.status !== 0) throw new Error(`${args.join(' ').slice(-80)} failed.\n${`${r.stdout ?? ''}${r.stderr ?? ''}${r.error ?? ''}`.slice(-4000)}`);
  return r.stdout ?? '';
}
const npm = (...args) => run(process.execPath, [join(process.execPath, '../node_modules/npm/bin/npm-cli.js'), ...args], { env: { ...process.env, NODE_ENV: 'development' } });

export function prepare() {
  for (const part of ['packages', 'fixtures']) { rmSync(join(folder, part), { recursive: true, force: true }); cpSync(join(root, part), join(folder, part), { recursive: true, filter: (p) => !/[\\/](node_modules|test)([\\/]|$)/.test(p) }); }
  mkdirSync(app, { recursive: true });
  // Only the app's own files are replaced. The install and the Android project stay, so the next build is quick.
  const own = readdirSync(here).filter((n) => !['node_modules', 'dist', '.expo', 'android', 'ios'].includes(n));
  for (const n of own) { rmSync(join(app, n), { recursive: true, force: true }); cpSync(join(here, n), join(app, n), { recursive: true }); }
  cpSync(join(root, 'tsconfig.json'), join(folder, 'tsconfig.json'));
  const mark = join(app, 'node_modules/.berthswap'), now = createHash('sha256').update(readFileSync(join(here, 'package-lock.json'))).digest('hex');
  if (!existsSync(mark) || readFileSync(mark, 'utf8') !== now) { npm('ci', '--no-audit', '--no-fund'); writeFileSync(mark, now); }
  return app;
}
export function check() { run(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit']); }
/** The app's own code, built for a browser, for tests. */
export function buildForTests() { run(process.execPath, ['node_modules/expo/bin/cli', 'export', '--platform', 'web', '--output-dir', 'dist']); return join(app, 'dist'); }
