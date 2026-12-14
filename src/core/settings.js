export const DEFAULT_SETTINGS = {
  enabled: true, // replace the camera in web video calls
  // what each seal does: an effect id, 'reappear' or 'none'
  sealEffects: {
    twoFinger: 'crows',
    thumbsUp: 'smoke',
    threeFingers: 'logSwap',
    vSign: 'lightning',
    fist: 'vortex',
    horns: 'leaves',
    point: 'dust',
    openPalm: 'reappear',
  },
  hand: 'right', // which hand makes seals: right | left | any
  anySealReappears: true, // while hidden, any effect seal brings you back with that effect
  hotkeyEffect: 'crows',
  autoReappearSec: 0, // 0 = stay hidden until a seal / hotkey
  holdMs: 450,
  crowCount: 70,
  redEyes: true,
  music: 'builtin', // builtin | custom | off
  sfx: true, // caws + wing flutter
  volume: 0.7,
  playLocal: true, // you hear it
  shareAudio: false, // the call hears it (mixed into your mic)
};

export async function loadSettings() {
  if (typeof chrome === 'undefined' || !chrome.storage) return { ...DEFAULT_SETTINGS };
  const s = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...s, sealEffects: { ...DEFAULT_SETTINGS.sealEffects, ...s.sealEffects } };
}

export function onSettingsChanged(fn) {
  if (typeof chrome === 'undefined' || !chrome.storage) return;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    const patch = {};
    for (const [k, v] of Object.entries(changes)) patch[k] = v.newValue;
    fn(patch);
  });
}

/** Custom music (your own file) is stored as a data URL in chrome.storage.local. */
export async function loadCustomMusic() {
  if (typeof chrome === 'undefined' || !chrome.storage) return null;
  const { customMusic } = await chrome.storage.local.get('customMusic');
  return customMusic || null; // { name, dataUrl }
}
