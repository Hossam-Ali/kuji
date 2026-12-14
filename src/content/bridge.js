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
})();
