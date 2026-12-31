/** For whoever runs the service: reports, invitations and the trial's numbers. There is no web page for this, so nobody can attack one. */
import { randomBytes, randomInt } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import pg from 'pg';
import { pathToFileURL } from 'node:url';
import { startLocalPostgres, transaction } from '@berthswap/api/shared';
import { inviteMac } from './app.ts';
import { readSettings } from './settings.ts';

const USE = 'Use: list | answer <number> <words> | close <number> <words to the reporter> | invite <people> [days] | numbers | key';
export async function handle(db: pg.Pool, now: Date, [command = 'list', number, ...words]: string[], key = ''): Promise<string> {
  const text = words.join(' ').trim(), n = Number(number);
  if (command === 'list') { const { rows } = await db.query("select r.number::int as number, r.about, r.words, r.created_at, r.plan is not null as swap from reports r where answer is null order by r.created_at"); return rows.length ? rows.map((r) => `Report ${r.number}, ${r.created_at.toISOString().slice(0, 16)}, ${r.about}${r.swap ? ', about a swap' : ''}\n  ${JSON.stringify(r.words)}`).join('\n') : 'No reports are waiting.'; }
  if (command === 'numbers') { const { rows } = await db.query('select what, count(*)::int as n from tally group by what order by what'); return rows.length ? `Since the start, without names:\n${rows.map((r) => `  ${r.what.toLowerCase().replaceAll('_', ' ')}: ${r.n}`).join('\n')}` : 'Nothing has happened yet.'; }
  if (command === 'invite') { const days = Number(words[0] ?? 14); if (!Number.isInteger(n) || n < 1 || n > 50 || !Number.isInteger(days) || days < 1 || days > 60) return 'Use: invite <1 to 50 people> [1 to 60 days]'; const code = Array.from({ length: 12 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[randomInt(31)]).join('').replace(/(.{4})(?=.)/g, '$1-'); await db.query('insert into invites values ($1,$2,$3)', [inviteMac(key, code), n, new Date(now.getTime() + days * 86_400_000)]); return `Invitation for ${n}, good for ${days} days: ${code}\nIt is shown only now. Give it only to people you know.`; }
  if (!Number.isInteger(n)) return USE;
  if (command === 'answer' && text) return (await db.query('update reports set answer=$2, answered_at=$3 where number=$1', [n, text, now])).rowCount ? 'Answered.' : 'No such report.';
  if (command === 'close' && text) return transaction(db, async (tx) => {
    // Only when the swap had exactly one other person is it clear who is meant.
    const { rows } = await tx.query('select distinct t.account from reports r join moves m on m.plan=r.plan join trips t on t.id=m.trip where r.number=$1 and t.account is distinct from r.account', [n]);
    if (rows.length !== 1) return 'It is not clear which account this is about, so nothing was closed.';
    await tx.query("update plans set state='ENDED', reason='LEFT', ended_at=$2 where state<>'ENDED' and id in (select m.plan from moves m join trips t on t.id=m.trip where t.account=$1)", [rows[0].account, now]);
    await tx.query("update trips set agreed=false where agreed and id in (select m.trip from moves m join plans p on p.id=m.plan where m.agreed and p.state='ENDED')"); await tx.query("update moves set agreed=false where agreed and plan in (select id from plans where state='ENDED')");
    await tx.query('delete from trips where account=$1', [rows[0].account]); await tx.query('update accounts set closed=true where id=$1', [rows[0].account]); await tx.query('delete from sessions where account=$1', [rows[0].account]); await tx.query('update reports set answer=$2, answered_at=$3 where number=$1', [n, text, now]); return 'The account is closed, its swaps are ended, and the reporter has your answer.';
  });
  return 'Write an answer after the number.';
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args[0] === 'key') console.log(`${randomBytes(32).toString('hex')}\nKeep it in the host's secret settings. If it is lost, nobody can sign in to their old account. If it leaks, change it.`);
  else if (process.env['HOSTED']) { const s = readSettings(process.env); if (!s.ok) throw new Error(`Missing:\n${s.missing.join('\n')}`); const db = new pg.Pool({ connectionString: s.value.database }); try { console.log(await handle(db, new Date(), args, s.value.key)); } finally { await db.end(); } }
  else { const file = new URL('../local.key', import.meta.url), l = await startLocalPostgres('real'), db = new pg.Pool({ connectionString: l.url.replace(/\/postgres$/, '/real_trips') }); try { console.log(existsSync(file) ? await handle(db, new Date(), args, readFileSync(file, 'utf8').trim()) : 'Run "npm run real" once first.'); } finally { await db.end(); await l.stop(); } }
}
