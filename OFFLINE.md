# Working without a connection

The device part is [packages/client](packages/client/src/device.ts). The website uses it now, and the mobile app will. Try it with `npm run walkthrough:offline`.

## What the device keeps

- A read-only copy of what the server last said, with its age.
- A short list of choices that are not settled yet. Each is tied to one exact plan version.

Everything goes on sign-out, when another person signs in, or when the server says access has ended.

## What happens to a choice

| State | The rider is told | Next |
|---|---|---|
| NOT_SENT | Saved on this device only. Nothing is agreed yet | Sent after the next fresh look |
| UNKNOWN | We do not know if it arrived | Look first, then repeat with the same key if needed |
| ACKNOWLEDGED | The server has your answer | Done |
| REFUSED | This was not used. Look again | Done |

## Order when the connection returns

1. Look at everything again.
2. Drop choices that no longer fit: another version, a changed train, an ended plan.
3. Send cancellations.
4. Send acceptances.

| Situation | Result |
|---|---|
| Accept, then change your mind before sending | Nothing is ever sent |
| Accept may have arrived, then cancel | Only the cancellation is sent. If the acceptance turns up later, the server refuses it |
| Cancel arrives after the change was agreed | Help opens. Nothing is reversed |
| Phone clock wrong | Deadlines use the server's clock |
| Ready check | Never saved for later. It needs a connection at that moment |

## Limits

- The website looks for news every 2.5 seconds while a plan is open and about every 15 seconds otherwise. After repeated failures it waits up to a minute.
- A call for help is also saved, and sent when the connection returns.
- When nothing has happened, looking costs one small request.
- Making or editing a request needs a connection. Only decisions can be saved for later.
- Signing out without a connection clears the phone at once. The server's own session then ends by itself, within 12 hours.
- Whoever holds an unlocked phone can read what is on it. On a shared device the website can sign out after five quiet minutes.
- A request without an answer in 10 seconds counts as no connection.
