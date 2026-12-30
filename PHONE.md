# The phone app

A native app made with React Native and Expo. It uses the same rules, wording and offline code as the website, so both say the same thing. Only the screens are its own.

## Try it on an Android phone

1. On the computer, run `npm start`.
2. Build the app: `node apps/mobile/android.mjs`. It prints where the file is. This needs the Android SDK, with `ANDROID_HOME` set.
3. Connect the phone by USB with USB debugging on, then run `adb install <the file>`.
4. Run `adb reverse tcp:4310 tcp:4310`. The phone can now reach the demo server through the cable, and nothing is opened to the network.
5. In the practice control room, copy a rider's link and paste it into the app.

The file is signed with a test key. It is for trying out only, not for a store. With an Android platform older than 37 installed, the script skips Expo's version check and says so.

## The same tasks on both

| Task | Website | Phone |
|---|---|---|
| Sign in, shared device, sign out | Yes | Yes |
| Ticket beside agreed berth, stops, coach map | Yes | Yes, as rows per bay |
| Ask, edit, pause, withdraw | Yes | Yes. Drafts and old requests are managed on the website |
| Possible swaps, board, invitation, watches | Yes | Yes. The board filters by berth type only |
| Compare, accept, ready, handover, help | Yes | Yes |
| Circles of three and four | Picture and list | List |
| Chat, groups, polls | Yes | Yes. Notes about the general coach are written on the website and shown here |
| Moving train and reminder | Notification or on the page | Vibration and a message, while the app is open |
| Companion link | Yes | Makes it and opens the phone's share menu. The link opens the website |
| Ask card, guide, official services | Yes | Yes |
| Offline reading and decisions | Yes | Yes |
| English and Hindi, large text, dark | Yes | Yes, and it follows the phone's dark setting |
| Quiet hours | Set here | Followed here |
| Printing, ticket file | Yes | No. Use the website |

## On the phone itself

- The sign-in key is kept in the phone's protected storage. Signing out empties it and everything else.
- The screen is covered while the app is in the background.
- Unencrypted connections are allowed only to the phone's own address, which is the USB cable. Backups are off.
- It asks for no location, camera, microphone, contacts or fingerprint. Its only permissions are network and vibration.

## How it is tested

`npm run check:mobile` copies the app to the temporary folder, installs it there, checks its types, builds its own code for a browser and drives the real screens against the real server. The copy is needed because OneDrive marks files in a way the phone tools cannot read.

The Android file itself was built, and its permissions and settings were read back. It has not been started.

**Not tested:** a real phone, an emulator, TalkBack, VoiceOver, or an iPhone. In the browser test build, protected storage, vibration and the Back button are stand-ins.
