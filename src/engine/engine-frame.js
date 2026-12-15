// Runs inside a hidden extension-origin iframe on video-call pages.
// The page sends camera frames in; we send composited frames (or "passthrough") back.
// Living in the extension origin lets us use bundled WASM regardless of the page's CSP.

import { Vision } from '../core/vision.js';
import { Engine } from '../core/engine.js';
import { loadSettings, onSettingsChanged } from '../core/settings.js';
import { loadSoundBank } from '../core/audio.js';
import { toPCM } from '../core/theme.js';
import { roomKey, loadRoom, saveRoom, forgetRoom } from '../core/room-store.js';

const parentWin = window.parent;
const post = (msg, transfer = []) => parentWin.postMessage(msg, '*', transfer);
const tickers = new Map(); // id -> Worker

let engine = null;
let settings = await loadSettings();

// The empty room saved for this camera (set up once in the Dojo, refreshed when you leave the frame).
let camKey = null;
let lastSave = 0;
function useCamera(cam, w, h) {
  const key = roomKey(cam, w, h);
  if (key === camKey) return;
  camKey = key;
  loadRoom(key).then((r) => { if (r && camKey === key) engine.importRoom(r.bitmap); });
}
async function onRoomEvent(ev) {
  if (!camKey) return;
  if (ev.type === 'roomMismatch') return forgetRoom(camKey);
  if (!ev.requested && Date.now() - lastSave < 60000) return;
  const room = engine.exportRoom();
  if (!room) return;
  lastSave = Date.now();
  await saveRoom(camKey, room);
}

// Sounds are rendered here (extension origin) and handed to the page as PCM,
// so the page can play them locally and/or mix them into the call's mic track.
async function sendAudio() {
  try {
    const bank = await loadSoundBank(settings);
    for (const [name, buf] of Object.entries(bank)) {
      const pcm = buf ? toPCM(buf) : null;
      post({ kuji: 'audio', name, pcm }, pcm ? pcm.channels.map((c) => c.buffer) : []);
    }
  } catch (err) {
    console.warn('[kuji] audio unavailable', err);
  }
}

window.addEventListener('message', (e) => {
  if (e.source !== parentWin || !e.data || !e.data.kuji) return;
  const m = e.data;
  if (m.kuji === 'frame') {
    if (!engine) {
      m.bitmap.close();
      post({ kuji: 'result', id: m.id, passthrough: true, state: null });
      return;
    }
    useCamera(m.cam, m.w, m.h);
    let res;
    try {
      res = engine.process(m.bitmap, m.w, m.h, performance.now());
    } catch (err) {
      console.error('[kuji] engine error', err);
      res = { passthrough: true, state: engine.state };
    }
    m.bitmap.close();
    const state = { phase: engine.phase, seal: res.state.seal, progress: res.state.progress };
    if (res.passthrough) {
      post({ kuji: 'result', id: m.id, passthrough: true, state });
    } else {
      const bitmap = res.canvas.transferToImageBitmap();
      post({ kuji: 'result', id: m.id, passthrough: false, bitmap, state }, [bitmap]);
    }
  } else if (m.kuji === 'command' && engine) {
    engine.trigger(m.action, m.effect);
  } else if (m.kuji === 'ticker') {
    // the page's frame clock (see EngineClient.ticker in inject.js)
    let w = tickers.get(m.id);
    if (m.fps > 0) {
      if (!w) {
        w = new Worker(new URL('./ticker.js', import.meta.url));
        w.onmessage = () => post({ kuji: 'tick', id: m.id });
        tickers.set(m.id, w);
      }
      w.postMessage(m.fps);
    } else if (w) {
      w.terminate();
      tickers.delete(m.id);
    }
  }
});

onSettingsChanged((patch) => {
  const audioChanged = 'music' in patch;
  settings = { ...settings, ...patch };
  engine?.setSettings(settings);
  if (audioChanged) sendAudio();
});

globalThis.chrome?.storage?.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.customMusic && settings.music === 'custom') sendAudio();
});

post({ kuji: 'booting' });
try {
  const vision = await new Vision().init();
  engine = new Engine(vision, settings);
  engine.on((ev) => {
    if (ev.type === 'emptyRoom' || ev.type === 'roomMismatch') onRoomEvent(ev).catch(() => {});
    if (ev.type === 'vanish' || ev.type === 'reappear' || ev.type === 'seal') post({ kuji: 'event', type: ev.type, seal: ev.seal, effect: ev.effect });
  });
  post({ kuji: 'ready' });
  sendAudio();
} catch (err) {
  console.error('[kuji] failed to start engine', err);
  post({ kuji: 'failed', error: String(err) });
}
