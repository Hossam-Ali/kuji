// Opens the Dojo on install (to grant camera access + practice) and relays the hotkey.

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install')
    chrome.tabs.create({
      url: chrome.runtime.getURL('src/dojo/dojo.html?welcome=1'),
    });
});

async function sendCommand(action) {
  // Extension pages (the Dojo) listen on runtime messages…
  chrome.runtime.sendMessage({ type: 'kuji-command', action }).catch(() => {});
  // …call tabs get it through the content-script bridge, in every frame.
  const [tab] = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  if (tab?.id != null)
    chrome.tabs
      .sendMessage(tab.id, { type: 'kuji-command', action })
      .catch(() => {});
}

chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle-vanish') sendCommand('toggle');
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'kuji-popup-command') sendCommand(msg.action);
});
