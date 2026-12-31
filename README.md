# Bitches

A 3D dice game for one phone passed around, or for several phones in one room. Android app and a page for any browser: https://lostak.github.io/bitches-dice/

The rules: roll every die, keep at least one, roll the rest until none are left. A die on its highest number costs nothing, any other what it is short of that. Fewest points win. Not made by the makers of the boxed game (Glue Bunny Games); all art and sound here is our own.

- `src/dice.js`: shapes, numbers on faces, reading a die. `src/game.js`: the rules. `src/physics.js`: the table (Rapier). These three run in Node.
- `src/scene.js`: drawing (three.js). `src/sound.js`: clatter made on the device. `src/main.js`: screens, touches, saving.
- `npm run build` makes `www/`. `npm test` checks the rules and dice. `npm run fair` rolls thousands of dice on the real table and checks every number comes up as often as it should; run it after any change to physics or shapes.
- `node test/serve.mjs` then `node test/walk.cjs` plays a whole game in a browser with real taps; `node test/sizes.cjs small 320 560 1` looks for cut words (name, width, height, letter size).
- `android/build.sh <versionCode> <versionName>` builds and signs the app. Use the key next to the source in the project files for every release. Release: copy `dist/Bitches.apk` and `dist/version.json` to `bitches-dice/` in the public repo `lostak/powder-report`, let the phone check pass, merge. Installed apps update themselves.
- Updater test copies for `bitches-dice/ci/`: version codes 900 and 901 with `UPDATE_BASE=http://10.0.2.2:8765` and a throwaway key.

## Several phones

- One phone starts a room and shows a five-letter code, a QR code and a link; the others join. Each player rolls on their own phone, and several players can share one. A phone that joins during a game watches, and plays from the next one.
- `src/room.js`: who may change the game (the phone of the player whose turn it is; between games the first phone in the list that is here), numbers on every change so a phone that missed something is brought up to date, taking over for a phone out of reach, and a strict check of everything that comes over the line. `src/reel.js`: the roll as a film. The phone that throws sends where its dice are, 30 times a second in short pieces, and the others play that back; nobody else's physics decides anything. `src/net.js`: the relay, Supabase Realtime in the free project Kickline uses. Nothing is stored there.
- The free relay takes 100 messages a second for everybody together, and counts a message once for every phone that gets it. `room.test.mjs` and `reel.test.mjs` hold the app to a small part of that. Kickline's keep-alive job also keeps this relay awake.
- A change to what the phones say to each other that old copies can't read: raise `TALK` in `src/room.js`; older copies then say that they need the update.
- `node test/serve.mjs`, `node test/relay.mjs` (a stand-in relay) and `npm run phones` play whole games with three phones by the real buttons. The phone check in `lostak/powder-report` plays the app against a browser over the real relay.
- `npm run pages` puts the page in `docs/`, which GitHub Pages serves from `main`. Publish it together with the app, so both speak the same language.
