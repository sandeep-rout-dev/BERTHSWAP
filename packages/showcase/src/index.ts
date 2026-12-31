/** Four written cases, worked out live by the real engine, checker and offline code. Nothing here is a recording. */
import { check, verifyCertificate, type CertificateVerdict } from '@berthswap/checker';
import { Device, MemoryStore, WORDS, type Reply } from '@berthswap/client';
import type { MatchInput, Swap } from '@berthswap/domain';
import { certify, matchBest, matchWith, type Certificate } from '@berthswap/engine';
import { caseMatchInput } from '@berthswap/simulator/requests';
import d02 from '../../../fixtures/D02.json' with { type: 'json' };
import d03 from '../../../fixtures/D03.json' with { type: 'json' };
import d04 from '../../../fixtures/D04.json' with { type: 'json' };
import d08 from '../../../fixtures/D08.json' with { type: 'json' };

export interface Row { readonly berth: number; /** Who sits here on each part of the trip. More than one name is a clash. */ readonly legs: readonly (readonly string[])[] }
export interface Side { readonly title: string; readonly note: string; readonly helped: number; readonly clashes: number; readonly before: readonly Row[]; readonly after: readonly Row[]; readonly swaps: readonly string[] }
export interface Step { readonly what: string; readonly shown: string; readonly server: string }
export interface Shown {
  readonly id: string; readonly title: string; readonly wants: readonly string[]; readonly stops: readonly string[];
  /** Written by hand in the case file, before any engine existed. */
  readonly expected: string; readonly expectedNumbers: readonly number[];
  /** Worked out now. */
  readonly actual: string; readonly actualNumbers: readonly number[]; readonly matches: boolean;
  readonly sides?: readonly Side[]; readonly steps?: readonly Step[];
}
type File = Parameters<typeof caseMatchInput>[0];
const name = (holder: string) => holder.replace('rider-', '').toUpperCase(), berth = (r: string) => Number(r.split('/')[2]);
const load = (f: unknown, partial = false): MatchInput => { const i = caseMatchInput(f as File, { partial }); if (!i) throw new Error('The case file is not valid.'); return i; };

/** Seats everyone part by part. A swap counts only for the part it covers, unless `careless` lets people stay to their own last stop. */
function seating(input: MatchInput, swaps: readonly Swap[], careless = false): Row[] {
  const last = input.chart.route.calls.length - 1, moves = new Map(swaps.flatMap((s) => s.moves).map((m) => [m.allocationId, m])), rows = new Map<number, string[][]>(), row = (b: number) => rows.get(b) ?? rows.set(b, Array.from({ length: last }, () => [])).get(b)!;
  for (const a of input.chart.allocations) row(a.berthNumber!);
  for (const a of input.chart.allocations) for (let leg = a.board; leg < a.alight; leg++) { const m = moves.get(a.id); row(m && leg >= m.board && (careless || leg < m.alight) ? berth(m.to) : a.berthNumber!)[leg]!.push(name(a.holder)); }
  return [...rows].sort(([a], [b]) => a - b).map(([b, legs]) => ({ berth: b, legs }));
}
const helped = (swaps: readonly Swap[]) => swaps.flatMap((s) => s.moves).filter((m) => m.gain > 0).length, clashes = (rows: readonly Row[]) => rows.reduce((t, r) => t + r.legs.filter((l) => l.length > 1).length, 0);
const inWords = (s: Swap, stay: boolean) => { const [m] = s.moves; return `${s.moves.map((x) => `${name(x.holder)}: berth ${berth(x.from)} to ${berth(x.to)}`).join(', ')}${stay ? ', and stay there' : m!.handovers === 2 ? ', then back again' : ''}`; };
function side(title: string, note: string, input: MatchInput, swaps: readonly Swap[], careless = false): Side {
  const after = seating(input, swaps, careless);
  if (!careless && check(input, swaps).length) throw new Error('The separate checker refused a shown result.');
  return { title, note, helped: helped(swaps), clashes: clashes(after), before: seating(input, []), after, swaps: swaps.map((s) => inWords(s, careless)) };
}
const best = (input: MatchInput, maxLength: number) => { const r = matchBest(input, { maxLength }); if (!r.ok) throw new Error('refused'); return r.value.swaps; };
/** The case files write riders as small letters and berths as r1, r2. Only the naming is changed for the reader. */
const plain = (t: string) => t.replace(/(^|[;.] )([a-e])(?= )/g, (_, before: string, who: string) => before + who.toUpperCase()).replace(/\br(\d)\b/g, 'berth $1').replace('R1 refuses', 'The normal rule refuses');
const facts = (f: { id: string; title: string; expected: string; wants: string[][] }, input: MatchInput) => ({ id: f.id, title: f.title, expected: plain(f.expected), wants: f.wants.map(([a, b]) => { const at = input.chart.allocations.find((x) => x.holder === `rider-${b}`)!; return `${a!.toUpperCase()} would like ${b!.toUpperCase()}’s berth ${at.berthNumber}`; }), /** Numbered, because the riders already have letters. */ stops: input.chart.route.calls.map((_, i) => `${i + 1}`) });
/** Compares, and never assumes. */
export const settle = (s: Omit<Shown, 'matches'>): Shown => ({ ...s, matches: s.expectedNumbers.join() === s.actualNumbers.join() });

export function threeWay(): Shown {
  const input = load(d02), sides = [side('Pairs only', 'Two people at a time.', input, best(input, 2)), side('BerthSwap', 'Circles of up to four.', input, best(input, 4))];
  return settle({ ...facts(d02, input), expectedNumbers: [d02.served.pairs, d02.served.upTo4], actualNumbers: sides.map((s) => s.helped), actual: `Pairs help ${sides[0]!.helped}. A circle helps ${sides[1]!.helped}.`, sides });
}
export function trap(): Shown {
  const input = load(d03), greedy = matchWith('GREEDY', input); if (!greedy.ok) throw new Error('refused');
  const sides = [side('Take the obvious pair first', 'The first good swap wins.', input, greedy.value.swaps), side('BerthSwap', 'Looks at the whole coach before choosing.', input, best(input, 4))];
  return settle({ ...facts(d03, input), expectedNumbers: [d03.served.pairs, d03.served.upTo4], actualNumbers: sides.map((s) => s.helped), actual: `The obvious pair helps ${sides[0]!.helped}. The whole-coach choice helps ${sides[1]!.helped}.`, sides });
}
export function laterRider(): Shown {
  const input = load(d04), lab = load(d04, true), split = best(lab, 4), sides = [side('Careless: swap and stay', 'Nobody looks at who gets on later.', input, split.map((s) => ({ ...s })), true), side('BerthSwap’s rule', 'Only people making the same trip may swap.', input, best(input, 4)), side('Experiment, off by default', 'Swap for the shared part, then go back.', lab, split)];
  return settle({ ...facts(d04, input), expectedNumbers: [d04.served.upTo4, d04.lab.improved, 0], actualNumbers: [sides[1]!.helped, sides[2]!.helped, sides[1]!.clashes + sides[2]!.clashes], actual: `Careless swapping puts two people in one berth on ${sides[0]!.clashes} parts of the trip. The rule refuses it. With a checked return, ${sides[2]!.helped} are helped and nobody is disturbed.`, sides });
}
/** The real offline code against a small pretend server, with the phone's clock 20 minutes slow. */
export async function tunnel(): Promise<Shown> {
  const input = load(d08), base = { id: 'p1', state: 'PROPOSED', runRevision: 1, myDecision: null as string | null, expiresAt: '2027-01-10T09:00:00.000Z' }, server = { plan: { ...base, version: 3, digest: 'version-3' }, accepted: [] as number[], up: true, now: Date.parse('2027-01-10T08:00:00Z') };
  const ok = (body: unknown): Reply => ({ status: 200, body, serverTime: server.now }), send = async (r: { method: string; path: string; body?: unknown }): Promise<Reply> => {
    if (!server.up) throw new Error('no signal');
    if (r.method === 'POST') { const b = r.body as { decision?: string; planDigest?: string }; if (b.decision === 'accept' && b.planDigest === server.plan.digest) { server.accepted.push(server.plan.version); server.plan.myDecision = 'ACCEPTED'; return ok({}); } return { status: 409, body: { code: 'PLAN_CHANGED' }, serverTime: server.now }; }
    if (r.path === '/plans') return ok({ plans: [{ id: 'p1' }] }); if (r.path === '/plans/p1') return ok({ ...server.plan }); if (r.path.startsWith('/events')) return ok({ events: [{}], cursor: 1, refresh: false }); return ok({ journeys: [], items: [], requests: [] });
  };
  let n = 0; const phone = new Device({ store: new MemoryStore(), send, now: () => server.now - 20 * 60_000, newId: () => `showcase-key-${n++}` }), steps: Step[] = [];
  const say = async (what: string) => { const v = await phone.view(), p = v.pending[0], plan = v.plans[0]; steps.push({ what, shown: p ? WORDS[p.label].en : plan ? `Plan, version ${plan.version}, waiting for an answer.` : 'Nothing yet.', server: `Version ${server.plan.version}. ${server.accepted.length ? `Accepted: version ${server.accepted.join()}` : 'Nobody has accepted.'}` }); };
  await phone.signIn('showcase'); await phone.sync(); await say('A opens the plan. The phone’s clock is 20 minutes slow.');
  server.up = false; await phone.sync(); await say('The train enters a tunnel.');
  await phone.decide('p1', 'accept'); await say('A presses Accept.');
  server.plan = { ...base, version: 4, digest: 'version-4' }; server.now += 5 * 60_000; await say('Meanwhile the plan changes.');
  server.up = true; await phone.sync(); await say('The signal returns.'); const old = server.accepted.length;
  await phone.decide('p1', 'accept'); await say('A looks at the new version and accepts it.');
  return settle({ ...facts(d08, input), expectedNumbers: [0, 4], actualNumbers: [old, server.accepted[0] ?? 0], actual: `The old yes was used ${old} times. Only the new yes counted, for version ${server.accepted[0]}.`, steps });
}
export const showAll = async (): Promise<Shown[]> => [threeWay(), trap(), laterRider(), await tunnel()];

/** A decision anyone can save and check again, without the engine that made it. */
export const decision = (id: 'D02' | 'D03'): Certificate => certify(load(id === 'D02' ? d02 : d03));
export function judge(text: string): CertificateVerdict { try { return verifyCertificate(JSON.parse(text)); } catch { return { valid: false, problems: ['NOT_A_CERTIFICATE'], proof: 'NOTHING' }; } }
