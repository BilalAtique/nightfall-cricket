# Nightfall Cricket

An original offline landscape cricket game. The Android app loads a bundled Three.js game inside a hardware-accelerated WebView. It requires no account, internet permission or asset downloads.

## Play

Open **Nightfall-Cricket.apk** on an Android phone, install it and rotate the phone sideways. This is a local debug-signed build for testing. Android 8 (API 26) is the manifest minimum. A modern Android System WebView with WebGL 2 and GPU support is necessary. Use **Settings → Graphics → Smooth** if the device struggles.

On desktop, open the standalone **index.html** in Chrome. All art, code, fonts and sound effects are embedded. Local file saves depend on browser storage permissions. The app and desktop edition keep separate records.

- **Chase** gives you a target. On Club the default is 17 runs in 12 balls.
- **Match** lets you bat and bowl against the CPU. Choose either innings first. Each team has 1, 2, 5, 10 or 20 overs.
- **Cup** plays a six-team league. The other two fixtures each round use the same ball simulator. The top two on points and net run rate go to the final. A tied final leads to a one-over, two-wicket decider.
- **Practice** cycles through mixed deliveries or specific bowling styles. Wickets do not end practice. Practice preserves a saved match.

## Controls

Drag on the circular map to aim. White dots are fielders. Start with Auto Shot, or tap it to select a drive, pull, cut or sweep. Aim straight against full deliveries and square on short ones. Tap **Ready**. Press **Ground**, **Loft** or **Block** as the moving marker enters green. A short press is enough. The window accounts for the time the bat takes to reach the ball. Aiming into the same gap repeatedly can make the opposition change its field.

When bowling, choose pace, swing, seam, spin or a slower ball. Drag the pitch marker to set line and length. The field button opens presets and lets you move nine fielders individually. Tap **Bowl**, then **Release** as the marker crosses green. A very late press can yield a no-ball. Missing the press uses an automatic, inaccurate release.

Tap the score for batting and bowling figures. Switch innings using the team tabs. Scroll the numbers to see all eleven batters and the bowling analysis. Tap **Wagon wheel** to switch to the pitch map. Tap **Replay** after a delivery, use the slider to freeze and scrub, and tap **Side** to cycle through side, end-on and aerial cameras.

The Android back button pauses a live match. The app saves the last completed ball and cup standings locally. Leaving during a delivery returns to its start. Confirming a new match replaces the saved match.

Desktop shortcuts include Space to start a delivery, play a ground shot, release the ball, skip or continue, L to loft, B to block, left/right arrows to aim, up to reset aim, R to replay and Escape to go back.

## Simulation and limits

The game uses a 20.12 m wicket spacing and a 68 m circular boundary. A seeded release model simulates drift, drag, swing, seam, turn and bounce. Struck balls use 120 Hz trajectory integration. Fielders have reaction time, acceleration and reach. The runners use the simulated pickup and throw time. The CPU chooses an aim and timing before resolving the shot.

This is a single-player game with fictional teams, procedurally modelled players, one stadium and two lighting conditions. The cover art is separate from the live 3D graphics. Running, catching and throwing are automatic. Timing assists vary with difficulty. The simulation includes bowled, caught, run-out, LBW, wides, leg byes, no-balls and free hits. It simplifies pad contact and front-foot faults and does not implement every law, umpire review, field restriction, stumping or weather interruption. There is no online multiplayer, licensed roster, store release or cloud backup.

## Rebuild

Use Node 22 or later, npm, JDK 17, Android SDK platform 35 and Build Tools 35.0.0. Set ANDROID_HOME if the SDK is outside the default macOS location. The APK script uses the standard Android debug keystore and creates one if missing. Keep that keystore private.

```sh
npm ci
npm run lint
npm run check
npm run apk
```

The output files are dist/index.html and dist/Nightfall-Cricket.apk. The APK script checks the signature. Run npm run playthrough with Chrome installed for a touch-driven two-innings test that exercises replay, reload, custom fields, scorecards, CPU batting, cup progression and practice. It writes screenshots under .work/playthrough.

## Assets

The local Three.js, Inter and Anton license notices are embedded at the end of the standalone HTML. The cover was made with the built-in image generator using assets/cover-prompt.txt. Stadium murmur, a crowd roar and the willow impact were generated with Sound and edited for level and duration. Other cues are synthesized during play. The ground, crowd textures, kit, player rigs and animation are built from code.
