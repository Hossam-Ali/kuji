// Opens the Dojo on install (to grant camera access + practice), relays the hotkey
// and checks GitHub once a day for a newer release (see core/updates.js).

import { checkForUpdate, refreshBadge } from '../core/updates.js';

const UPDATE_ALARM = 'kuji-update-check';

async function updateCheck(force = false) {
  await checkForUpdate({ force });
  await refreshBadge();
}

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install')
    chrome.tabs.create({
      url: chrome.runtime.getURL('src/dojo/dojo.html?welcome=1'),
    });
  chrome.alarms.create(UPDATE_ALARM, { periodInMinutes: 6 * 60 });
  // after an update (or reload) the badge must go away at once
  updateCheck(reason === 'update');
});

chrome.runtime.onStartup.addListener(() => updateCheck());

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === UPDATE_ALARM) updateCheck();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.update) refreshBadge();
  if (area === 'sync' && changes.checkUpdates)
    changes.checkUpdates.newValue === false ? refreshBadge() : updateCheck(true);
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

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type === 'kuji-popup-command') sendCommand(msg.action);
  // an effect's shortcut key, pressed in a call tab: only that tab reacts
  if (msg?.type === 'kuji-key' && sender.tab?.id != null)
    chrome.tabs
      .sendMessage(sender.tab.id, { type: 'kuji-command', action: `key:${msg.id}` })
      .catch(() => {});
});
