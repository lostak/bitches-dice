# Bitches

A 3D dice game for one phone passed around: roll every die, keep at least one, roll the rest until none are left. A die on its highest number costs nothing, any other what it is short of that. Fewest points win. Not made by the makers of the boxed game (Glue Bunny Games); all art and sound here is our own.

- `src/dice.js`: shapes, numbers on faces, reading a die. `src/game.js`: the rules. `src/physics.js`: the table (Rapier). These three run in Node.
- `src/scene.js`: drawing (three.js). `src/sound.js`: clatter made on the device. `src/main.js`: screens, touches, saving.
- `npm run build` makes `www/`. `npm test` checks the rules and dice. `npm run fair` rolls thousands of dice on the real table and checks every number comes up as often as it should; run it after any change to physics or shapes.
- `node test/serve.mjs` then `node test/walk.cjs` plays a whole game in a browser with real taps; `node test/sizes.cjs small 320 560 1` looks for cut words (name, width, height, letter size).
- `android/build.sh <versionCode> <versionName>` builds and signs the app. Use the key next to the source in the project files for every release. Release: copy `dist/Bitches.apk` and `dist/version.json` to `bitches-dice/` in the public repo `lostak/powder-report`, let the phone check pass, merge. Installed apps update themselves.
- Updater test copies for `bitches-dice/ci/`: version codes 900 and 901 with `UPDATE_BASE=http://10.0.2.2:8765` and a throwaway key.
