import { describe, expect, test } from 'vitest';
import { GUIDE, MARK, TEXT, alarmDue, askCard, askGuide, circleLines, compareRows, freshForm, readTicket, sayIn, toForm, toWish, writeTicket, type DemoTicket, type Swap } from '../src/index.ts';

const en = sayIn('en'), hi = sayIn('hi');
const swap: Swap = { from: { berth: 1, kind: 'lower', coach: 'F1' }, to: { berth: 2, kind: 'side lower', coach: 'F1' }, people: 3, circle: 3, changes: 1, gain: 1, startsAt: 'A', endsAt: 'E', baysToWalk: 0, bringsPartyCloser: false };
describe('What a swap means', () => {
  test('the circle in words names only my two berths, and says everyone must agree', () => { expect(circleLines(swap, en)).toEqual(['You give berth 1 to one rider.', 'You get berth 2 from another rider.', '2 other riders in the same circle change berths too. Nobody is left without one.', 'If one person says no, nobody moves.']); expect(circleLines({ ...swap, people: 2, circle: 2 }, en)[1]).toBe('You get berth 2 from the other rider.'); expect(circleLines({ ...swap, people: 4, circle: 2 }, en)).toEqual(['You give berth 1 to the other rider.', 'You get berth 2 from the other rider.', 'This is tied to other swaps with 2 more people. All of them happen together, or none does.', 'If one person says no, nobody moves.']); expect(circleLines(swap, hi)).toHaveLength(4); });
  test('the comparison marks exactly what changed', () => { const rows = compareRows(swap, en, { review: true, minutes: 5, changed: ['to'] }); expect(rows.filter((r) => r.changed).map((r) => r.name)).toEqual(['Berth']); expect(rows.map((r) => r.name)).toEqual(['Berth', 'For', 'Times you move', 'Distance', 'Who must agree', 'For you', 'Review', 'Offer ends']); expect(compareRows({ ...swap, gain: 0, bringsPartyCloser: true }, en)[5]!.swap).toBe('Brings your party closer'); });
  test('a form becomes a wish and back without losing anything', () => { const f = { ...freshForm(), mode: 'smart' as const, kinds: ['LOWER' as const], level: 'PREFERRED' as const, near: '12', bays: '2', place: 'QUIET' as const, helper: true }; expect(toForm(toWish(f), null)).toEqual(f); expect(toWish({ ...freshForm(), near: '12' })).toEqual({}); expect(toWish({ ...f, exact: [4] })).toEqual({ berths: [4] }); });
  test('the card asks politely and says that no is fine', () => { const c = askCard({ berth: 1, kind: 'LOWER' }, ['UPPER'], en).join(' '); expect(c).toContain('berth 1 (Lower)'); expect(c).toMatch(/fine to say no/); expect(c).toMatch(/does not change any ticket/); });
  test('the reminder never sounds on missing or finished information', () => { const t = (stage: string, m: number | null) => ({ stage, minutesToMyStop: m }); expect(alarmDue(10, t('UNDER_WAY', 10))).toBe(true); for (const x of [t('UNDER_WAY', 11), t('UNDER_WAY', null), t('NOT_STARTED', 5), t('ENDED', 0), null]) expect(alarmDue(10, x)).toBe(false); expect(alarmDue(null, t('UNDER_WAY', 1))).toBe(false); });
});

describe('The demo ticket file (F022)', () => {
  const t: DemoTicket = { scenario: '123e4567-e89b-42d3-a456-426614174000', train: 'D9001', date: '2027-01-10', from: 'Station A', to: 'Station (E)', riders: [{ reference: 'DEMO-000001', berth: 'F1-1' }, { reference: 'DEMO-000002', berth: 'F1-2' }] };
  const file = writeTicket(t), text = String.fromCharCode(...file), bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0)), why = (b: Uint8Array) => { const r = readTicket(b); return r.ok ? 'OK' : r.why; };
  test('reads back what was written, and says what to check', () => { expect(readTicket(file)).toEqual({ ok: true, ticket: t, sure: { train: 'SURE', date: 'SURE', from: 'SURE', to: 'CHECK' } }); });
  test.each([
    ['too large', () => new Uint8Array(64 * 1024 + 1), 'TOO_LARGE'], ['not a PDF', () => bytes('hello'), 'NOT_PDF'], ['empty', () => new Uint8Array(), 'NOT_PDF'], ['locked', () => bytes(text.replace('/Root 1 0 R', '/Root 1 0 R /Encrypt 9 0 R')), 'LOCKED'],
    ['runs something', () => bytes(text.replace('/Type /Catalog', '/Type /Catalog /OpenAction 9 0 R')), 'UNSUPPORTED'], ['script', () => bytes(text.replace('/Type /Page ', '/Type /Page /JavaScript (x) ')), 'UNSUPPORTED'], ['hidden name', () => bytes(text.replace('/Type /Page ', '/Type /Page /Java#53cript (x) ')), 'UNSUPPORTED'], ['link', () => bytes(text.replace('/Type /Page ', '/Type /Page /Annots [] ')), 'UNSUPPORTED'], ['packed', () => bytes(text.replace('/Length', '/Filter /FlateDecode /Length')), 'UNSUPPORTED'],
    ['no mark', () => bytes(text.replace(MARK, 'ELECTRONIC RESERVATION SLIP')), 'NOT_DEMO'], ['real-looking number', () => bytes(text.replace('DEMO-000001', '4512345678 ')), 'DAMAGED'], ['cut short', () => file.slice(0, 700), 'DAMAGED'], ['two trains of data', () => bytes(text.replace('Demo: ', 'Dem0: ')), 'DAMAGED'],
  ] as const)('refused: %s', (_n, make, expected) => expect(why(make())).toBe(expected));
  test('random damage never crashes it or invents a rider', () => { for (let i = 0; i < 400; i++) { const b = file.slice(); for (let k = 0; k < 3; k++) b[(i * 7919 + k * 104729) % b.length] = (i * 31 + k * 17) % 256; const r = readTicket(b); if (r.ok) for (const x of r.ticket.riders) expect(x.reference).toMatch(/^DEMO-[A-Z0-9]{6}$/); } });
});

describe('The guide (F066)', () => {
  const ask = (q: string, lang: 'en' | 'hi' = 'en') => askGuide(q, lang, sayIn(lang), [{ name: 'Station C', time: '12:00' }]);
  test('answers from its list with a source and a date', () => { expect(ask('Can I change my ticket here?')!.text).toMatch(/Nothing here changes/); expect(ask('How much does it cost?')!.source).toMatch(/2026-12-30/); expect(ask('क्या यह असली है?', 'hi')!.text).toMatch(/सिमुलेशन/); expect(ask('When do we reach Station C?')!.text).toBe('The made-up train reaches Station C at 12:00.'); });
  test('says it does not know instead of guessing', () => { for (const q of ['Will it rain tomorrow?', 'Which platform?', 'What medicine should I take?', '', 'ट्रेन में खाना कब मिलेगा?']) expect(ask(q), q).toBeNull(); });
  test('danger comes first', () => expect(ask('My ticket change can wait, I need a doctor')!.text).toMatch(/112/));
  test('no answer promises, sells or claims to be official', () => { for (const e of GUIDE) { expect(e.answer[0]).not.toMatch(/guarantee|we will move|approved by/i); expect(e.answer[1]).toMatch(/[\u0900-\u097f]/); } expect(TEXT.guideUnknown[0]).toMatch(/does not know/); });
});
