<p align="center"><img src="icons/icon128.png" width="96" alt="Kuji icon"></p>

<h1 align="center">Kuji</h1>
<p align="center"><b>Make a hand seal on camera and vanish into a flock of crows, live in your video calls.</b></p>

Kuji is a Chrome extension (Manifest V3) that watches your webcam for ninja-style hand seals. Each seal
triggers its own vanishing technique: you can burst into crows, leave a log behind,
streak away in a lightning flash, get pulled into a vortex, scatter into a leaf whirlwind or drift away as dust.
The room behind you stays, and an open palm brings you back.

It runs inside the browser, so it works in **Google Meet, Zoom (web), Microsoft Teams (web), Discord,
Whereby, Jitsi, Webex and Slack huddles**. You install nothing else and don't need a virtual-camera driver. It works on Windows, macOS, Linux and ChromeOS.

> Inspired by [adamosmanski/Vision](https://github.com/adamosmanski/Vision), a Windows phone-as-webcam app
> with teleport effects. Kuji moves the idea into the browser and drives it with hand gestures, not a key.

## Features

- **8 one-hand seals, 6 effects.** MediaPipe hand tracking recognizes 8 seals. Each one can be mapped to any effect, to _reappear_ or to nothing.
- **Mix and match.** While you're hidden, any effect seal brings you back with _its_ effect: leave in crows, return in lightning.
- **Effects** (all drawn procedurally, no image assets):
  - **Murder of Crows:** you darken, then dissolve into crows and feathers that scatter. They fly back in to rebuild you.
  - **Log Swap:** the same cloud, but a wooden log is left standing where you were, and it topples over.
  - **Flash Step:** you crackle with electricity, there's a white flash, and you streak away leaving afterimages. On return, a bolt strikes where you stand.
  - **Vortex:** space twists around your face and you're sucked into a point. It unwinds to bring you back.
  - **Leaf Whirlwind:** a whirlwind of leaves wraps around you and carries you off.
  - **Drift Away:** you crumble into specks of your own colours that blow away on the wind.
- **100% invisible.** While you're hidden, the frame is only the empty room: nothing of you is drawn. Kuji learns the room automatically whenever you step out of frame (or with **Capture empty room** in the Dojo). It never learns from pixels near your body, so hair and edges don't ghost. A meter in the Dojo shows how much of the room it has seen.
- **One hand, your right hand.** Every seal is made with a single hand. By default only your right hand counts; the other hand is ignored, so you can gesture freely. Switch to left or either hand in the popup.
- **Reappear.** Crows fly in from the edges of the frame and land on your silhouette, then you fade back in.
- **Sound.** An original theme (synthesized flute, choir drone and drums), plus its own sound for each effect: crow calls, a wooden clunk, a thunder crack, a vortex whoosh, rustling leaves and wind. Everything is generated in code. You can also play **your own audio file** instead, set the volume, and choose whether only you hear it or the call does too.
- **Dojo practice page.** See what the tracker sees, watch a hold-progress ring for each seal, try the effect, and **record clips** (WebM with sound) to share.
- **Hotkey.** `Alt+Shift+K` vanishes or reappears at any time, using an effect you choose.
- **Private by design.** Everything runs locally: the models and runtime ship inside the extension, and no frames leave your machine except the ones the call already sends.

## Install (developer mode)

1. Clone or download this repo:
   ```bash
   git clone https://github.com/Hossam-Ali/kuji.git
   ```
2. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `kuji` folder.
5. The **Dojo** opens. Allow camera access and practise your seals.

No build step is needed: the MediaPipe runtime and models are already in `vendor/` and `models/`.

## Use it in a call

1. Join a call on one of the supported sites with your camera on. If you were already in the call, turn the camera off and on again.
2. With your **right hand**, hold any effect seal for about half a second, for example the _one-hand seal_ (index and middle finger raised and pressed together) for crows.
3. Show an **open palm**, or any other effect seal, to come back.

Everyone in the call sees exactly what the Dojo shows.

### Seals and default effects

| Seal          | How to make it                                                                           | Default effect                        |
| ------------- | ---------------------------------------------------------------------------------------- | ------------------------------------- |
| One-hand seal | Index and middle finger raised and pressed together; ring and pinky curled; thumb tucked | Murder of Crows                       |
| Thumbs up     | Thumb raised, other four fingers curled                                                  | Log Swap                              |
| Three fingers | Index, middle and ring finger raised, pinky curled                                       | _(free: pick an effect in the popup)_ |
| V sign        | Index and middle finger raised and spread apart                                          | Flash Step                            |
| Fist          | All fingers curled, knuckles to the camera                                               | Vortex                                |
| Horns         | Index and pinky raised, middle and ring curled                                           | Leaf Whirlwind                        |
| Point up      | Only the index finger raised                                                             | Drift Away                            |
| Open palm     | All five fingers spread, palm to the camera                                              | Reappear                              |

Change any of these in the popup. The Dojo has a button for each effect, so you can preview it without making the seal. It also labels each tracked hand: the hand that makes seals is red, the ignored one grey.

**Tips:** light from the front and hold the seal at chest height with fingers up. For a perfect vanish,
step out of frame for a second before your first one (or click **Capture empty room** in the Dojo), so Kuji
has seen the room behind you. Until it has, the spot where you stand is filled in from the surrounding pixels.

## Settings (toolbar popup)

Turn effects in calls on or off · seal hand (right, left or either) · what each seal does · hotkey effect · hold time · auto-reappear timer · crow count ·
red eyes · music (built-in, your own file, or none) · crow sounds · volume · _I hear it_ · _the call hears it_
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
```

To test the call hook without a real meeting, serve the repo (`python3 -m http.server 8765`) and open
`http://localhost:8765/test-page/` with the extension loaded.

## Roadmap

- More effects: water ripple, sand swirl, fire burst
- Seal **sequences** (e.g. three seals in a row) for combo effects
- Firefox port
- Chrome Web Store release

## License

MIT. MediaPipe and its models are Apache-2.0 (see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)).
