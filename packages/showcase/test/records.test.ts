import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const root = new URL('../../../', import.meta.url), read = (f: string) => readFileSync(new URL(f, root), 'utf8').replace(/^\uFEFF/, '');
/** Reads a table whose cells may hold commas, quotes and line breaks. */
function table(f: string): Record<string, string>[] {
  const rows: string[][] = [[]]; let cell = '', quoted = false; const s = read(f);
  for (let i = 0; i < s.length; i++) { const c = s[i]!; if (quoted) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; } else if (c === '"') quoted = true; else if (c === ',' || c === '\n') { rows.at(-1)!.push(cell.replace(/\r$/, '')); cell = ''; if (c === '\n') rows.push([]); } else cell += c; }
  if (cell) rows.at(-1)!.push(cell); const [head, ...body] = rows.filter((r) => r.length > 1); return body.map((r) => Object.fromEntries(head!.map((h, i) => [h, r[i] ?? ''])));
}
const sum = (rows: Record<string, string>[], k: string) => rows.reduce((t, r) => t + Number(r[k]), 0);

describe('F211: the CV holds only measured numbers', () => {
  test('each number is worked out again from its result file', () => {
    const cv = read('CV.md'), m = table('benchmarks/final-methods.csv'), full = m.filter((r) => r['riders'] === '72' && r['shape'] !== 'ADVERSARIAL').map((r) => Math.round((Number(r['improved_up_to_4']) / Number(r['improved_pairs']) - 1) * 100));
    expect(m.every((r) => Number(r['seeds_4_beats_pairs']) + Number(r['seeds_4_same_as_pairs']) === Number(r['seeds']))).toBe(true); expect(cv).toContain(`On ${sum(m, 'seeds')} unseen`); expect(cv).toContain(`**${Math.min(...full)} to ${Math.max(...full)}% more**`);
    const no = table('benchmarks/final-realized.csv').find((r) => r['wishes'] === 'BALANCED' && r['opt_in'] === '1' && r['no_or_silent'] === '0.2')!; expect(cv).toContain(`**${no['done_up_to_4']} against ${no['done_pairs']}**`); expect(cv).toContain(`**${no['done_up_to_4_repaired']} against ${no['done_pairs_repaired']}**`);
    const t = table('benchmarks/final-time.csv'); expect(cv).toContain(`**${Math.round(Number(t.find((r) => r['shape'] === 'DENSE' && r['riders'] === '72')!['choose_ms_p50']))} ms**`); expect(cv).toContain(`**${sum(t, 'over_budget')} of ${sum(t, 'seeds')}**`);
    const few = table('benchmarks/final-adoption.csv').find((r) => r['wishes'] === 'BALANCED' && r['opt_in'] === '0.05' && r['share_of_others_who_help'] === '0')!; expect(cv).toContain(`**${few['seeds_nobody_helped']} of ${few['seeds']}**`);
  });
});
describe('F010: every competitor finding ends in a decision with proof', () => {
  const rows = table('research/COMPETITOR_FEATURE_MATRIX.csv');
  test('one allowed decision each, and none left open', () => { expect(rows.length).toBeGreaterThanOrEqual(95); for (const r of rows) { expect(['match', 'improve', 'safe substitute', 'exclude', 'external handoff'], r['ID']).toContain(r['decision']); expect(['done', 'partly done', 'excluded', 'handed over'], r['ID']).toContain(r['status']); } });
  test('each proof names a file that exists and words that are in it', () => { for (const r of rows) for (const p of r['proof_path']!.split(' + ')) { const [file, words] = p.split(' :: '); expect(existsSync(new URL(file!, root)), `${r['ID']} ${file}`).toBe(true); expect(words, r['ID']).toBeTruthy(); expect(read(file!).includes(words!), `${r['ID']} ${p}`).toBe(true); } });
});
test('every link between our documents leads somewhere', () => { for (const f of ['README.md', 'CV.md', 'ARCHITECTURE.md', 'LIMITATIONS.md', 'OPERATIONS_RUNBOOK.md', 'docs/HOSTING.md', 'docs/WALKTHROUGH.md', 'docs/RESULTS.md', 'docs/REAL_TRIPS.md', 'docs/TRIAL.md', 'docs/TRAVEL_HELPER.md', 'docs/DATA_PROVIDERS.md']) for (const [, to] of read(f).matchAll(/\]\((?!https?:)([^)#]+)/g)) expect(existsSync(new URL(to!, new URL(f, root))), `${f} -> ${to}`).toBe(true); });
test('every row of the tracker has all its columns, one ID and a status', () => { const raw = read('TRACEABILITY.csv').trim().split(/\r?\n/), cells = (l: string) => l.match(/("([^"]|"")*"|[^,]*)(,|$)/g)!.filter((x, i, all) => i < all.length - 1 || x !== '').length, rows = table('TRACEABILITY.csv'); expect(raw.filter((l) => cells(l) !== 10).map((l) => l.slice(0, 40))).toEqual([]); expect(rows).toHaveLength(232); expect(new Set(rows.map((r) => r['ID'])).size).toBe(232); expect(rows.filter((r) => !r['status'])).toEqual([]); });
