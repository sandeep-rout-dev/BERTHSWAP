import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { LANDMARKS, TRUSTED, agree, frontOf, middle, readOrder, trainLeftFrom, trainLeftOf, type Provider, type Said, type Side } from '@berthswap/guide';

export type GuideCode = 'NOT_UNDERSTOOD' | 'NEED_SIDE' | 'NO_SUCH_COACH' | 'NOT_FOUND' | 'BAD_DAY';
interface Needs { readonly db: pg.Pool; readonly now: () => Date; readonly provider: Provider; who(req: FastifyRequest): Promise<string>; limit(name: string, most: number, minutes: number): void; no(code: GuideCode): Error; readonly soon: (day: string) => boolean }
export interface From { readonly source: 'SAMPLE' | 'PASSENGERS'; readonly people: number; readonly at: number | null; readonly disputed: boolean }
export interface Landmark { readonly id: string; readonly kind: string; readonly at: number; readonly source: 'SAMPLE' | 'PASSENGERS'; readonly status: { readonly value: string; readonly people: number; readonly at: number; readonly disputed: boolean } | null }
export interface PlatformView { readonly number: string; readonly engine: (From & { readonly side: Side }) | null; readonly trainLeft: (Omit<From, 'disputed'> & { readonly metres: number }) | null; readonly landmarks: readonly Landmark[] }
export interface GuideView { readonly train: string; readonly day: string; readonly station: string; readonly now: number; readonly order: (From & { readonly coaches: readonly string[]; /** Seen at another station of the same train. It may have turned round since. */ readonly seenAt: string | null }) | null; readonly platforms: readonly PlatformView[] }

const obj = (properties: object) => ({ type: 'object', additionalProperties: false, properties, required: Object.keys(properties) }) as const;
const TRAIN = { type: 'string', pattern: '^[0-9]{5}$' }, DAY = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }, STATION = { type: 'string', pattern: '^[A-Z]{1,5}$' }, PLATFORM = { type: 'string', pattern: '^[0-9]{1,2}[A-Z]?$' }, ID = { type: 'string', pattern: '^[a-zA-Z0-9-]{1,60}$' };
/** A landmark that this many people call wrong is hidden. */
export const WRONG = 3;

export function guideRoutes(app: FastifyInstance, { db, now, provider, who, limit, no, soon }: Needs): void {
  const view = async (train: string, day: string, station: string): Promise<GuideView> => {
    const t = now().getTime(), said = async (kind: string, like: string) => { const by = new Map<string, Said[]>(); for (const r of (await db.query('select subject, value, at from notes where kind=$1 and subject like $2', [kind, like])).rows) by.set(r.subject, [...(by.get(r.subject) ?? []), { value: r.value, at: r.at.getTime() }]); return by; };
    const [orders, sides, stops, known, given, added] = await Promise.all([said('ORDER', `${train}|${day}|%`), said('SIDE', `${train}|${station}|%`), said('STOP', `${train}|${station}|%`), provider.platforms(train, station), provider.order(train, day, station), db.query("select id, platform, kind, at_m from landmarks l where station=$1 and (select count(*) from notes where kind='WRONG' and subject=l.id) < $2 order by at_m, id limit 200", [station, WRONG])]);
    const here = agree(orders.get(`${train}|${day}|${station}`) ?? [], t, TRUSTED.ORDER), away = here || given ? null : [...orders].map(([k, v]) => ({ at: k.split('|')[2]!, a: agree(v, t, TRUSTED.ORDER) })).filter((x) => x.a).sort((x, y) => y.a!.people - x.a!.people || y.a!.at - x.a!.at)[0] ?? null, a = here ?? away?.a ?? null;
    const order: GuideView['order'] = a ? { coaches: a.value.split('-'), source: 'PASSENGERS', people: a.people, at: a.at, disputed: a.disputed, seenAt: here ? null : away!.at } : given ? { coaches: given, source: 'SAMPLE', people: 0, at: null, disputed: false, seenAt: null } : null;
    const numbers = [...new Set([...known.map((p) => p.number), ...added.rows.map((r) => r.platform as string), ...[...sides.keys(), ...stops.keys()].map((k) => k.split('|')[2]!)])].sort((x, y) => parseInt(x) - parseInt(y) || (x < y ? -1 : 1));
    const ids = [...added.rows.map((r) => r.id as string), ...known.flatMap((p) => p.landmarks.map((l) => l.id))], states = new Map<string, Said[]>(), wrong = new Map<string, number>(); for (const r of (await db.query("select kind, subject, value, at from notes where kind in ('STATUS','WRONG') and subject=any($1)", [ids])).rows) if (r.kind === 'WRONG') wrong.set(r.subject, (wrong.get(r.subject) ?? 0) + 1); else states.set(r.subject, [...(states.get(r.subject) ?? []), { value: r.value, at: r.at.getTime() }]);
    return { train, day, station, now: t, order, platforms: numbers.map((number) => {
      const k = `${train}|${station}|${number}`, fact = known.find((p) => p.number === number), side = agree(sides.get(k) ?? [], t, TRUSTED.SIDE), engineNow = (side?.value as Side | undefined) ?? fact?.engine ?? null, left = engineNow && middle(stops.get(`${k}|${engineNow}`) ?? [], t, TRUSTED.STOP), mark = (id: string, kind: string, at: number, source: Landmark['source']): Landmark => ({ id, kind, at, source, status: agree(states.get(id) ?? [], t, TRUSTED.STATUS) });
      return { number, engine: side ? { side: side.value as Side, source: 'PASSENGERS', people: side.people, at: side.at, disputed: side.disputed } : fact?.engine ? { side: fact.engine, source: 'SAMPLE', people: 0, at: null, disputed: false } : null,
        // Kept together with the engine's side it was worked out from. If people now say the other side, it no longer counts.
        trainLeft: left && order ? { metres: trainLeftOf(engineNow!, left.value, order.coaches.length), source: 'PASSENGERS', people: left.people, at: left.at } : fact && fact.trainLeft !== null && engineNow === fact.engine ? { metres: fact.trainLeft, source: 'SAMPLE', people: 0, at: null } : null,
        landmarks: [...added.rows.filter((r) => r.platform === number).map((r) => mark(r.id, r.kind, r.at_m, 'PASSENGERS')), ...(fact?.landmarks ?? []).filter((l) => (wrong.get(l.id) ?? 0) < WRONG).map((l) => mark(l.id, l.kind, l.at, 'SAMPLE'))].sort((x, y) => x.at - y.at) };
    }) };
  };
  const note = (account: string, kind: string, subject: string, value: string) => db.query('insert into notes values ($1,$2,$3,$4,$5) on conflict (account, kind, subject) do update set value=excluded.value, at=excluded.at', [account, kind, subject, value, now()]);
  const helper = async (req: FastifyRequest) => { const account = await who(req); limit(`note:${account}`, 40, 1440); return account; };

  // Reading needs no account.
  app.get('/api/guide', { schema: { querystring: obj({ train: TRAIN, day: DAY, station: STATION }) } }, async (req) => { limit(`guide:${req.ip}`, 90, 1); const q = req.query as { train: string; day: string; station: string }; if (!soon(q.day)) throw no('BAD_DAY'); return view(q.train, q.day, q.station); });
  app.post('/api/guide/order', { schema: { body: obj({ train: TRAIN, day: DAY, station: STATION, coaches: { type: 'string', maxLength: 300 } }) } }, async (req, reply) => { const b = req.body as Record<string, string>, account = await helper(req), coaches = readOrder(b['coaches']!); if (!soon(b['day']!)) throw no('BAD_DAY'); if (!coaches || coaches.length < 3) throw no('NOT_UNDERSTOOD'); await note(account, 'ORDER', `${b['train']}|${b['day']}|${b['station']}`, coaches.join('-')); return reply.status(201).send({ coaches }); });
  app.post('/api/guide/side', { schema: { body: obj({ train: TRAIN, station: STATION, platform: PLATFORM, side: { enum: ['LEFT', 'RIGHT'] } }) } }, async (req, reply) => {
    const b = req.body as Record<string, string>, account = await helper(req), k = `${b['train']}|${b['station']}|${b['platform']}`; await note(account, 'SIDE', k, b['side']!); return reply.status(201).send({ saved: true });
  });
  app.post('/api/guide/landmark', { schema: { body: obj({ station: STATION, platform: PLATFORM, kind: { enum: LANDMARKS }, at: { type: 'integer', minimum: 0, maximum: 1500 } }) } }, async (req, reply) => {
    const b = req.body as { station: string; platform: string; kind: string; at: number }; await helper(req); limit(`place:${b.station}`, 60, 1440); const near = (await db.query('select id from landmarks where station=$1 and platform=$2 and kind=$3 and abs(at_m-$4) <= 24 limit 1', [b.station, b.platform, b.kind, b.at])).rows[0]; if (near) return { id: near.id };
    const id = randomUUID(); await db.query('insert into landmarks values ($1,$2,$3,$4,$5,$6)', [id, b.station, b.platform, b.kind, b.at, now()]); return reply.status(201).send({ id });
  });
  const exists = async (id: string) => (await db.query('select 1 from landmarks where id=$1', [id])).rowCount || id.startsWith('sample-');
  app.post('/api/guide/status', { schema: { body: obj({ landmark: ID, working: { type: 'boolean' } }) } }, async (req, reply) => { const b = req.body as { landmark: string; working: boolean }, account = await helper(req); if (!await exists(b.landmark)) throw no('NOT_FOUND'); await note(account, 'STATUS', b.landmark, b.working ? 'WORKING' : 'BROKEN'); return reply.status(201).send({ saved: true }); });
  app.post('/api/guide/wrong', { schema: { body: obj({ landmark: ID }) } }, async (req, reply) => { const b = req.body as { landmark: string }, account = await helper(req); if (!await exists(b.landmark)) throw no('NOT_FOUND'); await note(account, 'WRONG', b.landmark, 'WRONG'); return reply.status(201).send({ saved: true }); });
  /** "My coach stopped at the lift." Tells where the whole train stands, for everybody's coach. */
  app.post('/api/guide/stop', { schema: { body: obj({ train: TRAIN, day: DAY, station: STATION, platform: PLATFORM, coach: { type: 'integer', minimum: 0, maximum: 29 }, landmark: ID }) } }, async (req, reply) => {
    const b = req.body as { train: string; day: string; station: string; platform: string; coach: number; landmark: string }, account = await helper(req); if (!soon(b.day)) throw no('BAD_DAY'); const v = await view(b.train, b.day, b.station), p = v.platforms.find((x) => x.number === b.platform), mark = p?.landmarks.find((l) => l.id === b.landmark);
    if (!mark) throw no('NOT_FOUND'); if (!p!.engine || !v.order || v.order.seenAt) throw no('NEED_SIDE'); if (b.coach >= v.order.coaches.length) throw no('NO_SUCH_COACH'); const { side } = p!.engine, cars = v.order.coaches.length, left = trainLeftFrom(side, cars, b.coach, mark.at); await note(account, 'STOP', `${b.train}|${b.station}|${b.platform}|${side}`, String(Math.round(frontOf(side, left, cars)))); return reply.status(201).send({ saved: true });
  });
}
