import { roomKey, loadRoom, saveRoom, forgetRoom } from '../core/room-store.js';
import { Vision } from '../core/vision.js';
import { Engine } from '../core/engine.js';
import { SEALS } from '../core/seals.js';
import { EFFECTS, SEAL_ACTIONS } from '../core/effects/index.js';
import { loadSettings, onSettingsChanged, keyBindingsOf } from '../core/settings.js';
import { matchKey, formatCombo } from '../core/keys.js';
import { checkForUpdate, renderUpdateBanner } from '../core/updates.js';
import { AudioDirector } from '../core/audio.js';

const $ = (id) => document.getElementById(id);
const status = (t) => ($('status').textContent = t);
const view = $('view'), vctx = view.getContext('2d');
const overlay = $('overlay'), octx = overlay.getContext('2d');
const stage = document.querySelector('.stage');

if (new URLSearchParams(location.search).has('welcome')) $('welcome').hidden = false;

let settings = await loadSettings();
const ver = globalThis.chrome?.runtime?.getManifest?.().version;
if (ver) document.getElementById('version').textContent = `v${ver}`;

// "Kuji X is out" banner (only inside the extension; checks GitHub at most once a day)
const updateBanner = document.getElementById('update');
renderUpdateBanner(updateBanner);
checkForUpdate().then(() => renderUpdateBanner(updateBanner));
let engine = null;
let audio = null;
let video = null;

// Seal list
function renderSealList(active) {
  const ul = $('seals');
  ul.innerHTML = '';
  for (const [key, { label, hint }] of Object.entries(SEALS)) {
    const li = document.createElement('li');
    li.dataset.seal = key;
    if (key === active) li.className = 'active';
    const action = settings.sealEffects?.[key] ?? 'none';
    const tag = action === 'none' ? '' : SEAL_ACTIONS[action] ?? action;
    li.innerHTML = `<span class="tag">${tag}</span><b></b><small></small>`;
    li.querySelector('b').textContent = label;
    li.querySelector('small').textContent = hint;
    ul.appendChild(li);
  }
}
renderSealList();

onSettingsChanged(async (patch) => {
  settings = { ...settings, ...patch };
  engine?.setSettings(settings);
  renderSealList();
  renderKeyLabels();
  if (audio && ('music' in patch || 'volume' in patch || 'sfx' in patch)) await audio.load(settings);
});

chrome.commands?.getAll?.((cmds) => {
  const c = cmds.find((x) => x.name === 'toggle-vanish');
  if (c?.shortcut) $('hotkey').textContent = c.shortcut;
});
chrome.runtime?.onMessage?.addListener((m) => {
  if (m?.type !== 'kuji-command' || !engine) return;
  if (m.action === 'room:setup') captureRoom(); // "Set up room" in the popup
  else engine.trigger(m.action);
});

// Effect shortcut keys work here too (unless only hand seals are switched on)
window.addEventListener('keydown', (e) => {
  if (!engine || settings.triggers === 'seals') return;
  const id = matchKey(e, keyBindingsOf(settings));
  if (!id) return;
  e.preventDefault();
  if (!e.repeat) engine.trigger(`key:${id}`);
});

const readyText = () =>
  settings.triggers === 'keys' ? 'Ready. Press an effect key.' : settings.triggers === 'seals' ? 'Ready. Make a seal.' : 'Ready. Make a seal or press an effect key.';

$('mirror').onchange = (e) => stage.classList.toggle('mirror', e.target.checked);
stage.classList.toggle('mirror', $('mirror').checked);

// Models load in the background while the user reads the page.
const visionReady = new Vision().init().then((v) => {
  status('Models ready. Start the camera.');
  return v;
}).catch((e) => {
  status('Could not load the models: ' + e.message);
  throw e;
});

let stream = null;
let camKey = null;
let roomNote = null; // overrides the meter text
let roomSaved = false; // a real empty room is saved for this camera
let lastAutoSave = 0;

const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

async function onEmptyRoom(requested) {
  // auto-refresh the saved room whenever you leave the frame, at most once a minute
  if (!requested && Date.now() - lastAutoSave < 60000) return;
  lastAutoSave = Date.now();
  const room = engine.exportRoom();
  if (!room || !camKey) return;
  await saveRoom(camKey, room);
  roomNote = `Room saved ${ago(Date.now())}: you'll vanish 100%.`;
  roomSaved = true;
  if (requested) finishSetup('Room saved ✓ Come back in.');
  roomStatus(requested ? 'saved' : 'ready');
}

// the popup shows how the room set-up went (same as in a call)
function roomStatus(state) {
  globalThis.chrome?.storage?.local.set({ kujiRoomStatus: { state, at: Date.now() } }).catch?.(() => {});
}

let setupTimer = null;
function finishSetup(msg) {
  clearTimeout(setupTimer);
  const cd = $('countdown');
  cd.innerHTML = msg;
  setTimeout(() => { cd.hidden = true; }, 1600);
  $('setupRoom').disabled = false;
}

$('setupRoom').onclick = async () => {
  const cd = $('countdown');
  $('setupRoom').disabled = true;
  cd.hidden = false;
  for (const n of [3, 2, 1]) {
    cd.innerHTML = `Get ready to step out of frame<b>${n}</b>`;
    await new Promise((r) => setTimeout(r, 1000));
  }
  captureRoom();
};

function captureRoom() {
  const cd = $('countdown');
  $('setupRoom').disabled = true;
  cd.hidden = false;
  cd.innerHTML = 'Step out of frame now<br><small>stay out until it says saved</small>';
  clearTimeout(setupTimer);
  engine.captureEmptyRoom();
  roomStatus('waiting');
  setupTimer = setTimeout(() => {
    engine.wantEmptyRoom = false;
    roomStatus('failed');
    finishSetup('Still saw someone in frame.<br><small>Move fully out of view, then try again.</small>');
  }, 15000);
}

$('start').onclick = async () => {
  $('start').disabled = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
      audio: false,
    });
    video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
  } catch (e) {
    status('Camera blocked: ' + e.message);
    $('start').disabled = false;
    return;
  }
  $('start').remove();
  status('Starting…');

  audio = new AudioDirector();
  await audio.load(settings);

  const vision = await visionReady;
  engine = new Engine(vision, settings);
  window.__kuji = { engine, audio }; // handy in DevTools
  engine.on((ev) => {
    if (ev.type === 'emptyRoom') onEmptyRoom(ev.requested);
    if (ev.type === 'sealLocked') {
      const back = ev.unlock ? `${SEALS[ev.unlock]?.label ?? ev.unlock} or Open palm` : 'Open palm';
      status(`Hidden: only ${back} brings you back.`);
    }
    if (ev.type === 'keyLocked') {
      const k = formatCombo(keyBindingsOf(settings)[ev.unlock]);
      status(`Hidden: press ${k || 'the same key'} again (or make Open palm) to come back.`);
    }
    if (ev.type === 'roomMismatch') {
      forgetRoom(camKey);
      roomNote = 'The camera moved, so the saved room no longer fits. Click Set up room again.';
      roomSaved = false;
    }
    audio.handle(ev);
    if (ev.type === 'phase') status(ev.phase === 'idle' ? readyText() : `Effect: ${ev.phase}`);
  });

  // the room saved for this camera, if any
  camKey = roomKey(stream.getVideoTracks()[0].label, video.videoWidth, video.videoHeight);
  const saved = await loadRoom(camKey);
  if (saved) {
    engine.importRoom(saved.bitmap);
    roomNote = `Room saved ${ago(saved.savedAt)}: you'll vanish 100%.`;
    roomSaved = true;
  }

  for (const id of ['vanish', 'reappear', 'setupRoom', 'record']) $(id).disabled = false;
  document.querySelectorAll('#effectButtons button').forEach((b) => (b.disabled = false));
  status(readyText());
  requestAnimationFrame(loop);
};

// one demo button per effect: vanish, wait, come back
for (const E of Object.values(EFFECTS)) {
  const b = document.createElement('button');
  b.dataset.effect = E.id;
  b.append(E.label, Object.assign(document.createElement('kbd'), { className: 'key' }));
  b.disabled = true;
  b.onclick = () => {
    if (engine.phase !== 'idle') return;
    engine.trigger('vanish', E.id);
    setTimeout(() => engine.trigger('reappear', E.id), (E.vanishDur + 1.6) * 1000);
  };
  $('effectButtons').appendChild(b);
}

function renderKeyLabels() {
  const keys = keyBindingsOf(settings);
  for (const b of document.querySelectorAll('#effectButtons button')) {
    const k = settings.triggers === 'seals' ? '' : formatCombo(keys[b.dataset.effect]);
    const kbd = b.querySelector('kbd');
    kbd.textContent = k;
    kbd.hidden = !k;
  }
}
renderKeyLabels();

$('vanish').onclick = () => engine.trigger('vanish', settings.hotkeyEffect);
$('reappear').onclick = () => engine.trigger('reappear');
let lastSeal = null;
function loop() {
  requestAnimationFrame(loop);
  if (video.readyState < 2) return;
  const w = video.videoWidth, h = video.videoHeight;
  for (const c of [view, overlay]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }

  const res = engine.process(video, w, h, performance.now());
  vctx.drawImage(res.passthrough ? video : res.canvas, 0, 0, w, h);

  // How much of the real empty room has been seen (100% = fully invisible when hidden)
  if (engine.frame % 15 === 0) {
    const p = Math.round(engine.backgroundLearned * 100);
    const m = $('roomMeter');
    m.hidden = false;
    m.querySelector('span').style.setProperty('--p', p + '%');
    if (p < 99 && !engine.pendingRoom && roomNote?.startsWith('Room saved')) roomNote = null;
    m.querySelector('small').textContent = roomNote ?? (p >= 99
      ? 'Room learned: you will vanish 100%. Click Set up room to save it for next time.'
      : `Room not set up (${p}% seen). The rest is guessed from the sides: click Set up room for a 100% vanish.`);
    // until a room is saved, Set up room is the first thing to do
    $('setupRoom').classList.toggle('attention', !roomSaved);
    $('roomFirst').hidden = roomSaved;
  }

  // Overlay: hand skeletons + hold progress
  octx.clearRect(0, 0, w, h);
  const st = res.state;
  if ($('showHands').checked) drawHands(st.hands);
  const badge = $('sealBadge');
  badge.hidden = !st.seal;
  if (st.seal) {
    badge.querySelector('span').textContent = SEALS[st.seal]?.label ?? st.seal;
    $('ring').style.strokeDashoffset = String(94.2 * (1 - st.progress));
  }
  if (st.seal !== lastSeal) {
    lastSeal = st.seal;
    renderSealList(st.seal);
  }
}

const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
function drawHands(hands) {
  const lw = Math.max(2, overlay.width / 400);
  const mirrored = $('mirror').checked;
  octx.lineWidth = lw;
  for (const { points: lm, side, used } of hands) {
    // the hand that makes seals is red; the ignored hand is grey
    octx.strokeStyle = used ? 'rgba(196,20,28,0.9)' : 'rgba(150,150,160,0.5)';
    octx.beginPath();
    for (const [a, b] of BONES) { octx.moveTo(lm[a].x, lm[a].y); octx.lineTo(lm[b].x, lm[b].y); }
    octx.stroke();
    octx.fillStyle = used ? '#fff' : 'rgba(200,200,210,0.6)';
    for (const p of lm) { octx.beginPath(); octx.arc(p.x, p.y, lw * 1.3, 0, Math.PI * 2); octx.fill(); }
    // label under the wrist (counter-flipped so it reads correctly in the mirrored preview)
    const text = `${side === 'right' ? 'Right' : side === 'left' ? 'Left' : '?'} hand${used ? '' : ' (ignored)'}`;
    octx.save();
    octx.translate(lm[0].x, lm[0].y + lw * 14);
    if (mirrored) octx.scale(-1, 1);
    octx.font = `bold ${Math.round(lw * 9)}px system-ui, sans-serif`;
    octx.textAlign = 'center';
    octx.fillStyle = used ? '#ff5a62' : 'rgba(200,200,210,0.8)';
    octx.fillText(text, 0, 0);
    octx.restore();
  }
}

// Record the effect output (not the overlay) with sound, as WebM.
let recorder = null;
$('record').onclick = () => {
  const btn = $('record');
  if (recorder) { recorder.stop(); return; }
  const stream = new MediaStream([...view.captureStream(30).getVideoTracks(), ...audio.recordDest.stream.getAudioTracks()]);
  const chunks = [];
  recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9,opus' });
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.onstop = () => {
    const url = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `kuji-${Date.now()}.webm` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    recorder = null;
    btn.textContent = '● Record clip';
    btn.classList.remove('recording');
  };
  recorder.start();
  btn.textContent = '■ Stop & save';
  btn.classList.add('recording');
};
