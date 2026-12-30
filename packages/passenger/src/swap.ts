import { KINDS, PLACES, type Key, type Kind, type Place, type Say, type Wish } from './text.ts';

export interface Side { berth: number; kind: string; coach: string }
/** One rider's own view of a proposal, as the server sends it. */
export interface Swap { from: Side; to: Side; people: number; circle: number; changes: number; gain: number; startsAt: string; endsAt: string; baysToWalk: number; bringsPartyCloser: boolean }
export type Level = 'REQUIRED' | 'PREFERRED' | 'IRRELEVANT';
export const kindKey = (words: string) => words.toUpperCase().replaceAll(' ', '_') as Kind;
export const OPEN_STATES = ['PROPOSED', 'PARTIALLY_ACCEPTED'];
export const LIVE_STATES = [...OPEN_STATES, 'ALL_PASSENGERS_ACCEPTED', 'STAFF_REVIEW_PENDING', 'APPROVED', 'READY_CHECK', 'HANDOVER_PENDING'];
export const TALK_STATES = [...LIVE_STATES, 'DISPUTED'];

export interface Form { mode: 'quick' | 'smart'; kinds: Kind[]; level: Level; near: string; bays: string; nearLevel: Level; place: Place | ''; placeLevel: Level; helper: boolean; exact: number[]; editing: { id: string; revision: number } | null; problem: string }
export const freshForm = (): Form => ({ mode: 'quick', kinds: [], level: 'REQUIRED', near: '', bays: '1', nearLevel: 'PREFERRED', place: '', placeLevel: 'PREFERRED', helper: false, exact: [], editing: null, problem: '' });
export function toWish(f: Form): Wish {
  if (f.exact.length) return { berths: f.exact };
  const smart = f.mode === 'smart', near = Number(f.near), bays = Number(f.bays);
  return {
    ...(f.kinds.length && { berth: { kinds: f.kinds, level: smart ? f.level : 'REQUIRED' as const } }),
    ...(smart && Number.isInteger(near) && near > 0 && { near: { berth: near, bays: Number.isInteger(bays) && bays >= 0 ? bays : 1, level: f.nearLevel } }),
    ...(smart && f.place && { location: { wish: f.place, level: f.placeLevel } }), ...(smart && f.helper && { helper: true }),
  };
}
export const toForm = (w: Wish, editing: Form['editing']): Form => ({ ...freshForm(), mode: w.near || w.location || w.helper || (w.berth && w.berth.level !== 'REQUIRED') ? 'smart' : 'quick', kinds: [...(w.berth?.kinds ?? [])], level: w.berth?.level ?? 'REQUIRED', near: w.near ? String(w.near.berth) : '', bays: String(w.near?.bays ?? 1), nearLevel: w.near?.level ?? 'PREFERRED', place: w.location?.wish ?? '', placeLevel: w.location?.level ?? 'PREFERRED', helper: w.helper ?? false, exact: [...(w.berths ?? [])], editing });
export { KINDS, PLACES };

/** Keeping the berth beside accepting, row by row. The website draws a table and the phone draws cards, from these same words. */
export function compareRows(s: Swap, say: Say, { review, minutes, changed = [] }: { review?: boolean; minutes?: number | null; changed?: readonly string[] } = {}) {
  const berth = (x: Side) => `${say('berthN', { n: x.berth })}, ${say(kindKey(x.kind))}, ${say('coachN', { c: x.coach })}`, stretch = say('fromTo', { a: s.startsAt, b: s.endsAt });
  const row = (name: Key, keep: string, swap: string, ...fields: string[]) => ({ name: say(name), keep, swap, changed: fields.some((f) => changed.includes(f)) });
  return [
    row('rowBerth', berth(s.from), berth(s.to), 'from', 'to'), row('rowFor', stretch, stretch, 'startsAt', 'endsAt'), row('rowMoves', '0', String(s.changes), 'changes'),
    row('rowWalk', say('nothing'), s.baysToWalk ? say('baysAway', { n: s.baysToWalk }) : say('sameBay'), 'baysToWalk'), row('rowPeople', say('onlyYou'), say('rowPeopleValue', { n: s.people - 1 }), 'people'),
    row('rowFit', say('noChange'), say(s.gain > 0 ? 'fitBetter' : s.bringsPartyCloser ? 'fitParty' : 'fitSame')),
    ...(review === undefined ? [] : [row('rowReview', say('nothing'), say(review ? 'reviewYes' : 'reviewNo'))]), ...(minutes == null ? [] : [row('rowEnds', say('nothing'), say('minutesLeft', { n: minutes }))]),
  ];
}
/** The circle in words. Only this rider's two berths are known here, so only those are named. */
export function circleLines(s: Swap, say: Say): string[] {
  const two = s.circle === 2, tied = s.people - s.circle;
  return [say('circleGive', { n: s.from.berth, who: say(two ? 'circleSame' : 'circleNext') }), say('circleGet', { n: s.to.berth, who: say(two ? 'circleSame' : 'circleLast') }), ...(two ? [] : [say('circleRest', { n: s.circle - 1 })]), ...(tied ? [say('circleTied', { n: tied })] : []), say('circleAll')];
}
/** A polite question for someone without the app. */
export const askCard = (seat: { berth: number; kind: Kind }, kinds: readonly Kind[], say: Say) => [say('cardAsk', { n: seat.berth, k: say(seat.kind), list: kinds.map((k) => say(k)).join(', ') }), say('cardNo'), say('cardStaff')];

/** Whether the reminder should sound. Missing information never sounds it, and neither does a trip that is over. */
export const alarmDue = (before: number | null, t: { stage: string; minutesToMyStop: number | null } | null) => before !== null && t !== null && t.stage === 'UNDER_WAY' && t.minutesToMyStop !== null && t.minutesToMyStop <= before;
