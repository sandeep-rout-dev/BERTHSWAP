import { execFileSync, spawnSync } from 'node:child_process';
import { describe, expect, test } from 'vitest';

const cli = new URL('../src/cli.ts', import.meta.url).pathname.replace(/^\/([A-Z]:)/i, '$1').replaceAll('%20', ' ');
const run = (...a: string[]) => execFileSync(process.execPath, [cli, ...a], { encoding: 'utf8' });
describe('command line', () => {
  test('show prints who holds each berth on each leg, labelled as simulated', () => {
    const out = run('show', '--seed', 'cli', '--riders', '40');
    expect(out).toMatch(/SIMULATION/);
    expect(out).toMatch(/not official/i);
    expect(out.match(/^ *\d+ +(Lower|Middle|Upper|Side)/gm)).toHaveLength(72);
    expect(out).not.toMatch(/\b(free|available|vacant)\b/i);
  });
  test('the same seed prints the same thing', () => expect(run('show', '--seed', 'q')).toBe(run('show', '--seed', 'q')));
  test('case keeps expected and actual apart and says what is not built', () => {
    expect(run('case', 'D05')).toMatch(/Expected[\s\S]*Actual[\s\S]*BERTH_OVERLAP/);
    expect(run('case', 'D02')).toMatch(/not built yet/i);
  });
  test.each([['case', 'D99'], ['show', '--riders', 'many'], ['show', '--riders'], ['show', '--colour', 'x'], ['nonsense']])('fails clearly: %s %s', (...a) => {
    const r = spawnSync(process.execPath, [cli, ...a.filter(Boolean)], { encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stderr).not.toMatch(/node:internal|^\s+at /m);
    expect(r.stderr.length).toBeGreaterThan(5);
  });
});
