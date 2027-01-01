import type { Crowd } from './crowd.ts';
import { orderAt, type Side } from './direction.ts';

export const LANDMARKS = ['STAIRS', 'BRIDGE', 'LIFT', 'ESCALATOR', 'RAMP', 'WATER', 'TOILET', 'FOOD', 'WAITING_ROOM', 'ENQUIRY'] as const;
export type LandmarkKind = (typeof LANDMARKS)[number];
export interface PlaceOn { readonly id: string; readonly kind: LandmarkKind; /** Metres from the platform's left end. */ readonly at: number }
export interface PlatformFacts { readonly number: string; readonly engine: Side | null; readonly trainLeft: number | null; readonly landmarks: readonly PlaceOn[] }
/** Where facts come from that passengers did not give. One small door, so that a real source can replace this one without touching anything else. */
export interface Provider { readonly name: string; /** Coaches from the engine, as the train leaves this station. */ order(train: string, day: string, station: string): Promise<readonly string[] | null>; platforms(train: string, station: string): Promise<readonly PlatformFacts[]>; /** How full coaches usually are, if the source knows. */ crowd?(train: string): Promise<readonly { readonly coach: string; readonly level: Crowd; readonly days: number }[]> }

const coaches = ['SLR', 'GS', 'GS', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'PC', 'B1', 'B2', 'B3', 'B4', 'A1', 'A2', 'H1', 'GS', 'SLR'];
const marks = (station: string, platform: string, list: readonly (readonly [LandmarkKind, number])[]): PlaceOn[] => list.map(([kind, at], i) => ({ id: `sample-${station}-${platform}-${i}`, kind, at }));
/** Invented. No real train has number 00101, and no real station these codes. It turns round at the second stop. */
const STOPS = [
  { code: 'ZZA', platforms: [{ number: '1', engine: 'LEFT', trainLeft: 40, landmarks: marks('ZZA', '1', [['STAIRS', 90], ['LIFT', 260], ['FOOD', 300], ['WATER', 420]]) }] },
  { code: 'ZZB', platforms: [{ number: '3', engine: 'RIGHT', trainLeft: 20, landmarks: marks('ZZB', '3', [['BRIDGE', 120], ['ESCALATOR', 250], ['TOILET', 480]]) }, { number: '4', engine: 'LEFT', trainLeft: 20, landmarks: marks('ZZB', '4', [['BRIDGE', 400], ['ESCALATOR', 270]]) }] },
  { code: 'ZZC', platforms: [{ number: '2', engine: 'RIGHT', trainLeft: 0, landmarks: marks('ZZC', '2', [['LIFT', 60], ['RAMP', 470], ['ENQUIRY', 240]]) }] },
] as const satisfies readonly { code: string; platforms: readonly PlatformFacts[] }[];
export const SAMPLE_TRAIN = '00101', SAMPLE_STATIONS = STOPS.map((s) => s.code) as readonly string[];
export const sample: Provider = { name: 'SAMPLE', order: async (train, _day, station) => { const i = STOPS.findIndex((s) => s.code === station); return train === SAMPLE_TRAIN && i >= 0 ? orderAt(coaches, [1], i) : null; }, platforms: async (train, station) => (train === SAMPLE_TRAIN ? STOPS.find((s) => s.code === station)?.platforms ?? [] : []), crowd: async (train) => (train === SAMPLE_TRAIN ? [{ coach: 'GS', level: 'PACKED', days: 5 }, { coach: 'S1', level: 'STANDING', days: 5 }, { coach: 'S6', level: 'FULL', days: 4 }, { coach: 'B2', level: 'SEATS', days: 3 }] : []) };
