import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View, type TextStyle, type ViewStyle } from 'react-native';
import type { Acted, View as Data } from '@berthswap/client';
import type { Key, Kind, Lang, Say, Swap, Wish } from '@berthswap/passenger';
import { device } from './connection';

export interface Colours { bg: string; card: string; ink: string; soft: string; line: string; deep: string; onDeep: string; act: string; onAct: string; hint: string; onHint: string; bad: string; mark: string }
export const LIGHT: Colours = { bg: '#f2f5f2', card: '#ffffff', ink: '#14211c', soft: '#4a5a53', line: '#bccac3', deep: '#17352d', onDeep: '#f4f8f5', act: '#0d5c47', onAct: '#ffffff', hint: '#fff1cc', onHint: '#3d2f00', bad: '#8f1d1d', mark: '#f0c75e' };
export const DARK: Colours = { bg: '#0e1613', card: '#17221d', ink: '#e8f0ec', soft: '#aebdb6', line: '#3d4e46', deep: '#0a2b22', onDeep: '#e8f0ec', act: '#6fd3b2', onAct: '#06231a', hint: '#3a2f10', onHint: '#ffe9ad', bad: '#ff9c94', mark: '#f0c75e' };

export interface Stop { name: string; code: string; date: string; arrival: { minute: number } | null; departure: { minute: number } | null; skipped: boolean }
export interface Seat { coach: string | null; berth: number | null; kind: Kind | null; bay: number | null }
export interface Trip { journeyId: string; runId: string; train: string; from: string; to: string; approaches: 'OPEN' | 'NONE'; endsAt: string; alerts: { mode: string; quiet: { from: number; to: number } | null }; ticket: Seat & { from: Stop; to: Stop }; agreed: (Seat & { own: boolean })[]; eligibility: { state: Key; eligible: boolean }; updatedAt: string; stops: Stop[] }
export interface Plan { id: string; version: number; state: string; reason?: string; ready: boolean; myDecision: string | null; review: boolean; changedFields: string[]; view: Swap; handover?: { myReport: string }; minutesLeft: number | null; canAccept: boolean }
export interface RequestRow { id: string; journeyId: string; state: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'WITHDRAWN' | 'FULFILLED' | 'ARCHIVED'; revision: number; wish: Wish }
export interface Message { id: string; type: Key; ref: string | null; read: boolean; at: string }
export type Place = 'journey' | 'find' | 'requests' | 'inbox' | 'help';
export interface App {
  say: Say; lang: Lang; c: Colours; scale: number; data: Data; trip: Trip | null; plans: Plan[]; requests: RequestRow[]; inbox: Message[]; closed: boolean;
  go(place: Place, detail?: string): void; detail: string; refresh(): Promise<void>; tell(text: string): void;
  act(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown, quiet?: readonly string[]): Promise<Acted>; signOut(): Promise<void>;
}
export const AppContext = createContext<App>(null as unknown as App);
export const useApp = () => useContext(AppContext);

export const clock = (t: { minute: number } | null) => (t ? `${String(Math.floor(t.minute / 60)).padStart(2, '0')}:${String(t.minute % 60).padStart(2, '0')}` : '');
const two = (n: number) => String(n).padStart(2, '0');
/** Plain numbers, because phones differ in the dates they can write in Hindi. */
export const moment = (iso: string) => { const d = new Date(iso); return `${two(d.getDate())}.${two(d.getMonth() + 1)}. ${two(d.getHours())}:${two(d.getMinutes())}`; };
export const day = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

const useSize = (n: number) => n * useApp().scale;
export function T({ children, bold, small, soft, bad, big, style, live, id }: { children: ReactNode; bold?: boolean; small?: boolean; soft?: boolean; bad?: boolean; big?: boolean; style?: TextStyle; live?: boolean; id?: string }) {
  const { c } = useApp(), size = useSize(big ? 24 : small ? 14 : 16);
  return <Text testID={id} accessibilityLiveRegion={live ? 'polite' : 'none'} style={[{ color: bad ? c.bad : small || soft ? c.soft : c.ink, fontSize: size, lineHeight: size * 1.5, fontWeight: bold || big || bad ? '700' : '400' }, style]}>{children}</Text>;
}
export function H({ children, level = 2 }: { children: ReactNode; level?: 1 | 2 | 3 }) {
  const { c } = useApp(), size = useSize(level === 1 ? 24 : level === 2 ? 19 : 16);
  return <Text accessibilityRole="header" aria-level={level} style={{ color: c.ink, fontSize: size, lineHeight: size * 1.3, fontWeight: '700' }}>{children}</Text>;
}
export function Button({ label, onPress, main, bad, off, selected, style, told }: { label: string; onPress(): void; main?: boolean; bad?: boolean; off?: boolean; selected?: boolean; style?: ViewStyle; told?: string }) {
  const { c } = useApp(), size = useSize(16), colour = off ? c.soft : main ? c.onAct : bad ? c.bad : c.act;
  return <Pressable accessibilityRole="button" {...(told !== undefined && { accessibilityLabel: told })} accessibilityState={{ disabled: !!off, ...(selected !== undefined && { selected }) }} disabled={!!off} onPress={onPress} style={({ pressed }) => [{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8, borderWidth: selected ? 3 : 1, borderStyle: off ? 'dashed' : 'solid', borderColor: off ? c.soft : bad ? c.bad : c.act, backgroundColor: main && !off ? c.act : c.card, opacity: pressed ? 0.7 : 1 }, style]}><Text style={{ color: colour, fontSize: size, fontWeight: main ? '700' : '500' }}>{label}</Text></Pressable>;
}
/** A tick box or a round choice. The mark is a shape as well as a colour. */
export function Tick({ label, on, onPress, round }: { label: string; on: boolean; onPress(): void; round?: boolean }) {
  const { c } = useApp(), size = useSize(16);
  return <Pressable accessibilityRole={round ? 'radio' : 'checkbox'} accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={label} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
    <View style={{ width: 24, height: 24, borderRadius: round ? 12 : 4, borderWidth: 2, borderColor: c.act, backgroundColor: on ? c.act : c.card, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: c.onAct, fontSize: 15, fontWeight: '900' }}>{on ? (round ? '●' : '✓') : ''}</Text></View><Text style={{ color: c.ink, fontSize: size, flexShrink: 1 }}>{label}</Text></Pressable>;
}
export function Choice<V extends string>({ legend, value, all, onChange }: { legend: string; value: V; all: readonly (readonly [V, string])[]; onChange(v: V): void }) { return <View accessibilityRole="radiogroup" accessibilityLabel={legend}><T bold>{legend}</T>{all.map(([v, l]) => <Tick key={v} round label={l} on={v === value} onPress={() => onChange(v)} />)}</View>; }
export function Field({ label, value, onChange, number, long, most }: { label: string; value: string; onChange(v: string): void; number?: boolean; long?: boolean; most?: number }) {
  const { c } = useApp(), size = useSize(16);
  return <View style={{ gap: 4 }}><T bold>{label}</T><TextInput accessibilityLabel={label} value={value} onChangeText={onChange} maxLength={most ?? 200} multiline={!!long} inputMode={number ? 'numeric' : 'text'} autoCapitalize="none" autoCorrect={false} style={{ borderWidth: 1, borderColor: c.soft, borderRadius: 6, padding: 10, minHeight: long ? 96 : 48, fontSize: size, color: c.ink, backgroundColor: c.card }} /></View>;
}
export const Box = ({ children, id }: { children: ReactNode; id?: string }) => { const { c } = useApp(); return <View testID={id} style={{ backgroundColor: c.card, borderColor: c.line, borderWidth: 1, borderRadius: 12, padding: 16, gap: 12 }}>{children}</View>; };
export const Hint = ({ children, id }: { children: ReactNode; id?: string }) => { const { c } = useApp(); return <View testID={id} style={{ backgroundColor: c.hint, borderLeftWidth: 5, borderLeftColor: c.mark, padding: 12, borderRadius: 4, gap: 8 }}>{typeof children === 'string' ? <T live style={{ color: c.onHint }}>{children}</T> : children}</View>; };
export const Row = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>{children}</View>;
export function Confirm({ title, text, yes, no, onYes, onClose }: { title: string; text: string; yes: string; no: string; onYes(): void; onClose(): void }) {
  const { c } = useApp();
  return <Modal transparent visible animationType="none" onRequestClose={onClose} accessibilityLabel={title}><View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.6)', justifyContent: 'center', padding: 20 }}><View accessibilityViewIsModal style={{ backgroundColor: c.card, borderRadius: 12, maxHeight: '90%' }}><ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}><H>{title}</H><T>{text}</T><Row><Button main label={yes} onPress={onYes} /><Button label={no} onPress={onClose} /></Row></ScrollView></View></View></Modal>;
}
/** Reads something that is never kept on the phone, again and again while it is on screen. */
export function useFresh<V>(path: string | null, every = 4000): { data: V | null | 'loading'; again(): Promise<void> } {
  const [data, setData] = useState<V | null | 'loading'>('loading'), again = async () => { if (path) setData((await device.read(path)) as V | null); };
  useEffect(() => { let over = false, timer: ReturnType<typeof setTimeout>; const round = async () => { const x = path ? ((await device.read(path)) as V | null) : null; if (over) return; setData(x); timer = setTimeout(round, every); }; void round(); return () => { over = true; clearTimeout(timer); }; }, [path, every]);
  return { data, again };
}
