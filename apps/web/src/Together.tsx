import { useCallback, useEffect, useId, useState } from 'react';
import { askCard, circleLines, sayIn, KINDS, type Key, type Kind, type Swap, type Wish } from '@berthswap/passenger';
import { device } from './connection.ts';
import { Choice, moment, useApp } from './ui.tsx';

/** Reads something that is not kept on the device, again and again while it is on screen. */
export function useFresh<T>(path: string | null, every = 4000): { data: T | null | 'loading'; again(): Promise<void> } {
  const [data, setData] = useState<T | null | 'loading'>('loading');
  const again = useCallback(async () => { if (path) setData((await device.read(path)) as T | null); }, [path]);
  useEffect(() => { let over = false, timer = 0; const round = async () => { await again(); if (!over) timer = window.setTimeout(round, document.hidden ? 20_000 : every); }; void round(); return () => { over = true; clearTimeout(timer); }; }, [again, every]);
  return { data, again };
}
type Who = 'YOU' | number;
interface Message { id: string; from: Who; at: string; preset?: string; text?: string; note?: string; endsAt?: string }
interface Poll { id: string; question: string; options: { text: string; votes: number }[]; mine: number | null }
type Level = 'OFF' | 'PRESETS' | 'TEXT';
interface Room { kind: 'PLAN' | 'PARTY'; open: Level; mine: Level; muted: boolean; messages: Message[]; polls: Poll[] }
const PRESETS = ['HELLO', 'READY_NOW', 'NEED_FIVE', 'WHERE', 'AT_MY_BERTH', 'YES_FINE', 'NO_SORRY', 'THANKS', 'HELP_LUGGAGE', 'WAIT_STOP'] as const;
const useName = () => { const { say } = useApp(); return (w: Who) => (w === 'YOU' ? say('you') : say('riderN', { n: w })); };

/** The circle as a picture for the eye, and the same facts as a list for everyone. */
export function Circle({ s }: { s: Swap }) {
  const { say } = useApp(), n = Math.min(s.circle, 4), at = (i: number) => { const a = (i / n) * 2 * Math.PI - Math.PI / 2; return [100 + 62 * Math.cos(a), 80 + 52 * Math.sin(a)] as const; };
  return <div className="stack"><h3>{say('circleTitle')}</h3><div className="pair">
    <svg viewBox="0 0 200 160" aria-hidden="true" className="circle">{Array.from({ length: n }, (_, i) => { const [x1, y1] = at(i), [x2, y2] = at((i + 1) % n), d = Math.hypot(x2 - x1, y2 - y1), off = n === 2 ? (i ? -8 : 8) : 0, px = (-(y2 - y1) / d) * off, py = ((x2 - x1) / d) * off, k = 24 / d; const [ax, ay, bx, by] = [x1 + (x2 - x1) * k + px, y1 + (y2 - y1) * k + py, x2 - (x2 - x1) * k + px, y2 - (y2 - y1) * k + py], g = Math.atan2(by - ay, bx - ax); return <path key={i} d={`M${ax} ${ay}L${bx} ${by}M${bx - 9 * Math.cos(g - 0.5)} ${by - 9 * Math.sin(g - 0.5)}L${bx} ${by}L${bx - 9 * Math.cos(g + 0.5)} ${by - 9 * Math.sin(g + 0.5)}`} />; })}
      {Array.from({ length: n }, (_, i) => { const [x, y] = at(i); return <g key={i} data-me={i === 0 || undefined}><circle cx={x} cy={y} r="20" /><text x={x} y={y + 4}>{i === 0 ? say('you') : '•'}</text></g>; })}</svg>
    <ul data-testid="circle">{circleLines(s, say).map((l) => <li key={l}>{l}</li>)}</ul></div></div>;
}

export function Chat({ id, party = false }: { id: string; party?: boolean }) {
  const { say, act, tell } = useApp(), name = useName(), { data: r, again } = useFresh<Room>(`/rooms/${id}`), [text, setText] = useState(''), [note, setNote] = useState(''), [picked, setPicked] = useState<Level | null>(null), key = useId();
  if (r === 'loading' || !r) return null;
  const send = async (b: object) => { const x = await act('POST', `/rooms/${id}/messages`, b); await again(); return x.ok; }, set = async (b: object) => { await act('POST', `/rooms/${id}/join`, { level: r.mine, ...b }); await again(); };
  return <section className="box" data-testid="chat"><h2>{say(party ? 'groupChat' : 'chatTitle')}</h2><p className="small">{say('chatWhy')} {say('chatRules')}</p>
    {!party && <Choice<Level> legend={say('chatLevel')} name={`chat-${key}`} value={picked ?? r.mine} all={(['OFF', 'PRESETS', 'TEXT'] as const).map((l) => [l, say(`chat${l}`)] as const)} onChange={(level) => { setPicked(level); void set({ level }).then(() => setPicked(null)); }} />}
    {r.open === 'OFF' ? r.mine !== 'OFF' && <p role="status">{say('chatWaiting')}</p> : <>
      {!r.messages.length ? <p>{say('chatNone')}</p> : <ul className="plain" aria-live="polite">{r.messages.map((m) => <li key={m.id} className="message" data-testid="chat-message" data-mine={m.from === 'YOU' || undefined}><b>{name(m.from)}</b> {m.preset ? say(`p_${m.preset}` as Key) : <span dir="auto">{m.text ?? m.note}</span>}{m.note && <p className="small">{say('noteMark')}</p>}{m.from !== 'YOU' && <div><button onClick={() => void act('POST', `/rooms/${id}/report`, { message: m.id }).then((x) => { if (x.ok) tell(say('reported', { c: (x.body as { number: string }).number })); })}>{say('chatReport')}</button></div>}</li>)}</ul>}
      <details><summary>{say('quickOnes')}</summary><div className="row">{PRESETS.map((p) => <button key={p} onClick={() => void send({ preset: p })}>{say(`p_${p}`)}</button>)}</div></details>
      {r.open === 'TEXT' ? <form className="row" onSubmit={(e) => { e.preventDefault(); void send({ text: text.trim() }).then((ok) => { if (ok) setText(''); }); }}><div className="field"><label htmlFor={`t-${key}`}>{say('chatWrite')}</label><input id={`t-${key}`} size={30} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} /></div><button className="main" disabled={!text.trim()}>{say('chatSend')}</button></form> : <p className="small">{say('chatPresetsOnly')}</p>}
      <p className="small">{say('chatOriginal')}</p>
      {party && <form className="row" onSubmit={(e) => { e.preventDefault(); void send({ note: note.trim() }).then((ok) => { if (ok) setNote(''); }); }}><div className="field"><label htmlFor={`n-${key}`}>{say('noteTitle')}. {say('noteMark')}</label><input id={`n-${key}`} size={30} maxLength={80} value={note} onChange={(e) => setNote(e.target.value)} /></div><button disabled={!note.trim()}>{say('noteSend')}</button></form>}</>}
    {(party || r.mine !== 'OFF') && <label><input type="checkbox" checked={r.muted} onChange={(e) => void set({ muted: e.target.checked })} />{say('chatMute')}</label>}
    {party && <Polls id={id} polls={r.polls} again={again} />}</section>;
}
function Polls({ id, polls, again }: { id: string; polls: Poll[]; again(): Promise<void> }) {
  const { say, act } = useApp(), [q, setQ] = useState(''), [o, setO] = useState(['', '', '']), [picked, setPicked] = useState<{ poll: string; option: number } | null>(null), options = o.map((x) => x.trim()).filter(Boolean);
  return <section className="stack"><h3>{say('pollTitle')}</h3><p className="small">{say('pollNote')}</p>{polls.map((p) => <fieldset key={p.id} data-testid="poll"><legend>{p.question}</legend>{p.options.map((x, i) => <label key={i}><input type="radio" name={p.id} checked={(picked?.poll === p.id ? picked.option : p.mine) === i} onChange={() => { setPicked({ poll: p.id, option: i }); void act('POST', `/polls/${p.id}/vote`, { option: i }).then(again).then(() => setPicked(null)); }} />{say('pollVotes', { t: x.text, n: x.votes })}</label>)}</fieldset>)}
    <details><summary>{say('pollStart')}</summary><form className="stack" onSubmit={(e) => { e.preventDefault(); void act('POST', `/parties/${id}/polls`, { question: q.trim(), options }).then(async (r) => { if (r.ok) { setQ(''); setO(['', '', '']); await again(); } }); }}><div className="field"><label htmlFor="poll-q">{say('pollQuestion')}</label><input id="poll-q" maxLength={100} value={q} onChange={(e) => setQ(e.target.value)} /></div>{o.map((x, i) => <div key={i} className="field"><label htmlFor={`poll-${i}`}>{say('pollOption', { n: i + 1 })}</label><input id={`poll-${i}`} maxLength={60} value={x} onChange={(e) => setO(o.map((y, k) => (k === i ? e.target.value : y)))} /></div>)}<div><button disabled={!q.trim() || options.length < 2}>{say('pollStart')}</button></div></form></details></section>;
}

const GOALS = ['SAME_BAY', 'NEAR', 'SAME_COACH'] as const;
interface Party { id: string; goals: (typeof GOALS)[number][]; allOrNone: boolean; members: { who: Who; coach: string | null; berth: number | null; kind: Kind | null; bay: number | null; from: string; to: string }[]; apart: 'SAME_BAY' | 'NEAR' | 'SAME_COACH' | 'APART' | null; worst: number | null }
export function Group() {
  const { say, lang, trip, act, requests } = useApp(), name = useName(), { data, again } = useFresh<{ parties: Party[] }>('/parties'), [goals, setGoals] = useState<readonly (typeof GOALS)[number][]>(['SAME_BAY', 'NEAR']), [all, setAll] = useState(false), [code, setCode] = useState(''), [invite, setInvite] = useState<{ code: string | null; expiresAt: string } | null>(null);
  if (data === 'loading') return <p role="status">{say('loading')}</p>;
  if (!data) return <p className="hint">{say('emptyStale')}</p>;
  const p = data.parties[0], live = requests.find((r) => ['ACTIVE', 'PAUSED'].includes(r.state)), willing = live?.wish.forParty;
  if (!p) return <><p>{say('groupNone')} {say('groupWhy')}</p><p className="hint">{say('groupCost')}</p><p className="small">{say('groupSees')} {say('childNote')}</p><div className="pair">
    <form className="box" onSubmit={(e) => { e.preventDefault(); void act('POST', '/parties', { journeyId: trip!.journeyId, goals, allOrNone: all }).then(again); }}><h2>{say('groupStart')}</h2><fieldset><legend>{say('goalTitle')}</legend>{GOALS.map((g) => <label key={g}><input type="checkbox" checked={goals.includes(g)} onChange={(e) => setGoals(GOALS.filter((x) => (x === g ? e.target.checked : goals.includes(x))))} />{say(`goal_${g}`)}</label>)}</fieldset><label><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />{say('goalAll')}</label><div><button className="main" disabled={!goals.length}>{say('groupStart')}</button></div></form>
    <form className="box" onSubmit={(e) => { e.preventDefault(); void act('POST', '/invites/redeem', { code: code.trim().toUpperCase(), journeyId: trip!.journeyId }).then(again); }}><div className="field"><label htmlFor="g-code">{say('enterCode')}</label><input id="g-code" value={code} autoComplete="off" onChange={(e) => setCode(e.target.value)} /></div><div><button disabled={!code.trim()}>{say('groupJoin')}</button></div></form></div></>;
  const help = async () => { const wish: Wish = { ...live?.wish, forParty: true }; await (live ? act('PATCH', `/requests/${live.id}`, { revision: live.revision, action: 'EDIT', wish }) : act('POST', '/requests', { journeyId: trip!.journeyId, wish, publish: true })); };
  return <><section className="box" data-testid="group"><h2>{say('groupMembers')}</h2><ul>{p.members.map((m) => <li key={m.who}><b>{name(m.who)}</b>: {m.berth ? `${say('coachN', { c: m.coach ?? '?' })}, ${say('berthN', { n: m.berth })}${m.kind ? `, ${say(m.kind)}, ${say('bayN', { n: m.bay ?? '?' })}` : ''}` : say('noBerth')}. {say('fromTo', { a: m.from, b: m.to })}</li>)}</ul><p><b>{p.apart ? say(`apart_${p.apart}`, { n: p.worst ?? 0 }) : say('groupAlone')}</b></p><p>{p.goals.map((g) => say(`goal_${g}`)).join(' · ')}{p.allOrNone && ` · ${say('goalAll')}`}</p>
      {willing ? <p role="status">{say('groupAsking')}</p> : p.members.length > 1 && p.apart !== 'SAME_BAY' && <div><button className="main" onClick={() => void help()}>{say('groupAsk')}</button></div>}<p className="small">{say('groupCost')} {say('groupSees')}</p>
      {invite?.code && <div role="status"><p className="big" data-testid="group-code">{say('codeIs', { c: invite.code })}</p><p>{say('codeOnce', { t: moment(invite.expiresAt, lang) })}</p></div>}
      <div className="row"><button onClick={() => void act('POST', `/parties/${p.id}/invites`, {}).then((r) => { if (r.ok) setInvite(r.body as { code: string; expiresAt: string }); })}>{say('groupInvite')}</button><button className="bad" onClick={() => void act('POST', `/parties/${p.id}/leave`, {}).then(again)}>{say('groupLeave')}</button></div></section>
    <Chat id={p.id} party /></>;
}

/** For the first person on a train to use this: a polite question to show to a neighbour. */
export function AskCard() {
  const { say, lang, trip, requests } = useApp(), [shown, setShown] = useState(false), [other, setOther] = useState(false), seat = trip?.agreed[0] ?? trip?.ticket, wish = requests.find((r) => r.state === 'ACTIVE')?.wish, kinds = wish?.berth?.kinds.length ? wish.berth.kinds : KINDS.filter((k) => k !== seat?.kind);
  if (!seat?.berth || !seat.kind) return null;
  const to = other ? (lang === 'en' ? 'hi' : 'en') : lang;
  return <section className="stack"><h3>{say('cardTitle')}</h3><p>{say('cardWhy')}</p>{shown ? <div className="box card" lang={to} data-testid="ask-card">{askCard({ berth: seat.berth, kind: seat.kind }, kinds, sayIn(to)).map((l, i) => <p key={l} className={i ? '' : 'big'}>{l}</p>)}</div> : null}<div className="row"><button onClick={() => setShown(!shown)}>{say(shown ? 'close' : 'cardTitle')}</button>{shown && <button onClick={() => setOther(!other)}>{say('cardOther')}</button>}</div></section>;
}
export function Feedback({ id }: { id: string }) {
  const { say, act } = useApp(), [done, setDone] = useState(false);
  return done ? <p role="status">{say('feedbackThanks')}</p> : <fieldset data-testid="feedback"><legend>{say('feedbackTitle')}</legend><div className="row">{(['GOOD', 'MIXED', 'BAD'] as const).map((a) => <button key={a} onClick={() => void act('POST', `/plans/${id}/feedback`, { answer: a }).then((r) => { if (r.ok) setDone(true); })}>{say(`fb${a}`)}</button>)}</div></fieldset>;
}
