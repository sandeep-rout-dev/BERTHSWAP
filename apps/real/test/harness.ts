import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, inject } from 'vitest';
import { loadSite, migrate } from '@berthswap/api/shared';
import { fileURLToPath } from 'node:url';
import { buildReal, type Options, type Real } from '../src/index.ts';

export const trip = (over: object = {}) => ({ pnr: '1234567890', train: '12801', day: '2027-01-12', board: 'BBS', alight: 'NDLS', class: '3A', coach: 'B1', berth: 1, kind: 'LOWER', mode: 'LOOKING', wantKinds: ['UPPER'], wantCoach: null, wantNear: null, ...over });
export interface Answer { status: number; body: any; headers: Record<string, unknown> }
export interface Person { call(method: string, path: string, body?: unknown): Promise<Answer>; add(over?: object): Promise<string>; me(): Promise<any>; plan(): Promise<any> }
export interface R { app: Real; db: pg.Pool; clock: { now: Date }; mail: Map<string, string>; letters: { to: string; subject: string; text: string }[]; post: { down: boolean }; person(email: string, more?: object): Promise<Person>; raw(method: string, path: string, body?: unknown, headers?: object): Promise<Answer> }
export function real(site = false, extra: Partial<Options> = {}): R {
  const name = `r_${randomUUID().replaceAll('-', '')}`, url = inject('pgUrl'), r = { clock: { now: new Date('2027-01-10T06:00:00Z') }, mail: new Map(), letters: [], post: { down: false } } as unknown as R; let ip = 0, pnr = 1_000_000_000;
  beforeAll(async () => { const a = new pg.Client(url); await a.connect(); await a.query(`create database ${name}`); await a.end(); r.db = new pg.Pool({ connectionString: url.replace(/\/postgres$/, `/${name}`) }); await migrate(r.db, new URL('../migrations/', import.meta.url)); r.app = buildReal({ db: r.db, now: () => r.clock.now, key: 'k'.repeat(64), mail: async (to, subject, text) => { if (r.post.down) throw new Error('down'); const code = /^(\d{6}) is/.exec(subject)?.[1]; if (code) r.mail.set(to, code); else r.letters.push({ to, subject, text }); }, ...extra, ...(site && { site: await loadSite(fileURLToPath(new URL('../web/dist/', import.meta.url))) }) }); });
  afterAll(async () => { await r.app.close(); await r.db.end(); const a = new pg.Client(url); await a.connect(); await a.query(`drop database ${name} with (force)`); await a.end(); });
  r.raw = async (method, path, body, headers = {}) => { const x = await r.app.inject({ method: method as 'GET', url: `/api${path}`, remoteAddress: `10.0.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`, headers: { ...headers }, ...(body !== undefined && { payload: body as object }) }); return { status: x.statusCode, body: x.body ? JSON.parse(x.body) : null, headers: x.headers }; };
  r.person = async (email, more = {}) => {
    await r.raw('POST', '/code', { email }); const s = await r.raw('POST', '/session', { email, code: r.mail.get(email.trim().toLowerCase()), agree: true, ...more }), cookie = String(s.headers['set-cookie']).split(';')[0]!;
    const p: Person = { call: (m, path, body) => r.raw(m, path, body, { cookie }), add: async (over = {}) => { const x = await p.call('POST', '/trips', trip({ pnr: String(pnr++), ...over })); if (x.status !== 201) throw new Error(JSON.stringify(x.body)); return x.body.id; }, me: async () => (await p.call('GET', '/me')).body, plan: async () => (await p.me()).plans.find((q: any) => q.state !== 'ENDED') }; return p;
  };
  return r;
}
