import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { describe, expect, test, vi } from 'vitest';
import { createRng } from '@berthswap/simulator';
import { approve, decide, harness, loopPlan, planOf, ready, wants, type Rider } from './harness.ts';

const h = harness();
const pair = async (input: object = {}) => { const d = await h.demo({ case: 'D01', ...input }), [asha, dev] = await d.all('asha', 'dev') as [Rider, Rider]; return { d, asha, dev }; };
const NASTY: readonly unknown[] = ['', ' ', "' or 1=1 --", '"; drop table plans; --', '$1', '{{7*7}}', '<script>alert(1)</script>', '../../../etc/passwd', '%00', 'a\u0000b', '\ud800', '\u202eabc', 'x'.repeat(30_000), '__proto__', 'constructor', null, true, false, 0, -1, 1.5, 1e308, -0, 2 ** 53, [], [[]], {}, { __proto__: { admin: true } }, { $gt: '' }, ['a', 'a'], '00000000-0000-4000-8000-000000000000', 'NaN', '१२३', '🚆'.repeat(50)];

/** Builds something that nearly follows a route's own rules, so that the attack gets past the first door. */
function near(schema: any, rng: ReturnType<typeof createRng>, ids: readonly string[], spoil: number): unknown {
  if (rng.chance(spoil)) return rng.pick(NASTY);
  if (schema.anyOf) return near(rng.pick(schema.anyOf as object[]), rng, ids, spoil);
  if (schema.enum) return rng.pick(schema.enum as unknown[]);
  switch (schema.type) {
    case 'object': { const o: Record<string, unknown> = {}; for (const [k, v] of Object.entries(schema.properties ?? {})) if ((schema.required ?? []).includes(k) || rng.chance(0.5)) o[k] = near(v, rng, ids, spoil); if (rng.chance(spoil)) o[rng.pick(['role', 'holder', 'runId', '__proto__', 'admin'])] = rng.pick(NASTY); return o; }
    case 'array': return Array.from({ length: rng.int((schema.maxItems ?? 3) + (rng.chance(spoil) ? 3 : 1)) }, () => near(schema.items, rng, ids, spoil));
    case 'integer': return rng.pick([schema.minimum ?? 0, schema.maximum ?? 9, 1, 2, 3]);
    case 'boolean': return rng.chance(0.5);
    case 'string': { const fits = [...ids, 'demo-x', '0'.repeat(64), '123456'].filter((x) => new RegExp(schema.pattern ?? '^$').test(x)); return schema.pattern ? rng.pick(fits.length ? fits : ['x']) : rng.pick(['hello', 'a\u0000b', 'नमस्ते', "x'); --"]).slice(0, schema.maxLength ?? 99); }
    default: return null;
  }
}
/** What must be true whatever anybody does. */
async function sound(runId: string) {
  const q = async (sql: string) => (await h.db.query(sql, [runId])).rows;
  expect(await q('select 1 from assignments a join assignments b on a.run_id=b.run_id and a.resource=b.resource and a.allocation_id<b.allocation_id and a.legs && b.legs where a.run_id=$1 and not (a.shared and b.shared)'), 'two people in one berth').toEqual([]);
  // Each change of berth has a commit behind it, and each commit has everybody's yes, their readiness and a review.
  expect(await q("select 1 from assignments s where s.run_id=$1 and s.plan_id is not null and not exists (select 1 from audit a where a.plan_id=s.plan_id and a.action='COMMIT')"), 'a change without a commit').toEqual([]);
  expect(await q("select 1 from audit a join plans p on p.id=a.plan_id and p.version=a.plan_version join plan_members m on m.plan_id=p.id and m.version=p.version where a.run_id=$1 and a.action='COMMIT' and (m.ready_at is null or m.decision is null)"), 'a commit without consent').toEqual([]);
  expect(await q("select 1 from audit a join plans p on p.id=a.plan_id and p.version=a.plan_version where a.run_id=$1 and a.action='COMMIT' and p.review and not exists (select 1 from audit r where r.plan_id=p.id and r.plan_version=p.version and r.action='REVIEW_APPROVE')"), 'a commit without review').toEqual([]);
}

describe('Every route against hostile input (FUZZ-01)', () => {
  test('there is no route this file does not know how to reach', () => { expect(h.app.everyRoute.length).toBeGreaterThan(70); expect(new Set(h.app.everyRoute.map((r) => `${r.method} ${r.url}`)).size).toBe(h.app.everyRoute.length); });
  test.each([1, 2, 3, 4])('no crash, no leak, no broken promise: round %i', async (round) => {
    const rng = createRng(`attack-${round}`), { d, asha, dev } = await pair(), p = await loopPlan(d, [asha, dev], [1, 2]), other = await pair(), known = [p.id, p.digest, d.runId, d.scenario, asha.allocationId, dev.allocationId, other.d.runId, randomUUID()], secrets = [asha.token, dev.token, ...Object.values(d.staff).map((x) => x.token), other.asha.token];
    const staff = Object.entries(d.staff).map(([k, v]): [string, string] => [k, v.token]), inside: [string, string | null][] = [['asha', asha.token], ['dev', dev.token], ['asha', asha.token], ...staff], people: [string, string | null][] = [...inside, ...inside, ...inside, ['nobody', null], ['forged', 'x'.repeat(43)], ['odd', "' or 1=1"]], crashed: string[] = [], calls: Promise<void>[] = [], got = new Map<number, number>();
    for (const r of h.app.everyRoute) for (let i = 0; i < 24; i++) {
      const [who, token] = rng.pick(people), url = r.url.replace(/:(\w+)/g, () => encodeURIComponent(String(rng.pick(rng.chance(0.85) ? known : [...known, '..', '%', "'", 'a\u0000b', 'x'.repeat(500)])))) + (rng.chance(0.15) ? `?after=${rng.pick(['-1', '1e9', 'x', '%00'])}&page=${rng.pick(['-1', '9999999', 'x'])}&journey=${rng.pick(['%00', 'alloc-1', "'"])}&scenario=%00&contact=%00` : '');
      // Deleting a rider and signing out are left to their own tests, so that the rest stays worth attacking.
      if ((r.method === 'DELETE' && r.url === '/v1/me') || r.url.endsWith('/sign-out')) continue;
      const payload = r.body ? near(r.body, rng, known, i < 14 ? 0.02 : 0.25) : undefined;
      calls.push(h.app.inject({ method: r.method as 'GET', url, headers: { ...(token && { authorization: `Bearer ${token}` }), 'idempotency-key': rng.chance(0.95) ? `attack-${round}-${calls.length}-key` : rng.pick(['', 'x', 'é'.repeat(20)]), 'if-match': rng.pick(['"1"', '"1"', '"1"', '"0"', '1', '"99999999999"', '*']), ...(payload !== undefined && { 'content-type': 'application/json' }) }, ...(payload !== undefined && { payload: JSON.stringify(payload) }) }).then((x) => {
        got.set(x.statusCode, (got.get(x.statusCode) ?? 0) + 1);
        if (x.statusCode >= 500) crashed.push(`${x.statusCode} ${who} ${r.method} ${url.slice(0, 120)} ${JSON.stringify(payload)?.slice(0, 160)}`);
        for (const s of secrets) if (x.body.includes(s)) crashed.push(`secret in ${r.url}`); if (/at .*\.ts:\d+|syntax error|duplicate key|violates|SELECT|stack/i.test(x.body)) crashed.push(`inside information from ${r.url}: ${x.body.slice(0, 120)}`);
      }));
      if (calls.length % 40 === 0) { await Promise.all(calls); h.now += 5000; }
    }
    await Promise.all(calls); const through = [...got].filter(([s]) => s < 300).reduce((t, [, n]) => t + n, 0); expect(through, 'too few attacks got in to mean anything').toBeGreaterThan(100); expect(crashed).toEqual([]); await sound(d.runId); await sound(other.d.runId); expect((await other.asha.get('/me/journeys')).status).toBe(200);
  }, 120_000);
  test('text the database cannot hold is refused at the door, wherever it is put', async () => {
    const { d, asha } = await pair(), bad = ['a\u0000b', '\u0000', 'x\ud800', '\udc00y'];
    for (const t of bad) {
      for (const [path, body] of [['/reports', { kind: 'OTHER', text: t }], ['/journey-claims', { reference: 'DEMO-000001', code: t }], ['/invites/redeem', { code: t, journeyId: asha.allocationId }], ['/requests', { journeyId: asha.allocationId, publish: true, wish: { berths: [2] }, [t]: 1 }]] as const) expect((await asha.send('POST', path, body)).status, path).toBe(400);
      for (const body of [{ seed: t }, { case: t }]) expect((await h.call(null, 'POST', '/demo/sessions', body)).status).toBe(400); expect((await d.staff.operator.send('POST', `/runs/${d.runId}/mode`, { mode: 'PAUSED', seenRunRevision: 1, reason: t })).status).toBe(400);
    }
    for (const u of [`/demo/otp-inbox?scenario=${d.scenario}&contact=%00`, '/shared/a%00b', '/matches?journey=%00', '/journeys/a%00b/timeline', '/plans/%00', '/rooms/%00', '/events?after=%00']) expect([400, 404], u).toContain((await asha.get(u)).status);
  });
  test('another demo’s train cannot be named, not even to act on one’s own by mistake', async () => {
    const one = await pair(), two = await pair(), id = two.d.runId, o = one.d.staff.operator; for (const [path, body] of [['mode', { mode: 'FROZEN', seenRunRevision: 1, reason: 'x' }], ['match', {}], ['travel', { speed: 60 }], ['changes', { type: 'DELAY', fromCall: 1, minutes: 5 }], ['memberships/revoke', { journeyId: 'alloc-1', reason: 'x' }]] as const) expect((await o.send('POST', `/runs/${id}/${path}`, body)).status, path).toBe(404);
    expect((await one.asha.get(`/runs/${id}/layout`)).status).toBe(404); for (const d of [one.d, two.d]) expect((await d.staff.operator.get('/staff/desk')).body.run).toMatchObject({ mode: 'OPEN', revision: 1 });
  });
  test('one sign-in belongs to one rider: a second person’s valid code does not turn it into theirs', async () => {
    const { body } = await h.call(null, 'POST', '/demo/sessions', { case: 'D01' }), [a, b] = body.riders, p = h.person('p', await h.signIn(body.scenario, 'demo-one')), claim = (r: { reference: string; code: string }) => p.send('POST', '/journey-claims', { reference: r.reference, code: r.code });
    expect((await claim(a)).status).toBe(201); expect((await claim(b)).status).toBe(404); expect((await claim(a)).status).toBe(201); expect((await p.get('/me/journeys')).body.journeys).toMatchObject([{ journeyId: 'alloc-1' }]); expect((await p.get('/journeys/alloc-2/timeline')).status).toBe(404);
  });
  test('broken requests get a clear refusal', async () => {
    const { asha } = await pair(), raw = (o: object) => h.app.inject({ method: 'POST', url: '/v1/requests', headers: { authorization: `Bearer ${asha.token}`, 'idempotency-key': randomUUID(), 'content-type': 'application/json' }, ...o });
    for (const payload of ['{', '', '[', 'null', '"x"', '{"a":1}{"b":2}', '['.repeat(20_000)]) expect((await raw({ payload })).statusCode, payload.slice(0, 9)).toBe(400);
    expect((await raw({ payload: JSON.stringify({ x: 'y'.repeat(40_000) }) })).statusCode).toBe(413); for (const type of ['text/xml', 'multipart/form-data', 'application/x-www-form-urlencoded']) { const r = await raw({ payload: 'a=1', headers: { authorization: `Bearer ${asha.token}`, 'content-type': type } }); expect(r.statusCode).toBeGreaterThanOrEqual(400); expect(r.statusCode).toBeLessThan(500); }
    expect((await h.app.inject({ method: 'GET', url: '/v1/me/journeys', headers: { 'x-http-method-override': 'DELETE', authorization: `Bearer ${asha.token}` } })).statusCode).toBe(200);
  });
});

test('many devices pressing everything at once: at most one outcome, and nothing half done', async () => {
  for (let n = 0; n < 6; n++) {
    const d = await h.demo({ case: 'D02', policy: { maxLoop: 3, review: n % 2 === 0 } }), riders = await d.all('a', 'b', 'c') as [Rider, Rider, Rider], phones = await Promise.all(['a', 'b', 'c'].map((x) => d.rider(x))), p = await loopPlan(d, riders, [1, 2, 3]), rng = createRng(`storm-${n}`), acts = [...riders, ...phones].flatMap((r) => [() => decide(r, p, 'accept'), () => decide(r, p, 'accept'), () => ready(r, p), () => ready(r, p), () => r.send('POST', `/plans/${p.id}/handover-reports`, { report: 'MOVED' }), ...(n > 3 ? [() => decide(r, p, rng.pick(['decline', 'withdraw']))] : [])]);
    for (let k = 0; k < 4; k++) await Promise.all([...rng.shuffle(acts).map((f) => f()), ...(n % 2 === 0 ? [approve(d, p)] : [])]);
    const seats = (await h.db.query('select resource from assignments where run_id=$1 order by allocation_id', [d.runId])).rows.map((x) => Number(x.resource.split('/')[2])); expect([[1, 2, 3], [2, 3, 1]]).toContainEqual(seats); await sound(d.runId); expect((await h.db.query("select count(*)::int as n from audit where run_id=$1 and action='COMMIT'", [d.runId])).rows[0].n).toBeLessThanOrEqual(1); if (n <= 3) expect(seats).toEqual([2, 3, 1]);
  }
});

describe('What leaves the server (F191, F125)', () => {
  test('a whole journey, heard by every role: nobody receives what is not theirs', async () => {
    const d = await h.demo({ case: 'D02', policy: { maxLoop: 3 } }), [a, b, c] = await d.all('a', 'b', 'c') as [Rider, Rider, Rider], heard: Record<string, string> = {}, listen = async (r: Rider, paths: string[]) => { for (const p of paths) heard[r.name] = (heard[r.name] ?? '') + JSON.stringify((await r.get(p)).body); };
    const mine = (r: Rider, id?: string) => ['/me/journeys', `/journeys/${r.allocationId}/timeline`, `/journeys/${r.allocationId}/travel`, `/runs/${d.runId}/layout`, '/matches', '/plans', '/requests', '/watches', '/events?after=0', '/inbox', '/cases', '/parties', '/sharing', ...(id ? [`/plans/${id}`, `/rooms/${id}`] : [])];
    await wants(a, 2); await wants(b, 3); await wants(c, 1); const p = await planOf(a); for (const r of [a, b, c]) { await listen(r, mine(r, p.id)); await r.send('POST', `/rooms/${p.id}/join`, { level: 'TEXT' }); } await b.send('POST', `/rooms/${p.id}/messages`, { text: 'Hello there' }); for (const r of [a, b, c]) await decide(r, p, 'accept');
    await listen(d.staff.reviewer, ['/reviews', '/staff/desk', '/staff/coach', `/staff/desk/${p.id}/history`]); heard['reviewer'] += JSON.stringify((await d.staff.reviewer.send('POST', `/staff/plans/${p.id}/view`, { reason: 'look' })).body); await approve(d, p); for (const r of [a, b, c]) await ready(r, p); await b.send('POST', `/plans/${p.id}/handover-reports`, { report: 'NEEDS_HELP' }); for (const r of [a, b, c]) await listen(r, mine(r, p.id));
    await listen(d.staff.moderator, ['/cases', '/staff/desk']); await listen(d.staff.operator, ['/staff/desk', '/staff/coach', '/staff/results']); const names = { a: 'alloc-1', b: 'alloc-2', c: 'alloc-3' };
    for (const [who, text] of Object.entries(heard)) { expect(text, who).not.toMatch(/KEY-|DEMO-0|rider-[abc]|code_hash|token/); for (const [n, id] of Object.entries(names)) if (n !== who && who !== 'reviewer') expect(text, `${who} hears about ${n}`).not.toContain(id); }
  });
  test('a failure writes no personal detail to the log', async () => { const { asha } = await pair(), said: string[] = [], spy = vi.spyOn(process.stderr, 'write').mockImplementation((x) => { said.push(String(x)); return true; }); const real = h.db.query.bind(h.db); (h.db as any).query = async () => { throw new Error('lost DEMO-000001 rider-asha'); }; try { expect((await asha.get('/me/journeys')).status).toBe(500); } finally { (h.db as any).query = real; spy.mockRestore(); } expect(said.join('')).toBe('Server error: Error\n'); });
  test('nothing asks for, stores or works out a sensitive trait, and nothing handles money (F154, F155)', async () => {
    const folder = new URL('../migrations/', import.meta.url); let all = JSON.stringify(h.app.everyRoute); for (const f of await readdir(folder)) all += await readFile(new URL(f, folder), 'utf8'); expect(all).not.toMatch(/\b(gender|sex|age|birth\w*|religion|caste|disab\w*|medical|pregnan\w*|nationality|phone|email|first_name|last_name|full_name|price|amount|payment|wallet|tip|bid|fee)\b/i);
  });
});
test('F124: a demo nobody uses disappears with every report, message and note in it', async () => {
  const { d, asha, dev } = await pair(), p = await loopPlan(d, [asha, dev], [1, 2]); await asha.send('POST', '/reports', { kind: 'OTHER', text: 'x' }); for (const r of [asha, dev]) await r.send('POST', `/rooms/${p.id}/join`, { level: 'TEXT' }); await asha.send('POST', `/rooms/${p.id}/messages`, { text: 'hi' }); await d.staff.reviewer.send('POST', `/staff/desk/${p.id}/notes`, { text: 'n' }); await d.staff.operator.send('POST', '/staff/optimize', {});
  h.now += 24 * 3_600_000 + 1000; await h.app.sweep(); const { rows: tables } = await h.db.query("select table_name from information_schema.columns where table_schema='public' and column_name='run_id'"); expect(tables.length).toBeGreaterThan(18); for (const { table_name } of tables) expect((await h.db.query(`select 1 from ${table_name} where run_id=$1`, [d.runId])).rowCount, table_name).toBe(0); expect((await h.db.query('select 1 from runs where id=$1', [d.runId])).rowCount).toBe(0);
});
