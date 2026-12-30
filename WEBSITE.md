# The passenger website

Run `npm start`, then open the address it prints. It works on this computer only, with made-up trains and riders.

## Trying it

1. Open **Try a sample journey**. This is the practice control room.
2. Start "Two riders swap" and open Asha.
3. Either tick "Let the computer play Dev", or open Dev's link in a private window or another browser. One browser profile is one rider.
4. Tick "Approve plans for me", or open the practice reviewer and approve it yourself. See [STAFF.md](STAFF.md).

The computer's rider says yes to everything. That makes the demo work alone. It is not a guess about real people.

## How it is made

| Part | File |
|---|---|
| Screens | `apps/web/src`: `Start`, `Journey`, `Find`, `Requests`, `Other` (inbox and help) |
| Every sentence, English and Hindi | [text.ts](apps/web/src/text.ts) |
| Coach map | [Coach.tsx](apps/web/src/Coach.tsx) |
| Connection and storage | [connection.ts](apps/web/src/connection.ts), on top of `packages/client` |
| Offline copy of the site itself | [sw.js](apps/web/public/sw.js) |
| Practice control room | [control.tsx](apps/web/src/control.tsx) |

The server offers the built site from memory, so no address can reach another file. The page may load nothing from outside and may not ask for a location, camera or microphone.

## Rules the screens follow

- The simulation label is on every screen.
- The ticket and the agreed berth are always two separate cards.
- "Accept" always asks once more, naming the exact berths. If the plan changes meanwhile, the question closes.
- A closed report shows its case number, and the rider can appeal once.
- A choice saved without a connection says "nothing is agreed yet".
- Nobody is named. The board shows a berth type and a third of the coach, and never fewer than three requests.
- A rider's wishes are read back by the same code before sending and after saving.
- The language cannot change while a question is open.
- The handover words are read fresh, never kept on the device, and end with the handover.

## Shared phones

Signing out clears everything, in every tab, with or without a connection. Demo links leave the address bar at once. With "Other people use this device" ticked, five quiet minutes sign the rider out, even if the browser was closed meanwhile. The printout has an end date and nothing that can sign in.

## Limits

- The Hindi is a draft that nobody has reviewed. English messages and Hindi messages carry the same facts; a test checks that.
- Checked with an automatic accessibility checker and by keyboard, not with people who use screen readers.
- Alerts appear only inside the site. There are no push messages or sounds.
- Family groups, chat, a companion link and more languages are not here. They come with 9b.
- One demo has one journey per rider. To switch, sign out and open another link.
