// Saved empty rooms, one per camera (and resolution), so the room is set up once
// and reused in the Dojo and in every call. Stored as JPEG in chrome.storage.local
// (the extension has unlimitedStorage); falls back to localStorage outside the
// extension (dev pages, tests). Rooms never leave this computer.

const KEY = 'kujiRooms';
const MAX_ROOMS = 6;

const ext = typeof chrome !== 'undefined' && chrome.storage?.local;

async function readAll() {
  if (ext) return (await chrome.storage.local.get(KEY))[KEY] || {};
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
}

async function writeAll(rooms) {
  if (ext) return chrome.storage.local.set({ [KEY]: rooms });
  try { localStorage.setItem(KEY, JSON.stringify(rooms)); } catch { /* full: skip */ }
}

/** Camera labels are the same on every site (device ids are not). */
export const roomKey = (label, w, h) => `${label || 'camera'}|${w}x${h}`;

/**
 * The saved room for this key. A call often opens the camera at another size than
 * the Dojo did, so if there is none for this exact size, the newest room of the
 * same camera with the same shape is used (the engine scales it to fit).
 */
export function pickRoom(rooms, key) {
  if (rooms[key]) return rooms[key];
  const [label, size] = splitKey(key);
  const [w, h] = size;
  let best = null;
  for (const [k, r] of Object.entries(rooms)) {
    const [l, [rw, rh]] = splitKey(k);
    if (l !== label || !rw || !rh || !w || !h) continue;
    if (Math.abs(rw / rh - w / h) > 0.02 * (w / h)) continue;
    if (!best || r.savedAt > best.savedAt) best = r;
  }
  return best;
}

function splitKey(key) {
  const i = key.lastIndexOf('|');
  const [w, h] = key.slice(i + 1).split('x').map(Number);
  return [key.slice(0, i), [w, h]];
}

/** @returns {Promise<{bitmap: ImageBitmap, savedAt: number}|null>} */
export async function loadRoom(key) {
  const r = pickRoom(await readAll(), key);
  if (!r) return null;
  try {
    const blob = await (await fetch(r.dataUrl)).blob();
    return { bitmap: await createImageBitmap(blob), savedAt: r.savedAt };
  } catch {
    return null;
  }
}

/** @param {OffscreenCanvas|HTMLCanvasElement} canvas the empty room */
export async function saveRoom(key, canvas) {
  const blob = canvas.convertToBlob
    ? await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })
    : await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.92));
  const dataUrl = await new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result);
    fr.onerror = rej;
    fr.readAsDataURL(blob);
  });
  const rooms = await readAll();
  rooms[key] = { dataUrl, savedAt: Date.now() };
  // keep only the most recent few cameras / resolutions
  const keys = Object.keys(rooms).sort((a, b) => rooms[b].savedAt - rooms[a].savedAt);
  for (const k of keys.slice(MAX_ROOMS)) delete rooms[k];
  await writeAll(rooms);
}

export async function forgetRoom(key) {
  const rooms = await readAll();
  if (!(key in rooms)) return;
  delete rooms[key];
  await writeAll(rooms);
}
