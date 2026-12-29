import { describe, expect, test } from 'vitest';
import { LHB_3A, compilePreferences, parseChart, validateParties, type Party, type PreferenceForm } from '../src/index.ts';
import { chart, codes, must } from './helpers.ts';

const coaches = [{ physicalId: 'coach-1', displayName: 'B1', travelClass: '3A', layoutId: LHB_3A.id, layoutRevision: 1 }];
const c = must(parseChart(chart([['a', 3, 0, 4], ['b', 12, 0, 4], ['c', 9, 0, 4]], { coaches })));
const compile = (form: PreferenceForm) => compilePreferences(c, 'alloc-1', form);
const berths = (form: PreferenceForm, rank: number) => must(compile(form)).options.filter((o) => o.rank === rank).flatMap((o) => o.resources!.map((r) => Number(r.split('/')[2])));

describe('preferences', () => {
  test('a required berth type allows nothing else', () => {
    const r = berths({ berth: { kinds: ['LOWER'], level: 'REQUIRED' } }, 0);
    expect(r).toHaveLength(18); expect(r).toContain(1); expect(r).not.toContain(2);
  });
  test('preferred items rank berths by how many are missed', () => {
    const form: PreferenceForm = { berth: { kinds: ['LOWER'], level: 'PREFERRED' }, near: { berth: 12, bays: 0, level: 'PREFERRED' } };
    expect(berths(form, 0).sort((a, b) => a - b)).toEqual([9, 12]);
    expect(berths(form, 1)).toEqual(expect.arrayContaining([1, 10, 16]));
    expect(must(compile(form)).currentRank).toBe(2);
  });
  test('required and preferred combine', () => expect(berths({ berth: { kinds: ['LOWER'], level: 'REQUIRED' }, near: { berth: 12, bays: 1, level: 'PREFERRED' } }, 0).sort((a, b) => a - b)).toEqual([1, 4, 9, 12, 17, 20]));
  test('an irrelevant item changes nothing', () => expect(must(compile({ berth: { kinds: ['LOWER'], level: 'REQUIRED' }, near: { berth: 12, bays: 0, level: 'IRRELEVANT' } })).options).toEqual(must(compile({ berth: { kinds: ['LOWER'], level: 'REQUIRED' } })).options));
  test('never offers the rider’s own berth or one that is no better', () => {
    expect(codes(compile({ berth: { kinds: ['UPPER'], level: 'PREFERRED' } }))).toEqual(['ALREADY_SUITS']);
    expect(berths({ berth: { kinds: ['LOWER', 'UPPER'], level: 'REQUIRED' }, near: { berth: 12, bays: 0, level: 'PREFERRED' } }, 1)).toEqual([]);
  });
  test('F165: a required wish we cannot check is refused with a reason; a preferred one is set aside and said so', () => {
    expect(codes(compile({ location: { wish: 'QUIET', level: 'REQUIRED' }, berth: { kinds: ['LOWER'], level: 'REQUIRED' } }))).toEqual(['CANNOT_CHECK']);
    expect(must(compile({ location: { wish: 'QUIET', level: 'PREFERRED' }, berth: { kinds: ['LOWER'], level: 'REQUIRED' } })).notes.join()).toMatch(/cannot check/i);
  });
  test('impossible wishes say so', () => expect(codes(compile({ berth: { kinds: [], level: 'REQUIRED' } }))).toEqual(['EXCLUDED_ALL']));
  test('F027: the preview says in plain words what will be asked for', () => {
    const p = must(compile({ berth: { kinds: ['LOWER', 'SIDE_LOWER'], level: 'REQUIRED' }, near: { berth: 12, bays: 1, level: 'PREFERRED' } })).preview.join(' ');
    expect(p).toMatch(/must be lower or side lower/i); expect(p).toMatch(/prefer.*within 1 bay of berth 12/i);
  });
  test('F028: a private note never reaches the request or the preview', () => expect(JSON.stringify(compile({ berth: { kinds: ['LOWER'], level: 'REQUIRED' }, privateNote: 'bad knee' }))).not.toMatch(/knee/));
  test('a helper may be offered berths that are just as good', () => expect(must(compile({ berth: { kinds: ['UPPER'], level: 'REQUIRED' }, helper: true })).options[0]!.resources).toHaveLength(17));
});

describe('parties', () => {
  const p = (over: Partial<Party> = {}): Party => ({ id: 'party-1', members: ['alloc-1', 'alloc-2'], goals: ['SAME_BAY', 'NEAR'], locked: [], allOrNone: false, ...over });
  test('accepts a well-formed party', () => expect(validateParties(c, [p()]).ok).toBe(true));
  test.each<[string, Party[]]>([['one member', [p({ members: ['alloc-1'] })]], ['a member twice', [p({ members: ['alloc-1', 'alloc-1'] })]], ['an unknown member', [p({ members: ['alloc-1', 'x'] })]], ['someone in two parties', [p(), p({ id: 'party-2', members: ['alloc-2', 'alloc-3'] })]],
    ['a repeated party', [p(), p()]], ['no goal', [p({ goals: [] })]], ['a repeated goal', [p({ goals: ['NEAR', 'NEAR'] })]], ['a lock on an outsider', [p({ locked: [['alloc-1', 'alloc-3']] })]]])('refuses %s', (_n, list) => expect(codes(validateParties(c, list))).toContain('BAD_PARTY'));
});
