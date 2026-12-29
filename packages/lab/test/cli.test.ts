import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
  test('case D01 shows each method, what it served, and the checker’s verdict', () => {
    const out = run('case', 'D01');
    expect(out).toMatch(/No swap +0/);
    expect(out.match(/ 2 improved.*passed/g)).toHaveLength(6);
  });
  test('case D02 lists the three-way loop and D11 lists none', () => {
    expect(run('case', 'D02')).toMatch(/Loops found: 0 of two, 1 of three, 0 of four\. Every one passed/);
    expect(run('case', 'D02')).toContain('a > b > c > a');
    expect(run('case', 'D11')).toMatch(/Loops found: 0 of two, 0 of three, 0 of four/);
  });
  test('loops reports counts and whether the search finished', () => {
    expect(run('loops', '--seed', 'cli', '--riders', '40')).toMatch(/search finished/i);
    expect(run('loops', '--seed', 'cli', '--riders', '72', '--journeys', 'FULL', '--limit', '50')).toMatch(/not finished/i);
  });
  test('case D03 shows the best choice beating pairs', () => expect(run('case', 'D03')).toMatch(/Best pairs +2 improved[\s\S]*Best up to 4 +4 improved.*passed.*proved best/));
  test('best compares pairing with whole-coach choice', () => {
    const out = run('best', '--seed', 'cli', '--riders', '72', '--journeys', 'FULL');
    expect(out).toMatch(/Greedy[\s\S]*Best pairs[\s\S]*Best up to 3[\s\S]*Best up to 4/);
    expect(out).toMatch(/No swaps of any length could help more than \d+/);
  });
  test('a saved certificate can be verified, and a changed one is rejected', () => {
    const dir = mkdtempSync(join(tmpdir(), 'berthswap-'));
    const file = join(dir, 'c.json');
    run('best', '--seed', 'cli', '--riders', '30', '--save', file);
    expect(run('verify', file)).toMatch(/valid/i);
    writeFileSync(file, readFileSync(file, 'utf8').replace(/"improved": (\d+)/, (_m, n) => `"improved": ${Number(n) + 1}`));
    expect(spawnSync(process.execPath, [cli, 'verify', file], { encoding: 'utf8' })).toMatchObject({ status: 1, stderr: expect.stringMatching(/WRONG_SCORE/) });
    rmSync(dir, { recursive: true });
  });
  test('case D04 is refused normally, and in the lab shows the return to r1 and c left alone', () => {
    const out = run('case', 'D04');
    expect(out).toMatch(/Best up to 4 +0 improved/);
    expect(out).toMatch(/Lab experiment[\s\S]*a: berth 2 from A to C, then back to berth 1 from C to E/);
    expect(out).toMatch(/c: berth 2 from C to E/);
  });
  test('best shows part-journey swaps only when the lab is asked for', () => {
    const args = ['best', '--seed', 'cli', '--riders', '60', '--journeys', 'MIXED'];
    expect(run(...args)).not.toMatch(/lab/i);
    expect(run(...args, '--lab', 'part')).toMatch(/LAB EXPERIMENT[\s\S]*\d+ of them for part of the journey/);
    expect(spawnSync(process.execPath, [cli, ...args, '--lab', 'odd'], { encoding: 'utf8' }).status).toBe(1);
  });
  test('case D06 shows a package that happens together', () => expect(run('case', 'D06')).toMatch(/Best up to 4 +4 improved.*passed/));
  test('best --families reports parties brought closer', () => expect(run('best', '--seed', 'fam', '--riders', '72', '--journeys', 'FULL', '--families')).toMatch(/\d+ parties were apart\. \d+ would be brought closer/));
  test('explain shows one rider’s choices and nobody else’s name', () => {
    const out = run('explain', '--seed', 'cli', '--riders', '72', '--journeys', 'FULL');
    expect(out).toMatch(/Keep berth \d+/); expect(out).toMatch(/Everyone must agree/);
    expect(out).not.toMatch(/rider-|alloc-/);
  });
  test('audit reports who was helped by what they asked for', () => expect(run('audit', '--seed', 'cli', '--riders', '72', '--journeys', 'FULL')).toMatch(/Asked for[\s\S]*Largest gap/));
  test('match compares the four methods on one made-up train', () => {
    const out = run('match', '--seed', 'cli', '--riders', '72', '--journeys', 'FULL');
    expect(out.match(/(No swap|First come|Greedy|Ranked).*passed/g)).toHaveLength(4);
    expect(out).toMatch(/proposals only/i);
  });
  test.each([['case', 'D99'], ['show', '--riders', 'many'], ['show', '--riders'], ['show', '--colour', 'x'], ['nonsense'], ['verify', 'no-such-file.json'], ['verify']])('fails clearly: %s %s', (...a) => {
    const r = spawnSync(process.execPath, [cli, ...a.filter(Boolean)], { encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stderr).not.toMatch(/node:internal|^\s+at /m);
    expect(r.stderr.length).toBeGreaterThan(5);
  });
});
