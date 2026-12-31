import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import type pg from 'pg';
import { PARTY_GOALS, callDate, compareCoaches, describeBerth, findLayout, parseChart, resourceId, runId as runKey } from '@berthswap/domain';
import { buildGraph, choicesFor, proposeLoop } from '@berthswap/engine';
import { applyChange, type TrainChange } from '@berthswap/simulator';
import { askBerth, askPost, boardPage, searchBoard, type Search } from './board.ts';
import { audit, emit, isUuid, later, loadChart, mustBeMember, once, secret, sha, shortCode, transaction, withRun, type FaultPoint, type Role, type Run, type Session, type Tx, type World } from './core.ts';
import { createDemo, looksSynthetic, readCode, sendCode, verifyCode } from './demo.ts';
import { Refusal, refuse, type Reply } from './errors.ts';
import { compileWish, createPlan, isEligible, matchInput, matchRound, seatedChart, type Wish } from './matching.ts';
import { PRESETS, join, partiesOf, readRoom, reportMessage, say, startPoll, vote } from './rooms.ts';
import { explain, optimize, repair, send, sendRepair, view } from './optimize.ts';
import { stageOf, startTrain, travelView } from './travel.ts';
import { HTTPS_ONLY, SITE_HEADERS, type Site } from './site.ts';
import { addNote, caseNumber, coachView, comparePlan, deskOf, dryRun, exportCase, handle, history, results } from './staff.ts';
import { decide, endPlan, endPlansOf, loadPlan, membersOf, planView, report, review, setReady, sweepRun } from './plans.ts';

const text = (maxLength: number, minLength = 1) => ({ type: 'string', minLength, maxLength });
const obj = (properties: object, required: string[] = Object.keys(properties)) => ({ type: 'object', additionalProperties: false, properties, required });
const oneOf = (...values: readonly string[]) => ({ type: 'string', enum: values });
const int = (minimum: number, maximum: number) => ({ type: 'integer', minimum, maximum });
const LEVEL = oneOf('REQUIRED', 'PREFERRED', 'IRRELEVANT');
const JOURNEY = { type: 'string', pattern: '^[a-z0-9-]{1,64}$' }, UUID = { type: 'string', pattern: '^[0-9a-f-]{36}$' }, DIGEST = { type: 'string', pattern: '^[0-9a-zA-Z]{64}$' };
const CONTACT = { type: 'string', pattern: '^demo-[a-z0-9-]{1,40}$' };
/** A public address must not be fillable by one visitor. Unused demos leave after a day. */
export const MOST_DEMOS = 300;
const KINDS = ['LOWER', 'MIDDLE', 'UPPER', 'SIDE_LOWER', 'SIDE_UPPER'] as const;
const WISH = { ...obj({
  berths: { type: 'array', items: int(1, 999), minItems: 1, maxItems: 20, uniqueItems: true },
  berth: obj({ kinds: { type: 'array', items: oneOf(...KINDS), maxItems: 5, uniqueItems: true }, level: LEVEL }),
  near: obj({ berth: int(1, 999), bays: int(0, 30), level: LEVEL }), location: obj({ wish: oneOf('QUIET', 'NEAR_DOOR', 'NEAR_TOILET', 'FACING_FORWARD', 'WINDOW', 'AISLE'), level: LEVEL }),
  helper: { type: 'boolean' }, forParty: { type: 'boolean' },
}, []), minProperties: 1 };

export interface App extends FastifyInstance { sweep(): Promise<void>; /** Every route with its input rules, so that tests can try them all and none is forgotten. */ readonly everyRoute: { method: string; url: string; body?: object }[]; /** Tests only. */ failNextCommit(at: FaultPoint): void }

export function buildApp({ db, now, site, hosted = false }: { db: pg.Pool; now: () => Date; /** The built website, if this server should offer it. */ site?: Site; /** Behind a hosting service that adds HTTPS and passes on the visitor's address. */ hosted?: boolean }): App {
  const w: World = { db, now, fault: null };
  const app = Fastify({ logger: false, trustProxy: hosted ? (_address: string, hop: number) => hop === 0 : false, bodyLimit: 32 * 1024, ajv: { customOptions: { removeAdditional: false, coerceTypes: false, useDefaults: false } } }) as unknown as App;

  const everyRoute: App['everyRoute'] = [];
  app.decorate('everyRoute', everyRoute);
  app.addHook('onRoute', (r) => { for (const method of [r.method].flat()) if (method !== 'HEAD' && r.url.startsWith('/v1')) everyRoute.push({ method, url: r.url, ...(r.schema?.body !== undefined && { body: r.schema.body as object }) }); });

  /** Simple counters in memory. Enough for one demo server; a second server would need a shared store. */
  const windows = new Map<string, { start: number; count: number }>();
  const limit = (key: string, most: number, minutes: number) => {
    const t = now().getTime(), old = windows.get(key);
    const x = old && t - old.start < minutes * 60_000 ? old : { start: t, count: 0 };
    x.count++;
    windows.set(key, x);
    if (windows.size > 50_000) for (const [k, v] of windows) if (t - v.start > 3_600_000) windows.delete(k);
    if (x.count > most) throw new Refusal('RATE_LIMITED');
  };

  const signedIn = async (req: FastifyRequest): Promise<Session> => {
    const token = /^Bearer ([\w-]{20,100})$/.exec(req.headers.authorization ?? '')?.[1];
    const { rows: [s] } = token ? await db.query('select * from sessions where token_hash=$1 and expires_at > $2', [sha(token), now()]) : { rows: [] };
    if (!s) throw new Refusal('UNAUTHENTICATED');
    limit(`all:${s.run_id}:${s.actor}`, 600, 1);
    return { runId: s.run_id, role: s.role, actor: s.actor, holder: s.holder };
  };
  /** Staff routes look like missing pages to everybody else. */
  const as = async (req: FastifyRequest, ...roles: Role[]): Promise<Session> => { const s = await signedIn(req); if (!roles.includes(s.role)) throw new Refusal('NOT_AVAILABLE'); return s; };
  const params = (req: FastifyRequest) => req.params as Record<string, string>;
  const sameRun = (s: Session, req: FastifyRequest) => { if (params(req)['id'] !== s.runId) throw new Refusal('NOT_AVAILABLE'); };
  const keyOf = (req: FastifyRequest) => { const k = req.headers['idempotency-key']; if (typeof k !== 'string' || !/^[\w-]{8,100}$/.test(k)) throw new Refusal('BAD_REQUEST'); return k; };
  const versionOf = (req: FastifyRequest) => { const m = /^"(\d{1,6})"$/.exec(String(req.headers['if-match'] ?? '')); if (!m) throw new Refusal('BAD_REQUEST'); return Number(m[1]); };

  app.setErrorHandler((e: Error & { statusCode?: number }, _req, reply) => {
    const code = e instanceof Refusal ? e.code : e.statusCode === 413 ? 'TOO_LARGE' : e.statusCode && e.statusCode < 500 ? 'BAD_REQUEST' : 'INTERNAL';
    const r = refuse(code);
    // Never the message itself: it could repeat what someone typed.
    if (code === 'INTERNAL') process.stderr.write(`Server error: ${e.name}\n`);
    return reply.status(r.status).send(r.body);
  });
  /** Zero characters and broken pairs of characters cannot be stored. They are refused here once, for every route, before anything looks at them. */
  const storable = (v: unknown): boolean => typeof v === 'string' ? !v.includes('\u0000') && v.isWellFormed() : v === null || typeof v !== 'object' ? true : Object.entries(v).every(([k, x]) => storable(k) && storable(x));
  app.addHook('preValidation', async (req) => { if (![req.body, req.params, req.query].every(storable)) throw new Refusal('BAD_REQUEST'); });
  app.setNotFoundHandler((_req, reply) => { const r = refuse('NOT_AVAILABLE'); return reply.status(r.status).send(r.body); });
  app.addHook('onSend', async (_req, reply) => { reply.headers({ 'x-server-time': now().toISOString(), 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...(hosted && HTTPS_ONLY), ...(!reply.hasHeader('cache-control') && { 'cache-control': 'no-store' }) }); });
  for (const [url, file] of site ?? []) app.get(url, (req, reply) => { const small = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? '')); return reply.headers({ ...SITE_HEADERS, 'content-type': file.type, vary: 'accept-encoding', ...(small && { 'content-encoding': 'gzip' }), 'cache-control': url.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' }).send(small ? file.small : file.body); });

  const route = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, body: object | null, work: (req: FastifyRequest) => Promise<Reply>) =>
    app.route({ method, url: `/v1${url}`, ...(body && { schema: { body } }), handler: async (req, reply) => { const r = await work(req); return reply.status(r.status).send(r.body); } });
  /** A change by a signed-in person: checked, locked, done at most once. */
  const change = (method: 'POST' | 'PATCH' | 'DELETE', url: string, body: object | null, roles: Role[], work: (tx: Tx, run: Run, s: Session, req: FastifyRequest) => Promise<Reply>, before?: (s: Session, req: FastifyRequest) => void) =>
    route(method, url, body, async (req) => {
      const s = await as(req, ...roles);
      before?.(s, req);
      const key = keyOf(req);
      return once(w, s, `${method} ${url} ${JSON.stringify(req.params)}`, key, { body: req.body ?? null, match: req.headers['if-match'] ?? null }, (tx, run) => work(tx, run, s, req));
    });
  const bodyOf = <T>(req: FastifyRequest) => req.body as T;

  // --- Demo and signing in ---
  route('GET', '/health', null, async () => { await db.query('select 1'); return { status: 200, body: { status: 'ok', database: 'ok', simulated: true } }; });
  route('POST', '/demo/sessions', obj({ seed: text(40), riders: int(2, 200), case: text(8), extraCoach: { type: 'boolean' }, policy: obj({ review: { type: 'boolean' }, auto: { type: 'boolean' }, maxLoop: int(2, 4), maxApproaches: int(1, 50) }, []) }, []), async (req) => { limit(`demo:${req.ip}`, hosted ? 10 : 300, 10); if (hosted && (await db.query('select count(*)::int as n from runs')).rows[0].n >= MOST_DEMOS) throw new Refusal('RATE_LIMITED'); return createDemo(w, bodyOf(req)); });
  route('POST', '/auth/otp', obj({ scenario: UUID, contact: CONTACT }), async (req) => { const b = bodyOf<{ scenario: string; contact: string }>(req); if (!isUuid(b.scenario)) throw new Refusal('BAD_REQUEST'); limit(`otp:${b.scenario}:${b.contact}`, 3, 10); return sendCode(w, b); });
  route('GET', '/demo/otp-inbox', null, async (req) => { const q = req.query as Record<string, string>; return isUuid(q['scenario'] ?? '') ? readCode(w, q['scenario']!, String(q['contact'])) : refuse('NOT_AVAILABLE'); });
  route('POST', '/auth/verify', obj({ scenario: UUID, contact: CONTACT, code: { type: 'string', pattern: '^\\d{6}$' } }), async (req) => { const b = bodyOf<{ scenario: string; contact: string; code: string }>(req); return isUuid(b.scenario) ? verifyCode(w, b) : refuse('BAD_REQUEST'); });
  route('POST', '/auth/sign-out', null, async (req) => { await signedIn(req); await db.query('delete from sessions where token_hash=$1', [sha(req.headers.authorization!.slice(7))]); return { status: 200, body: { signedOut: true } }; });

  change('POST', '/journey-claims', obj({ reference: text(40), code: text(40) }), ['passenger'], async (tx, run, s, req) => {
    const b = bodyOf<{ reference: string; code: string }>(req);
    if (!looksSynthetic(b.reference)) throw new Refusal('NOT_SYNTHETIC');
    const { rows: [a] } = await tx.query('select a.* from allocations a join entitlements e on e.run_id=a.run_id and e.allocation_id=a.id where a.run_id=$1 and a.reference=$2 and e.code_hash=$3', [run.id, b.reference, sha(b.code)]);
    if (!a || (s.holder && s.holder !== a.holder)) throw new Refusal('NOT_AVAILABLE');
    await tx.query('insert into memberships (run_id, allocation_id, holder) values ($1,$2,$3) on conflict do nothing', [run.id, a.id, a.holder]);
    const { rows: [m] } = await tx.query('select revoked_at from memberships where run_id=$1 and allocation_id=$2', [run.id, a.id]);
    if (m.revoked_at) throw new Refusal('MEMBERSHIP_REVOKED');
    await tx.query('update sessions set holder=$2 where run_id=$1 and actor=$3', [run.id, a.holder, s.actor]);
    await audit(tx, w, run.id, s.actor, 'CLAIM', { journey: a.id });
    return { status: 201, body: { journeyId: a.id, runId: run.id, simulated: true, expiresAt: run.endsAt.toISOString() } };
  }, (s) => limit(`claim:${s.runId}:${s.actor}`, 10, 10));

  // --- Reading ---
  /** Reads happen in one transaction so that everything shown fits together. */
  const read = async (s: Session, work: (tx: Tx, run: Run) => Promise<unknown>): Promise<Reply> => ({ status: 200, body: await transaction(db, async (tx) => {
    await tx.query('set transaction isolation level repeatable read');
    const { rows: [r] } = await tx.query('select * from runs where id=$1', [s.runId]);
    if (!r) throw new Refusal('NOT_AVAILABLE');
    return work(tx, { id: r.id, revision: r.revision, mode: r.mode, policy: r.policy, endsAt: r.ends_at });
  }) });
  const journeyOf = async (tx: Tx, s: Session, chosen?: string): Promise<string> => { if (chosen !== undefined) { await mustBeMember(tx, s, chosen); return chosen; } const { rows: [m] } = await tx.query('select allocation_id from memberships where run_id=$1 and holder=$2 order by allocation_id limit 1', [s.runId, s.holder]); if (!m) throw new Refusal('NOT_AVAILABLE'); await mustBeMember(tx, s, m.allocation_id); return m.allocation_id; };

  route('GET', '/me/journeys', null, async (req) => { const s = await as(req, 'passenger'); return read(s, async (tx, run) => {
    const { rows } = await tx.query('select m.allocation_id, m.approaches, m.alerts, lower(a.legs) as board, upper(a.legs) as alight from memberships m join allocations a on a.run_id=m.run_id and a.id=m.allocation_id where m.run_id=$1 and m.holder=$2 and m.revoked_at is null', [run.id, s.holder]);
    const chart = await loadChart(tx, run.id, run.revision);
    return { simulated: true, journeys: rows.map((r) => ({ journeyId: r.allocation_id, runId: run.id, train: chart.run.serviceNumber, originDate: chart.run.originDate, from: chart.route[r.board]!.stationName, to: chart.route[r.alight]!.stationName, approaches: r.approaches, alerts: r.alerts, endsAt: run.endsAt.toISOString() })) };
  }); });
  route('GET', '/runs/:id/layout', null, async (req) => { const s = await signedIn(req); sameRun(s, req); return read(s, async (tx, run) => {
    const chart = await loadChart(tx, run.id, run.revision);
    return { simulated: true, revision: run.revision, mode: run.mode, coaches: chart.coaches.map((c) => { const l = findLayout(c); return { name: c.displayName, travelClass: c.travelClass, ...(l.ok ? { layout: `${l.value.id}@${l.value.revision}`, provenance: l.value.provenance.label, berths: l.value.berths } : { unsupported: true }) }; }) };
  }); });
  route('GET', '/journeys/:id/timeline', null, async (req) => { const s = await as(req, 'passenger'); return read(s, async (tx, run) => {
    const id = params(req)['id']!;
    await mustBeMember(tx, s, id);
    const parsed = parseChart(await loadChart(tx, run.id, run.revision));
    if (!parsed.ok) throw new Error('The stored chart is not valid.');
    const chart = parsed.value, a = chart.allocations.find((x) => x.id === id)!;
    const { rows: [seat] } = await tx.query('select resource, plan_id from assignments where run_id=$1 and allocation_id=$2', [run.id, id]);
    const stop = (i: number) => { const c = chart.route.calls[i]!; return { name: c.stationName, code: c.stationCode, date: callDate(chart.run, c), arrival: c.arrival, departure: c.departure, skipped: c.skipped ?? false }; };
    const place = (coachId: string | null, berth: number | null) => { const c = chart.coaches.find((x) => x.physicalId === coachId); const l = c && findLayout(c); const b = l?.ok && berth ? describeBerth(l.value, berth) : null; return { coach: c?.displayName ?? null, berth, kind: b?.ok ? b.value.kind : null, bay: b?.ok ? b.value.bay : null }; };
    const [, coachId, number] = seat ? (seat.resource as string).split('/') : [];
    const own = seat && a.coachId && a.berthNumber ? seat.resource === resourceId(runKey(chart.run), a.coachId, a.berthNumber) : true;
    const e = isEligible(chart, id)!;
    return { simulated: true, revision: run.revision, ticket: { ...place(a.coachId, a.berthNumber), from: stop(a.board), to: stop(a.alight) }, agreed: seat ? [{ ...place(coachId!, Number(number)), from: stop(a.board).name, to: stop(a.alight).name, own }] : [], eligibility: e, updatedAt: w.now().toISOString(), stops: chart.route.calls.map((_, i) => stop(i)) };
  }); });
  route('GET', '/matches', null, async (req) => { const s = await as(req, 'passenger'); limit(`matches:${s.runId}:${s.actor}`, 60, 1); return read(s, async (tx, run) => {
    const c = choicesFor((await matchInput(tx, w, run)).input, await journeyOf(tx, s, (req.query as Record<string, string>)['journey']), { maxSteps: 60_000 });
    return { ...c, options: c.options.filter((o) => o.people <= run.policy.maxLoop).map(({ expiresAt: _e, ...o }) => o), simulated: true };
  }); });
  route('GET', '/plans', null, async (req) => { const s = await as(req, 'passenger'); return read(s, async (tx, run) => ({ plans: (await tx.query('select p.id, max(p.version) as version, min(p.created_at) as at from plans p join plan_members m on m.plan_id=p.id and m.version=p.version where p.run_id=$1 and m.holder=$2 group by p.id order by at, p.id', [run.id, s.holder])).rows.map((r) => ({ id: r.id, version: r.version })) })); });
  route('GET', '/plans/:id', null, async (req) => { const s = await as(req, 'passenger'); return withRun(w, s.runId, (tx, run) => planView(tx, w, s, run, params(req)['id']!)); });
  route('GET', '/events', null, async (req) => { const s = await signedIn(req); const after = Number((req.query as Record<string, string>)['after'] ?? 0); if (!Number.isSafeInteger(after) || after < 0) throw new Refusal('BAD_REQUEST'); return read(s, async (tx, run) => {
    const { rows: [m] } = await tx.query('select coalesce(max(seq), 0) as seq from outbox where run_id=$1', [run.id]);
    if (after > Number(m.seq)) return { events: [], cursor: Number(m.seq), refresh: true };
    const { rows } = await tx.query('select seq, type, ref, at from outbox where run_id=$1 and audience=$2 and seq > $3 order by seq limit 101', [run.id, s.role === 'passenger' ? s.holder ?? '-' : 'staff', after]);
    const page = rows.slice(0, 100);
    return { events: page.map((r) => ({ id: Number(r.seq), type: r.type, ref: r.ref, at: r.at })), cursor: rows.length > 100 ? Number(page.at(-1)!.seq) : Number(m.seq), refresh: false };
  }); });

  // --- Requests and watches ---
  const showRequest = async (tx: Tx, run: Run, r: { id: string; allocation_id: string; state: string; revision: number; wish: Wish }) => { let preview: readonly string[] = [], notes: readonly string[] = []; try { ({ preview, notes } = compileWish(await seatedChart(tx, run), r.allocation_id, r.wish)); } catch (e) { if (!(e instanceof Refusal)) throw e; } return { id: r.id, journeyId: r.allocation_id, state: r.state, revision: r.revision, wish: r.wish, preview, notes }; };
  const afterChange = async (tx: Tx, run: Run) => { if (run.policy.auto) await matchRound(tx, w, run); };

  change('POST', '/requests', obj({ journeyId: JOURNEY, wish: WISH, publish: { type: 'boolean' } }), ['passenger'], async (tx, run, s, req) => {
    const b = bodyOf<{ journeyId: string; wish: Wish; publish: boolean }>(req);
    await mustBeMember(tx, s, b.journeyId);
    const chart = await seatedChart(tx, run);
    if (!isEligible(chart, b.journeyId)?.eligible) throw new Refusal('NOT_ELIGIBLE');
    compileWish(chart, b.journeyId, b.wish);
    if (b.publish && (await tx.query("select 1 from requests where run_id=$1 and allocation_id=$2 and state in ('ACTIVE','PAUSED')", [run.id, b.journeyId])).rowCount) throw new Refusal('DUPLICATE_REQUEST');
    const { rows: [r] } = await tx.query('insert into requests (id, run_id, allocation_id, holder, state, revision, wish, eligible_since) values ($1,$2,$3,$4,$5,1,$6,$7) returning *', [randomUUID(), run.id, b.journeyId, s.holder, b.publish ? 'ACTIVE' : 'DRAFT', b.wish, b.publish ? w.now() : null]);
    const shown = await showRequest(tx, run, r);
    if (b.publish) await afterChange(tx, run);
    return { status: 201, body: shown };
  });
  route('GET', '/requests', null, async (req) => { const s = await as(req, 'passenger'); return read(s, async (tx, run) => ({ requests: await Promise.all((await tx.query('select * from requests where run_id=$1 and holder=$2 order by sequence', [run.id, s.holder])).rows.map((r) => showRequest(tx, run, r))) })); });
  const STEPS: Record<string, Record<string, string>> = { PUBLISH: { DRAFT: 'ACTIVE' }, PAUSE: { ACTIVE: 'PAUSED' }, RESUME: { PAUSED: 'ACTIVE' }, WITHDRAW: { DRAFT: 'WITHDRAWN', ACTIVE: 'WITHDRAWN', PAUSED: 'WITHDRAWN' }, ARCHIVE: { WITHDRAWN: 'ARCHIVED', FULFILLED: 'ARCHIVED' }, EDIT: { DRAFT: 'DRAFT', ACTIVE: 'ACTIVE', PAUSED: 'PAUSED' } };
  change('PATCH', '/requests/:id', obj({ revision: int(1, 1e6), action: oneOf(...Object.keys(STEPS)), wish: WISH }, ['revision', 'action']), ['passenger'], async (tx, run, s, req) => {
    const b = bodyOf<{ revision: number; action: string; wish?: Wish }>(req), id = params(req)['id']!;
    const { rows: [r] } = isUuid(id) ? await tx.query('select * from requests where id=$1 and run_id=$2 and holder=$3 for update', [id, run.id, s.holder]) : { rows: [] };
    if (!r) throw new Refusal('NOT_AVAILABLE');
    await mustBeMember(tx, s, r.allocation_id);
    if (r.revision !== b.revision) throw new Refusal('STALE_SNAPSHOT');
    const state = STEPS[b.action]![r.state];
    if (!state) throw new Refusal('NOT_AVAILABLE');
    if ((b.action === 'EDIT') !== (b.wish !== undefined)) throw new Refusal('BAD_REQUEST');
    if (b.wish) compileWish(await seatedChart(tx, run), r.allocation_id, b.wish);
    if (b.action === 'PUBLISH' && (await tx.query("select 1 from requests where run_id=$1 and allocation_id=$2 and state in ('ACTIVE','PAUSED')", [run.id, r.allocation_id])).rowCount) throw new Refusal('DUPLICATE_REQUEST');
    // Any change other than archiving ends the plans built on the old request.
    if (b.action !== 'ARCHIVE') await endPlansOf(tx, w, run, [r.allocation_id], 'request changed');
    const { rows: [n] } = await tx.query('update requests set state=$2, revision=revision+1, wish=$3, eligible_since=coalesce(eligible_since, $4) where id=$1 returning *', [r.id, state, b.wish ?? r.wish, state === 'ACTIVE' ? w.now() : null]);
    if (b.wish) await tx.query('delete from invites where run_id=$1 and allocation_id=$2 and kind=$3 and used_at is null', [run.id, r.allocation_id, 'SWAP']);
    const shown = await showRequest(tx, run, n);
    if (b.action !== 'ARCHIVE') await afterChange(tx, run);
    return { status: 200, body: shown };
  });
  change('POST', '/watches', obj({ journeyId: JOURNEY, wish: WISH }), ['passenger'], async (tx, run, s, req) => {
    const b = bodyOf<{ journeyId: string; wish: Wish }>(req);
    await mustBeMember(tx, s, b.journeyId);
    compileWish(await seatedChart(tx, run), b.journeyId, b.wish);
    if ((await tx.query('select count(*)::int as n from watches where run_id=$1 and holder=$2 and matched_at is null', [run.id, s.holder])).rows[0].n >= 5) throw new Refusal('RATE_LIMITED');
    const id = randomUUID();
    await tx.query('insert into watches (id, run_id, allocation_id, holder, wish, expires_at) values ($1,$2,$3,$4,$5,$6)', [id, run.id, b.journeyId, s.holder, b.wish, run.endsAt]);
    return { status: 201, body: { id, expiresAt: run.endsAt.toISOString() } };
  });
  route('GET', '/watches', null, async (req) => { const s = await as(req, 'passenger'); return read(s, async (tx, run) => ({ watches: (await tx.query('select id, allocation_id, wish, matched_at, expires_at from watches where run_id=$1 and holder=$2 order by expires_at, id', [run.id, s.holder])).rows.map((r) => ({ id: r.id, journeyId: r.allocation_id, wish: r.wish, state: r.matched_at ? 'FOUND' : r.expires_at <= now() ? 'ENDED' : 'WATCHING', expiresAt: r.expires_at.toISOString() })) })); });
  change('DELETE', '/watches/:id', null, ['passenger'], async (tx, run, s, req) => {
    const id = params(req)['id']!, r = isUuid(id) ? await tx.query('delete from watches where id=$1 and run_id=$2 and holder=$3', [id, run.id, s.holder]) : { rowCount: 0 };
    if (!r.rowCount) throw new Refusal('NOT_AVAILABLE');
    return { status: 200, body: { stopped: true } };
  });

  // --- The board, and choosing one possible swap ---
  const asking = (s: Session) => limit(`ask:${s.runId}:${s.actor}`, 20, 10);
  change('POST', '/board/search', obj({ journeyId: JOURNEY, kind: oneOf(...KINDS), part: oneOf('FRONT', 'MIDDLE', 'REAR'), sameJourney: { type: 'boolean' }, sort: oneOf('FIT', 'RECENT') }, ['journeyId', 'sort']), ['passenger'], async (tx, run, s, req) => ({ status: 201, body: await searchBoard(tx, w, run, s, bodyOf<Search>(req)) }), (s) => limit(`board:${s.runId}:${s.actor}`, 30, 1));
  route('GET', '/board/:id', null, async (req) => { const s = await as(req, 'passenger'), n = Number((req.query as Record<string, string>)['page'] ?? 0); if (!Number.isSafeInteger(n) || n < 0) throw new Refusal('BAD_REQUEST'); return read(s, (tx, run) => boardPage(tx, w, run, s, params(req)['id']!, n)); });
  change('POST', '/board/ask', obj({ journeyId: JOURNEY, snapshot: UUID, post: UUID }), ['passenger'], async (tx, run, s, req) => ({ status: 201, body: await askPost(tx, w, run, s, bodyOf(req)) }), asking);
  change('POST', '/matches/ask', obj({ journeyId: JOURNEY, berth: int(1, 999) }), ['passenger'], async (tx, run, s, req) => ({ status: 201, body: await askBerth(tx, w, run, s, bodyOf(req)) }), asking);

  change('POST', '/me/alerts', obj({ journeyId: JOURNEY, mode: oneOf('ALL', 'DIGEST', 'OFF'), quiet: { anyOf: [{ type: 'null' }, obj({ from: int(0, 1439), to: int(0, 1439) })] } }), ['passenger'], async (tx, run, s, req) => {
    const { journeyId, ...alerts } = bodyOf<{ journeyId: string; mode: string; quiet: object | null }>(req);
    await mustBeMember(tx, s, journeyId);
    await tx.query('update memberships set alerts=$3 where run_id=$1 and allocation_id=$2', [run.id, journeyId, alerts]);
    return { status: 200, body: alerts };
  });
  change('POST', '/me/preferences', obj({ journeyId: JOURNEY, approaches: oneOf('OPEN', 'NONE') }), ['passenger'], async (tx, run, s, req) => {
    const b = bodyOf<{ journeyId: string; approaches: string }>(req);
    await mustBeMember(tx, s, b.journeyId);
    await tx.query('update memberships set approaches=$3 where run_id=$1 and allocation_id=$2', [run.id, b.journeyId, b.approaches]);
    if (b.approaches === 'NONE') await endPlansOf(tx, w, run, [b.journeyId], 'rider stopped approaches');
    return { status: 200, body: { approaches: b.approaches } };
  });

  // --- Parties and invitations ---
  const GOALS = { type: 'array', items: oneOf(...PARTY_GOALS), minItems: 1, maxItems: 3, uniqueItems: true };
  const partyFor = async (tx: Tx, run: Run, s: Session, id: string) => {
    const { rows: [p] } = isUuid(id) ? await tx.query('select p.id, m.allocation_id from parties p join party_members m on m.party_id=p.id join memberships x on x.run_id=m.run_id and x.allocation_id=m.allocation_id where p.run_id=$1 and p.id=$2 and x.holder=$3', [run.id, id, s.holder]) : { rows: [] };
    if (!p) throw new Refusal('NOT_AVAILABLE');
    await mustBeMember(tx, s, p.allocation_id);
    return { ...p, members: (await tx.query('select allocation_id from party_members where party_id=$1', [id])).rows.map((m) => m.allocation_id as string) } as { id: string; allocation_id: string; members: string[] };
  };
  change('POST', '/parties', obj({ journeyId: JOURNEY, goals: GOALS, allOrNone: { type: 'boolean' } }), ['passenger'], async (tx, run, s, req) => {
    const b = bodyOf<{ journeyId: string; goals: string[]; allOrNone: boolean }>(req);
    await mustBeMember(tx, s, b.journeyId);
    if ((await tx.query('select 1 from party_members where run_id=$1 and allocation_id=$2', [run.id, b.journeyId])).rowCount) throw new Refusal('DUPLICATE_REQUEST');
    const id = randomUUID();
    await tx.query('insert into parties values ($1,$2,$3,$4)', [id, run.id, JSON.stringify(b.goals), b.allOrNone]);
    await tx.query('insert into party_members values ($1,$2,$3)', [id, run.id, b.journeyId]);
    return { status: 201, body: { id, goals: b.goals, allOrNone: b.allOrNone, members: 1 } };
  });
  const invite = async (tx: Tx, run: Run, kind: 'PARTY' | 'SWAP', partyId: string | null, allocationId: string): Promise<Reply> => {
    const code = shortCode('INV-'), at = new Date(Math.min(later(w.now(), 10).getTime(), run.endsAt.getTime()));
    await tx.query('insert into invites values ($1,$2,$3,$4,$5,$6,null)', [sha(code), run.id, kind, partyId, allocationId, at]);
    return { status: 201, body: { code, expiresAt: at.toISOString(), note: 'Works once. It does not reserve a berth or agree to anything.' }, remember: { code: null, expiresAt: at.toISOString(), note: 'This code was shown once. Make a new one if you lost it.' } };
  };
  change('POST', '/parties/:id/invites', { type: 'object', additionalProperties: false }, ['passenger'], async (tx, run, s, req) => { const p = await partyFor(tx, run, s, params(req)['id']!); return invite(tx, run, 'PARTY', p.id, p.allocation_id); });
  change('POST', '/invites', obj({ journeyId: JOURNEY }), ['passenger'], async (tx, run, s, req) => { const { journeyId } = bodyOf<{ journeyId: string }>(req); await mustBeMember(tx, s, journeyId); return invite(tx, run, 'SWAP', null, journeyId); });
  change('POST', '/parties/:id/goals', obj({ goals: GOALS, allOrNone: { type: 'boolean' } }), ['passenger'], async (tx, run, s, req) => {
    const p = await partyFor(tx, run, s, params(req)['id']!), b = bodyOf<{ goals: string[]; allOrNone: boolean }>(req);
    await endPlansOf(tx, w, run, p.members, 'party changed');
    await tx.query('update parties set goals=$2, all_or_none=$3 where id=$1', [p.id, JSON.stringify(b.goals), b.allOrNone]);
    await afterChange(tx, run);
    return { status: 200, body: { id: p.id, ...b } };
  });
  change('POST', '/parties/:id/leave', { type: 'object', additionalProperties: false }, ['passenger'], async (tx, run, s, req) => {
    const p = await partyFor(tx, run, s, params(req)['id']!);
    await endPlansOf(tx, w, run, p.members, 'party changed');
    await tx.query('delete from party_members where party_id=$1 and allocation_id=$2', [p.id, p.allocation_id]);
    await afterChange(tx, run);
    return { status: 200, body: { left: true } };
  });
  change('POST', '/invites/redeem', obj({ code: text(40), journeyId: JOURNEY }), ['passenger'], async (tx, run, s, req) => {
    const b = bodyOf<{ code: string; journeyId: string }>(req);
    await mustBeMember(tx, s, b.journeyId);
    const { rows: [i] } = await tx.query('select * from invites where code_hash=$1 and run_id=$2 and used_at is null and expires_at > $3 for update', [sha(b.code), run.id, w.now()]);
    if (!i || i.allocation_id === b.journeyId) throw new Refusal('NOT_AVAILABLE');
    await tx.query('update invites set used_at=$2 where code_hash=$1', [i.code_hash, w.now()]);
    if (i.kind === 'PARTY') {
      if ((await tx.query('select 1 from party_members where run_id=$1 and allocation_id=$2', [run.id, b.journeyId])).rowCount) throw new Refusal('DUPLICATE_REQUEST');
      const others = (await tx.query('select allocation_id from party_members where party_id=$1', [i.party_id])).rows.map((r) => r.allocation_id as string);
      await endPlansOf(tx, w, run, [...others, b.journeyId], 'party changed');
      await tx.query('insert into party_members values ($1,$2,$3)', [i.party_id, run.id, b.journeyId]);
      await afterChange(tx, run);
      return { status: 201, body: { partyId: i.party_id } };
    }
    // Both people asked to see this exact swap. The usual rules still decide whether it is possible.
    const { input } = await matchInput(tx, w, run);
    const pair = [i.allocation_id as string, b.journeyId];
    const { rows: rights } = await tx.query("select allocation_id from memberships where run_id=$1 and allocation_id = any($2) and revoked_at is null and approaches='OPEN'", [run.id, pair]);
    const berth = (id: string) => { const a = input.chart.allocations.find((x) => x.id === id)!; return resourceId(runKey(input.chart.run), a.coachId ?? '-', a.berthNumber ?? 0); };
    const requests = pair.map((id, k) => ({ id: `invite-${k}`, allocationId: id, holder: input.chart.allocations.find((x) => x.id === id)!.holder, sequence: k, revision: 1, expiresAt: run.endsAt.getTime(), currentRank: 1, neutralHelper: false, options: [{ rank: 0, resources: [berth(pair[1 - k]!)] }] }));
    const g = buildGraph({ ...input, requests });
    const swap = g.ok && rights.length === 2 && run.mode === 'OPEN' ? proposeLoop(g.value, pair) : null;
    if (!swap?.ok) throw new Refusal('NOT_AVAILABLE');
    const p = await createPlan(tx, w, run, { ...input, requests }, [swap.value], undefined, new Map());
    return { status: 201, body: { planId: p.id } };
  }, (s) => limit(`redeem:${s.runId}:${s.actor}`, 10, 10));

  // --- Decisions ---
  change('POST', '/plans/:id/decisions', obj({ decision: oneOf('accept', 'decline', 'withdraw'), planDigest: DIGEST, seenRunRevision: int(0, 1e9) }), ['passenger'], (tx, run, s, req) => decide(tx, w, s, run, params(req)['id']!, versionOf(req), bodyOf(req)));
  change('POST', '/plans/:id/readiness', obj({ planDigest: DIGEST }), ['passenger'], (tx, run, s, req) => setReady(tx, w, s, run, params(req)['id']!, versionOf(req), bodyOf<{ planDigest: string }>(req).planDigest));
  change('POST', '/plans/:id/handover-reports', obj({ report: oneOf('MOVED', 'NOT_MOVED', 'NEEDS_HELP') }), ['passenger'], (tx, run, s, req) => report(tx, w, s, run, params(req)['id']!, bodyOf<{ report: 'MOVED' }>(req).report));

  // --- Inbox, safety, sharing, leaving ---
  const MESSAGES: Record<string, string> = { PLAN_OFFER: 'There is a new suggestion for your journey. Open it to see the details.', PLAN_ENDED: 'A suggestion has ended. Nothing changed.', READY_CHECK: 'Everyone has agreed. Open the plan and say if you are ready.', AGREED: 'The change is agreed in this demo. Open the plan to see it.', HELP_OPEN: 'Someone needs help with a change. Help is open for everyone in it.', WATCH_MATCH: 'Something you are watching for is now possible.', CHAT: 'There is a new chat message.' };
  route('GET', '/inbox', null, async (req) => { const s = await as(req, 'passenger'); return read(s, async (tx, run) => ({ items: (await tx.query('select id, type, ref, read, at from inbox where run_id=$1 and holder=$2 and not deleted order by at desc, id limit 100', [run.id, s.holder])).rows.map((r) => ({ ...r, text: MESSAGES[r.type] })) })); });
  change('POST', '/inbox/clear', { type: 'object', additionalProperties: false }, ['passenger'], async (tx, run, s) => { const r = await tx.query('update inbox set read=true, deleted=true where run_id=$1 and holder=$2 and not deleted', [run.id, s.holder]); return { status: 200, body: { cleared: r.rowCount, note: 'This clears messages only, never a decision.' } }; });
  change('PATCH', '/inbox/:id', obj({ action: oneOf('READ', 'DELETE') }), ['passenger'], async (tx, run, s, req) => {
    const id = params(req)['id']!, del = bodyOf<{ action: string }>(req).action === 'DELETE';
    const r = isUuid(id) ? await tx.query('update inbox set read=true, deleted=deleted or $4 where id=$1 and run_id=$2 and holder=$3', [id, run.id, s.holder, del]) : { rowCount: 0 };
    if (!r.rowCount) throw new Refusal('NOT_AVAILABLE');
    return { status: 200, body: { id, note: 'This changes the message only, never a decision.' } };
  });
  change('POST', '/blocks', obj({ planId: UUID }), ['passenger'], async (tx, run, s, req) => {
    const p = await loadPlan(tx, run.id, bodyOf<{ planId: string }>(req).planId), members = await membersOf(tx, p), mine = members.find((m) => m.holder === s.holder);
    if (!mine) throw new Refusal('NOT_AVAILABLE');
    for (const m of members) if (m !== mine) {
      await tx.query('insert into blocks values ($1,$2,$3) on conflict do nothing', [run.id, s.holder, m.holder]);
      const { rows } = await tx.query('select distinct a.plan_id from plan_members a join plan_members b on b.plan_id=a.plan_id and b.version=a.version where a.run_id=$1 and a.holder=$2 and b.holder=$3', [run.id, s.holder, m.holder]);
      for (const x of rows) { const q = await loadPlan(tx, run.id, x.plan_id); if (['PROPOSED', 'PARTIALLY_ACCEPTED', 'STAFF_REVIEW_PENDING', 'READY_CHECK'].includes(q.state)) await endPlan(tx, w, run, q, 'GO_STALE', 'server', 'contact limit'); }
    }
    await audit(tx, w, run.id, s.actor, 'BLOCK', { people: members.length - 1 });
    await afterChange(tx, run);
    return { status: 201, body: { done: true, note: 'You will not be matched with these people again on this trip. They are not told.' } };
  });
  change('POST', '/reports', obj({ kind: oneOf('HARASSMENT', 'COERCION', 'SAFETY', 'LOST_PROPERTY', 'OTHER'), text: text(500), planId: UUID }, ['kind', 'text']), ['passenger'], async (tx, run, s, req) => {
    const b = bodyOf<{ kind: string; text: string; planId?: string }>(req), id = randomUUID();
    if (b.planId && !(await membersOf(tx, await loadPlan(tx, run.id, b.planId))).some((m) => m.holder === s.holder)) throw new Refusal('NOT_AVAILABLE');
    await tx.query('insert into cases (id, run_id, holder, kind, text, plan_id, at) values ($1,$2,$3,$4,$5,$6,$7)', [id, run.id, s.holder ?? s.actor, b.kind, b.text, b.planId ?? null, w.now()]);
    await emit(tx, w, run.id, ['staff'], 'CASE', id);
    return { status: 201, body: { caseId: id, number: caseNumber(id), state: 'RECEIVED', simulated: true, note: 'Received by demo support only. This does not reach the railway or emergency services.' } };
  }, (s) => limit(`report:${s.runId}:${s.actor}`, 10, 60));
  /** A moderator sees what was reported and how the change stands, never who it is about. */
  route('GET', '/cases', null, async (req) => { const s = await as(req, 'passenger', 'moderator'), staff = s.role === 'moderator'; return read(s, async (tx, run) => {
    const { rows } = await tx.query('select * from cases where run_id=$1 and ($2 or holder=$3) order by at desc, id', [run.id, staff, s.holder ?? s.actor]), cases = [];
    for (const c of rows) {
      const plan = staff && c.plan_id ? await loadPlan(tx, run.id, c.plan_id) : null;
      cases.push({ id: c.id, number: caseNumber(c.id), kind: c.kind, text: c.text, state: c.state, note: c.note, at: c.at, appeal: c.appeal, canAppeal: !staff && c.state === 'RESOLVED' && c.appeal === null, ...(plan && { plan: { state: plan.state, reports: (await membersOf(tx, plan)).map((m) => m.report ?? 'UNKNOWN').sort() } }) });
    }
    return { cases };
  }); });
  change('POST', '/cases/:id/resolve', obj({ note: text(500) }), ['moderator'], async (tx, run, s, req) => { const id = params(req)['id']!; const r = isUuid(id) ? await tx.query("update cases set state='RESOLVED', note=$3 where id=$1 and run_id=$2 and state<>'RESOLVED'", [id, run.id, bodyOf<{ note: string }>(req).note]) : { rowCount: 0 }; if (!r.rowCount) throw new Refusal('NOT_AVAILABLE'); await audit(tx, w, run.id, s.actor, 'RESOLVE_CASE', { case: id }); return { status: 200, body: { id, state: 'RESOLVED' } }; });
  change('POST', '/cases/:id/appeal', obj({ text: text(500) }), ['passenger'], async (tx, run, s, req) => {
    const id = params(req)['id']!, r = isUuid(id) ? await tx.query("update cases set state='APPEALED', appeal=$4 where id=$1 and run_id=$2 and holder=$3 and state='RESOLVED' and appeal is null", [id, run.id, s.holder ?? s.actor, bodyOf<{ text: string }>(req).text]) : { rowCount: 0 };
    if (!r.rowCount) throw new Refusal('NOT_AVAILABLE');
    await audit(tx, w, run.id, s.actor, 'APPEAL', { case: id });
    await emit(tx, w, run.id, ['staff'], 'CASE', id);
    return { status: 200, body: { id, state: 'APPEALED' } };
  });
  /** One link at a time: a new one ends the one before. */
  change('POST', '/sharing', obj({ journeyId: JOURNEY }), ['passenger'], async (tx, run, s, req) => {
    const { journeyId } = bodyOf<{ journeyId: string }>(req), id = randomUUID(), token = secret();
    await mustBeMember(tx, s, journeyId);
    await tx.query('update shares set revoked_at=$4 where run_id=$1 and holder=$2 and allocation_id=$3 and revoked_at is null', [run.id, s.holder, journeyId, w.now()]);
    await tx.query('insert into shares (id, run_id, holder, allocation_id, token_hash, expires_at) values ($1,$2,$3,$4,$5,$6)', [id, run.id, s.holder, journeyId, sha(token), run.endsAt]);
    const rest = { id, expiresAt: run.endsAt.toISOString(), shows: 'Only whether the trip has not started, is under way, or has ended.' };
    return { status: 201, body: { ...rest, token }, remember: { ...rest, token: null, note: 'This link was shown once. Make a new one if you lost it.' } };
  });
  route('GET', '/sharing', null, async (req) => { const s = await as(req, 'passenger'); return read(s, async (tx, run) => {
    const journey = await journeyOf(tx, s), { rows: [x] } = await tx.query('select id, expires_at, opened_at from shares where run_id=$1 and holder=$2 and allocation_id=$3 and revoked_at is null and expires_at > $4', [run.id, s.holder, journey, now()]);
    return { preview: { simulated: true, stage: await stageOf(tx, w, run, journey) }, link: x ? { id: x.id, expiresAt: x.expires_at, openedAt: x.opened_at } : null };
  }); });
  change('POST', '/sharing/revoke', obj({ id: UUID }), ['passenger'], async (tx, run, s, req) => { const { rows: [r] } = isUuid(bodyOf<{ id: string }>(req).id) ? await tx.query('update shares set revoked_at=coalesce(revoked_at,$4) where id=$1 and run_id=$2 and holder=$3 returning views', [bodyOf<{ id: string }>(req).id, run.id, s.holder, w.now()]) : { rows: [] }; if (!r) throw new Refusal('NOT_AVAILABLE');
    // Stop means stop: a page that still remembers an older link must not leave a newer one alive.
    await tx.query('update shares set revoked_at=$3 where run_id=$1 and holder=$2 and revoked_at is null', [run.id, s.holder, w.now()]); return { status: 200, body: { revoked: true, views: r.views } }; });
  route('GET', '/shared/:token', null, async (req) => {
    limit(`shared:${req.ip}`, 120, 1);
    return transaction(db, async (tx) => {
      const { rows: [x] } = await tx.query('update shares set views=views+1, opened_at=(opened_at || $2::timestamptz)[greatest(1, cardinality(opened_at) - 18):] where token_hash=$1 and revoked_at is null and expires_at > $2 returning *', [sha(params(req)['token']!), now()]);
      if (!x) return refuse('NOT_AVAILABLE');
      const { rows: [r] } = await tx.query('select * from runs where id=$1', [x.run_id]);
      return { status: 200, body: { simulated: true, stage: await stageOf(tx, w, { id: r.id, revision: r.revision, mode: r.mode, policy: r.policy, endsAt: r.ends_at }, x.allocation_id), expiresAt: x.expires_at } };
    });
  });

  // --- Chat, groups and the moving train ---
  const talking = (s: Session) => limit(`say:${s.runId}:${s.actor}`, 10, 1);
  route('GET', '/rooms/:id', null, async (req) => { const s = await as(req, 'passenger'); return read(s, (tx, run) => readRoom(tx, w, run, s, params(req)['id']!)); });
  change('POST', '/rooms/:id/join', obj({ level: oneOf('OFF', 'PRESETS', 'TEXT'), muted: { type: 'boolean' } }, ['level']), ['passenger'], async (tx, run, s, req) => { await join(tx, w, run, s, params(req)['id']!, bodyOf(req)); return { status: 200, body: { saved: true } }; });
  change('POST', '/rooms/:id/messages', obj({ preset: oneOf(...PRESETS), text: text(200), note: text(80) }, []), ['passenger'], async (tx, run, s, req) => ({ status: 201, body: await say(tx, w, run, s, params(req)['id']!, bodyOf(req)) }), talking);
  change('POST', '/rooms/:id/report', obj({ message: UUID }), ['passenger'], async (tx, run, s, req) => ({ status: 201, body: await reportMessage(tx, w, run, s, params(req)['id']!, bodyOf<{ message: string }>(req).message) }), (s) => limit(`report:${s.runId}:${s.actor}`, 10, 60));
  route('GET', '/parties', null, async (req) => { const s = await as(req, 'passenger'); return read(s, (tx, run) => partiesOf(tx, run, s)); });
  change('POST', '/parties/:id/polls', obj({ question: text(100), options: { type: 'array', items: text(60), minItems: 2, maxItems: 4 } }), ['passenger'], async (tx, run, s, req) => ({ status: 201, body: await startPoll(tx, w, run, s, params(req)['id']!, bodyOf(req)) }), talking);
  change('POST', '/polls/:id/vote', obj({ option: int(0, 3) }), ['passenger'], async (tx, run, s, req) => { await vote(tx, w, run, s, params(req)['id']!, bodyOf<{ option: number }>(req).option); return { status: 200, body: { saved: true, note: 'A vote is an opinion. It agrees to nothing.' } }; });
  route('GET', '/journeys/:id/travel', null, async (req) => { const s = await as(req, 'passenger'); return read(s, async (tx, run) => { const id = params(req)['id']!; await mustBeMember(tx, s, id); return travelView(tx, w, run, id); }); });
  /** Private. Riders are never scored, and nobody in the plan sees it. */
  change('POST', '/plans/:id/feedback', obj({ answer: oneOf('GOOD', 'MIXED', 'BAD') }), ['passenger'], async (tx, run, s, req) => {
    const p = await loadPlan(tx, run.id, params(req)['id']!);
    if (!['COMPLETED', 'DISPUTED'].includes(p.state) || !(await membersOf(tx, p)).some((m) => m.holder === s.holder)) throw new Refusal('NOT_AVAILABLE');
    await tx.query('insert into feedback values ($1,$2,$3,$4) on conflict (plan_id, holder) do update set answer=excluded.answer', [p.id, run.id, s.holder, bodyOf<{ answer: string }>(req).answer]);
    return { status: 201, body: { saved: true } };
  });
  route('DELETE', '/me', null, async (req) => { const s = await as(req, 'passenger'); return withRun(w, s.runId, async (tx, run) => {
    const mine = (await tx.query('select allocation_id from memberships where run_id=$1 and holder=$2', [run.id, s.holder])).rows.map((r) => r.allocation_id as string);
    await endPlansOf(tx, w, run, mine, 'rider left');
    await tx.query('update memberships set revoked_at=$3 where run_id=$1 and holder=$2', [run.id, s.holder, w.now()]);
    await tx.query('delete from party_members where run_id=$1 and allocation_id = any($2)', [run.id, mine]);
    for (const t of ['requests', 'watches', 'inbox', 'shares', 'board_searches', 'room_members', 'messages', 'feedback', 'sessions']) await tx.query(`delete from ${t} where run_id=$1 and holder=$2`, [run.id, s.holder]);
    await tx.query('delete from votes where holder=$2 and poll_id in (select id from polls where run_id=$1)', [run.id, s.holder]);
    await tx.query('delete from sessions where run_id=$1 and actor=$2', [run.id, s.actor]);
    await tx.query('delete from idempotency where run_id=$1 and principal=$2', [run.id, s.actor]);
    await tx.query('delete from invites where run_id=$1 and allocation_id = any($2)', [run.id, mine]);
    const kept = (await tx.query('select 1 from cases where run_id=$1 and holder=$2', [run.id, s.holder])).rowCount;
    await audit(tx, w, run.id, 'server', 'DELETE_ME', {});
    return { status: 200, body: { deleted: true, kept: [...(kept ? ['Your report is kept for the moderator until this demo ends.'] : []), 'A record that a made-up rider agreed or declined is kept until this demo ends.'] } };
  }); });

  // --- Staff. All of it is simulated. ---
  const operator = (url: string, body: object, work: (tx: Tx, run: Run, s: Session, req: FastifyRequest) => Promise<Reply>) => change('POST', url, body, ['operator'], work, sameRun);
  operator('/runs/:id/match', { type: 'object', additionalProperties: false }, async (tx, run) => ({ status: 200, body: { proposals: await matchRound(tx, w, run) } }));
  operator('/runs/:id/mode', obj({ mode: oneOf('OPEN', 'PAUSED', 'FROZEN'), seenRunRevision: int(0, 1e9), reason: text(200) }), async (tx, run, s, req) => {
    const b = bodyOf<{ mode: string; seenRunRevision: number; reason: string }>(req);
    if (b.mode === 'OPEN' && b.seenRunRevision !== run.revision) throw new Refusal('STALE_SNAPSHOT');
    await tx.query('update runs set mode=$2 where id=$1', [run.id, b.mode]);
    await audit(tx, w, run.id, s.actor, 'MODE', { mode: b.mode, reason: b.reason });
    return { status: 200, body: { mode: b.mode, runRevision: run.revision } };
  });
  operator('/runs/:id/changes', { ...obj({ type: oneOf('REMOVE_COACH', 'RENAME_COACH', 'SKIP_STOP', 'DELAY'), coach: JOURNEY, to: text(24), call: int(0, 200), fromCall: int(0, 200), minutes: int(1, 5000), verified: { type: 'boolean' } }, ['type']) }, async (tx, run, s, req) => {
    const { verified = false, ...c } = bodyOf<TrainChange & { verified?: boolean }>(req);
    const before = await loadChart(tx, run.id, run.revision), after = applyChange(before, c as TrainChange);
    if (!after.ok) throw new Refusal('BAD_REQUEST');
    const next: Run = { ...run, revision: after.value.sourceRevision };
    await tx.query('insert into run_charts values ($1,$2,$3)', [run.id, next.revision, after.value]);
    await tx.query('update runs set revision=$2 where id=$1', [run.id, next.revision]);
    await audit(tx, w, run.id, s.actor, 'TRAIN_CHANGED', { ...c, verified, revision: next.revision });
    // A plan survives only if its coach is provably untouched and the timetable is the same.
    const renames = c.type === 'RENAME_COACH' && verified ? [{ physicalId: c.coach, from: before.coaches.find((x) => x.physicalId === c.coach)!.displayName, to: c.to }] : [];
    const safe = new Set(c.type === 'SKIP_STOP' || c.type === 'DELAY' ? [] : compareCoaches(before.coaches, after.value.coaches, renames).filter((x) => x.result !== 'FROZEN').map((x) => x.physicalId));
    const { rows } = await tx.query('select allocation_id, resource from assignments where run_id=$1', [run.id]);
    await endPlansOf(tx, w, next, rows.filter((r) => !safe.has((r.resource as string).split('/')[1]!)).map((r) => r.allocation_id), 'train changed');
    await tx.query("update plans set run_revision=$2 where run_id=$1 and state in ('PROPOSED','PARTIALLY_ACCEPTED','ALL_PASSENGERS_ACCEPTED','STAFF_REVIEW_PENDING','APPROVED','READY_CHECK')", [run.id, next.revision]);
    const { rows: people } = await tx.query('select holder from memberships where run_id=$1 and revoked_at is null', [run.id]);
    await emit(tx, w, run.id, people.map((p) => p.holder), 'TRAIN_CHANGED', null);
    return { status: 200, body: { runRevision: next.revision } };
  });
  operator('/runs/:id/travel', obj({ speed: int(1, 600) }), async (tx, run, s, req) => { const { speed } = bodyOf<{ speed: number }>(req); await startTrain(tx, w, run, speed); await audit(tx, w, run.id, s.actor, 'START_TRAIN', { speed }); return { status: 200, body: { started: true } }; });
  operator('/runs/:id/memberships/revoke', obj({ journeyId: JOURNEY, reason: text(200) }), async (tx, run, s, req) => {
    const b = bodyOf<{ journeyId: string; reason: string }>(req);
    if (!(await tx.query('update memberships set revoked_at=$3 where run_id=$1 and allocation_id=$2', [run.id, b.journeyId, w.now()])).rowCount) throw new Refusal('NOT_AVAILABLE');
    await endPlansOf(tx, w, run, [b.journeyId], 'membership ended');
    await audit(tx, w, run.id, s.actor, 'REVOKE', b);
    return { status: 200, body: { revoked: true } };
  });
  route('GET', '/reviews', null, async (req) => { const s = await as(req, 'reviewer'); return read(s, async (tx, run) => ({ simulated: true, queue: (await tx.query("select id, version, digest, state, created_at, expires_at from plans where run_id=$1 and not superseded and state in ('STAFF_REVIEW_PENDING','DISPUTED') order by expires_at", [run.id])).rows })); });
  change('POST', '/reviews/:id/decision', obj({ version: int(1, 1e6), planDigest: DIGEST, decision: oneOf('APPROVE', 'REJECT', 'SUGGEST'), reason: text(300), participants: { type: 'array', items: JOURNEY, minItems: 2, maxItems: 4, uniqueItems: true } }, ['version', 'planDigest', 'decision', 'reason']), ['reviewer'], (tx, run, s, req) => review(tx, w, s, run, params(req)['id']!, bodyOf(req)));
  change('POST', '/staff/plans/:id/view', obj({ reason: text(200, 3) }), ['reviewer'], async (tx, run, s, req) => {
    const p = await loadPlan(tx, run.id, params(req)['id']!), members = await membersOf(tx, p);
    await audit(tx, w, run.id, s.actor, 'OPENED_FULL_PLAN', { reason: bodyOf<{ reason: string }>(req).reason }, p);
    const compared = await comparePlan(tx, w, run, p);
    const moves = p.body.swaps.flatMap((x) => x.moves);
    return { status: 200, body: { simulated: true, id: p.id, version: p.version, digest: p.digest, state: p.state, engine: p.body.engine, ...compared, labels: undefined, members: members.map((m) => { const x = moves.find((y) => y.allocationId === m.allocation_id)!; return { journeyId: m.allocation_id, label: compared.labels[m.allocation_id], from: x.from.split('/').slice(1).join('-'), to: x.to.split('/').slice(1).join('-'), board: x.board, alight: x.alight, decision: m.decision, ready: m.ready_at !== null, report: m.report ?? 'UNKNOWN' }; }) } };
  });
  route('GET', '/staff/desk', null, async (req) => { const s = await as(req, 'reviewer', 'moderator', 'operator', 'auditor'); return read(s, (tx, run) => deskOf(tx, w, run, s)); });
  change('POST', '/staff/desk/:id', obj({ action: oneOf('TAKE', 'RELEASE', 'DONE') }), ['reviewer', 'moderator'], async (tx, run, s, req) => { const { action } = bodyOf<{ action: 'TAKE' }>(req); await handle(tx, w, run, s, params(req)['id']!, action); return { status: 200, body: { done: action } }; });
  change('POST', '/staff/desk/:id/notes', obj({ text: text(300) }), ['reviewer', 'moderator'], async (tx, run, s, req) => { await addNote(tx, w, run, s, params(req)['id']!, bodyOf<{ text: string }>(req).text); return { status: 201, body: { saved: true } }; });
  route('GET', '/staff/desk/:id/history', null, async (req) => { const s = await as(req, 'reviewer', 'moderator'); return read(s, (tx, run) => history(tx, run, s, params(req)['id']!)); });
  change('POST', '/staff/plans/:id/dry', obj({ participants: { type: 'array', items: JOURNEY, minItems: 2, maxItems: 4, uniqueItems: true } }), ['reviewer'], async (tx, run, _s, req) => ({ status: 200, body: await dryRun(tx, w, run, params(req)['id']!, bodyOf<{ participants: string[] }>(req).participants) }));
  route('GET', '/staff/coach', null, async (req) => { const s = await as(req, 'reviewer', 'operator'); return read(s, (tx, run) => coachView(tx, run)); });
  route('GET', '/staff/results', null, async (req) => { const s = await as(req, 'operator'); limit(`results:${s.runId}`, 30, 1); return read(s, (tx, run) => results(tx, w, run)); });
  const NOTHING = { type: 'object', additionalProperties: false };
  change('POST', '/staff/optimize', NOTHING, ['operator'], async (tx, run, s) => ({ status: 201, body: await optimize(tx, w, run, s) }), (s) => limit(`results:${s.runId}`, 30, 1));
  route('GET', '/staff/optimize/:id', null, async (req) => { const s = await as(req, 'operator'); return read(s, (tx, run) => view(tx, w, run, params(req)['id']!)); });
  change('POST', '/staff/optimize/:id/send', NOTHING, ['operator'], async (tx, run, s, req) => ({ status: 200, body: await send(tx, w, run, s, params(req)['id']!) }));
  change('POST', '/staff/optimize/:id/explain', obj({ list: oneOf('SWAPS', 'OTHERS'), index: int(0, 1000) }), ['operator'], async (tx, run, _s, req) => ({ status: 200, body: await explain(tx, run, params(req)['id']!, bodyOf(req)) }), (s) => limit(`explain:${s.runId}`, 60, 1));
  change('POST', '/staff/plans/:id/repair', NOTHING, ['reviewer'], async (tx, run, _s, req) => ({ status: 200, body: await repair(tx, w, run, params(req)['id']!) }), (s) => limit(`results:${s.runId}`, 30, 1));
  change('POST', '/staff/plans/:id/repair/send', obj({ mark: DIGEST }), ['reviewer'], async (tx, run, s, req) => ({ status: 200, body: await sendRepair(tx, w, run, s, params(req)['id']!, bodyOf<{ mark: string }>(req).mark) }));
  change('POST', '/staff/cases/:id/export', obj({ reason: text(200, 3) }), ['moderator'], async (tx, run, s, req) => ({ status: 200, body: await exportCase(tx, w, run, s, params(req)['id']!, bodyOf<{ reason: string }>(req).reason) }));
  route('GET', '/audit', null, async (req) => { const s = await as(req, 'auditor'); return read(s, async (tx, run) => ({ entries: (await tx.query('select seq, at, actor, action, plan_id, plan_version, detail from audit where run_id=$1 order by seq limit 1000', [run.id])).rows })); });

  // --- Housekeeping ---
  app.decorate('sweep', async () => {
    const t = now();
    await db.query('delete from sessions where expires_at <= $1', [t]);
    await db.query('delete from otps where expires_at <= $1', [t]);
    await db.query('delete from invites where expires_at <= $1', [t]);
    await db.query('delete from board_searches where expires_at <= $1', [t]);
    for (const x of ['messages', 'polls', 'room_members']) await db.query(`delete from ${x} where run_id in (select id from runs where ends_at <= $1)`, [t]);
    await db.query('delete from runs where last_active_at <= $1', [later(t, -24 * 60)]);
    for (const { id } of (await db.query("select id from runs where mode <> 'FROZEN'")).rows) {
      await transaction(db, async (tx) => {
        const { rows: [r] } = await tx.query('select * from runs where id=$1 for update', [id]);
        if (r) await sweepRun(tx, w, { id: r.id, revision: r.revision, mode: r.mode, policy: r.policy, endsAt: r.ends_at });
      });
    }
  });
  app.decorate('failNextCommit', (at: FaultPoint) => { w.fault = at; });
  return app;
}
