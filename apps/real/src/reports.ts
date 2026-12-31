/** For whoever runs the service: read reports, answer them, close an account. Works only on the computer that holds the database. */
import pg from 'pg';
import { pathToFileURL } from 'node:url';
import { startLocalPostgres, transaction } from '@berthswap/api/shared';

export async function handle(db: pg.Pool, now: Date, [command = 'list', number, ...words]: string[]): Promise<string> {
  const text = words.join(' ').trim(), n = Number(number);
  if (command === 'list') { const { rows } = await db.query("select r.number::int as number, r.about, r.words, r.created_at, r.plan is not null as swap from reports r where answer is null order by r.created_at"); return rows.length ? rows.map((r) => `Report ${r.number}, ${r.created_at.toISOString().slice(0, 16)}, ${r.about}${r.swap ? ', about a swap' : ''}\n  ${JSON.stringify(r.words)}`).join('\n') : 'No reports are waiting.'; }
  if (!Number.isInteger(n)) return 'Use: list | answer <number> <words> | close <number> <words to the reporter>';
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
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const l = await startLocalPostgres('real'), db = new pg.Pool({ connectionString: l.url.replace(/\/postgres$/, '/real_trips') }); try { console.log(await handle(db, new Date(), process.argv.slice(2))); } finally { await db.end(); await l.stop(); } }
