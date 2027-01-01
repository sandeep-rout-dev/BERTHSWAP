import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import type pg from 'pg';
import { HTTPS_ONLY, SITE_HEADERS, sha, transaction, type Site, type Tx } from '@berthswap/api/shared';
import { sample, type Provider } from '@berthswap/guide';
import { guideRoutes } from './guide.ts';
import { lockAddress, openAddress, type Mail } from './mail.ts';
import { BAY, KINDS, findSwaps, type Place } from './match.ts';

export const CLASSES = ['SL', '3A', '3E', '2A', '1A'] as const;
/** What a person is told. Never a detail about anybody else. */
export const SAY = {
  BAD_REQUEST: [400, 'Something is missing or not written correctly. Please check it.'], SIGN_IN: [401, 'Please sign in again.'], NOT_FOUND: [404, 'This is no longer available.'], SLOW_DOWN: [429, 'Too many tries. Please wait a little.'],
  INVITE_NEEDED: [403, 'This is a private trial. Enter the invitation code you were given. If you have one, it may be used up or too old.'], MAIL_DOWN: [503, 'We could not send the e-mail. Please try again in a few minutes.'],
  NOT_UNDERSTOOD: [400, 'We could not read that coach order. Write it from the engine, like: ENG-SLR-GS-S1-S2-B1'], NEED_SIDE: [409, 'First tell us the coach order and on which side the engine is at this platform.'], NO_SUCH_COACH: [400, 'That coach is not in the order.'],
  WRONG_CODE: [400, 'That code is wrong or too old. Ask for a new one.'], BAD_DAY: [400, 'Choose a travel date from today up to 120 days ahead.'], SAME_STATION: [400, 'The two stations must be different.'],
  BERTH_TAKEN: [409, 'Someone has already entered this berth for this trip. Check your ticket. If it is yours, report a problem and a person will look at it.'], ALREADY_ADDED: [409, 'You have already added this trip.'],
  PNR_OTHER_TRAIN: [409, 'This PNR was entered with another train or date. Check your ticket.'], PNR_FULL: [409, 'Six people have already been added with this PNR.'],
  IN_SWAP: [409, 'You have an agreed swap on this trip. Cancel it first.'], NOT_INTERESTED: [409, 'That person is not interested in this swap.'], ALREADY_ASKED: [409, 'You have already asked this person. Please wait for the answer.'], TOO_MANY_ASKS: [409, 'You can ask up to three people at a time.'], BUSY: [409, 'That person has several requests waiting. Try again later.'], NEAR_UNKNOWN: [400, '“Near a berth” needs a coach, and works only for sleeper (SL) and 3A.'], NOTHING_WANTED: [400, 'Say which berth types or which coach you would like.'],
  OVER: [409, 'This request has ended. Nobody has to move.'], ACCOUNT_CLOSED: [403, 'This account was closed after a report.'], INTERNAL: [500, 'Something went wrong. Nothing was changed.'],
} as const satisfies Record<string, readonly [number, string]>;
export type Code = keyof typeof SAY;
class No extends Error { readonly code: Code; constructor(code: Code) { super(code); this.code = code; } }

const UUID = '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
const DAY = 86_400_000, INDIA = 5.5 * 3_600_000;
const obj = (properties: object, required = Object.keys(properties)) => ({ type: 'object', additionalProperties: false, properties, required }) as const;
const WISH = { mode: { enum: ['LOOKING', 'ASK_ME', 'PAUSED'] }, wantKinds: { type: 'array', items: { enum: KINDS }, maxItems: 6, uniqueItems: true }, wantCoach: { anyOf: [{ type: 'null' }, { type: 'string', pattern: '^[A-Z]{1,2}[0-9]{1,2}$' }] }, wantNear: { anyOf: [{ type: 'null' }, { type: 'integer', minimum: 1, maximum: 99 }] } };
const TRIP = obj({ pnr: { type: 'string', pattern: '^[0-9]{10}$' }, train: { type: 'string', pattern: '^[0-9]{5}$' }, day: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }, board: { type: 'string', pattern: '^[A-Z]{1,5}$' }, alight: { type: 'string', pattern: '^[A-Z]{1,5}$' }, class: { enum: CLASSES }, coach: { type: 'string', pattern: '^[A-Z]{1,2}[0-9]{1,2}$' }, berth: { type: 'integer', minimum: 1, maximum: 99 }, kind: { enum: KINDS }, ...WISH });
const EMAIL = { type: 'string', maxLength: 200, pattern: '^\\s*[^\\s@]+@[^\\s@]+\\.[^\\s@]+\\s*$' }, NONE = { type: 'null' };

/** Invitations are typed by hand, so capitals, spaces and dashes do not matter. */
export const inviteMac = (key: string, code: string) => createHmac('sha256', key).update(`invite:${code.toUpperCase().replace(/[^A-Z0-9]/g, '')}`).digest('hex');
export interface Real extends FastifyInstance { sweep(): Promise<void>; readonly everyRoute: { method: string; url: string; body?: object }[] }
export interface Options { readonly db: pg.Pool; readonly now: () => Date; /** Turns e-mail addresses and PNRs into fingerprints. Whoever has the database but not this key cannot turn them back. */ readonly key: string; readonly mail: Mail; readonly site?: Site;
  /** Behind a host that adds HTTPS. `proxies` is how many of its servers stand before this one. */ readonly hosted?: { readonly proxies: number };
  /** New people need an invitation. */ readonly invited?: boolean; /** Where the site is, for links in e-mails. */ readonly address?: string; /** Who answers questions. */ readonly contact?: string; /** Coach orders and platforms that passengers did not give. */ readonly provider?: Provider }

export function buildReal({ db, now, key, mail, site, hosted, invited = false, address = 'http://127.0.0.1:4320', contact = '', provider = sample }: Options): Real {
  if (key.length < 32) throw new Error('The key is too short.');
  const app = Fastify({ logger: false, trustProxy: hosted ? (_a: string, hop: number) => hop < hosted.proxies : false, bodyLimit: 8 * 1024, ajv: { customOptions: { removeAdditional: false, coerceTypes: false, useDefaults: false } } }) as unknown as Real;
  app.removeContentTypeParser('text/plain');
  const everyRoute: Real['everyRoute'] = []; app.decorate('everyRoute', everyRoute);
  app.addHook('onRoute', (r) => { for (const method of [r.method].flat()) if (method !== 'HEAD' && r.url.startsWith('/api')) everyRoute.push({ method, url: r.url, ...(r.schema?.body !== undefined && { body: r.schema.body as object }) }); });
  const mac = (what: string, text: string) => createHmac('sha256', key).update(`${what}:${text}`).digest('hex');
  const today = () => new Date(now().getTime() + INDIA).toISOString().slice(0, 10), ago = (days: number) => new Date(now().getTime() + INDIA - days * DAY).toISOString().slice(0, 10);
  /** Counts what happened for the trial's results, without who. */
  const tally = (tx: Tx, what: string, n = 1) => tx.query('insert into tally select $1::date, $2 from generate_series(1, $3::int)', [today(), what, n]);
  /** Notes that someone should be told. Sent later, only to those who asked for e-mails. */
  const alert = (tx: Tx, plan: string, what: 'ASKED' | 'AGREED' | 'CALLED_OFF', except: string | null = null) => tx.query('insert into alerts (account, plan, what, created_at, next_at) select t.account, $1, $2, $3, $3 from moves m join trips t on t.id=m.trip join accounts a on a.id=t.account where m.plan=$1 and a.mailbox is not null and t.account is distinct from $4::uuid on conflict do nothing', [plan, what, now(), except]);
  const windows = new Map<string, { start: number; count: number }>();
  const limit = (name: string, most: number, minutes: number) => { const t = now().getTime(), old = windows.get(name), x = old && t - old.start < minutes * 60_000 ? old : { start: t, count: 0 }; x.count++; windows.set(name, x); if (windows.size > 50_000) for (const [k, v] of windows) if (t - v.start > DAY) windows.delete(k); if (x.count > most) throw new No('SLOW_DOWN'); };

  const cookie = (token: string, seconds: number) => `berthswap=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${hosted ? '; Secure' : ''}`;
  const tokenOf = (req: FastifyRequest) => /(?:^|; )berthswap=([\w-]{43})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
  const who = async (req: FastifyRequest): Promise<string> => {
    const token = tokenOf(req), { rows: [s] } = token ? await db.query('select s.account, a.closed from sessions s join accounts a on a.id=s.account where token_hash=$1 and expires_at>$2', [sha(token), now()]) : { rows: [] };
    if (!s) throw new No('SIGN_IN'); if (s.closed) throw new No('ACCOUNT_CLOSED'); limit(`all:${s.account}`, 300, 1); return s.account;
  };
  const idOf = (req: FastifyRequest) => { const { id } = req.params as { id: string }; if (!new RegExp(UUID).test(id)) throw new No('NOT_FOUND'); return id; };

  // --- One trip at a time: everything about people on the same trip happens in order. ---
  const KEY = "train||'|'||day||'|'||board||'|'||alight||'|'||class";
  const lock = (tx: Tx, tripKey: string) => tx.query('select pg_advisory_xact_lock(hashtextextended($1, 5))', [tripKey]);
  const locked = async (tx: Tx, account: string, id: string) => {
    const { rows: [t] } = await tx.query(`select ${KEY} as key from trips where id=$1 and account=$2`, [id, account]); if (!t) throw new No('NOT_FOUND'); await lock(tx, t.key);
    const { rows: [trip] } = await tx.query(`select *, day::text as day, ${KEY} as key from trips where id=$1 and account=$2`, [id, account]); if (!trip) throw new No('NOT_FOUND'); return trip;
  };
  const deadline = (day: string) => new Date(now().getTime() + (day <= today() ? 1 : day <= ago(-1) ? 4 : 24) * 3_600_000);
  const end = async (tx: Tx, plan: string, reason: string, by: string | null = null) => { if ((await tx.query("select 1 from plans where id=$1 and state='AGREED'", [plan])).rowCount) { await alert(tx, plan, 'CALLED_OFF', by); await tally(tx, 'CALLED_OFF'); } await tx.query("update plans set state='ENDED', reason=$2, ended_at=$3 where id=$1", [plan, reason, now()]); await tx.query('update trips set agreed=false where id in (select trip from moves where plan=$1 and agreed)', [plan]); await tx.query('update moves set agreed=false where plan=$1', [plan]); };
  const open = async (tx: Tx, tripKey: string, day: string, moves: { trip: string; takes: string }[], first: string | null) => { const { rows: [p] } = await tx.query("insert into plans (trip_key, state, auto, created_at, expires_at) values ($1,'ASKING',$2,$3,$4) returning id", [tripKey, first === null, now(), deadline(day)]); for (const m of moves) await tx.query('insert into moves (plan, trip, takes, asked_first, answer) values ($1,$2,$3,$4,$5)', [p.id, m.trip, m.takes, m.trip === first, m.trip === first ? 'YES' : null]); await alert(tx, p.id, 'ASKED', first && (await tx.query('select account from trips where id=$1', [first])).rows[0].account); await tally(tx, first ? 'ASKED_BY_PERSON' : 'ASKED_BY_APP', moves.length - (first ? 1 : 0)); return p.id as string; };

  /** Looks for circles among people who said what they want and are not already being asked by the app. */
  const match = async (tx: Tx, tripKey: string) => {
    const { rows } = await tx.query(`select id, coach, berth, kind, account, want_kinds, want_coach, want_near, day::text as day from trips t where ${KEY}=$1 and mode='LOOKING' and not agreed and day >= $2 and not exists (select 1 from moves m join plans p on p.id=m.plan where m.trip=t.id and p.auto and p.state='ASKING') order by created_at, id`, [tripKey, ago(1)]);
    if (rows.length < 2) return;
    const ids = rows.map((r) => r.id), no = new Set((await tx.query('select taker, giver from refusals where taker=any($1)', [ids])).rows.map((r) => `${r.taker}|${r.giver}`)), by = new Map(rows.map((r) => [r.id, r.account]));
    const apart = new Set((await tx.query('select account, other from blocks where account=any($1) and other=any($1)', [[...by.values()]])).rows.flatMap((r) => [`${r.account}|${r.other}`, `${r.other}|${r.account}`]));
    const places: Place[] = rows.map((r) => ({ id: r.id, coach: r.coach, berth: r.berth, kind: r.kind, wantKinds: r.want_kinds, wantCoach: r.want_coach, wantNear: r.want_near }));
    for (const circle of findSwaps(places, (a, b) => no.has(`${a}|${b}`), (a, b) => by.get(a) === by.get(b) || apart.has(`${by.get(a)}|${by.get(b)}`))) await open(tx, tripKey, rows[0].day, circle, null);
  };
  /** Ends what a person is part of when their own details change or they leave. */
  const release = async (tx: Tx, trip: string, reason: string) => { for (const p of (await tx.query("select p.id from plans p join moves m on m.plan=p.id where m.trip=$1 and p.state<>'ENDED'", [trip])).rows) await end(tx, p.id, reason); };

  const planView = async (account: string) => (await db.query(`select p.id, p.state, p.reason, p.auto, p.expires_at, p.ended_at, m.trip, m.answer, m.outcome, m.asked_first, g.coach, g.kind, case when p.state='AGREED' then g.berth end as berth, (select count(*)::int from moves x where x.plan=p.id) as people, (select count(*)::int from moves x where x.plan=p.id and x.answer='YES') as yes
    from moves m join plans p on p.id=m.plan join trips t on t.id=m.trip left join trips g on g.id=m.takes where t.account=$1 and (p.state<>'ENDED' or p.ended_at > $2) order by p.created_at desc limit 60`, [account, new Date(now().getTime() - 2 * DAY)])).rows
    .map((p) => ({ id: p.id, trip: p.trip, state: p.state, reason: p.reason, byApp: p.auto, iAsked: p.asked_first, expiresAt: p.expires_at, people: p.people, yes: p.yes, myAnswer: p.answer, myOutcome: p.outcome, get: { coach: p.coach, kind: p.kind, berth: p.berth } }));

  app.setErrorHandler((e: Error & { statusCode?: number; code?: string; constraint?: string }, _req, reply) => {
    const code: Code = e instanceof No ? e.code : e.constraint === 'one_claim' ? 'BERTH_TAKEN' : e.constraint === 'one_place' ? 'ALREADY_ADDED' : e.statusCode && e.statusCode < 500 ? 'BAD_REQUEST' : 'INTERNAL';
    if (code === 'INTERNAL') process.stderr.write(`Server error: ${e.name}\n`);
    return reply.status(SAY[code][0]).send({ code, message: SAY[code][1] });
  });
  app.setNotFoundHandler((req, reply) => { const page = req.method === 'GET' ? site?.get(req.url.split('?')[0]!) : undefined; if (!page) return reply.status(404).send({ code: 'NOT_FOUND', message: SAY.NOT_FOUND[1] }); return reply.headers({ ...SITE_HEADERS, 'content-type': page.type, vary: 'accept-encoding', ...(/\bgzip\b/.test(String(req.headers['accept-encoding'])) && { 'content-encoding': 'gzip' }), 'cache-control': req.url.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' }).send(/\bgzip\b/.test(String(req.headers['accept-encoding'])) ? page.small : page.body); });
  app.addHook('onRequest', async (req, reply) => {
    reply.headers({ 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...(hosted && HTTPS_ONLY) });
    const from = req.headers['sec-fetch-site']; if (req.method !== 'GET' && from !== undefined && from !== 'same-origin') throw new No('BAD_REQUEST');
  });

  app.get('/api/health', async () => { await db.query('select 1'); return { status: 'ok' }; });
  app.get('/api/about', async () => ({ invited, contact }));
  /** Shows visitors their own address as the server sees it, to check that the host is set up rightly. */
  app.get('/api/address', async (req) => { limit(`address:${req.ip}`, 30, 1); return { address: req.ip }; });
  app.post('/api/code', { schema: { body: obj({ email: EMAIL }) } }, async (req, reply) => {
    const email = (req.body as { email: string }).email.trim().toLowerCase(), m = mac('email', email); limit(`ip:${req.ip}`, 20, 10); limit(`mail:${m}`, 3, 10); limit('mail', 250, 1440);
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    await db.query('insert into codes values ($1,$2,0,$3) on conflict (email_mac) do update set code_mac=$2, tries=0, expires_at=$3', [m, mac('code', `${m}:${code}`), new Date(now().getTime() + 600_000)]);
    try { await mail(email, `${code} is your BerthSwap code`, `Your code is ${code}. It works once, for ten minutes.\n\nIf you did not ask for it, ignore this message. Never tell anyone the code. BerthSwap is not a railway service.`); } catch { await db.query('delete from codes where email_mac=$1', [m]); throw new No('MAIL_DOWN'); }
    return reply.status(202).send({ sent: true });
  });
  app.post('/api/session', { schema: { body: obj({ email: EMAIL, code: { type: 'string', pattern: '^\\d{6}$' }, agree: { const: true }, alerts: { type: 'boolean' }, invite: { type: 'string', maxLength: 40 } }, ['email', 'code', 'agree']) } }, async (req, reply) => {
    limit(`try:${req.ip}`, 30, 10); const b = req.body as { email: string; code: string; alerts?: boolean; invite?: string }, m = mac('email', b.email.trim().toLowerCase());
    const { rows: [c] } = await db.query('update codes set tries=tries+1 where email_mac=$1 and expires_at>$2 and tries<5 returning code_mac', [m, now()]);
    if (!c || !timingSafeEqual(Buffer.from(c.code_mac), Buffer.from(mac('code', `${m}:${b.code}`)))) throw new No('WRONG_CODE');
    const token = randomBytes(32).toString('base64url');
    await transaction(db, async (tx) => {
      if (!(await tx.query('delete from codes where email_mac=$1 and code_mac=$2', [m, c.code_mac])).rowCount) throw new No('WRONG_CODE');
      // Two first sign-ins at once must not share one place on an invitation.
      if (invited && !(await tx.query('select 1 from accounts where email_mac=$1', [m])).rowCount && !(await tx.query('update invites set uses=uses-1 where code_mac=$1 and uses>0 and expires_at>$2', [inviteMac(key, b.invite ?? ''), now()])).rowCount) throw new No('INVITE_NEEDED');
      const { rows: [a] } = await tx.query('insert into accounts (email_mac, agreed_at, last_seen) values ($1,$2,$2) on conflict (email_mac) do update set last_seen=$2 returning id, closed', [m, now()]); if (a.closed) throw new No('ACCOUNT_CLOSED');
      if (b.alerts !== undefined) await tx.query('update accounts set mailbox=$2 where id=$1', [a.id, b.alerts ? lockAddress(key, b.email.trim().toLowerCase()) : null]);
      await tx.query('insert into sessions values ($1,$2,$3)', [sha(token), a.id, new Date(now().getTime() + 14 * DAY)]);
    });
    return reply.header('set-cookie', cookie(token, 14 * 86_400)).status(201).send({ signedIn: true });
  });
  app.delete('/api/session', { schema: { body: NONE } }, async (req, reply) => { const t = tokenOf(req); if (t) await db.query('delete from sessions where token_hash=$1', [sha(t)]); return reply.header('set-cookie', cookie('', 0)).send({ signedIn: false }); });

  guideRoutes(app, { db, now, today, provider, who, limit, no: (code) => new No(code), soon: (day) => { const d = new Date(`${day}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(day) && day >= ago(3) && day <= ago(-120); } });
  /** Counts presses of "Book on IRCTC", and nothing about who. */
  app.post('/api/book-tap', { schema: { body: NONE } }, async (req, reply) => { limit(`tap:${req.ip}`, 20, 10); await tally(db as unknown as Tx, 'BOOK_ON_IRCTC'); return reply.status(201).send({ counted: true }); });

  app.get('/api/me', async (req) => {
    const account = await who(req), trips = (await db.query('select id, train, day::text as day, board, alight, class, coach, berth, kind, mode, want_kinds as "wantKinds", want_coach as "wantCoach", want_near as "wantNear", agreed from trips where account=$1 order by day, created_at', [account])).rows;
    const reports = (await db.query('select number::int as number, about, answer, created_at as at from reports where account=$1 order by created_at desc limit 20', [account])).rows; const { rows: [mine] } = await db.query('select mailbox is not null as alerts from accounts where id=$1', [account]); return { today: today(), alerts: mine?.alerts ?? false, trips, plans: await planView(account), reports };
  });
  app.delete('/api/alerts', { schema: { body: NONE } }, async (req) => { const account = await who(req); await db.query('update accounts set mailbox=null where id=$1', [account]); await db.query('delete from alerts where account=$1', [account]); return { alerts: false }; });
  app.delete('/api/me', { schema: { body: NONE } }, async (req, reply) => {
    const account = await who(req), ids = (await db.query('select id from trips where account=$1 order by id', [account])).rows.map((r) => r.id as string);
    for (const id of ids) await transaction(db, async (tx) => { const t = await locked(tx, account, id); await release(tx, id, 'LEFT'); await tx.query('delete from trips where id=$1', [id]); await match(tx, t.key); });
    await db.query('delete from reports where account=$1 and answer is not null', [account]); await db.query('delete from accounts where id=$1', [account]); return reply.header('set-cookie', cookie('', 0)).send({ deleted: true });
  });

  interface NewTrip { pnr: string; train: string; day: string; board: string; alight: string; class: string; coach: string; berth: number; kind: string; mode: string; wantKinds: string[]; wantCoach: string | null; wantNear: number | null }
  type Wish = Pick<NewTrip, 'mode' | 'wantKinds' | 'wantCoach' | 'wantNear'>;
  const sensible = (b: Wish, travelClass: string) => { if (b.wantNear !== null && (!b.wantCoach || !BAY[travelClass])) throw new No('NEAR_UNKNOWN'); if (b.mode === 'LOOKING' && !b.wantKinds.length && !b.wantCoach) throw new No('NOTHING_WANTED'); };
  app.post('/api/trips', { schema: { body: TRIP } }, async (req, reply) => {
    const account = await who(req), b = req.body as NewTrip; limit(`trip:${account}`, 10, 1440);
    const d = new Date(`${b.day}T00:00:00Z`); if (Number.isNaN(d.getTime()) || !d.toISOString().startsWith(b.day) || b.day < today() || b.day > ago(-120)) throw new No('BAD_DAY');
    if (b.board === b.alight) throw new No('SAME_STATION'); sensible(b, b.class); const pnr = mac('pnr', b.pnr), tripKey = [b.train, b.day, b.board, b.alight, b.class].join('|');
    const id = await transaction(db, async (tx) => {
      await lock(tx, `pnr:${pnr}`); await lock(tx, tripKey);
      const { rows } = await tx.query('select train, day::text as day from trips where pnr_mac=$1', [pnr]); if (rows.some((r) => r.train !== b.train || r.day !== b.day)) throw new No('PNR_OTHER_TRAIN'); if (rows.length >= 6) throw new No('PNR_FULL');
      const { rows: [t] } = await tx.query('insert into trips (account, train, day, board, alight, class, coach, berth, kind, pnr_mac, mode, want_kinds, want_coach, created_at, want_near) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id', [account, b.train, b.day, b.board, b.alight, b.class, b.coach, b.berth, b.kind, pnr, b.mode, b.wantKinds, b.wantCoach, now(), b.wantNear]);
      await tally(tx, 'TRIP'); await match(tx, tripKey); return t.id;
    });
    return reply.status(201).send({ id });
  });
  app.patch('/api/trips/:id', { schema: { body: obj(WISH) } }, async (req) => {
    const account = await who(req), id = idOf(req), b = req.body as Wish;
    return transaction(db, async (tx) => { const t = await locked(tx, account, id); sensible(b, t.class); if (t.agreed) throw new No('IN_SWAP'); await release(tx, id, 'CHANGED'); await tx.query('update trips set mode=$2, want_kinds=$3, want_coach=$4, want_near=$5 where id=$1', [id, b.mode, b.wantKinds, b.wantCoach, b.wantNear]); await tx.query('delete from refusals where taker=$1', [id]); await match(tx, t.key); return { saved: true }; });
  });
  app.delete('/api/trips/:id', { schema: { body: NONE } }, async (req) => { const account = await who(req), id = idOf(req); return transaction(db, async (tx) => { const t = await locked(tx, account, id); await release(tx, id, 'LEFT'); await tx.query('delete from trips where id=$1', [id]); await match(tx, t.key); return { deleted: true }; }); });

  /** Others on exactly the same trip who may be asked: coach and berth type only, never a number or a name. */
  const PEOPLE = `select o.id, o.ref, o.coach, o.kind from trips o join trips me on me.id=$1 where o.id<>me.id and o.account<>me.account and (o.train,o.day,o.board,o.alight,o.class)=(me.train,me.day,me.board,me.alight,me.class) and o.mode<>'PAUSED' and not o.agreed and not exists (select 1 from blocks b where (b.account=me.account and b.other=o.account) or (b.account=o.account and b.other=me.account))`;
  app.get('/api/trips/:id/people', async (req) => {
    const account = await who(req), id = idOf(req); if (!(await db.query('select 1 from trips where id=$1 and account=$2', [id, account])).rowCount) throw new No('NOT_FOUND');
    const { rows } = await db.query(`select q.ref, q.coach, q.kind, exists (select 1 from moves a join moves b on b.plan=a.plan join plans p on p.id=a.plan where a.trip=$1 and b.trip=q.id and p.state='ASKING') as asked from (${PEOPLE}) q order by q.coach, q.kind, q.ref limit 200`, [id]); return { people: rows };
  });
  app.post('/api/trips/:id/ask', { schema: { body: obj({ ref: { type: 'string', pattern: UUID } }) } }, async (req, reply) => {
    const account = await who(req), id = idOf(req), { ref } = req.body as { ref: string }; limit(`ask:${account}`, 20, 1440);
    const plan = await transaction(db, async (tx) => {
      const t = await locked(tx, account, id); if (t.agreed) throw new No('IN_SWAP'); if (t.day < ago(1)) throw new No('OVER');
      const { rows: [o] } = await tx.query(`select * from (${PEOPLE}) q where q.ref=$2`, [id, ref]); if (!o) throw new No('NOT_FOUND');
      if ((await tx.query('select 1 from refusals where taker=$1 and giver=$2', [o.id, id])).rowCount) throw new No('NOT_INTERESTED');
      const asking = async (trip: string) => (await tx.query("select p.id, m.asked_first from moves m join plans p on p.id=m.plan where m.trip=$1 and p.state='ASKING' and not p.auto", [trip])).rows;
      const mine = await asking(id), theirs = await asking(o.id); if (mine.some((p) => theirs.some((q) => q.id === p.id))) throw new No('ALREADY_ASKED'); if (mine.filter((p) => p.asked_first).length >= 3) throw new No('TOO_MANY_ASKS'); if (theirs.filter((p) => !p.asked_first).length >= 5) throw new No('BUSY');
      return open(tx, t.key, t.day, [{ trip: id, takes: o.id }, { trip: o.id, takes: id }], id);
    });
    return reply.status(201).send({ id: plan });
  });

  /** Locks the trip a plan belongs to and gives this person's part in it. */
  const part = async (tx: Tx, account: string, id: string) => { const { rows: [x] } = await tx.query('select p.trip_key from plans p join moves m on m.plan=p.id join trips t on t.id=m.trip where p.id=$1 and t.account=$2', [id, account]); if (!x) throw new No('NOT_FOUND'); await lock(tx, x.trip_key); const { rows: [m] } = await tx.query('select p.*, m.trip, m.takes, m.answer, m.outcome from plans p join moves m on m.plan=p.id join trips t on t.id=m.trip where p.id=$1 and t.account=$2', [id, account]); if (!m) throw new No('NOT_FOUND'); return m; };
  app.post('/api/plans/:id/answer', { schema: { body: obj({ yes: { type: 'boolean' } }) } }, async (req) => {
    const account = await who(req), id = idOf(req), { yes } = req.body as { yes: boolean };
    return transaction(db, async (tx) => {
      const p = await part(tx, account, id); if (p.state === 'AGREED' && yes) return { state: 'AGREED' }; if (p.state !== 'ASKING' || p.expires_at <= now()) throw new No('OVER');
      await tx.query('update moves set answer=$3 where plan=$1 and trip=$2', [id, p.trip, yes ? 'YES' : 'NO']); if (yes && p.answer === null) await tally(tx, 'YES');
      if (!yes) { await tx.query('insert into refusals values ($1,$2) on conflict do nothing', [p.trip, p.takes]); await tally(tx, 'NO'); await end(tx, id, 'DECLINED'); await match(tx, p.trip_key); return { state: 'ENDED' }; }
      if ((await tx.query("select 1 from moves where plan=$1 and answer is distinct from 'YES'", [id])).rowCount) return { state: 'ASKING' };
      // Everyone said yes to exactly this. Other questions about these people end, and all of it happens together or not at all.
      const { rows: others } = await tx.query("select distinct p.id from plans p join moves m on m.plan=p.id where p.state='ASKING' and p.id<>$1 and m.trip in (select trip from moves where plan=$1)", [id]); for (const o of others) await end(tx, o.id, 'NO_LONGER');
      await tx.query("update plans set state='AGREED' where id=$1", [id]); await tx.query('update moves set agreed=true where plan=$1', [id]); await tx.query('update trips set agreed=true where id in (select trip from moves where plan=$1)', [id]); await alert(tx, id, 'AGREED', account); await tally(tx, 'SWAP_AGREED'); await match(tx, p.trip_key); return { state: 'AGREED' };
    });
  });
  app.post('/api/plans/:id/cancel', { schema: { body: NONE } }, async (req) => { const account = await who(req), id = idOf(req); return transaction(db, async (tx) => { const p = await part(tx, account, id); if (p.state === 'ENDED') return { state: 'ENDED' }; if ((await tx.query("select 1 from moves where plan=$1 and outcome='DONE'", [id])).rowCount) throw new No('OVER'); await tx.query('insert into refusals values ($1,$2) on conflict do nothing', [p.trip, p.takes]); await end(tx, id, 'CANCELLED', account); await match(tx, p.trip_key); return { state: 'ENDED' }; }); });
  app.post('/api/plans/:id/outcome', { schema: { body: obj({ done: { type: 'boolean' } }) } }, async (req) => { const account = await who(req), id = idOf(req), { done } = req.body as { done: boolean }; return transaction(db, async (tx) => { const p = await part(tx, account, id); if (p.state !== 'AGREED') throw new No('OVER'); await tx.query('update moves set outcome=$3 where plan=$1 and trip=$2', [id, p.trip, done ? 'DONE' : 'PROBLEM']); if ((await tx.query('select outcome from moves where plan=$1 and trip=$2 and outcome is not null', [id, p.trip])).rowCount && p.outcome === null) await tally(tx, done ? 'SAID_DONE' : 'SAID_PROBLEM'); return { saved: true }; }); });
  app.post('/api/plans/:id/block', { schema: { body: NONE } }, async (req) => { const account = await who(req), id = idOf(req); return transaction(db, async (tx) => { const p = await part(tx, account, id); await tx.query('insert into blocks select distinct $2::uuid, t.account from moves m join trips t on t.id=m.trip where m.plan=$1 and t.account<>$2 on conflict do nothing', [id, account]); if (p.state !== 'ENDED') await end(tx, id, 'CANCELLED', account); await match(tx, p.trip_key); return { blocked: true }; }); });
  app.post('/api/reports', { schema: { body: obj({ about: { enum: ['PERSON', 'BERTH', 'OTHER'] }, words: { type: 'string', minLength: 3, maxLength: 1000, pattern: '^[^\\u0000]*$' }, plan: { anyOf: [NONE, { type: 'string', pattern: UUID }] } }) } }, async (req, reply) => {
    const account = await who(req), b = req.body as { about: string; words: string; plan: string | null }; limit(`report:${account}`, 5, 1440); if (b.plan) await transaction(db, (tx) => part(tx, account, b.plan!));
    const { rows: [r] } = await db.query('insert into reports (account, plan, about, words, created_at) values ($1,$2,$3,$4,$5) returning number::int as number', [account, b.plan, b.about, b.words, now()]); return reply.status(201).send({ number: r.number });
  });

  const LETTER = { ASKED: ['Would you swap berths?', 'Someone on your train would like to know if you would swap berths. Open your trip to see it and to say yes or no. If you do nothing, you keep your berth.'], AGREED: ['Everyone agreed to your swap', 'Everyone said yes. Open your trip to see which berth to go to. Your ticket is unchanged, and the TTE decides on the train.'], CALLED_OFF: ['Your swap is off: keep your own berth', 'The swap you had agreed to is off. Use the berth on your ticket.'] } as const;
  /** Sends what is waiting, one at a time, and tries again later if the mail service fails. Never says which train or berth. */
  const deliver = async () => {
    for (let i = 0; i < 20; i++) {
      const go = await transaction(db, async (tx) => {
        const { rows: [x] } = await tx.query('select l.id, l.what, l.tries, a.mailbox, p.state from alerts l join accounts a on a.id=l.account join plans p on p.id=l.plan where l.next_at<=$1 order by l.next_at, l.id limit 1 for update of l skip locked', [now()]); if (!x) return false;
        const still = x.mailbox && x.state === ({ ASKED: 'ASKING', AGREED: 'AGREED', CALLED_OFF: 'ENDED' } as Record<string, string>)[x.what]; const [subject, text] = LETTER[x.what as keyof typeof LETTER];
        if (still) { try { limit('alerts', 200, 1440); await mail(openAddress(key, x.mailbox), subject, `${text}\n\n${address}\n\nTo stop these e-mails, open Help on the site and turn them off. BerthSwap is not a railway service.`); } catch { if (x.tries < 4) { await tx.query('update alerts set tries=tries+1, next_at=$2 where id=$1', [x.id, new Date(now().getTime() + 60_000 * 2 ** (x.tries + 1))]); return true; } } }
        await tx.query('delete from alerts where id=$1', [x.id]); return true;
      }); if (!go) return;
    }
  };
  /** Ends questions nobody answered, sends e-mails, and removes what is no longer needed. */
  app.decorate('sweep', async () => {
    for (const p of (await db.query("select id, trip_key from plans where state='ASKING' and expires_at<=$1", [now()])).rows) await transaction(db, async (tx) => {
      await lock(tx, p.trip_key); if (!(await tx.query("select 1 from plans where id=$1 and state='ASKING' and expires_at<=$2", [p.id, now()])).rowCount) return;
      await tx.query('insert into refusals select trip, takes from moves where plan=$1 and answer is null on conflict do nothing', [p.id]); await tally(tx, 'NO_ANSWER'); await end(tx, p.id, 'NO_ANSWER'); await match(tx, p.trip_key);
    });
    // The swaps go first: an agreed swap may not lose one of its people.
    await transaction(db, async (tx) => { await tx.query('delete from plans where id in (select m.plan from moves m join trips t on t.id=m.trip where t.day < $1)', [ago(4)]); await tx.query('delete from trips where day < $1', [ago(4)]); }); await db.query('delete from plans p where not exists (select 1 from moves m where m.plan=p.id)');
    await db.query('delete from sessions where expires_at<=$1', [now()]); await db.query('delete from invites where expires_at<=$1', [now()]); await deliver(); await db.query("delete from notes where (kind in ('ORDER','STATUS','LATE','PLATFORM') and at < $1) or (kind in ('SIDE','STOP') and at < $2) or (kind='CROWD' and at < $3)", [new Date(now().getTime() - 2 * DAY), new Date(now().getTime() - 60 * DAY), new Date(now().getTime() - 14 * DAY)]); await db.query('delete from codes where expires_at<=$1', [now()]); await db.query('delete from reports where answered_at < $1', [new Date(now().getTime() - 90 * DAY)]);
    await db.query('delete from accounts a where last_seen < $1 and not closed and not exists (select 1 from trips where account=a.id) and not exists (select 1 from sessions where account=a.id)', [new Date(now().getTime() - 30 * DAY)]);
  });
  return app;
}
