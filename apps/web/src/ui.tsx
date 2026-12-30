import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import type { Acted, View } from '@berthswap/client';
import type { Key, Kind, Lang, Say, Wish } from './text.ts';

export interface Stop { name: string; code: string; date: string; arrival: { day: number; minute: number } | null; departure: { day: number; minute: number } | null; skipped: boolean }
export interface Seat { coach: string | null; berth: number | null; kind: Kind | null; bay: number | null }
export interface Trip { journeyId: string; runId: string; train: string; originDate: string; from: string; to: string; approaches: 'OPEN' | 'NONE'; endsAt: string; alerts: { mode: 'ALL' | 'DIGEST' | 'OFF'; quiet: { from: number; to: number } | null }; ticket: Seat & { from: Stop; to: Stop }; agreed: (Seat & { from: string; to: string; own: boolean })[]; eligibility: { state: Key; eligible: boolean }; updatedAt: string; stops: Stop[] }
export interface Side { berth: number; kind: string; coach: string }
export interface Swap { from: Side; to: Side; people: number; changes: number; gain: number; startsAt: string; endsAt: string; baysToWalk: number; bringsPartyCloser: boolean }
export interface Plan { id: string; version: number; state: string; reason?: string; ready: boolean; myDecision: string | null; waitingForOthers: boolean; review: boolean; changedFields: string[]; view: Swap; handover?: { myReport: string; by: string | null }; minutesLeft: number | null; canAccept: boolean }
export interface RequestRow { id: string; journeyId: string; state: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'WITHDRAWN' | 'FULFILLED' | 'ARCHIVED'; revision: number; wish: Wish }
export interface Message { id: string; type: Key; ref: string | null; read: boolean; at: string }

export interface App {
  say: Say; lang: Lang; view: View; trip: Trip | null; plans: Plan[]; requests: RequestRow[]; inbox: Message[]; closed: boolean;
  go(path: string): void; refresh(): Promise<void>; tell(text: string): void;
  /** Does something now. Problems are explained to the rider; the answer is given back on success. */
  act(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown, quiet?: readonly string[]): Promise<Acted>;
  lock(on: boolean): void; signOut(): Promise<void>;
}
export const AppContext = createContext<App>(null as unknown as App);
export const useApp = () => useContext(AppContext);

export const kindKey = (words: string) => words.toUpperCase().replaceAll(' ', '_') as Kind;
export const clock = (t: { minute: number } | null) => (t ? `${String(Math.floor(t.minute / 60)).padStart(2, '0')}:${String(t.minute % 60).padStart(2, '0')}` : '');
export const day = (iso: string, lang: Lang) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString(lang === 'hi' ? 'hi-IN-u-nu-latn' : 'en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const moment = (iso: string, lang: Lang) => new Date(iso).toLocaleString(lang === 'hi' ? 'hi-IN-u-nu-latn' : 'en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const OPEN_STATES = ['PROPOSED', 'PARTIALLY_ACCEPTED'];
export const LIVE_STATES = [...OPEN_STATES, 'ALL_PASSENGERS_ACCEPTED', 'STAFF_REVIEW_PENDING', 'APPROVED', 'READY_CHECK', 'HANDOVER_PENDING'];

/** A page heading that receives the focus when the page opens, so that keyboard and screen-reader users start in the right place. */
export function Title({ children, focus = true }: { children: ReactNode; focus?: boolean }) {
  const r = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (focus && document.body.dataset['moved']) r.current?.focus(); }, [focus]);
  return <h1 ref={r} tabIndex={-1}>{children}</h1>;
}
export function Confirm({ title, children, yes, no, onYes, onClose }: { title: string; children: ReactNode; yes: string; no: string; onYes(): void; onClose(): void }) {
  const r = useRef<HTMLDialogElement>(null), { lock } = useApp();
  useEffect(() => { r.current?.showModal(); lock(true); return () => lock(false); }, [lock]);
  return <dialog ref={r} aria-labelledby="ask-title" onClose={onClose}><h2 id="ask-title">{title}</h2>{children}<div className="row"><button className="main" onClick={() => { onYes(); }}>{yes}</button><button onClick={onClose}>{no}</button></div></dialog>;
}
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <section className="empty"><h2>{title}</h2>{children}</section>;
export function Choice<T extends string>({ legend, value, all, onChange, name }: { legend: string; value: T; all: readonly (readonly [T, string])[]; onChange(v: T): void; name: string }) {
  return <fieldset><legend>{legend}</legend><div className="pills">{all.map(([v, label]) => <label key={v}><input type="radio" name={name} checked={v === value} onChange={() => onChange(v)} />{label}</label>)}</div></fieldset>;
}
