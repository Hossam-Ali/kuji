<p align="center"><img src="icons/icon128.png" width="96" alt="Kuji icon"></p>

<h1 align="center">Kuji</h1>
<p align="center"><b>Webcam vanish effects for video calls. Make a hand seal or press a key, and disappear live on camera.</b></p>

Kuji is a Chrome extension (Manifest V3) that watches your webcam for ninja-style hand seals, or listens for
a shortcut key. Each one triggers its own vanishing technique: you can burst into crows, leave a log behind,
streak out of frame in a blaze of lightning, rain away as glowing code, get pulled into a vortex, scatter into a leaf whirlwind or drift away as dust.
For when the meeting gets too much, you can also run away into the distance, short-circuit from overthinking, or rage quit in a burst of flames.
The room behind you stays, and an open palm (or the same key again) brings you back.

It runs inside the browser, so it works in **Google Meet, Zoom (web), Microsoft Teams (web), Discord,
Whereby, Jitsi, Webex and Slack huddles**. You install nothing else and don't need a virtual-camera driver. It works on Windows, macOS, Linux and ChromeOS.

> Inspired by [adamosmanski/Vision](https://github.com/adamosmanski/Vision), a Windows phone-as-webcam app
> with teleport effects. Kuji moves the idea into the browser and drives it with hand gestures, not a key.

## Features

- **8 one-hand seals, 10 effects, a key for each.** MediaPipe hand tracking recognizes 8 seals. Each one can be mapped to any effect, to *reappear* or to nothing. Every effect also has a shortcut key, and you choose whether effects start from seals, keys or both.
- **Effects** (all drawn procedurally, no image assets):
  - **Murder of Crows:** you darken, then dissolve into crows and feathers that scatter. They fly back in to rebuild you.
  - **Log Swap:** the same cloud, but a wooden log is left standing where you were, and it topples over.
  - **Vortex:** space twists around your face and you're sucked into a point. It unwinds to bring you back.
  - **Leaf Whirlwind:** a whirlwind of leaves wraps around you and carries you off.
  - **Drift Away:** you crumble into specks of your own colours that blow away on the wind.
  - **Code Rain:** you turn to green light and dissolve from the head down into falling columns of glowing glyphs.
  - **Speed Streak:** a crackle of lightning, then you blast sideways out of frame in a motion-blur smear with a yellow-red lightning trail.
  - **Run Away:** a quick crouch, then you sprint off into the distance, bobbing with each stride and kicking up dust, smaller and smaller until you're gone. You run back in to return.
  - **Overthinking:** question marks, spirals and gears circle your head faster and faster, your head throbs, the thoughts tangle into a scribble cloud that swallows you, and it short-circuits with a pop. A light bulb switches on when you come back.
  - **Rage Quit:** you turn red and shake, an anger mark throbs on your forehead, steam blasts out of your ears, and you go up in flames from the feet up. You come back still red-hot and cool down with a hiss of steam.
- **100% invisible.** Click **Set up room** once, in the popup during a call or in the Dojo: after a 3-2-1 countdown you step out of frame for 2 seconds and Kuji saves the real empty room for that camera. Every vanish after that, in the Dojo or in any call (whatever size the call opens your camera at), shows only that room, with nothing of you left. Like a clean plate in film, the saved room is never mixed with the live camera, so nothing of you can creep into it; Kuji only follows the camera's brightness. It refreshes whenever you leave the frame, and if the camera moves Kuji notices and asks you to set it up again. Without a saved room, the spot behind you is rebuilt from the curtain, wall or furniture beside you, which is a good guess but only a guess. Rooms stay on your computer.
- **The room stays live.** While you're hidden, only the spot where you are (plus your shadow and anything touching you) is filled from the saved room. The rest of the picture is still the live camera, so a clock keeps ticking, trees keep moving and light keeps changing: no frozen still that gives you away.
- **No "photo" look.** Kuji measures your camera's own grain and adds matching moving noise to the filled spot, so it blends in with the live video around it.
- **Sharp edges.** With a saved room, Kuji cuts you out by comparing the camera with the empty room at twice the resolution of the body detector, so hair and shoulders get a clean edge during effects, and bits of you the detector misses still go with you.
- **One hand, your right hand.** Every seal is made with a single hand. By default only your right hand counts; the other hand is ignored, so you can gesture freely. Switch to left or either hand in the popup.
- **Locked while hidden.** Once you vanish, other seals and keys do nothing: only the seal or key you vanished with, or Open palm, brings you back.
- **Reappear.** Every effect has its own way back: the crows fly in and rebuild you, the code rains you back down, the vortex unwinds, and so on.
- **Sound.** An original theme (synthesized flute, choir drone and drums), plus its own sound for each effect: crow calls, a wooden clunk, a vortex whoosh, rustling leaves and wind, digital blips, a lightning whoosh, running footsteps, a ticking clock that short-circuits, and a kettle whistle that bursts into flames. Everything is generated in code. You can also play **your own audio file** instead, set the volume, and choose whether only you hear it or the call does too.
- **Dojo practice page.** See what the tracker sees, watch a hold-progress ring for each seal, try the effect, and **record clips** (WebM with sound) to share.
- **Shortcut keys.** Each effect has its own key, `Alt+1` … `Alt+0` by default (`⌥1` … `⌥0` on a Mac). Press it to vanish with that effect, and press it again to come back. Change or clear any key in the popup. Keys work in the call tab and in the Dojo.
- **Hotkey.** `Alt+K` (`⌥K` on a Mac) vanishes or reappears at any time, using an effect you choose, even with keys switched off. Change it at `chrome://extensions/shortcuts` (if you installed Kuji before version 0.3.0, it's still `Alt+Shift+K` there until you change it).
- **Update notice.** When a new version is released, a red **NEW** badge appears on the Kuji icon, and the popup and Dojo say how to update.
- **Private by design.** Everything runs locally: the models and runtime ship inside the extension, and no frames leave your machine except the ones the call already sends. The only other request is the once-a-day update check: it asks GitHub for the latest release's version number and sends nothing about you. Turn it off in the popup under **Updates** (Chrome Web Store installs don't check: Chrome updates them). See the [privacy policy](PRIVACY.md).

## Install (developer mode)

1. Clone or download this repo:
   ```bash
   git clone https://github.com/Hossam-Ali/kuji.git
   ```
2. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `kuji` folder.
5. The **Dojo** opens. Allow camera access, click **Set up room** and step out of view for 2 seconds, then practise your seals.

No build step is needed: the MediaPipe runtime and models are already in `vendor/` and `models/`.

### Updating

Chrome doesn't update unpacked extensions by itself. When a new version is out, Kuji shows a red **NEW**
badge and tells you how to update. To get it:

```bash
cd kuji
git pull
```

Then click the reload ↻ icon on Kuji in `chrome://extensions`.

To also get an email for each new version, click **Watch → Custom → Releases** at the top of this repo.

## Use it in a call

> **For the best results, set up the room first.** Click **Set up room** (in the toolbar popup or the Dojo) and step out of view for 2 seconds. Kuji saves the empty room behind you, so when you vanish there is nothing of you left. Without it, Kuji has to guess what's behind you, which can leave a blur where you sat. Do it once per camera position.

1. Join a call on one of the supported sites with your camera on. If you were already in the call, turn the camera off and on again.
2. With your **right hand**, hold any effect seal for about half a second, for example the *one-hand seal* (index and middle finger raised and pressed together) for crows. Or press an effect's key, for example `Alt+8` to run away.
3. Make the same seal again or show an **open palm**, or press the same key again, to come back.

Everyone in the call sees exactly what the Dojo shows.

### Seals, keys and default effects

| Seal | How to make it | Default effect |
|---|---|---|
| One-hand seal | Index and middle finger raised and pressed together; ring and pinky curled; thumb tucked | Murder of Crows |
| Thumbs up | Thumb raised, other four fingers curled | Log Swap |
| Three fingers | Index, middle and ring finger raised, pinky curled | Code Rain |
| V sign | Index and middle finger raised and spread apart | Speed Streak |
| Fist | All fingers curled, knuckles to the camera | Vortex |
| Horns | Index and pinky raised, middle and ring curled | Leaf Whirlwind |
| Point up | Only the index finger raised | Drift Away |
| Open palm | All five fingers spread, palm to the camera | Reappear |

| Effect | Windows / Linux: Alt + key | Mac: Option + key |
|---|---|---|
| Murder of Crows | `Alt+1` | `⌥1` |
| Log Swap | `Alt+2` | `⌥2` |
| Vortex | `Alt+3` | `⌥3` |
| Leaf Whirlwind | `Alt+4` | `⌥4` |
| Drift Away | `Alt+5` | `⌥5` |
| Code Rain | `Alt+6` | `⌥6` |
| Speed Streak | `Alt+7` | `⌥7` |
| Run Away | `Alt+8` | `⌥8` |
| Overthinking | `Alt+9` | `⌥9` |
| Rage Quit | `Alt+0` | `⌥0` |

Run Away, Overthinking and Rage Quit have no seal by default: give them one in the popup if you like.
Under **Triggers** in the popup, choose *Hand seals and keys*, *Hand seals only* or *Keys only*.

Change any of these in the popup. The Dojo has a button for each effect, so you can preview it without making the seal. It also labels each tracked hand: the hand that makes seals is red, the ignored one grey.

**Tips:** light from the front and hold the seal at chest height with fingers up. Set up the room once per
camera position (popup or Dojo → **Set up room**) for a perfect vanish; redo it if you move the laptop or camera.

## Settings (toolbar popup)

Turn effects in calls on or off · triggers (seals, keys or both) · seal hand (right, left or either) · what each seal does · a key for each effect · hotkey effect · hold time · auto-reappear timer · crow count ·
red eyes · music (built-in, your own file, or none) · crow sounds · volume · *I hear it* · *the call hears it*
(mixes the sound into your mic; rejoin the call after changing it).

## How it works

```
call page (main world)                     hidden extension iframe (engine.html)
───────────────────────                     ─────────────────────────────────────
getUserMedia() hook ── camera frame ──►    MediaPipe hands + selfie segmentation
canvas.captureStream() ◄── composited ──   seal classifier → effect timeline
  ▲ given to Meet/Zoom   frame             background plate + crow particles
  └ sound (Web Audio) ◄── PCM + events ──   original theme / sfx (OfflineAudioContext)
```

- `src/content/inject.js` wraps `navigator.mediaDevices.getUserMedia` in the page. The site receives a
  canvas track that looks like the real camera (same label, settings and stop behaviour). If anything fails, the original
  camera passes through untouched.
- The heavy work runs in a hidden **extension-origin iframe**, so the bundled WebAssembly runs even on
  sites with strict Content Security Policies.
- `src/core/seals.js` turns 21 hand landmarks into seals, using scale-invariant finger extension and curl tests plus a
  debounced hold tracker.
- `src/core/engine.js` keeps a background plate (real pixels where you are not, with a push-pull fill for the rest),
  dissolves the person mask with value noise, and spawns crows along the dissolve front.
- `src/core/effects/` holds one file per effect, all sharing a small interface: `begin`, `visibility`
  (per-cell person alpha), `onDissolve`, `styleLayer`, `drawPerson`, `drawOver`, `update` and `busy`. To add an effect,
  write a class and register it in `effects/index.js`.

## Development

```bash
npm install      # only needed to run tests or refresh the vendored MediaPipe
npm test         # seal classifier + tracker unit tests
npm run vendor   # re-copy MediaPipe runtime and re-download models
npm run release -- 0.3.0   # publish a version: bump, tag, push, GitHub release
npm run package  # build dist/kuji-<version>.zip for the Chrome Web Store
```

Publishing on the Chrome Web Store: see [STORE.md](STORE.md) for the listing text and the privacy
answers to paste into the dashboard.

Only a **release** makes installed copies show the update notice; ordinary pushes to `main` don't.
`npm run release` needs the GitHub CLI (`gh`, signed in) and a clean `main`. Add
`--notes "what changed"` to write the notes yourself; otherwise GitHub lists the commits.

To test the call hook without a real meeting, serve the repo (`python3 -m http.server 8765`) and open
`http://localhost:8765/test-page/` with the extension loaded. `test-page/trusted-types.html` does the
same under Google Meet's strict Trusted Types rule.

## Roadmap

- More effects: water ripple, sand swirl, fire burst
- Seal **sequences** (e.g. three seals in a row) for combo effects
- Firefox port
- Chrome Web Store release

## License

MIT. MediaPipe and its models are Apache-2.0 (see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)).
