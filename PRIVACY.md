# Kuji privacy policy

*Last updated: 15 December 2026*

Kuji is a browser extension that adds visual effects to your webcam in web video calls. It is built
to keep everything on your computer.

## What Kuji does with your camera

- Kuji reads frames from your camera **only while a call site or the Kuji Dojo page is using the
  camera**, to find your hands and your outline and draw effects.
- All of this runs **locally in your browser**. The hand-tracking and segmentation models are bundled
  inside the extension. **No camera frames, images or video are sent anywhere by Kuji.** The only
  video that leaves your computer is the camera picture the call site itself sends to the other
  people in the call, as it would without Kuji.
- If you turn on **The call hears it**, Kuji mixes its own sounds into your microphone audio, in your
  browser. It does not listen to, analyse or store what you say.
- Kuji does not record anything on its own. The Dojo has a **record clip** button; clips are saved
  only when you click it, and only to your own computer.

## What Kuji stores, and where

All of it stays in your browser's extension storage:

- **Your settings** (effects, keys, sound options) in Chrome's synced extension storage, which Chrome
  may sync between your own signed-in browsers.
- **Saved rooms**: if you click **Set up room**, a picture of the empty room behind you, so that you
  can disappear completely. It is kept on this computer only (up to 6 rooms, one per camera) and is
  deleted automatically if the camera moves. Uninstalling Kuji deletes it.
- **Your own music file**, if you choose one, on this computer only.

## Network requests

- Kuji installed from the **Chrome Web Store** makes **no network requests** of its own. Chrome
  updates it.
- Kuji installed from GitHub in developer mode checks **once a day** for a newer version by asking
  GitHub's public API (`api.github.com`) for the latest release's version number. Nothing about you
  is sent, and it can be turned off in the popup under **Updates**.

## What Kuji does not do

Kuji does not collect, sell or share personal data. It has no analytics, no ads, no accounts and no
servers. It does not read the content of your calls, your chat or the pages you visit. On call sites
it only replaces the camera picture (and, if you ask, mixes sounds into your microphone), and it
watches key presses only to spot your own Kuji shortcut keys; nothing you type is stored or sent.

## Contact

Questions: open an issue at <https://github.com/Hossam-Ali/kuji/issues>.
