# Publishing Kuji on the Chrome Web Store

Everything to paste into the developer dashboard, tab by tab.

## 1. Build the ZIP

```bash
npm run package
```

This makes `dist/kuji-<version>.zip` with only the extension files (no tests or scripts) and
without the `localhost` access used for local testing. Upload it with **New item → Select file**.

For a later version: run `npm run release -- X.Y.Z` first (it bumps the version), then
`npm run package`, then **Package → Upload new package** in the dashboard.

## 2. Store listing

**Description** (the short description comes from the manifest):

```
Webcam vanish effects for your video calls. Make a hand seal or press a key, and disappear live on camera.

For the best results, click "Set up room" first and step out of view for 2 seconds: Kuji saves the empty room behind you, so nothing of you is left when you vanish.

Kuji watches your hands through your webcam. Hold a seal for half a second, or press a shortcut key, and you disappear from the call with an effect. Make the "come back" seal or press the key again to reappear.

10 effects
• Murder of Crows: dissolve into crows and feathers that scatter
• Log Swap: a wooden log is left standing where you were
• Vortex: space twists and you're sucked into a point
• Leaf Whirlwind: a whirlwind of leaves carries you off
• Drift Away: crumble into specks that blow away on the wind
• Code Rain: dissolve into falling columns of glowing glyphs
• Speed Streak: blast sideways out of frame with a lightning trail
• Run Away: sprint off into the distance until you're gone
• Overthinking: thoughts tangle around your head until you short-circuit
• Rage Quit: turn red, steam from your ears, go up in flames

How you trigger them
• 8 one-hand seals, right or left hand
• A shortcut key for every effect: Option+1…0 on a Mac, Alt+1…0 on Windows
• Choose seals, keys or both

More
• Set up room: capture the empty room behind you so you disappear completely
• The room stays live while you're hidden, with matching camera grain, so it never looks like a frozen photo
• Sound effects you can hear, and optionally the call can hear too
• Practice in the Dojo before your call

Works in popular video-call websites in Chrome. The full list is on the GitHub page.

Private by design: everything runs on your computer. No video, images or personal data ever leave your browser, and there are no accounts, ads or analytics.

Open source: https://github.com/Hossam-Ali/kuji
```

- **Category:** Fun (or Communication)
- **Language:** English
- **Store icon:** `icons/icon128.png`
- **Screenshots:** 1 to 5, 1280×800 (or 640×400) PNG or JPEG. Good ones: the Dojo mid-effect
  (crows, flames, the overthinking tangle), the popup, and a call with you vanishing. Take them
  in the Dojo with your real camera.
- **Small promo tile** (optional): 440×280.
- **Official URL:** leave empty (it only takes a site verified in Google Search Console).
- **Homepage URL:** `https://github.com/Hossam-Ali/kuji`
- **Support URL:** `https://github.com/Hossam-Ali/kuji/issues`
- **Mature content:** off.

## 3. Privacy practices

**Single purpose:**

```
Adds visual effects to your own webcam picture in web video calls, triggered by hand gestures or shortcut keys.
```

**Permission justifications:**

| Permission | Justification |
|---|---|
| storage | Saves your settings (effects, keys, sounds) and syncs them between your own browsers. |
| unlimitedStorage | Keeps the "Set up room" pictures of the empty room behind you and your own music file on your computer, which can exceed the default storage quota. |
| alarms | Schedules a once-a-day check for a new version when Kuji is installed from GitHub in developer mode. Chrome Web Store installs skip the check. |
| Host permissions (content scripts on Meet, Zoom, Teams, Discord, Slack, Whereby, Jitsi, Webex) | Kuji replaces your camera picture with the processed one on these video-call sites only, so it has to run on them. It does not read page content. |

**Remote code:** No, I am not using remote code. (The hand-tracking models and the WebAssembly
runtime are bundled in the package.)

**Data usage:** tick **none** of the data types. Then tick all three certifications:
- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Host permission justification** (the field is read on its own, so name the sites):

```
Kuji runs only on video-call sites (Google Meet, Zoom, Microsoft Teams, Discord, Slack, Whereby, Jitsi Meet and Webex) so it can replace the user's own camera picture with the one with effects when the call site asks for the camera. Everything is processed locally. It does not read, change or send page content, and it does not run on any other site.
```

**Privacy policy URL:**

```
https://github.com/Hossam-Ali/kuji/blob/main/PRIVACY.md
```

## 4. Distribution

- **Visibility:** Public (or Unlisted to try it out first: only people with the link can install it).
- **Regions:** all.

Then **Submit for review**. Reviews usually take from a few days to a few weeks. Kuji runs on call
sites and uses the camera, so expect it to be on the longer side.

## Notes

- **No lists of other products' names** in the description or the manifest's short description:
  the review rejects them as keyword spam (Kuji 0.3.1 was rejected for listing the call apps).
  The full list of supported sites lives in the README instead.
- **Store and GitHub installs are separate:** a store install has its own extension ID and gets
  updates from Chrome. It hides the GitHub update notice and the Updates setting.
