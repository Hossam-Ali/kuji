import { loadSettings, keyBindingsOf } from '../core/settings.js';
import { comboFromEvent, isAllowedCombo, formatCombo } from '../core/keys.js';
import { SEALS } from '../core/seals.js';
import { EFFECTS, SEAL_ACTIONS } from '../core/effects/index.js';
import { checkForUpdate, renderUpdateBanner, isStoreInstall } from '../core/updates.js';

const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const fmt = {
  holdMs: (v) => `${v} ms`,
  autoReappearSec: (v) => (+v ? `${v} s` : 'off'),
  crowCount: (v) => v,
  volume: (v) => `${Math.round(v * 100)}%`,
};

const settings = await loadSettings();
document.getElementById('version').textContent = `v${chrome.runtime.getManifest().version}`;

// one row per seal: "<seal>  [effect ▾]"
const map = document.getElementById('sealMap');
for (const [seal, { label, hint }] of Object.entries(SEALS)) {
  const row = document.createElement('label');
  row.className = 'seal';
  row.title = hint;
  const name = document.createElement('span');
  name.textContent = label;
  const sel = document.createElement('select');
  for (const [id, text] of Object.entries(SEAL_ACTIONS))
    sel.add(new Option(text, id));
  sel.value = settings.sealEffects[seal] ?? 'none';
  sel.onchange = () => {
    settings.sealEffects = { ...settings.sealEffects, [seal]: sel.value };
    chrome.storage.sync.set({ sealEffects: settings.sealEffects });
  };
  row.append(name, sel);
  map.appendChild(row);
}
// one row per effect (and Reappear): "<effect>  [key]  ×"
const keyMap = document.getElementById('keyMap');
let recording = null; // { id, btn, row }
const keyRows = [...Object.values(EFFECTS).map((E) => [E.id, E.label]), ['reappear', 'Reappear']];

function saveKeys(bindings) {
  settings.keyBindings = bindings;
  chrome.storage.sync.set({ keyBindings: bindings });
}

function renderKeys(note = {}) {
  const keys = keyBindingsOf(settings);
  keyMap.replaceChildren();
  for (const [id, label] of keyRows) {
    const row = document.createElement('div');
    row.className = 'keyrow';
    const name = document.createElement('span');
    name.textContent = label;
    const btn = document.createElement('button');
    btn.textContent = formatCombo(keys[id]) || 'Set key';
    btn.classList.toggle('unset', !keys[id]);
    btn.title = 'Click, then press the keys you want';
    btn.onclick = () => startRecording(id, btn, row);
    const clear = document.createElement('button');
    clear.className = 'clear';
    clear.textContent = '×';
    clear.title = 'No key';
    clear.disabled = !keys[id];
    clear.onclick = () => saveKeys({ ...keys, [id]: '' }) || renderKeys();
    row.append(name, btn, clear);
    if (note[id]) row.append(Object.assign(document.createElement('small'), { textContent: note[id] }));
    keyMap.appendChild(row);
  }
}

function startRecording(id, btn, row) {
  renderKeys();
  const fresh = keyMap.children[keyRows.findIndex(([k]) => k === id)];
  recording = { id, btn: fresh.querySelector('button'), row: fresh };
  recording.btn.textContent = 'Press keys… (Esc cancels)';
  recording.btn.classList.add('rec');
}

document.addEventListener(
  'keydown',
  (e) => {
    if (!recording) return;
    e.preventDefault();
    e.stopPropagation();
    const { id } = recording;
    if (e.code === 'Escape') { recording = null; return renderKeys(); }
    const combo = comboFromEvent(e);
    if (!combo) return; // just a modifier so far
    if (!isAllowedCombo(combo)) {
      recording.btn.textContent = `${formatCombo(combo)}: add Ctrl, Alt or ⌘`;
      return;
    }
    recording = null;
    const keys = keyBindingsOf(settings);
    const note = {};
    // a key can only do one thing: take it away from whatever had it
    for (const [other, c] of Object.entries(keys)) {
      if (other !== id && c === combo) {
        keys[other] = '';
        note[id] = `Moved from ${keyRows.find(([k]) => k === other)?.[1] ?? other}.`;
      }
    }
    if (combo === 'Alt+KeyK') note[id] = 'Alt+K is also the vanish/reappear hotkey; Chrome uses that first.';
    keys[id] = combo;
    saveKeys(keys);
    renderKeys(note);
  },
  true,
);
renderKeys();

const hk = document.querySelector('[data-key="hotkeyEffect"]');
for (const E of Object.values(EFFECTS)) hk.add(new Option(E.label, E.id));
const inputs = document.querySelectorAll('[data-key]');

function render() {
  for (const el of inputs) {
    const k = el.dataset.key;
    if (el.type === 'checkbox') el.checked = !!settings[k];
    else el.value = settings[k];
    const out = document.querySelector(`output[data-for="${k}"]`);
    if (out) out.textContent = fmt[k] ? fmt[k](settings[k]) : settings[k];
  }
  document.getElementById('custom').hidden = settings.music !== 'custom';
  document.getElementById('sealSection').classList.toggle('off', settings.triggers === 'keys');
  document.getElementById('keySection').classList.toggle('off', settings.triggers === 'seals');
}

for (const el of inputs) {
  el.addEventListener('input', () => {
    const k = el.dataset.key;
    settings[k] =
      el.type === 'checkbox'
        ? el.checked
        : 'num' in el.dataset
          ? Number(el.value)
          : el.value;
    render();
    chrome.storage.sync.set({ [k]: settings[k] });
  });
}

const { customMusic } = await chrome.storage.local.get('customMusic');
document.getElementById('fileName').textContent = customMusic
  ? `Loaded: ${customMusic.name}`
  : 'Pick an audio file you own (max 8 MB).';
document.getElementById('file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const label = document.getElementById('fileName');
  if (file.size > MAX_AUDIO_BYTES) {
    label.textContent = 'That file is over 8 MB. Trim it and try again.';
    return;
  }
  const dataUrl = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
  await chrome.storage.local.set({ customMusic: { name: file.name, dataUrl } });
  label.textContent = `Loaded: ${file.name}`;
});

document.getElementById('dojo').onclick = () =>
  chrome.tabs.create({ url: chrome.runtime.getURL('src/dojo/dojo.html') });
document.getElementById('toggle').onclick = () =>
  chrome.runtime.sendMessage({ type: 'kuji-popup-command', action: 'toggle' });

// Room set-up for the call in this tab (the engine there reports back in storage)
const ROOM_TEXT = {
  none: "For the best results, set up the room before you vanish. Without it, Kuji guesses what's behind you and can leave a blur. Click Set up room, then step out of view for 2 seconds.",
  ready: 'Room set up for this camera ✓ You vanish 100%. Set it up again if you move the camera.',
  moved: 'The camera moved, so the saved room no longer fits. Click Set up room again.',
  waiting: 'Step out of the camera now, fully out of view. Stay out until it says saved.',
  saved: 'Room saved ✓ Come back in. You vanish 100% from now on.',
  failed: 'Still saw someone in view. Move fully out of the camera, then try again.',
};
const roomEl = document.getElementById('roomStatus');
const setupBtn = document.getElementById('setupRoom');
let setupAt = 0;
function renderRoom(st) {
  if (st && ROOM_TEXT[st.state] && st.at >= setupAt - 1000) roomEl.textContent = ROOM_TEXT[st.state];
  // no room yet (or it no longer fits): make Set up room the first thing you see
  const set = st && ['ready', 'saved', 'waiting'].includes(st.state);
  document.getElementById('roomSection').classList.toggle('warn', !set);
  setupBtn.classList.toggle('primary', !set);
  setupBtn.disabled = st?.state === 'waiting' && Date.now() - st.at < 16000;
}
renderRoom((await chrome.storage.local.get('kujiRoomStatus')).kujiRoomStatus);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.kujiRoomStatus) renderRoom(changes.kujiRoomStatus.newValue);
});
setupBtn.onclick = async () => {
  setupBtn.disabled = true;
  for (const n of [3, 2, 1]) {
    roomEl.textContent = `Get ready to step out of the camera… ${n}`;
    await new Promise((r) => setTimeout(r, 1000));
  }
  setupAt = Date.now();
  chrome.runtime.sendMessage({ type: 'kuji-popup-command', action: 'room:setup' });
  setTimeout(async () => {
    const st = (await chrome.storage.local.get('kujiRoomStatus')).kujiRoomStatus;
    if (st && st.at >= setupAt) return;
    roomEl.textContent = 'No call camera found in this tab. Open your call with the camera on and try again, or use the Dojo.';
    setupBtn.disabled = false;
  }, 2500);
};

chrome.commands.getAll((cmds) => {
  const c = cmds.find((x) => x.name === 'toggle-vanish');
  if (c?.shortcut) document.getElementById('hotkey').textContent = c.shortcut;
});

render();

// "Kuji X is out" banner: show what we know now, then check (at most once a day)
// store installs are updated by Chrome: no update check, no setting for it
document.getElementById('updatesSection').hidden = isStoreInstall();
const banner = document.getElementById('update');
renderUpdateBanner(banner);
checkForUpdate().then(() => renderUpdateBanner(banner));
chrome.storage.onChanged.addListener((changes) => {
  if (changes.update || changes.checkUpdates) renderUpdateBanner(banner);
});
