<p align="center"><img src="icons/icon128.png" width="96" alt="Kuji icon"></p>

<h1 align="center">Kuji</h1>
<p align="center"><b>Make a hand seal on camera and vanish into a flock of crows, live in your video calls.</b></p>

Kuji is a Chrome extension (Manifest V3) that watches your webcam for ninja-style hand seals. When you hold
the seal, your body darkens, breaks apart into crows that scatter off-screen, and you're gone: the room behind
you stays. Show the reappear seal and the crows fly back in and rebuild you.

It runs inside the browser, so it works in **Google Meet, Zoom (web), Microsoft Teams (web), Discord,
Whereby, Jitsi, Webex and Slack huddles**. You install nothing else and don't need a virtual-camera driver. It works on Windows, macOS, Linux and ChromeOS.

> Inspired by [adamosmanski/Vision](https://github.com/adamosmanski/Vision), a Windows phone-as-webcam app
> with teleport effects. Kuji moves the idea into the browser and drives it with hand gestures, not a key.

## Features

- **Hand-seal triggers.** MediaPipe hand tracking recognizes 5 seals: one-hand seal, two-hand seal, open palm, V sign and fist. Pick which seal vanishes you and which brings you back.
- **Crow vanish effect.** The silhouette darkens, then a noise-driven dissolve turns your body into procedurally drawn crows and drifting feathers. A few crows have red eyes.
- **You actually disappear.** Person segmentation rebuilds the background behind you from what the camera saw, filling any gaps from the surrounding pixels.
- **Reappear.** Crows fly in from the edges of the frame and land on your silhouette, then you fade back in.
- **Sound.** An original theme (synthesized flute, choir drone and drums), plus crow calls and wing flutter. Everything is generated in code. You can also play **your own audio file** instead, set the volume, and choose whether only you hear it or the call does too.
- **Dojo practice page.** See what the tracker sees, watch a hold-progress ring for each seal, try the effect, and **record clips** (WebM with sound) to share.
- **Hotkey.** `Alt+Shift+K` vanishes or reappears at any time.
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
2. Hold the **vanish seal** for about half a second (default: *one-hand seal*, index and middle finger raised and pressed together).
3. Show the **reappear seal** (default: *open palm*), or the vanish seal again, to come back.

Everyone in the call sees exactly what the Dojo shows.

### Seals

| Seal | How to make it |
|---|---|
| One-hand seal | Index and middle finger raised and pressed together; ring and pinky curled; thumb tucked |
| Two-hand seal | Both hands together, index and middle fingers of each hand pointing up |
| Open palm | All five fingers spread, palm to the camera |
| V sign | Index and middle finger raised and spread apart |
| Fist | All fingers curled |

**Tips:** light from the front, hold the seal at chest height with fingers up, and lean out of frame for a
second before your first vanish, so the background behind you is captured cleanly.

## Settings (toolbar popup)

Turn effects in calls on or off · vanish and reappear seals · hold time · auto-reappear timer · crow count ·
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
- `src/core/crows.js` draws the crows and feathers with Canvas 2D paths. No image assets are used.

## Development

```bash
npm install      # only needed to run tests or refresh the vendored MediaPipe
npm test         # seal classifier + tracker unit tests
npm run vendor   # re-copy MediaPipe runtime and re-download models
```

To test the call hook without a real meeting, serve the repo (`python3 -m http.server 8765`) and open
`http://localhost:8765/test-page/` with the extension loaded.

## Roadmap

- More effects: smoke puff, leaf swirl, lightning flash
- Seal **sequences** (e.g. three seals in a row) for combo effects
- Firefox port
- Chrome Web Store release

## License

MIT. MediaPipe and its models are Apache-2.0 (see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)).
