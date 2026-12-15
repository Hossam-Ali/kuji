// Update notice. Kuji is installed with "Load unpacked", so Chrome never updates
// it. Once a day we ask GitHub for the latest release's version number (nothing
// else is sent) and, if it's newer, show a badge and a banner with how to update.

export const REPO = 'Hossam-Ali/kuji';
export const RELEASES_API = `https://api.github.com/repos/${REPO}/releases/latest`;
export const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`;
export const CHECK_EVERY_MS = 24 * 60 * 60 * 1000;
const KEY = 'update'; // chrome.storage.local: { latest, url, checkedAt }

/** Compare "1.2.10" style versions (a leading "v" is ignored). <0, 0 or >0. */
export function compareVersions(a, b) {
  const parse = (v) => String(v ?? '').trim().replace(/^v/i, '').split(/[.+-]/).map((n) => parseInt(n, 10) || 0);
  const x = parse(a), y = parse(b);
  for (let i = 0; i < Math.max(x.length, y.length, 3); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d;
  }
  return 0;
}

/**
 * Installed from the Chrome Web Store? Then Chrome updates Kuji by itself and
 * the "git pull" notice would be wrong. Store installs get an update_url in
 * their manifest; unpacked (developer mode) installs don't.
 */
export function isStoreInstall() {
  return !!globalThis.chrome?.runtime?.getManifest?.().update_url;
}

function currentVersion() {
  return globalThis.chrome?.runtime?.getManifest?.().version ?? '0.0.0';
}

/**
 * What the banner needs: is a newer release out?
 * @returns {Promise<{available:boolean, current:string, latest?:string, url?:string}>}
 */
export async function getUpdateInfo() {
  const current = currentVersion();
  if (!globalThis.chrome?.storage || isStoreInstall()) return { available: false, current };
  const { [KEY]: u } = await chrome.storage.local.get(KEY);
  const { checkUpdates = true } = await chrome.storage.sync.get('checkUpdates');
  const available = !!(checkUpdates && u?.latest && compareVersions(u.latest, current) > 0);
  return { available, current, latest: u?.latest, url: u?.url || RELEASES_PAGE };
}

/**
 * Ask GitHub for the latest release, at most once a day unless forced.
 * Never throws: being offline or rate-limited just means "no news".
 */
export async function checkForUpdate({ force = false, fetchFn = globalThis.fetch, now = Date.now() } = {}) {
  if (!globalThis.chrome?.storage || isStoreInstall()) return null;
  const { checkUpdates = true } = await chrome.storage.sync.get('checkUpdates');
  if (!checkUpdates) return null;
  const { [KEY]: prev } = await chrome.storage.local.get(KEY);
  if (!force && prev?.checkedAt != null && now - prev.checkedAt < CHECK_EVERY_MS) return prev;
  try {
    const res = await fetchFn(RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
      credentials: 'omit',
    });
    if (res.status === 404) {
      // no release published yet
      const u = { latest: null, url: RELEASES_PAGE, checkedAt: now };
      await chrome.storage.local.set({ [KEY]: u });
      return u;
    }
    if (!res.ok) return prev ?? null;
    const rel = await res.json();
    const u = {
      latest: String(rel.tag_name || '').replace(/^v/i, '') || null,
      url: typeof rel.html_url === 'string' && rel.html_url.startsWith('https://github.com/') ? rel.html_url : RELEASES_PAGE,
      checkedAt: now,
    };
    await chrome.storage.local.set({ [KEY]: u });
    return u;
  } catch {
    return prev ?? null;
  }
}

/** Show (or clear) the "NEW" badge on the toolbar icon. */
export async function refreshBadge() {
  if (!globalThis.chrome?.action) return;
  const { available } = await getUpdateInfo();
  await chrome.action.setBadgeText({ text: available ? 'NEW' : '' });
  if (available) {
    await chrome.action.setBadgeBackgroundColor({ color: '#c4141c' });
    await chrome.action.setBadgeTextColor?.({ color: '#ffffff' });
    await chrome.action.setTitle({ title: 'Kuji: a new version is out. Open to see how to update.' });
  } else {
    await chrome.action.setTitle({ title: 'Kuji' });
  }
}

/**
 * Fill a banner element: "Kuji X is out" + how to update + link to the notes.
 * @param {HTMLElement} el starts hidden; shown only when an update is available
 */
export async function renderUpdateBanner(el) {
  const info = await getUpdateInfo();
  el.hidden = !info.available;
  if (!info.available) return info;
  el.replaceChildren();
  const title = document.createElement('strong');
  title.textContent = `Kuji ${info.latest} is out`;
  const how = document.createElement('span');
  how.append(' (you have ' + info.current + '). Update: run ');
  const code = document.createElement('code');
  code.textContent = 'git pull';
  how.append(code, ' in your kuji folder, then click ↻ on Kuji in chrome://extensions. ');
  const link = document.createElement('a');
  link.href = info.url;
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = "What's new";
  el.append(title, how, link);
  return info;
}
