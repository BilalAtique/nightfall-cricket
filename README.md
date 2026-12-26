# Nightfall Cricket 1.4

Previous release **1.3** · [Download Android APK](https://github.com/BilalAtique/nightfall-cricket/releases/download/v1.3.0/Nightfall-Cricket.apk) · [Gameplay video](https://github.com/BilalAtique/nightfall-cricket/releases/download/v1.3.0/Nightfall-Gameplay-1.3.mp4) · [Offline desktop game](https://github.com/BilalAtique/nightfall-cricket/releases/download/v1.3.0/Nightfall-Cricket.html)

![Nightfall Cricket cover art](assets/nightfall.webp)

An original offline 3D cricket game for Android, with a standalone desktop edition. Six fictional teams play at Crescent Oval, Willow Park and Harbour End. Each venue has daylight and floodlit conditions. No accounts, ads, network permissions or downloads after installation.

## What changed in 1.4

- Watch the top hand guide the pickup and the lower hand roll through contact. Both gloves stay on the handle through the stroke, then the batter releases one hand to run.
- Drives, blocks, cuts, pulls and sweeps now adjust the bat face, shoulder turn and footwork to the delivery. The bowler releases the ball from the fingers and the keeper closes the gloves around the take.
- Pause **Bat cam** at contact and choose **Grip** to inspect the hands. Smooth graphics sharpen the paused frame automatically. Choose **Blade** for the ball and bat face.
- Replays keep the original batting pair on screen. Saved highlights stop the runners when the chase is won, and resuming a match restores the last aim.

## Play

Install **Nightfall-Cricket.apk** on Android and hold the phone sideways. The APK is a local debug-signed build. It targets Android 15 and declares Android 8 as the minimum. It needs an up-to-date Android System WebView with hardware-accelerated WebGL 2. If the game feels slow, select **Settings → Graphics → Smooth**. Use **Detail** on faster devices.

To keep a local save from versions 1.0 through 1.3, install 1.4 over the existing app. The two APKs must use the same signing key. Uninstalling erases saved games and records. Highlights saved in 1.1 keep the original shot physics. Version 1.0 did not save highlights.

On desktop, open **Nightfall-Cricket.html** in Chrome. Local builds use **dist/index.html**. Art, fonts, sound and code are embedded. Local file saves depend on browser storage permissions. The Android and desktop editions keep separate records.

### Choose a game

- **Chase** sets a target. The default is 17 runs in 12 balls. Club, Pro and Elite require 8, 10 and 12 runs per over respectively, plus one run to win.
- **Match** gives you both innings. Choose who bats first or call the toss. Play 1, 2, 5, 10 or 20 overs per side.
- **Cup** is a six-team league. Each round simulates two other fixtures ball by ball. Points and net run rate decide the top two. A tied final goes to a one-over, two-wicket decider.
- **Practice** lets you switch hands and drill a particular delivery. Tap **Repeat** to face the same ball with the same field and try another stroke. Each attempt counts in practice. Wickets do not end practice. Your saved match stays intact.

Tap the ground or lighting on the setup screen to change it. Balanced gives even bounce. Green promotes seam movement. Dry gives spinners more grip. The pitch accumulates wear at actual landing positions. Handedness changes the off side, the stroke and the field. LHB marks a left-hander on strike.

### Batting

Drag the circular map to aim between the white fielders. Aim straight against full deliveries and square against short ones. Tap **Auto shot** to override the suggested drive, cut, pull or sweep. Press **Ready**. Tap **Ground**, **Loft** or **Block** as the marker enters green. The marker accounts for the time your bat takes to arrive. You can also swipe across the field, lifting your finger in green. A longer swipe lofts the ball.

Watch the bat rise from guard during the run-up. Step forward into a full ball, rock back to cut a short ball outside off or pull a short ball on the body. The batter moves automatically for the selected stroke. A low sweep drops to one knee. A high ball forces the batter to stand up. Cramped cuts, overstretched shots and toe contacts lose power.

Against a spinner, tap **Step out** to advance before hitting. You meet the ball earlier and can drive harder. If you miss, the keeper may stump you. Tap the button again before the run-up to stay at home.

In **Settings**, choose Crease, High, Broadcast or Helmet. The field map and swipe direction follow the batting camera. Turn off the timing guide to play by sight.

Running defaults to automatic. Select **Settings → Running → Call runs** to decide. After contact, tap **Run +** for each run, or **Wait** to cancel a run you have not started. Late calls leave the fielders more time to get the ball back.

### Bowling

Tap the bowler's name before an over to change the attack. Each team has five specialists with over limits. Pick a delivery and drag the target to change line and length. Pace bowlers offer swing, seam and slower balls. Leg spin offers the googly. Off spin offers the arm ball. Both offer topspin.

Open the field control for presets or drag any of the nine white markers. Tap **Bowl**, then **Release** as the marker crosses green. A very late release risks a no-ball. Missing the press produces an inaccurate automatic release.

### Watch the match

Tap the score for batting, bowling, partnerships and fall of wickets. Switch innings with the tabs and scroll the table to see all players. Tap **Wagon wheel** to cycle through the pitch map and run graph. Extras off illegal deliveries increase the score without advancing the over.

After any attempted stroke, tap **Bat cam** for a paused view at the batting plane. Use the arrows to step 1/120 second. Tap **0.25×** to slow playback to **0.1×** and step 1/480 second for a closer look at contact. Drag the slider back to see the pickup or tap **Path** to toggle the trace of the blade. Cycle **Side → Grip → Front → Behind → Blade**. **Grip** follows both hands from the last guard tap through the backlift and wrist roll. **Blade** shows the contact point and raised ball seam. Playback pauses again at the ball and at the end of the stroke. Tap **Done** to return to the result.

After each delivery, tap **Replay**. Scrub the slider, cycle the camera from Side to End on, Aerial and Crease, or change playback speed. **Tracking** shows the ball path with an optional side view. A dashed line after impact is a projection. LBW checks explain the decision. **Run check** and **Stump check** let you step through the crease decision a frame at a time. These tools do not change the score.

Use **Highlights** at the innings break or on the result screen to replay boundaries, wickets, tight finishes and the final ball. The game rebuilds these from saved delivery inputs. There is no video upload or recording permission.

The Android back button pauses play. The app saves completed deliveries, cup standings and career totals on the device. Leaving partway through a delivery returns to its start. Starting another match replaces the saved match after confirmation.

On desktop, Space starts, plays a ground stroke, releases, skips or continues. L lofts, B blocks, Y calls a run and N cancels a pending run. Left and right adjust aim. Up resets aim. R replays. Escape goes back.

## Simulation and limits

The game uses 20.12 m between wickets and a circular 68 m boundary. The release model simulates drag, drift, swing, seam, turn, bounce and ball wear. Struck-ball flight advances at 120 Hz. Fielders have reaction times, acceleration and reach. Running compares the crease crossing to the fielding and throw times. The CPU chooses its stroke before resolving contact, accounting for the batter, field, remaining wickets, match phase and target.

This is a single-player simulation with procedural characters, original stadiums and a separate illustrated cover. Timing assistance varies by difficulty. The game includes bowled, caught, stumpings against spin, run-outs, LBW, byes, wides, leg byes, no-balls and free hits. It simplifies pad contact, front-foot faults, running and some scoring decisions. It omits field restrictions, review challenges, weather interruptions, online multiplayer, licensed players and cloud saves.

## Rebuild

Use Node 22 or later, npm, JDK 17, Android SDK platform 35 and Build Tools 35.0.0. Set ANDROID_HOME if the SDK is outside the default macOS location. The build uses the standard Android debug keystore and creates one if missing. Keep that keystore private.

```sh
npm ci
npm run lint
npm run check
npm run apk
```

The output files are dist/index.html and dist/Nightfall-Cricket.apk. The APK script checks the signature. With Chrome installed, run `npm run playthrough` for a touch-driven cup test and `npm run scenarios` for targeted late-over situations, manual runs and stumpings. Both operate on the packaged offline HTML. The latter seeds local save fixtures. Screenshots go under .work.

## Assets

The Three.js, Inter and Anton license notices are embedded in the standalone HTML. The cover was made with the built-in image generator using assets/cover-prompt.txt. Sound generated the crowd, commentary, willow impact, footfalls, wicket clacks and pad and glove effects. Clips were edited for timing and levels. The game synthesizes other cues. The stadiums, crowds, pitch, player models, animation rigs and kit are built from code.

## Calibration

Run `node tools/balance.mjs` to simulate 100 seeded 20-over first innings for each of the nine pitch and difficulty combinations against a balanced field. The script also checks extras, dismissals and batting totals. These figures measure the CPU under controlled conditions. Human matches vary with shot timing, line, length and field settings.
