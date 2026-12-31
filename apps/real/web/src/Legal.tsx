/** Plain-language notices. Drafts: no lawyer has read them yet, and the pages say so. */
export function Legal({ contact, back }: { contact: string; back(): void }) {
  const who = contact ? <a href={`mailto:${contact}`}>{contact}</a> : 'the person who invited you';
  return <><h1>Privacy and terms</h1><p className="hint">This is a small private trial. These notes are written plainly and have not been checked by a lawyer yet.</p>
    <section className="stack"><h2>What we keep, and why</h2><div className="scroll" tabIndex={0} role="region" aria-label="What we keep"><table><thead><tr><th scope="col">What</th><th scope="col">Why</th><th scope="col">How long</th></tr></thead><tbody>
      <tr><td>A scrambled form of your e-mail address</td><td>So that you can sign in again</td><td>Until you delete your account, or 30 days after you last used it</td></tr>
      <tr><td>Your e-mail address, locked. Only if you want e-mails</td><td>To tell you when someone asks or a swap changes</td><td>Until you turn e-mails off</td></tr>
      <tr><td>A scrambled form of your PNR</td><td>To make false entries harder</td><td>Four days after travel</td></tr>
      <tr><td>Train, date, stations, class, coach, berth, and what you want</td><td>To find people to ask</td><td>Four days after travel</td></tr>
      <tr><td>Reports you send</td><td>To answer them</td><td>90 days after the answer. If you delete your account first, an unanswered report stays, without a link to you</td></tr>
      <tr><td>Counts, such as how many swaps were agreed</td><td>To learn if the trial works</td><td>Kept. They name nobody</td></tr></tbody></table></div>
      <p>People on your exact trip can see that someone has a berth of your type in your coach. They see your berth number only when everyone has agreed. We do not sell anything, show advertisements, or use trackers.</p><p>A mail service delivers our e-mails, and a hosting company keeps the server. They may be outside India.</p></section>
    <section className="stack"><h2>Your choices</h2><ul><li>Hide yourself, turn e-mails off, or delete everything at any time, under Help.</li><li>To see, correct or remove something, or to complain, write to {who}.</li><li>You must be 18 or older. Do not add trips for a child, or for anyone who has not agreed.</li></ul></section>
    <section className="stack"><h2>Terms</h2><ul><li>BerthSwap is not a railway service. No railway has approved it.</li><li>A swap here is only an agreement between passengers. It changes no ticket and gives nobody a right to a berth. The TTE decides.</li><li>Enter only your own confirmed berth. Do not pay or take money.</li><li>Be polite. We may close an account after a report.</li><li>We do not check people or tickets, and cannot promise that a swap will happen or go well.</li></ul></section><div className="row"><button onClick={back}>Back</button></div></>;
}
