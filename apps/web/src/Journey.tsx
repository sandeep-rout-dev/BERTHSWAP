import { Sharing, Travel } from './Travel.tsx';
import { BerthCheck, Coach, type BerthInfo } from './Coach.tsx';
import { Title, clock, day, moment, useApp, type Seat } from './ui.tsx';
import { LIVE_STATES } from '@berthswap/passenger';

function SeatText({ s }: { s: Seat }) {
  const { say } = useApp();
  return s.berth ? <><p className="big">{say('berthN', { n: s.berth })}</p><p>{s.kind && say(s.kind)}{s.bay ? `, ${say('bayN', { n: s.bay })}` : ''}, {say('coachN', { c: s.coach ?? '?' })}</p></> : <p className="big">{say('noBerth')}</p>;
}
export function Seats() {
  const { say, trip } = useApp(), agreed = trip?.agreed[0];
  if (!trip) return null;
  return <div className="pair">
    <section className="box" data-testid="ticket"><h2>{say('onTicket')}</h2><SeatText s={trip.ticket} /><p className="small">{say('ticketSame')}</p></section>
    <section className="box" data-testid="agreed"><h2>{say('agreedHere')}</h2><SeatText s={agreed ?? trip.ticket} /><p className="small">{!agreed || agreed.own ? say('agreedSame') : say('agreedOther')}</p></section>
  </div>;
}
export function Journey({ berths }: { berths: readonly BerthInfo[] | null }) {
  const { say, lang, trip, plans, closed, signOut } = useApp();
  if (!trip) return <><Title>{say('journey')}</Title><p role="status">{say('loading')}</p></>;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b), from = trip.stops.findIndex((s) => same(s, trip.ticket.from)), to = trip.stops.findIndex((s) => same(s, trip.ticket.to));
  const live = plans.filter((p) => LIVE_STATES.includes(p.state)), now = live.some((p) => p.state === 'READY_CHECK' || p.state === 'HANDOVER_PENDING');
  return <><Title>{say('journey')}</Title>
    {closed && <p className="hint">{say('journeyClosed')}</p>}
    <p className={trip.eligibility.eligible ? '' : 'hint'}>{say(trip.eligibility.state)}</p>
    <Seats />
    <dl className="box"><div><dt>{say('nextChange')}</dt><dd>{live.length ? <a href="#/requests">{say(now ? 'nextReady' : 'nextOffer')}</a> : say('nextNone')}</dd></div><div><dt>{say('mustReturn')}</dt><dd>{say('returnNo')}</dd></div><div><dt>{say('lastUpdate')}</dt><dd>{moment(trip.updatedAt, lang)}</dd></div></dl>
    <Travel />
    <section className="stack"><h2>{say('timeline')}</h2><ol className="stops plain">{trip.stops.map((s, i) => <li key={i} data-mine={(i >= from && i <= to) || undefined}><b>{s.name} ({s.code})</b>{i === from && ` · ${say('youBoard')}`}{i === to && ` · ${say('youLeave')}`}{s.skipped && <span className="error"> · {say('skippedStop')}</span>}<br /><span className="small">{day(s.date, lang)}{s.arrival && ` · ${say('arrives', { t: clock(s.arrival) })}`}{s.departure && ` · ${say('departs', { t: clock(s.departure) })}`}</span></li>)}</ol></section>
    <section className="box">{berths ? <><BerthCheck berths={berths} say={say} /><Coach berths={berths} marks={{ ticket: trip.ticket.berth, agreed: trip.agreed[0]?.berth ?? null }} say={say} name={say('coachMap')} /></> : <p>{say(trip.eligibility.state === 'UNSUPPORTED_LAYOUT' || trip.eligibility.state === 'MISSING_COACH' ? 'noLayout' : 'mapWaiting')}</p>}</section>
    <Sharing />
    <div className="row"><a className="button" href="#/print">{say('printOpen')}</a><button onClick={() => void signOut()}>{say('signOut')}</button></div></>;
}
/** A reminder on paper. It holds nothing that could sign in, prove anything or agree to anything. */
export function Print() {
  const { say, lang, trip } = useApp();
  if (!trip) return null;
  return <><Title>{say('printTitle')}</Title><p><b>{say('simulation')}</b></p><p>{trip.train}, {trip.from} – {trip.to}, {day(trip.ticket.from.date, lang)}, {clock(trip.ticket.from.departure)}</p><Seats />
    <p data-testid="valid"><b>{say('printValid', { d: moment(trip.endsAt, lang) })}</b></p><p>{say('printNot')}</p>
    <div className="row noprint"><button className="main" onClick={() => print()}>{say('printNow')}</button><a className="button" href="#/">{say('back')}</a></div></>;
}
