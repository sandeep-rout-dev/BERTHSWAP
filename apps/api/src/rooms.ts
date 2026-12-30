import { randomUUID } from 'node:crypto';
import { describeBerth, findLayout, partyShape } from '@berthswap/domain';
import { emit, isUuid, later, tell, type Run, type Session, type Tx, type World } from './core.ts';
import { Refusal } from './errors.ts';
import { seatedChart } from './matching.ts';
import { caseNumber } from './staff.ts';

export const PRESETS = ['HELLO', 'READY_NOW', 'NEED_FIVE', 'WHERE', 'AT_MY_BERTH', 'YES_FINE', 'NO_SORRY', 'THANKS', 'HELP_LUGGAGE', 'WAIT_STOP'] as const;
export type Level = 'OFF' | 'PRESETS' | 'TEXT';
const ORDER: readonly Level[] = ['OFF', 'PRESETS', 'TEXT'], NOTE_MINUTES = 30;
const TALKING = ['PROPOSED', 'PARTIALLY_ACCEPTED', 'ALL_PASSENGERS_ACCEPTED', 'STAFF_REVIEW_PENDING', 'APPROVED', 'READY_CHECK', 'HANDOVER_PENDING', 'DISPUTED'];

const NUMBER_WORD = '(?:zero|one|two|three|four|five|six|seven|eight|nine|double)';
const REFUSED: readonly RegExp[] = [
  /@/, /https?:|www\./, /\b[\w-]+\.(?:com|in|co|org|net|ly|me|io|app|link|info|xyz|gov)\b/, /\bdot\s*(?:com|in|org|net)\b/,
  /(?:\d[\s.()+,-]*){7,}/, new RegExp(`(?:${NUMBER_WORD}[\\s,-]*){5,}`),
  /₹|\brs\b|\binr\b|rupee|rupay|रुप[एयै]|पैस[ेाो]|\bpay(?:s|ing|ment|tm)?\b|\bmoney\b|\bupi\b|\bgpay\b|phonepe|\b(?:sell|selling|buy|buying|price)\b/,
  /whats\s*app|व्हाट्सएप|telegram|\binsta(?:gram)?\b|snap\s*chat|facebook|\bpnr\b|पीएनआर/,
];
/**
 * True for links, contact details, money and booking numbers. It works by pattern, so it will miss clever wording;
 * people can always report a message or turn chat off.
 */
export function notAllowed(text: string): boolean {
  const plain = text.normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).toLowerCase();
  return REFUSED.some((r) => r.test(plain));
}
const allowed = (text: string) => { const t = text.trim(); if (!t || notAllowed(t)) throw new Refusal('TEXT_NOT_ALLOWED'); return t; };

interface Room { readonly kind: 'PLAN' | 'PARTY'; readonly holders: readonly string[]; readonly open: Level; readonly mine: Level; readonly muted: boolean }
/** Finds a room this person belongs to. Every reason not to enter looks the same. */
async function enter(tx: Tx, w: World, run: Run, s: Session, id: string): Promise<Room> {
  if (!isUuid(id) || !s.holder || w.now() >= run.endsAt) throw new Refusal('NOT_AVAILABLE');
  const { rows: chosen } = await tx.query('select holder, level, muted from room_members where run_id=$1 and room=$2', [run.id, id]);
  const levelOf = (h: string): Level => chosen.find((c) => c.holder === h)?.level ?? 'OFF', muted = chosen.find((c) => c.holder === s.holder)?.muted ?? false;
  const { rows: [plan] } = await tx.query('select id, version, state from plans where run_id=$1 and id=$2 and not superseded order by version desc limit 1', [run.id, id]);
  if (plan) {
    const holders = (await tx.query('select holder from plan_members where plan_id=$1 and version=$2 order by allocation_id', [plan.id, plan.version])).rows.map((r) => r.holder as string);
    const blocked = (await tx.query('select 1 from blocks where run_id=$1 and blocker = any($2) and blocked = any($2)', [run.id, holders])).rowCount;
    if (!holders.includes(s.holder) || !TALKING.includes(plan.state) || blocked) throw new Refusal('NOT_AVAILABLE');
    return { kind: 'PLAN', holders, open: ORDER[Math.min(...holders.map((h) => ORDER.indexOf(levelOf(h))))]!, mine: levelOf(s.holder), muted };
  }
  const holders = (await tx.query('select m.holder from party_members p join memberships m on m.run_id=p.run_id and m.allocation_id=p.allocation_id where p.run_id=$1 and p.party_id=$2 and m.revoked_at is null order by p.allocation_id', [run.id, id])).rows.map((r) => r.holder as string);
  if (!holders.includes(s.holder)) throw new Refusal('NOT_AVAILABLE');
  return { kind: 'PARTY', holders, open: 'TEXT', mine: 'TEXT', muted };
}
/** "YOU", or a number that means the same person throughout this room. */
const who = (room: Room, me: string, holder: string) => (holder === me ? 'YOU' : room.holders.filter((h) => h !== me).indexOf(holder) + 1);

export async function readRoom(tx: Tx, w: World, run: Run, s: Session, id: string) {
  const room = await enter(tx, w, run, s, id), me = s.holder!;
  const { rows } = room.open === 'OFF' ? { rows: [] } : await tx.query('select * from (select * from messages where room=$1 and holder = any($2) and (ends_at is null or ends_at > $3) order by seq desc limit 100) m order by seq', [id, room.holders, w.now()]);
  const polls = room.kind === 'PLAN' ? [] : (await tx.query('select p.*, coalesce((select jsonb_agg(jsonb_build_array(v.holder, v.option)) from votes v where v.poll_id=p.id), \'[]\') as votes from polls p where p.party_id=$1 order by p.at desc limit 5', [id])).rows;
  return {
    simulated: true, id, kind: room.kind, open: room.open, mine: room.mine, muted: room.muted, people: room.holders.length,
    messages: rows.map((m) => ({ id: m.id, from: who(room, me, m.holder), at: m.at, ...(m.preset && { preset: m.preset }), ...(m.text && { text: m.text }), ...(m.note && { note: m.note, endsAt: m.ends_at }) })),
    polls: polls.map((p) => { const votes = (p.votes as [string, number][]).filter(([h]) => room.holders.includes(h)); return { id: p.id, question: p.question, options: (p.options as string[]).map((text, i) => ({ text, votes: votes.filter(([, o]) => o === i).length })), mine: votes.find(([h]) => h === me)?.[1] ?? null }; }),
  };
}
const wake = (tx: Tx, w: World, run: Run, room: Room, id: string) => emit(tx, w, run.id, room.holders, 'ROOM', id);

export async function join(tx: Tx, w: World, run: Run, s: Session, id: string, b: { level: Level; muted?: boolean }): Promise<void> {
  const room = await enter(tx, w, run, s, id);
  await tx.query('insert into room_members values ($1,$2,$3,$4,$5) on conflict (room, holder) do update set level=excluded.level, muted=excluded.muted', [run.id, id, s.holder, b.level, b.muted ?? room.muted]);
  await wake(tx, w, run, room, id);
}
export async function say(tx: Tx, w: World, run: Run, s: Session, id: string, b: { preset?: string; text?: string; note?: string }): Promise<{ id: string }> {
  const room = await enter(tx, w, run, s, id);
  if (room.open === 'OFF' || (b.text !== undefined && room.open !== 'TEXT') || (b.note !== undefined && room.kind !== 'PARTY')) throw new Refusal('NOT_AVAILABLE');
  if ([b.preset, b.text, b.note].filter((x) => x !== undefined).length !== 1) throw new Refusal('BAD_REQUEST');
  const mid = randomUUID();
  await tx.query('insert into messages (id, run_id, room, holder, at, preset, text, note, ends_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [mid, run.id, id, s.holder, w.now(), b.preset ?? null, b.text === undefined ? null : allowed(b.text), b.note === undefined ? null : allowed(b.note), b.note === undefined ? null : later(w.now(), NOTE_MINUTES)]);
  await wake(tx, w, run, room, id);
  // One alert per person for ten minutes, however much is written. It never repeats what was said.
  const muted = new Set((await tx.query('select holder from room_members where room=$1 and muted', [id])).rows.map((r) => r.holder as string));
  for (const h of room.holders) if (h !== s.holder && !muted.has(h)) await tell(tx, w, run.id, h, 'CHAT', id, `chat:${id}:${Math.floor(w.now().getTime() / 600_000)}`);
  return { id: mid };
}
/** Sends one message, exactly as written, to demo support. */
export async function reportMessage(tx: Tx, w: World, run: Run, s: Session, id: string, message: string) {
  const room = await enter(tx, w, run, s, id), { rows: [m] } = isUuid(message) ? await tx.query('select * from messages where id=$1 and room=$2 and holder<>$3', [message, id, s.holder]) : { rows: [] };
  if (!m) throw new Refusal('NOT_AVAILABLE');
  const cid = randomUUID();
  await tx.query("insert into cases (id, run_id, holder, kind, text, plan_id, at) values ($1,$2,$3,'HARASSMENT',$4,$5,$6)", [cid, run.id, s.holder, m.text ?? m.note ?? `Ready-made message: ${m.preset}`, room.kind === 'PLAN' ? id : null, w.now()]);
  await emit(tx, w, run.id, ['staff'], 'CASE', cid);
  return { caseId: cid, number: caseNumber(cid), state: 'RECEIVED' };
}
export async function startPoll(tx: Tx, w: World, run: Run, s: Session, party: string, b: { question: string; options: string[] }): Promise<{ id: string }> {
  const room = await enter(tx, w, run, s, party), id = randomUUID();
  if (room.kind !== 'PARTY') throw new Refusal('NOT_AVAILABLE');
  await tx.query('insert into polls values ($1,$2,$3,$4,$5,$6)', [id, run.id, party, allowed(b.question), JSON.stringify(b.options.map(allowed)), w.now()]);
  await wake(tx, w, run, room, party);
  return { id };
}
/** Only an opinion. No plan, request or answer is touched. */
export async function vote(tx: Tx, w: World, run: Run, s: Session, id: string, option: number): Promise<void> {
  const { rows: [p] } = isUuid(id) ? await tx.query('select * from polls where id=$1 and run_id=$2', [id, run.id]) : { rows: [] };
  if (!p) throw new Refusal('NOT_AVAILABLE');
  const room = await enter(tx, w, run, s, p.party_id);
  if (option >= p.options.length) throw new Refusal('BAD_REQUEST');
  await tx.query('insert into votes values ($1,$2,$3) on conflict (poll_id, holder) do update set option=excluded.option', [id, s.holder, option]);
  await wake(tx, w, run, room, p.party_id);
}

/** The rider's own group. Members chose to join, so they see one another's berths, but still no names. */
export async function partiesOf(tx: Tx, run: Run, s: Session) {
  const { rows } = await tx.query('select p.* from parties p join party_members m on m.party_id=p.id join memberships x on x.run_id=m.run_id and x.allocation_id=m.allocation_id where p.run_id=$1 and x.holder=$2 and x.revoked_at is null', [run.id, s.holder]);
  if (!rows.length) return { parties: [] };
  const chart = await seatedChart(tx, run);
  return { parties: await Promise.all(rows.map(async (p) => {
    const members = (await tx.query('select allocation_id from party_members where party_id=$1 order by allocation_id', [p.id])).rows.map((m) => chart.allocations.find((a) => a.id === m.allocation_id)!);
    const others = members.filter((a) => a.holder !== s.holder), seen = [...members.filter((a) => a.holder === s.holder), ...others].map((a) => {
      const coach = chart.coaches.find((c) => c.physicalId === a.coachId), l = coach && findLayout(coach), b = l?.ok && a.berthNumber ? describeBerth(l.value, a.berthNumber) : null;
      return { who: a.holder === s.holder ? ('YOU' as const) : others.indexOf(a) + 1, coach: coach?.displayName ?? null, berth: a.berthNumber, kind: b?.ok ? b.value.kind : null, bay: b?.ok ? b.value.bay : null, from: chart.route.calls[a.board]!.stationName, to: chart.route.calls[a.alight]!.stationName };
    });
    const bays = seen.map((m) => m.bay), together = new Set(seen.map((m) => m.coach)).size === 1 && bays.every((b) => b !== null);
    return { id: p.id, goals: p.goals, allOrNone: p.all_or_none, members: seen, apart: seen.length < 2 ? null : together ? partyShape(bays as number[]).level : 'APART', worst: together ? partyShape(bays as number[]).worst : null };
  })) };
}
