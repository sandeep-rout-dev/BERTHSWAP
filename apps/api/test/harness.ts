import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, inject } from 'vitest';
import { buildApp, loadSite, migrate, type App } from '../src/index.ts';

export interface Rider { name: string; token: string; allocationId: string; get(path: string): Promise<Res>; send(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown, headers?: Record<string, string>): Promise<Res> }
export interface Res { status: number; body: any }
export interface Demo { runId: string; scenario: string; staff: Record<'operator' | 'reviewer' | 'moderator' | 'auditor', Rider>; rider(name: string): Promise<Rider>; all(...names: string[]): Promise<Rider[]> }

/** A fresh database per test file, a clock the test controls, and helpers that speak only HTTP. */
export function harness() {
  const h = { now: Date.parse('2027-01-10T08:00:00Z'), app: null as unknown as App, db: null as unknown as pg.Pool };
  const name = `t_${randomUUID().replaceAll('-', '')}`;
  const url = inject('pgUrl');
  beforeAll(async () => {
    const admin = new pg.Client(url); await admin.connect(); await admin.query(`create database ${name}`); await admin.end();
    h.db = new pg.Pool({ connectionString: url.replace(/\/postgres$/, `/${name}`), max: 16 });
    await migrate(h.db);
    h.app = buildApp({ db: h.db, now: () => new Date(h.now), site: await loadSite() });
    await h.app.ready();
  });
  afterAll(async () => { await h.app.close(); await h.db.end(); const admin = new pg.Client(url); await admin.connect(); await admin.query(`drop database ${name} with (force)`); await admin.end(); });

  const call = async (token: string | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Res> => {
    const r = await h.app.inject({ method: method as 'GET', url: `/v1${path}`, headers: { ...(token && { authorization: `Bearer ${token}` }), ...headers }, ...(body !== undefined && { payload: body as object }) });
    return { status: r.statusCode, body: r.body ? r.json() : null };
  };
  const person = (n: string, token: string, allocationId = ''): Rider => ({ name: n, token, allocationId, get: (p) => call(token, 'GET', p), send: (m, p, b, extra = {}) => call(token, m, p, b, { 'idempotency-key': randomUUID(), ...extra }) });
  const signIn = async (scenario: string, contact: string) => {
    await call(null, 'POST', '/auth/otp', { scenario, contact });
    const { body } = await call(null, 'GET', `/demo/otp-inbox?scenario=${scenario}&contact=${contact}`);
    const r = await call(null, 'POST', '/auth/verify', { scenario, contact, code: body.code });
    return r.body.token as string;
  };
  const demo = async (input: object = {}): Promise<Demo> => {
    const { status, body } = await call(null, 'POST', '/demo/sessions', input);
    if (status !== 201) throw new Error(JSON.stringify(body));
    const rider = async (who: string) => {
      const e = body.riders.find((r: any) => r.label === who); if (!e) throw new Error(`no rider ${who}`);
      const token = await signIn(body.scenario, `demo-${who}-${randomUUID().slice(0, 8)}`);
      const c = await call(token, 'POST', '/journey-claims', { reference: e.reference, code: e.code }, { 'idempotency-key': randomUUID() });
      if (c.status !== 201) throw new Error(JSON.stringify(c.body));
      return person(who, token, c.body.journeyId);
    };
    return { runId: body.runId, scenario: body.scenario, staff: Object.fromEntries(Object.entries(body.staff).map(([k, t]) => [k, person(k, t as string)])) as Demo['staff'], rider, all: (...n) => Promise.all(n.map(rider)) };
  };
  return Object.assign(h, { call, demo, signIn, person });
}
export type H = ReturnType<typeof harness>;

/** Asks for the exact berths given, by number, in the eight-berth test coach. */
export const wants = (r: Rider, ...berths: number[]) => r.send('POST', '/requests', { journeyId: r.allocationId, wish: { berths }, publish: true });
export const planOf = async (r: Rider) => { const { body } = await r.get('/plans'); const live = body.plans.at(-1); return live ? (await r.get(`/plans/${live.id}`)).body : null; };
export const decide = (r: Rider, p: any, decision: string, over: object = {}, headers: Record<string, string> = {}) => r.send('POST', `/plans/${p.id}/decisions`, { decision, planDigest: p.digest, seenRunRevision: p.runRevision, ...over }, { 'if-match': `"${p.version}"`, ...headers });
export const ready = (r: Rider, p: any, headers: Record<string, string> = {}) => r.send('POST', `/plans/${p.id}/readiness`, { planDigest: p.digest }, { 'if-match': `"${p.version}"`, ...headers });
export const approve = (d: Demo, p: any, over: object = {}) => d.staff.reviewer.send('POST', `/reviews/${p.id}/decision`, { version: p.version, planDigest: p.digest, decision: 'APPROVE', reason: 'Checked in the demo', ...over });
export const seat = async (r: Rider) => (await r.get(`/journeys/${r.allocationId}/timeline`)).body;
/** Everyone wants the next one's berth, then the operator asks for matches. */
export async function loopPlan(_d: Demo, riders: Rider[], berths: number[]) {
  for (const [i, r] of riders.entries()) { const x = await wants(r, berths[(i + 1) % berths.length]!); if (x.status !== 201) throw new Error(JSON.stringify(x.body)); }
  return planOf(riders[0]!);
}
