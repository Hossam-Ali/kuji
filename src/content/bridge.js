// Isolated-world content script: relays settings + hotkey commands to the
// main-world camera hook (inject.js), which has no access to chrome.* APIs.
(() => {
  const base = chrome.runtime.getURL('');

  async function sendConfig() {
    const s = await chrome.storage.sync.get(null);
    document.dispatchEvent(
      new CustomEvent('kuji:config', {
        detail: JSON.stringify({ ...s, base }),
      }),
    );
  }

  document.addEventListener('kuji:hello', sendConfig);
  sendConfig();

  chrome.storage.onChanged.addListener((_, area) => {
    if (area === 'sync') sendConfig();
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'kuji-command') {
      document.dispatchEvent(
        new CustomEvent('kuji:command', { detail: String(msg.action) }),
      );
    }
  });

  // Shortcut keys for effects. Pressed in whichever frame has focus; the
  // background sends it to every frame of this tab, so it reaches the camera.
  let keys = null;
  let shortcuts = { on: false, bindings: {} };
  async function loadShortcuts() {
    keys ??= await import(chrome.runtime.getURL('src/core/keys.js'));
    const { loadSettings } = await import(chrome.runtime.getURL('src/core/settings.js'));
    const s = await loadSettings();
    shortcuts = { on: s.enabled && s.triggers !== 'seals', bindings: s.keyBindings };
  }
  loadShortcuts();
  chrome.storage.onChanged.addListener((_, area) => {
    if (area === 'sync') loadShortcuts();
  });
  window.addEventListener(
    'keydown',
    (e) => {
      if (!shortcuts.on || !keys) return;
      const id = keys.matchKey(e, shortcuts.bindings);
      if (!id) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) chrome.runtime.sendMessage({ type: 'kuji-key', id }).catch(() => {});
    },
    true,
  );
})();
