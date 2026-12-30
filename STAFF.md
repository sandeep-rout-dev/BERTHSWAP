# The practice staff workspace

Every role is made up. No page suggests a real railway employee, and nothing here is a railway approval.

Run `npm start`, open the practice control room, start a sample, then open a role. Each link holds that role's key. The key leaves the address bar at once, lives only in that tab, and is forgotten when the workspace is closed.

| Role | Sees | Can do |
|---|---|---|
| Reviewer | Plans in the queue, the coach, a full plan after giving a reason | Approve one exact version, reject, try and suggest another combination, repair a plan that broke, note |
| Moderator | What was reported and how the change stands, never who reported it | Answer and close a case, note, make a copy without identities |
| Operator | The train, the coach, the best choice now and who it helps | Pause, freeze and restart matching; change the made-up train; optimize a coach and send the result as suggestions |
| Auditor | The whole record | Nothing: read only |

## Rules it keeps

- Approving runs the same full check as the final change. What the rules refuse cannot be approved.
- An approval counts for one version. Another combination is a new version, and everybody is asked again.
- Trying a combination saves nothing.
- If a plan moves on while it is open, the page says so and the decision buttons stop working.
- Opening a full plan, closing a case and making a copy are all recorded.
- Trouble after a change is never undone by the system. A missing report is shown as unknown.
- Pausing and freezing never close tickets, reports or help. Starting again needs the present train information.
- Notes cannot be edited. An item someone else is handling cannot be taken from them.
- A copy of a case leaves out the rider's own words, because they could say who it is. Numbers, addresses and booking references are removed from notes.
- A rider can appeal a closed case once.

## Optimizing a coach

Start the sample **For the operator: five riders**, let the computer play all five, open the operator and choose **Optimize**.

1. Steps 1 to 6 only look. Nobody is asked and nothing is saved except the answer itself.
2. Step 5 replays the answer in a separate checker. If the two disagree, it cannot be sent.
3. **Why not this one?** runs the search again with that swap fixed, and says how many fewer people would be helped.
4. Sending is refused if anything has changed since: a request, a block, a group, a berth or the train.
5. Steps 7 to 9 follow the real plans.

## Repairing a plan

A plan that ends early appears in the reviewer's queue. The search covers the riders who are left, everyone they could exchange with, and so on outwards. Nobody outside that circle shares a possible swap with them, so their plans are not touched. The old plan stays ended, and no earlier yes counts.

## Limits

- One person per role in each demo.
- English only.
- Names written into a note by staff cannot be spotted. The page asks staff not to write them.
- Repairs are offered when automatic matching is off. When it is on, the server looks again by itself.
