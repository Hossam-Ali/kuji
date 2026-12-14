import { loadSettings } from '../core/settings.js';
import { SEALS } from '../core/seals.js';

const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const fmt = {
  holdMs: (v) => `${v} ms`,
  autoReappearSec: (v) => (+v ? `${v} s` : 'off'),
  crowCount: (v) => v,
  volume: (v) => `${Math.round(v * 100)}%`,
};

for (const sel of document.querySelectorAll('select[data-key$="Seal"]')) {
  for (const [key, { label, hint }] of Object.entries(SEALS)) {
    const o = new Option(label, key);
    o.title = hint;
    sel.add(o);
  }
}

const settings = await loadSettings();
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
}

for (const el of inputs) {
  el.addEventListener('input', () => {
    const k = el.dataset.key;
    settings[k] = el.type === 'checkbox' ? el.checked : 'num' in el.dataset ? Number(el.value) : el.value;
    render();
    chrome.storage.sync.set({ [k]: settings[k] });
  });
}

const { customMusic } = await chrome.storage.local.get('customMusic');
document.getElementById('fileName').textContent = customMusic ? `Loaded: ${customMusic.name}` : 'Pick an audio file you own (max 8 MB).';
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

document.getElementById('dojo').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('src/dojo/dojo.html') });
document.getElementById('toggle').onclick = () => chrome.runtime.sendMessage({ type: 'kuji-popup-command', action: 'toggle' });

chrome.commands.getAll((cmds) => {
  const c = cmds.find((x) => x.name === 'toggle-vanish');
  if (c?.shortcut) document.getElementById('hotkey').textContent = c.shortcut;
});

render();
