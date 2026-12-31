import { describe, expect, test } from 'vitest';
import { approve, decide, harness, loopPlan, planOf, ready, type Rider } from './harness.ts';
import { notAllowed } from '../src/rooms.ts';

const h = harness();
const pair = async (input: object = {}) => { const d = await h.demo({ case: 'D01', ...input }), [asha, dev] = await d.all('asha', 'dev') as [Rider, Rider], p = await loopPlan(d, [asha, dev], [1, 2]); return { d, asha, dev, p }; };
const open = (r: Rider, id: string, level: 'PRESETS' | 'TEXT' | 'OFF') => r.send('POST', `/rooms/${id}/join`, { level });
const say = (r: Rider, id: string, b: object) => r.send('POST', `/rooms/${id}/messages`, b);
const room = async (r: Rider, id: string) => (await r.get(`/rooms/${id}`)).body;
const family = async () => { const d = await h.demo({ case: 'D01', policy: { auto: false } }), [asha, dev] = await d.all('asha', 'dev') as [Rider, Rider]; const { body: { id } } = await asha.send('POST', '/parties', { journeyId: asha.allocationId, goals: ['SAME_BAY'], allOrNone: true }), { body: { code } } = await asha.send('POST', `/parties/${id}/invites`, {}); await dev.send('POST', '/invites/redeem', { code, journeyId: dev.allocationId }); return { d, asha, dev, id }; };

describe('Chat about a plan (F055)', () => {
  test('nothing can be said until everyone has turned chat on, and free text needs everyone’s yes to text', async () => {
    const { asha, dev, p } = await pair(); expect(await room(asha, p.id)).toMatchObject({ kind: 'PLAN', open: 'OFF', mine: 'OFF', messages: [] });
    await open(asha, p.id, 'TEXT'); expect((await say(asha, p.id, { preset: 'HELLO' })).status).toBe(404); expect((await room(dev, p.id)).messages).toEqual([]);
    await open(dev, p.id, 'PRESETS'); expect((await say(asha, p.id, { preset: 'HELLO' })).status).toBe(201); expect((await say(asha, p.id, { text: 'Namaste' })).status).toBe(404);
    await open(dev, p.id, 'TEXT'); expect((await say(dev, p.id, { text: 'Namaste' })).status).toBe(201);
    expect((await room(asha, p.id)).messages).toMatchObject([{ from: 'YOU', preset: 'HELLO' }, { from: 1, text: 'Namaste' }]); expect(JSON.stringify(await room(asha, p.id))).not.toMatch(/rider-|alloc-|demo-/);
  });
  test('talking agrees to nothing, whatever is said', async () => {
    const { asha, dev, p } = await pair(); for (const r of [asha, dev]) await open(r, p.id, 'TEXT'); await say(asha, p.id, { text: 'Yes, I accept, go ahead' }); await say(dev, p.id, { preset: 'YES_FINE' });
    expect(await planOf(asha)).toMatchObject({ state: 'PROPOSED', myDecision: null, version: 1 });
  });
  test('outsiders cannot look in, and it closes when the plan ends, someone turns it off, or someone blocks', async () => {
    const one = await pair(), two = await pair(); expect((await two.asha.get(`/rooms/${one.p.id}`)).status).toBe(404); expect((await one.d.staff.moderator.get(`/rooms/${one.p.id}`)).status).toBe(404);
    for (const r of [one.asha, one.dev]) await open(r, one.p.id, 'TEXT'); await open(one.dev, one.p.id, 'OFF'); expect((await say(one.asha, one.p.id, { preset: 'HELLO' })).status).toBe(404);
    await open(one.dev, one.p.id, 'TEXT'); await say(one.asha, one.p.id, { preset: 'HELLO' }); await decide(one.dev, one.p, 'decline'); expect((await one.asha.get(`/rooms/${one.p.id}`)).status).toBe(404);
    for (const r of [two.asha, two.dev]) await open(r, two.p.id, 'TEXT'); for (const r of [two.asha, two.dev]) await decide(r, two.p, 'accept'); await approve(two.d, two.p); for (const r of [two.asha, two.dev]) await ready(r, two.p); expect((await say(two.dev, two.p.id, { preset: 'HELLO' })).status).toBe(201);
    await two.asha.send('POST', '/blocks', { planId: two.p.id }); for (const r of [two.asha, two.dev]) expect((await r.get(`/rooms/${two.p.id}`)).status).toBe(404);
  });
  test('a message can be reported with its words; the reporter is not shown to the moderator', async () => {
    const { d, asha, dev, p } = await pair(); for (const r of [asha, dev]) await open(r, p.id, 'TEXT'); await say(dev, p.id, { text: 'You had better say yes' }); const m = (await room(asha, p.id)).messages[0];
    const r = await asha.send('POST', `/rooms/${p.id}/report`, { message: m.id }); expect(r.body.number).toMatch(/^DC-/); expect((await d.staff.moderator.get('/cases')).body.cases[0]).toMatchObject({ kind: 'HARASSMENT', text: 'You had better say yes' });
    expect((await dev.send('POST', `/rooms/${p.id}/report`, { message: m.id })).status).toBe(404); expect((await dev.get('/cases')).body.cases).toEqual([]);
  });
  test('messages go when the trip ends', async () => { const { d, asha, dev, p } = await pair(); for (const r of [asha, dev]) await open(r, p.id, 'TEXT'); await say(asha, p.id, { preset: 'HELLO' }); await h.db.query('update runs set ends_at=$2 where id=$1', [d.runId, new Date(h.now)]); await h.app.sweep(); expect((await h.db.query('select 1 from messages where run_id=$1', [d.runId])).rowCount).toBe(0); });
});

test('a new message leaves one alert for the others, none for the writer or for anyone who muted it', async () => {
  const { asha, dev, p } = await pair(), alerts = async (r: Rider) => (await r.get('/inbox')).body.items.filter((x: any) => x.type === 'CHAT').length; for (const r of [asha, dev]) await open(r, p.id, 'TEXT');
  for (let i = 0; i < 3; i++) await say(asha, p.id, { preset: 'HELLO' }); expect([await alerts(asha), await alerts(dev)]).toEqual([0, 1]); expect(JSON.stringify((await dev.get('/inbox')).body)).not.toContain('HELLO');
  await asha.send('POST', `/rooms/${p.id}/join`, { level: 'TEXT', muted: true }); await say(dev, p.id, { preset: 'THANKS' }); expect(await alerts(asha)).toBe(0);
});

describe('What may not be written (F056)', () => {
  test.each(['call me 98765 43210', 'nine: 9 8 7 6 5 4 3 2 1 0', '९८७६५४३२१०', 'mail a.b@c.co', 'see www.example.com', 'http://x.y', 'pay you 200 rs', 'I will give ₹500', '500 rupees', 'पैसे दूँगा', '200 रुपये', 'whatsapp me', 'my insta is x', 'upi asha@okbank', 'telegram', 'add me on Snapchat', 'my PNR is ready', 'bit.ly/abc', 'a dot com', 'I can sell my berth'])('refused: %s', (t) => expect(notAllowed(t)).toBe(true));
  test.each(['Berth 12 is near the door', 'I get off at Station C at 10:45', 'My mother is 70', 'नमस्ते, क्या आप तैयार हैं?', 'Coach B1, bay 3', 'Please wait 5 minutes', 'Thank you!', 'I paid attention', 'Is it 24 or 27?', 'Happy to help'])('allowed: %s', (t) => expect(notAllowed(t)).toBe(false));
  test('the server refuses it with its own reason, and keeps nothing', async () => { const { asha, dev, p } = await pair(); for (const r of [asha, dev]) await open(r, p.id, 'TEXT'); const r = await say(asha, p.id, { text: 'ring 9876543210' }); expect([r.status, r.body.code]).toEqual([422, 'TEXT_NOT_ALLOWED']); expect(JSON.stringify(r.body)).not.toContain('9876'); expect((await h.db.query('select 1 from messages where text like $1', ['%9876%'])).rowCount).toBe(0); expect((await say(asha, p.id, { text: 'x'.repeat(201) })).status).toBe(400); });
  test('too many messages are slowed down', async () => { const { asha, dev, p } = await pair(); for (const r of [asha, dev]) await open(r, p.id, 'TEXT'); const all = []; for (let i = 0; i < 12; i++) all.push((await say(asha, p.id, { preset: 'HELLO' })).status); expect(all.at(-1)).toBe(429); });
});

describe('Travelling together (F050, F052, F058, F060)', () => {
  test('members see the group and how far apart they sit; outsiders see nothing', async () => {
    const { d, asha, dev, id } = await family(); const g = (await asha.get('/parties')).body.parties; expect(g).toMatchObject([{ id, goals: ['SAME_BAY'], allOrNone: true, members: [{ who: 'YOU', berth: 1 }, { who: 1, berth: 2 }], apart: 'SAME_BAY' }]); expect(JSON.stringify(g)).not.toMatch(/rider-|DEMO-/);
    expect((await dev.get('/parties')).body.parties[0].members[0]).toMatchObject({ who: 'YOU', berth: 2 }); const other = await h.demo({ case: 'D01' }), x = await other.rider('asha'); expect((await x.get('/parties')).body.parties).toEqual([]); expect((await x.get(`/rooms/${id}`)).status).toBe(404); expect(d).toBeTruthy();
  });
  test('someone who lost access to their journey no longer sees the group', async () => { const { d, asha, dev, id } = await family(); await d.staff.operator.send('POST', `/runs/${d.runId}/memberships/revoke`, { journeyId: dev.allocationId, reason: 'test' }); expect((await dev.get('/parties')).body.parties ?? []).toEqual([]); expect((await dev.get(`/rooms/${id}`)).status).not.toBe(200); expect((await asha.get(`/rooms/${id}`)).body.people).toBe(1); });
  test('the group can talk at once; leaving ends access', async () => { const { asha, dev, id } = await family(); expect((await say(asha, id, { text: 'Tea at the next stop?' })).status).toBe(201); expect((await room(dev, id)).messages).toMatchObject([{ from: 1, text: 'Tea at the next stop?' }]); await dev.send('POST', `/parties/${id}/leave`, {}); expect((await dev.get(`/rooms/${id}`)).status).toBe(404); expect((await say(dev, id, { preset: 'HELLO' })).status).toBe(404); });
  test('a poll counts votes and changes nothing else', async () => {
    const { d, asha, dev, id } = await family(), before = await h.db.query('select (select count(*) from plans where run_id=$1) as p, (select count(*) from requests where run_id=$1) as q', [d.runId]);
    const poll = (await asha.send('POST', `/parties/${id}/polls`, { question: 'Would side berths do?', options: ['Yes', 'Only lower', 'No'] })).body; await asha.send('POST', `/polls/${poll.id}/vote`, { option: 0 }); await dev.send('POST', `/polls/${poll.id}/vote`, { option: 2 }); await dev.send('POST', `/polls/${poll.id}/vote`, { option: 0 });
    expect((await room(dev, id)).polls).toMatchObject([{ question: 'Would side berths do?', options: [{ text: 'Yes', votes: 2 }, { text: 'Only lower', votes: 0 }, { text: 'No', votes: 0 }], mine: 0 }]);
    expect((await h.db.query('select (select count(*) from plans where run_id=$1) as p, (select count(*) from requests where run_id=$1) as q', [d.runId])).rows).toEqual(before.rows); expect((await asha.send('POST', `/parties/${id}/polls`, { question: 'Call 9876543210?', options: ['a', 'b'] })).body.code).toBe('TEXT_NOT_ALLOWED'); const x = await d.rider('dev'); expect((await x.send('POST', `/polls/${poll.id}/vote`, { option: 7 })).status).toBe(400); expect((await dev.send('POST', `/polls/${poll.id}/vote`, { option: 3 })).status).toBe(400); expect((await asha.send('POST', `/parties/${id}/polls`, { question: 'Which?', options: ['a', 'call 9876543210'] })).body.code).toBe('TEXT_NOT_ALLOWED');
  });
  test('a note about the general coach ends by itself and creates no berth or match', async () => { const { d, asha, dev, id } = await family(); await say(asha, id, { note: 'Room near the front door' }); expect((await room(dev, id)).messages).toMatchObject([{ note: 'Room near the front door', from: 1 }]); expect((await dev.get('/matches')).body.options).toEqual([]); expect((await d.staff.operator.get('/staff/coach')).body.asking).toBe(0); h.now += 31 * 60_000; expect((await room(dev, id)).messages).toEqual([]); });
  test('a note is for groups only', async () => { const { asha, dev, p } = await pair(); for (const r of [asha, dev]) await open(r, p.id, 'TEXT'); expect((await say(asha, p.id, { note: 'Free seats' })).status).toBe(404); });
});

describe('The moving train and the companion link (F061, F063)', () => {
  const start = (d: any, speed = 60) => d.staff.operator.send('POST', `/runs/${d.runId}/travel`, { speed });
  test('stands still until started, then moves by its timetable, with delays and source shown', async () => {
    const d = await h.demo({ case: 'D01' }), asha = await d.rider('asha'), look = async () => (await asha.get(`/journeys/${asha.allocationId}/travel`)).body;
    expect(await look()).toMatchObject({ simulated: true, stage: 'NOT_STARTED', source: 'MADE_UP_TIMETABLE', platform: null, clock: null, between: null, minutesToMyStop: null }); await start(d); h.now += 30_000; const a = await look(); expect(a).toMatchObject({ stage: 'UNDER_WAY', between: [0, 1] }); expect(a.percent).toBeGreaterThan(20); expect(a.percent).toBeLessThan(80);
    await d.staff.operator.send('POST', `/runs/${d.runId}/changes`, { type: 'DELAY', fromCall: 2, minutes: 20 }); expect((await look()).stops[2]).toMatchObject({ late: 20 }); expect((await look()).stops[1].late).toBe(0); h.now += 10 * 60_000; expect((await look()).stage).toBe('ENDED'); expect((await asha.send('POST', `/runs/${d.runId}/travel`, { speed: 60 })).status).toBe(404);
  });
  test('a rider who gets off early has arrived, although the train goes on', async () => { const d = await h.demo({ case: 'D04' }), [a, b] = await d.all('a', 'b') as [Rider, Rider]; await start(d); h.now += 130_000; const stage = async (r: Rider) => (await r.get(`/journeys/${r.allocationId}/travel`)).body.stage; expect([await stage(a), await stage(b)]).toEqual(['UNDER_WAY', 'ENDED']); });
  test('stopping ends every link, even when the page still remembers an older one', async () => {
    const { asha } = await pair(), make = async () => (await asha.send('POST', '/sharing', { journeyId: asha.allocationId })).body.token as string, link = async () => (await asha.get('/sharing')).body.link; await make(); const old = await link(), fresh = await make();
    expect((await asha.send('POST', '/sharing/revoke', { id: old.id })).status).toBe(200); expect(await link(), 'nothing is shared any more').toBeNull(); expect((await h.call(null, 'GET', `/shared/${fresh}`)).status).not.toBe(200);
  });
  test('a new link ends the old one; the owner sees when it was opened; it shows only the stage', async () => {
    const d = await h.demo({ case: 'D01' }), asha = await d.rider('asha'), dev = await d.rider('dev'), share = async () => (await asha.send('POST', '/sharing', { journeyId: asha.allocationId })).body, one = await share(), look = (t: string) => h.call(null, 'GET', `/shared/${t}`);
    expect((await look(one.token)).body.stage).toBe('NOT_STARTED'); await start(d); h.now += 30_000; const seen = (await look(one.token)).body; expect(Object.keys(seen).sort()).toEqual(['expiresAt', 'simulated', 'stage']); expect(seen.stage).toBe('UNDER_WAY');
    expect((await asha.get('/sharing')).body).toMatchObject({ preview: { stage: 'UNDER_WAY' }, link: { id: one.id, openedAt: [expect.any(String), expect.any(String)] } }); expect((await dev.get('/sharing')).body.link).toBeNull();
    const two = await share(); expect((await look(one.token)).status).toBe(404); expect((await look(two.token)).status).toBe(200); await asha.send('POST', '/sharing/revoke', { id: two.id }); expect((await look(two.token)).status).toBe(404); expect((await asha.get('/sharing')).body.link).toBeNull();
  });
});

describe('How it went (F070)', () => {
  test('is private, once per person, only after a finished plan, and staff see totals of five or more', async () => {
    const { d, asha, dev, p } = await pair(); const tell = (r: Rider, answer: string) => r.send('POST', `/plans/${p.id}/feedback`, { answer }); expect((await tell(asha, 'GOOD')).status).toBe(404);
    for (const r of [asha, dev]) await decide(r, p, 'accept'); await approve(d, p); for (const r of [asha, dev]) await ready(r, p); for (const r of [asha, dev]) await r.send('POST', `/plans/${p.id}/handover-reports`, { report: 'MOVED' });
    expect((await tell(asha, 'BAD')).status).toBe(201); await tell(asha, 'GOOD'); expect((await h.db.query('select answer from feedback where run_id=$1', [d.runId])).rows).toEqual([{ answer: 'GOOD' }]);
    // The answers are looked for in quotes, because a random ID can contain "bad".
    expect(JSON.stringify([await planOf(dev), (await dev.get('/inbox')).body])).not.toMatch(/"(GOOD|MIXED|BAD)"|feedback|rating/); expect((await d.staff.operator.get('/staff/results')).body.feedback).toBeNull();
  });
});
