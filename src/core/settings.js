/** Effects that were removed, and what saved settings that used them get instead. */
const REPLACED_EFFECTS = { smoke: 'none', twistPop: 'none', portal: 'none', lightning: 'speedStreak' };

export const DEFAULT_SETTINGS = {
  enabled: true, // replace the camera in web video calls
  // what each seal does: an effect id, 'reappear' or 'none'
  sealEffects: {
    twoFinger: 'crows',
    thumbsUp: 'logSwap',
    threeFingers: 'codeRain',
    vSign: 'speedStreak',
    fist: 'vortex',
    horns: 'leaves',
    point: 'dust',
    openPalm: 'reappear',
  },
  mapVersion: 3, // bump when the default seal -> effect map changes
  hand: 'right', // which hand makes seals: right | left | any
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
  checkUpdates: true, // once a day, ask GitHub if a newer release is out
  triggers: 'both', // what starts an effect: both | seals | keys
  // keyboard shortcut per effect (and to reappear); '' = none. See core/keys.js
  keyBindings: {
    crows: 'Alt+Shift+Digit1',
    logSwap: 'Alt+Shift+Digit2',
    vortex: 'Alt+Shift+Digit3',
    leaves: 'Alt+Shift+Digit4',
    dust: 'Alt+Shift+Digit5',
    codeRain: 'Alt+Shift+Digit6',
    speedStreak: 'Alt+Shift+Digit7',
    runAway: 'Alt+Shift+Digit8',
    overthink: 'Alt+Shift+Digit9',
    rage: 'Alt+Shift+Digit0',
    reappear: '',
  },
};

export async function loadSettings() {
  if (typeof chrome === 'undefined' || !chrome.storage)
    return { ...DEFAULT_SETTINGS };
  const s = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  if (s.mapVersion === 2) {
    // v3 only gave the free seal an effect: keep everything else you chose
    s.sealEffects = { ...s.sealEffects };
    if (!s.sealEffects.threeFingers || s.sealEffects.threeFingers === 'none')
      s.sealEffects.threeFingers = DEFAULT_SETTINGS.sealEffects.threeFingers;
    s.mapVersion = DEFAULT_SETTINGS.mapVersion;
    chrome.storage.sync.set({ sealEffects: s.sealEffects, mapVersion: s.mapVersion });
  } else if (s.mapVersion !== DEFAULT_SETTINGS.mapVersion) {
    // the default map changed (e.g. Smoke Puff removed): start from the new one
    s.sealEffects = { ...DEFAULT_SETTINGS.sealEffects };
    s.mapVersion = DEFAULT_SETTINGS.mapVersion;
    if (s.hotkeyEffect === 'smoke') s.hotkeyEffect = 'crows';
    chrome.storage.sync.set({
      sealEffects: s.sealEffects,
      mapVersion: s.mapVersion,
      hotkeyEffect: s.hotkeyEffect,
    });
  }
  // effects that no longer exist: move saved choices to their replacement
  const sealEffects = { ...s.sealEffects };
  let cleaned = false;
  for (const [seal, fx] of Object.entries(sealEffects))
    if (fx in REPLACED_EFFECTS) { sealEffects[seal] = REPLACED_EFFECTS[fx]; cleaned = true; }
  if (s.hotkeyEffect in REPLACED_EFFECTS) {
    const r = REPLACED_EFFECTS[s.hotkeyEffect];
    s.hotkeyEffect = r === 'none' ? 'crows' : r;
    cleaned = true;
  }
  if (cleaned) {
    s.sealEffects = sealEffects;
    chrome.storage.sync.set({ sealEffects, hotkeyEffect: s.hotkeyEffect });
  }
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    sealEffects: { ...DEFAULT_SETTINGS.sealEffects, ...s.sealEffects },
    keyBindings: keyBindingsOf(s),
  };
}

/** Key bindings with defaults filled in for effects added since they were saved. */
export function keyBindingsOf(s) {
  return { ...DEFAULT_SETTINGS.keyBindings, ...(s?.keyBindings || {}) };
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
