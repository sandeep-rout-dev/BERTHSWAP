# The practice staff workspace

Every role is made up. No page suggests a real railway employee, and nothing here is a railway approval.

Run `npm start`, open the practice control room, start a sample, then open a role. Each link holds that role's key. The key leaves the address bar at once, lives only in that tab, and is forgotten when the workspace is closed.

| Role | Sees | Can do |
|---|---|---|
| Reviewer | Plans in the queue, the coach, a full plan after giving a reason | Approve one exact version, reject, try and suggest another combination, note |
| Moderator | What was reported and how the change stands, never who reported it | Answer and close a case, note, make a copy without identities |
| Operator | The train, the coach, the best choice now | Pause, freeze and restart matching; change the made-up train; send suggestions |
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

## Limits

- One person per role in each demo.
- English only.
- Names written into a note by staff cannot be spotted. The page asks staff not to write them.
- The nine-step "optimize coach" view, the explanation of a choice against its alternatives, and repair plans belong to 10b.
