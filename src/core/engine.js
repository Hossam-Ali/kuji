// The effect engine: takes camera frames, watches for hand seals, keeps a
// background plate and runs the active vanish / appear effect over it.

import { classifySeal, SealTracker } from './seals.js';
import { DEFAULT_SETTINGS } from './settings.js';
import { EFFECTS } from './effects/index.js';
import { canvas, smooth } from './effects/base.js';
import { fillRoom } from './roomfill.js';

const MASK_W = 256;
const MASK_H = 144;
const HAND_W = 640;
const STABLE = 5; // updates a cell must stay person-free and unchanged before it counts as room
const EMPTY_LAG = 2; // an empty frame becomes the room only after this many more empty updates
const HEAL = 25; // updates a changed, still spot away from you must last before a frozen room takes it
const MATTE_W = MASK_W * 2; // the sharp edge matte (from the difference to the room) works at twice the mask size
const MATTE_H = MASK_H * 2;
const NOISE_TILE = 256;
const SHADOW_REACH = 24; // cells around you where a darker room counts as your shadow

/** Grow a 0/1 map by r cells (square max filter, separable). */
function grow(src, dst, W, H, r, tmp) {
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      let v = 0;
      for (let k = Math.max(0, x - r), e = Math.min(W - 1, x + r); k <= e && !v; k++) v = src[row + k];
      tmp[row + x] = v;
    }
  }
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      let v = 0;
      for (let k = Math.max(0, y - r), e = Math.min(H - 1, y + r); k <= e && !v; k++) v = tmp[k * W + x];
      dst[y * W + x] = v;
    }
  }
}

/** Grey noise tile, mean 128, standard deviation 40, for the moving camera grain. */
function noiseTile() {
  const [c, ctx] = canvas(NOISE_TILE, NOISE_TILE);
  const img = ctx.createImageData(NOISE_TILE, NOISE_TILE), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const g = Math.sqrt(-2 * Math.log(Math.random() + 1e-9)) * Math.cos(2 * Math.PI * Math.random()); // gaussian
    d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, 128 + g * 40));
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export class Engine {
  /**
   * @param {import('./vision.js').Vision} vision
   * @param {object} settings
   */
  constructor(vision, settings = {}) {
    this.vision = vision;
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.tracker = new SealTracker({ holdMs: this.settings.holdMs });
    this.listeners = new Set();
    this.MASK_W = MASK_W;
    this.MASK_H = MASK_H;

    [this.handCanvas, this.handCtx] = canvas(HAND_W, 360);
    [this.maskSrc, this.maskSrcCtx] = canvas(MASK_W, MASK_H, { read: true }); // dust reads its colours
    [this.maskCanvas, this.maskCtx] = canvas(MASK_W, MASK_H); // person alpha * visibility
    [this.bgMaskCanvas, this.bgMaskCtx] = canvas(MASK_W, MASK_H); // inverse person alpha
    this.maskImg = new ImageData(MASK_W, MASK_H);
    this.bgMaskImg = new ImageData(MASK_W, MASK_H);
    // where you are (plus a margin and anything joined to you): only there is the
    // room picture shown when you vanish; everywhere else the live camera stays
    [this.youCanvas, this.youCtx] = canvas(MASK_W, MASK_H);
    this.youImg = new ImageData(MASK_W, MASK_H);
    this.youSrc = null;
    // sharp person matte from the difference between the camera and the room picture
    [this.matteCanvas, this.matteCtx] = canvas(MATTE_W, MATTE_H);
    this.matteImg = new ImageData(MATTE_W, MATTE_H);
    [this.liveSmall, this.liveSmallCtx] = canvas(MATTE_W, MATTE_H, { read: true });
    [this.plateSmall, this.plateSmallCtx] = canvas(MATTE_W, MATTE_H, { read: true });
    this.plateVersion = 0;
    this.noise = 2.5; // camera noise (standard deviation in levels), measured while busy
    this.vis = new Float32Array(MASK_W * MASK_H).fill(1);
    this.prevVis = new Float32Array(MASK_W * MASK_H).fill(1);
    this.mask = null; // latest Float32 person confidence
    this.colors = null; // RGBA of the frame at mask size (for effects that need it)

    this.instances = {}; // effect id -> instance (kept so leftovers finish drawing)
    this.fx = null; // active effect
    this.phase = 'idle'; // idle | vanishing | hidden | appearing
    this.phaseStart = 0;
    this.frame = 0;
    this.lastNow = 0;
    this.exposure = 1; // brightness of the live camera relative to the frozen room
    this.state = { seal: null, progress: 0, hands: [], phase: 'idle', effect: null };
  }

  setSettings(s) {
    this.settings = { ...this.settings, ...s };
    this.tracker.holdMs = this.settings.holdMs;
  }

  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  #emit(type, data = {}) {
    for (const fn of this.listeners) fn({ type, ...data });
  }

  #ensureSize(w, h) {
    if (this.w === w && this.h === h) return;
    this.w = w;
    this.h = h;
    [this.out, this.outCtx] = canvas(w, h);
    [this.plate, this.plateCtx] = canvas(w, h);
    [this.fillCanvas, this.fillCtx] = canvas(w, h);
    [this.layer, this.layerCtx] = canvas(w, h);
    [this.roomCanvas, this.roomCtx] = canvas(w, h);
    this.plateVersion++;
    this.handCanvas.height = Math.round(HAND_W * (h / w));
    this.plateReady = false;
    this.plateInit = false;
    this.fillReady = false;
    this.known?.fill(0);
    this.stable?.fill(0);
    this.knownVersion = (this.knownVersion || 0) + 1;
  }

  #effect(id) {
    const Cls = EFFECTS[id] || EFFECTS.crows;
    return (this.instances[Cls.id] ??= new Cls());
  }

  /**
   * Trigger manually.
   * @param {'vanish'|'reappear'|'toggle'} action
   * @param {string} [effectId] effect to use; defaults to the last one (or crows)
   */
  trigger(action, effectId, now = performance.now()) {
    if (typeof effectId === 'number') [now, effectId] = [effectId, undefined];
    if (typeof action === 'string' && action.startsWith('key:')) return this.#onKey(action.slice(4), now);
    const visible = this.phase === 'idle' || this.phase === 'appearing';
    if (action === 'toggle') action = visible ? 'vanish' : 'reappear';
    if (!this.w || !this.mask) return;

    if (action === 'vanish' && visible) {
      const id = effectId || this.settings.hotkeyEffect || 'crows';
      this.fx = this.#effect(id);
      this.vanishSeal = null; // set by #onSeal when a seal did it
      this.#requestFill(now, true);
      this.prevVis.fill(1);
      this.#setPhase('vanishing', now);
      this.fx.begin?.(this, false);
      this.#emit('vanish', { effect: this.fx.constructor.id });
    } else if (action === 'reappear' && !visible) {
      this.fx = this.#effect(effectId || this.fx?.constructor.id || 'crows');
      this.#setPhase('appearing', now);
      this.fx.begin?.(this, true);
      this.#emit('reappear', { effect: this.fx.constructor.id });
    }
  }

  #setPhase(p, now) {
    this.phase = p;
    this.phaseStart = now;
    this.state.phase = p;
    this.state.effect = this.fx?.constructor.id ?? null;
    this.#emit('phase', { phase: p, effect: this.state.effect });
  }

  /**
   * Process one camera frame.
   * @param {CanvasImageSource} source video frame (ImageBitmap, VideoFrame, video element…)
   * @returns {{passthrough:boolean, canvas?:OffscreenCanvas, state:object}}
   */
  process(source, w, h, now = performance.now()) {
    this.#ensureSize(w, h);
    const dt = this.lastNow ? Math.min(0.1, (now - this.lastNow) / 1000) : 1 / 30;
    this.lastNow = now;
    this.frame++;

    // 1. Hands -> seals
    const hc = this.handCanvas;
    this.handCtx.drawImage(source, 0, 0, hc.width, hc.height);
    const detected = this.vision.detectHands(hc, now).map(({ landmarks, side }) => ({
      side,
      points: landmarks.map((p) => ({ x: p.x * w, y: p.y * h })),
    }));
    // Only the chosen hand makes seals (right by default); the other is ignored.
    const want = this.settings.hand || 'right';
    for (const d of detected) d.used = want === 'any' || d.side === want;
    const hands = detected.filter((d) => d.used).map((d) => d.points);
    const seal = classifySeal(hands);
    const t = this.tracker.update(seal, now);
    this.state.hands = detected; // [{points, side, used}]
    this.state.seal = t.seal;
    this.state.progress = t.progress;
    if (t.fired) this.#onSeal(t.fired, now);

    const s = this.settings;
    if (this.phase === 'hidden' && s.autoReappearSec > 0 && now - this.phaseStart > s.autoReappearSec * 1000) {
      this.trigger('reappear', undefined, now);
    }

    // 2. Person mask (needed for effects, and to keep the background plate fresh)
    const leftovers = Object.values(this.instances).some((fx) => fx.busy?.());
    const busy = this.phase !== 'idle' || leftovers;
    if (busy || this.frame % 3 === 0 || !this.plateReady) {
      if (busy && this.roomSource && this.phase !== 'hidden') {
        // one copy of the frame off the GPU, used for the segmenter and the sharp edge matte
        this.liveSmallCtx.globalCompositeOperation = 'copy';
        this.liveSmallCtx.drawImage(source, 0, 0, MATTE_W, MATTE_H);
        this.maskSrcCtx.drawImage(this.liveSmall, 0, 0, MASK_W, MASK_H);
        this.liveSmallAt = this.frame;
      } else {
        this.maskSrcCtx.drawImage(source, 0, 0, MASK_W, MASK_H);
      }
      const m = this.vision.segment(this.maskSrc, now);
      if (m) this.mask = m;
      if (busy) this.colors = this.maskSrcCtx.getImageData(0, 0, MASK_W, MASK_H).data;
      if (this.mask) this.#updatePlate(source);
    }
    if (this.knownVersion !== this.fillVersion ? now - (this.fillAt || 0) > (busy ? 400 : 1500) : now - (this.fillAt || 0) > 5000) {
      this.#requestFill(now);
    }

    // 3. Phase timeline
    const Fx = this.fx?.constructor;
    let el = (now - this.phaseStart) / 1000;
    if (this.phase === 'vanishing' && el > Fx.vanishDur) { this.#setPhase('hidden', now); el = 0; }
    if (this.phase === 'appearing' && el > Fx.appearDur) { this.#setPhase('idle', now); el = 0; }

    for (const fx of Object.values(this.instances)) fx.update?.(dt, this);

    if (!busy || !this.mask) return { passthrough: true, state: this.state };

    // 4. Composite
    const dur = this.phase === 'appearing' ? Fx?.appearDur : Fx?.vanishDur;
    const st = {
      phase: this.phase,
      appearing: this.phase === 'appearing',
      el,
      t: this.phase === 'hidden' ? 1 : this.phase === 'idle' ? 1 : Math.min(1, el / (dur || 1)),
      dt,
    };
    this.#composite(source, st);
    return { passthrough: false, canvas: this.out, state: this.state };
  }

  #onSeal(seal, now) {
    const s = this.settings;
    this.#emit('seal', { seal });
    if (s.triggers === 'keys') return; // hand seals are switched off
    const action = s.sealEffects?.[seal] ?? 'none';
    const visible = this.phase === 'idle' || this.phase === 'appearing';
    if (visible) {
      if (action === 'none' || action === 'reappear') return;
      this.trigger('vanish', action, now);
      this.vanishSeal = seal; // only this seal (or the reappear seal) brings you back
      return;
    }
    // Hidden: locked until you come back. Only the seal you vanished with, or the
    // reappear seal (Open palm), works; every other seal is ignored.
    const sameSeal = this.vanishSeal ? seal === this.vanishSeal : action === this.fx?.constructor.id;
    if (action === 'reappear' || sameSeal) this.trigger('reappear', undefined, now);
    else this.#emit('sealLocked', { seal, unlock: this.vanishSeal });
  }

  /**
   * A shortcut key for an effect (or 'reappear') was pressed. Same rules as seals:
   * press it to vanish; while hidden, only the same key, the reappear key (or the
   * seal for that effect / Open palm) brings you back.
   */
  #onKey(id, now) {
    if (this.settings.triggers === 'seals') return; // keys are switched off
    this.#emit('key', { effect: id });
    const visible = this.phase === 'idle' || this.phase === 'appearing';
    if (visible) {
      if (id !== 'reappear' && EFFECTS[id]) this.trigger('vanish', id, now);
      return;
    }
    if (id === 'reappear' || id === this.fx?.constructor.id) this.trigger('reappear', undefined, now);
    else this.#emit('keyLocked', { effect: id, unlock: this.fx?.constructor.id });
  }

  /**
   * Grow the person mask by DILATE cells (max filter) so hair, edges, motion blur
   * and one frame of segmentation lag are never learned into the background.
   */
  #dilatedMask() {
    const m = this.mask, W = MASK_W, H = MASK_H, R = 6;
    const tmp = (this.dilTmp ??= new Float32Array(W * H));
    const out = (this.dilOut ??= new Float32Array(W * H));
    for (let y = 0; y < H; y++) {
      const row = y * W;
      for (let x = 0; x < W; x++) {
        let v = 0;
        for (let k = Math.max(0, x - R), e = Math.min(W - 1, x + R); k <= e; k++) if (m[row + k] > v) v = m[row + k];
        tmp[row + x] = v;
      }
    }
    for (let x = 0; x < W; x++) {
      for (let y = 0; y < H; y++) {
        let v = 0;
        for (let k = Math.max(0, y - R), e = Math.min(H - 1, y + R); k <= e; k++) if (tmp[k * W + x] > v) v = tmp[k * W + x];
        out[y * W + x] = v;
      }
    }
    return out;
  }

  /** Ask for the empty room: the next frames with nobody in them become the background. */
  captureEmptyRoom() {
    this.wantEmptyRoom = true;
  }

  /** Fraction of the frame where the real empty room has been seen (0..1). */
  get backgroundLearned() {
    if (!this.known) return 0;
    let n = 0;
    for (let i = 0; i < this.known.length; i++) n += this.known[i];
    return n / this.known.length;
  }

  /** Mark the tracked hands and forearms as "person", even where segmentation misses them. */
  #markHands(d) {
    const kx = MASK_W / this.w, ky = MASK_H / this.h;
    for (const { points: lm } of this.state.hands || []) {
      if (!lm?.length) continue;
      const palm = Math.hypot(lm[9].x - lm[0].x, lm[9].y - lm[0].y);
      const r = Math.max(2, palm * 0.9 * kx);
      // the forearm runs from the wrist away from the fingers
      const fx = lm[0].x - lm[9].x, fy = lm[0].y - lm[9].y;
      const pts = [...lm, ...[0.8, 1.6, 2.4].map((k) => ({ x: lm[0].x + fx * k, y: lm[0].y + fy * k }))];
      for (const p of pts) {
        const cx = p.x * kx, cy = p.y * ky;
        for (let y = Math.max(0, (cy - r) | 0); y <= Math.min(MASK_H - 1, cy + r); y++) {
          for (let x = Math.max(0, (cx - r) | 0); x <= Math.min(MASK_W - 1, cx + r); x++) {
            if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) d[y * MASK_W + x] = 1;
          }
        }
      }
    }
  }

  /**
   * Learn the empty room. A cell only counts as "room" once it has been clearly
   * person-free AND unchanged for several updates in a row, so clothes, arms and
   * hands that the segmenter briefly misses are never baked into the background.
   */
  #updatePlate(source) {
    this.youSrc = null;
    this.#learnRoom(source);
    this.#renderYou();
  }

  #learnRoom(source) {
    const { w, h } = this;
    const m = this.mask, img = this.bgMaskImg.data, n = m.length;
    const known = (this.known ??= new Uint8Array(n));
    const stable = (this.stable ??= new Uint8Array(n));
    const cols = this.maskSrcCtx.getImageData(0, 0, MASK_W, MASK_H).data;
    const prev = this.prevCols;
    this.prevCols = cols;
    if (this.pendingRoom) { this.#applyRoom(this.pendingRoom); this.pendingRoom = null; }
    const P = this.plateCtx;
    if (!this.plateInit) {
      P.globalCompositeOperation = 'copy';
      P.drawImage(source, 0, 0, w, h);
      P.globalCompositeOperation = 'source-over';
      this.plateInit = true;
    }

    // Nobody in frame? Then the whole frame is the empty room. Even a thin strip of
    // you at the edge (walking in or out) counts as somebody, and a frame is only
    // taken once the next EMPTY_LAG updates were empty too: the first frames of you
    // walking back in are too small to notice, and must never become the room.
    let personCells = 0;
    for (let i = 0; i < n; i++) if (m[i] > 0.3) personCells++;
    const empty = personCells < n * 0.001 && !this.state.hands?.length;
    this.emptyFrames = empty ? (this.emptyFrames || 0) + 1 : 0;
    if (empty) {
      const ring = (this.emptyRing ??= []);
      const k = this.emptyFrames % (EMPTY_LAG + 1);
      if (ring[k]?.canvas.width !== w || ring[k]?.canvas.height !== h) {
        const [c, ctx] = canvas(w, h);
        ring[k] = { canvas: c, ctx, cols: null };
      }
      ring[k].ctx.globalCompositeOperation = 'copy';
      ring[k].ctx.drawImage(source, 0, 0, w, h);
      ring[k].cols = cols;
    }
    if (this.emptyFrames > EMPTY_LAG + 2) {
      const old = this.emptyRing[(this.emptyFrames - EMPTY_LAG) % (EMPTY_LAG + 1)];
      P.globalCompositeOperation = 'copy';
      P.drawImage(old.canvas, 0, 0, w, h);
      P.globalCompositeOperation = 'source-over';
      if (known.some((k) => !k)) this.knownVersion++;
      known.fill(1);
      stable.fill(255);
      this.plateReady = true;
      this.healRun?.fill(0);
      this.plateVersion++;
      this.roomRef = old.cols.slice();
      this.roomSource = 'captured';
      this.mismatchRun = 0;
      this.exposure = 1;
      // requested (Set up room) fires at once; otherwise only once the room has stayed empty a while
      if (this.wantEmptyRoom || this.emptyFrames === 14) {
        this.#emit('emptyRoom', { requested: !!this.wantEmptyRoom });
        this.wantEmptyRoom = false;
      }
      return;
    }

    const d = this.#dilatedMask();
    this.#markHands(d);
    if (this.roomRef && this.#cameraMoved(cols, d)) {
      this.roomRef = null;
      this.roomSource = null;
      known.fill(0);
      stable.fill(0);
      this.knownVersion++;
      this.#emit('roomMismatch');
    }
    // A real empty room (captured or saved) is final, like a clean plate: it is
    // never blended with live frames again, so no part of you that the segmenter
    // misses (hair, a sleeve, a mug) can end up in it and show after you vanish.
    // Only the camera's exposure is followed, so the room doesn't change brightness.
    if (this.roomSource) {
      this.#trackExposure(cols, d);
      this.#healRoom(source, cols, prev, d); // also sets youSrc: you + what is joined to you
      return;
    }
    const you = (this.youTmp ??= new Uint8Array(n));
    for (let i = 0; i < n; i++) you[i] = d[i] >= 0.04 ? 1 : 0;
    this.youSrc = you;
    let gained = 0;
    for (let i = 0; i < n; i++) {
      let calm = true;
      if (prev) {
        const I = i * 4;
        calm = Math.abs(cols[I] - prev[I]) + Math.abs(cols[I + 1] - prev[I + 1]) + Math.abs(cols[I + 2] - prev[I + 2]) < 36;
      }
      const s = d[i] < 0.04 && calm ? Math.min(255, stable[i] + 1) : 0;
      stable[i] = s;
      if (s >= STABLE && !known[i]) { known[i] = 1; gained++; }
      img[i * 4 + 3] = s >= 2 ? 255 : 0;
    }
    if (gained) { this.knownVersion++; this.plateReady = true; }
    this.bgMaskCtx.putImageData(this.bgMaskImg, 0, 0);

    // fresh room pixels where the room is calm and visible
    const L = this.layerCtx;
    L.globalCompositeOperation = 'copy';
    L.drawImage(source, 0, 0, w, h);
    L.globalCompositeOperation = 'destination-in';
    L.drawImage(this.bgMaskCanvas, 0, 0, w, h);
    L.globalCompositeOperation = 'source-over';
    P.globalAlpha = 0.5;
    P.drawImage(this.layer, 0, 0);
    P.globalAlpha = 1;
  }

  /**
   * Follow the camera's auto-exposure on a frozen room: compare the brightness of
   * the room you are not covering with the same cells of the room picture.
   */
  #trackExposure(cols, d) {
    const ref = this.roomRef, n = d.length;
    // median of the per-cell brightness ratios: things that move or change in the
    // room (a screen, a clock, someone walking by) don't pull it off
    const hist = (this.exHist ??= new Uint32Array(141)); // ratios 0.50..1.90 in steps of 0.01
    hist.fill(0);
    let cnt = 0;
    for (let i = 0; i < n; i += 2) {
      if (d[i] >= 0.04) continue;
      const I = i * 4;
      const room = ref[I] * 0.3 + ref[I + 1] * 0.59 + ref[I + 2] * 0.11;
      if (room < 12) continue; // too dark to tell
      const live = cols[I] * 0.3 + cols[I + 1] * 0.59 + cols[I + 2] * 0.11;
      hist[Math.max(0, Math.min(140, Math.round((live / room - 0.5) * 100)))]++;
      cnt++;
    }
    if (cnt < n * 0.04) return; // too little room visible
    let k = 0, b = 0;
    for (; b < 140; b++) { k += hist[b]; if (k >= cnt / 2) break; }
    const target = Math.min(1.8, Math.max(0.55, 0.5 + b / 100));
    this.exposure += (target - this.exposure) * 0.2;
  }

  /**
   * Let a frozen room fix spots that are clearly room, not you: they look different
   * from the room picture, have stayed still for HEAL updates, and are not joined
   * to you. Everything that differs and touches you (a sleeve or hair the segmenter
   * missed) counts as you and is never taken. This clears a bit of you caught in
   * the room picture, or a chair that was moved, as soon as you are away from it.
   */
  #healRoom(source, cols, prev, d) {
    const ref = this.roomRef, n = d.length, W = MASK_W, ex = this.exposure;
    const run = (this.healRun ??= new Uint8Array(n));
    const diff = (this.healDiff ??= new Uint8Array(n));
    const you = (this.healYou ??= new Uint8Array(n));
    const stack = (this.healStack ??= new Int32Array(n));
    // how far each cell is from you (in cells, up to SHADOW_REACH)
    const dist = (this.healDist ??= new Uint8Array(n));
    dist.fill(255);
    let qh = 0, qt = 0;
    for (let i = 0; i < n; i++) if (d[i] >= 0.04) { dist[i] = 0; stack[qt++] = i; }
    while (qh < qt) {
      const i = stack[qh++], x = i % W, nd = dist[i] + 1;
      if (nd > SHADOW_REACH) continue;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j >= 0 && j < n && dist[j] > nd) { dist[j] = nd; stack[qt++] = j; }
      }
    }
    for (let i = 0; i < n; i++) {
      const I = i * 4;
      const r = ref[I] * ex, g = ref[I + 1] * ex, b = ref[I + 2] * ex;
      if (Math.abs(cols[I] - r) + Math.abs(cols[I + 1] - g) + Math.abs(cols[I + 2] - b) > 60) { diff[i] = 1; continue; }
      // your shadow: the same colour as the room, only darker, close to you. Joined to you, it goes with you.
      if (dist[i] > SHADOW_REACH) { diff[i] = 0; continue; }
      const kr = cols[I] / (r + 8), kg = cols[I + 1] / (g + 8), kb = cols[I + 2] / (b + 8);
      const k = (kr + kg + kb) / 3;
      diff[i] = k < 0.88 && k > 0.3 && Math.abs(kr - k) < 0.1 && Math.abs(kg - k) < 0.1 && Math.abs(kb - k) < 0.1 ? 1 : 0;
    }
    // you, plus every changed cell joined to you
    let sp = 0;
    for (let i = 0; i < n; i++) {
      you[i] = d[i] >= 0.04 ? 1 : 0;
      if (you[i]) stack[sp++] = i;
    }
    while (sp) {
      const i = stack[--sp], x = i % W;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j >= 0 && j < n && !you[j] && diff[j]) { you[j] = 1; stack[sp++] = j; }
      }
    }
    this.youSrc = you;
    const img = this.bgMaskImg.data;
    let take = 0;
    for (let i = 0; i < n; i++) {
      const I = i * 4;
      const calm = !!prev && Math.abs(cols[I] - prev[I]) + Math.abs(cols[I + 1] - prev[I + 1]) + Math.abs(cols[I + 2] - prev[I + 2]) < 36;
      run[i] = diff[i] && calm && !you[i] ? Math.min(255, run[i] + 1) : 0;
      const go = run[i] >= HEAL;
      img[I + 3] = go ? 255 : 0;
      if (go) {
        take++;
        run[i] = 0;
        ref[I] = cols[I] / ex; ref[I + 1] = cols[I + 1] / ex; ref[I + 2] = cols[I + 2] / ex;
      }
    }
    if (!take) return;
    // one cell wider (never onto you), so the half-covered cells at its edge go too
    const grow = (this.healGrow ??= new Uint8Array(n));
    for (let i = 0; i < n; i++) grow[i] = img[i * 4 + 3];
    for (let i = 0; i < n; i++) {
      if (!grow[i]) continue;
      const x = i % W;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j >= 0 && j < n && !you[j] && !img[j * 4 + 3]) {
          img[j * 4 + 3] = 255;
          const J = j * 4;
          ref[J] = cols[J] / ex; ref[J + 1] = cols[J + 1] / ex; ref[J + 2] = cols[J + 2] / ex;
        }
      }
    }
    this.bgMaskCtx.putImageData(this.bgMaskImg, 0, 0);
    const L = this.layerCtx, P = this.plateCtx, { w, h } = this;
    L.globalCompositeOperation = 'copy';
    L.drawImage(source, 0, 0, w, h);
    L.globalCompositeOperation = 'destination-in';
    L.drawImage(this.bgMaskCanvas, 0, 0, w, h);
    L.globalCompositeOperation = 'source-over';
    if (Math.abs(ex - 1) > 0.01) P.filter = `brightness(${(1 / ex).toFixed(3)})`; // back to the room's exposure
    P.drawImage(this.layer, 0, 0);
    P.filter = 'none';
    this.plateVersion++;
  }

  /** Soft mask of where you are, a little wider than you, for the room patch. */
  #renderYou() {
    const n = MASK_W * MASK_H, img = this.youImg.data;
    const g = (this.youGrow ??= new Uint8Array(n));
    if (this.youSrc) grow(this.youSrc, g, MASK_W, MASK_H, 3, (this.youGrowTmp ??= new Uint8Array(n)));
    else g.fill(0);
    for (let y = 0; y < MASK_H; y++) {
      for (let x = 0; x < MASK_W; x++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = Math.min(MASK_H - 1, Math.max(0, y + dy)) * MASK_W;
          for (let dx = -1; dx <= 1; dx++) s += g[yy + Math.min(MASK_W - 1, Math.max(0, x + dx))];
        }
        img[(y * MASK_W + x) * 4 + 3] = (s * 255) / 9;
      }
    }
    this.youCtx.putImageData(this.youImg, 0, 0);
  }

  /**
   * Does the live room still line up with the saved / captured one? Compares the
   * visible background cells after removing an overall brightness shift (so
   * daylight changes don't count). True after several bad updates in a row.
   */
  #cameraMoved(cols, d) {
    const ref = this.roomRef, n = d.length;
    let cnt = 0, lr = 0, lg = 0, lb = 0, rr = 0, rg = 0, rb = 0;
    for (let i = 0; i < n; i += 2) {
      if (d[i] >= 0.04) continue;
      const I = i * 4;
      lr += cols[I]; lg += cols[I + 1]; lb += cols[I + 2];
      rr += ref[I]; rg += ref[I + 1]; rb += ref[I + 2];
      cnt++;
    }
    if (cnt < n * 0.075) return false; // too little room visible to judge
    const or = (lr - rr) / cnt, og = (lg - rg) / cnt, ob = (lb - rb) / cnt;
    let bad = 0;
    for (let i = 0; i < n; i += 2) {
      if (d[i] >= 0.04) continue;
      const I = i * 4;
      const diff = Math.abs(cols[I] - ref[I] - or) + Math.abs(cols[I + 1] - ref[I + 1] - og) + Math.abs(cols[I + 2] - ref[I + 2] - ob);
      if (diff > 60) bad++;
    }
    this.mismatchRun = bad / cnt > 0.35 ? (this.mismatchRun || 0) + 1 : 0;
    return this.mismatchRun >= 8;
  }

  /**
   * Use a saved empty room (e.g. from an earlier session). Applied on the next frame.
   * @param {CanvasImageSource} img the room, any size (scaled to the camera frame)
   */
  importRoom(img) {
    this.pendingRoom = img;
  }

  #applyRoom(img) {
    const { w, h } = this;
    const P = this.plateCtx;
    P.globalCompositeOperation = 'copy';
    P.drawImage(img, 0, 0, w, h);
    P.globalCompositeOperation = 'source-over';
    const [, sctx] = canvas(MASK_W, MASK_H, { read: true });
    sctx.drawImage(img, 0, 0, MASK_W, MASK_H);
    this.roomRef = sctx.getImageData(0, 0, MASK_W, MASK_H).data;
    this.known ??= new Uint8Array(MASK_W * MASK_H);
    this.stable ??= new Uint8Array(MASK_W * MASK_H);
    this.known.fill(1);
    this.stable.fill(255);
    this.plateInit = true;
    this.plateReady = true;
    this.roomSource = 'saved';
    this.mismatchRun = 0;
    this.exposure = 1;
    this.plateVersion++;
    this.knownVersion++;
  }

  /** The fully learned empty room (to save), or null if part of it has never been seen. */
  exportRoom() {
    return this.plateInit && this.backgroundLearned >= 0.999 ? this.plate : null;
  }

  /** Rebuild the texture for never-seen parts of the room, in a worker when possible. */
  #requestFill(now, force = false) {
    if (!this.known || !this.plateInit || (this.fillBusy && !force)) return;
    if (this.fillBusy) { this.fillAgain = true; return; }
    const { w, h } = this;
    this.fillAt = now;
    this.fillVersion = this.knownVersion;
    // Whole room known (e.g. after Set up room): nothing to fill, no readback needed.
    if (this.backgroundLearned >= 0.999) {
      if (this.fillReady) { this.fillCtx.clearRect(0, 0, w, h); this.fillReady = false; }
      return;
    }
    this.fillBusy = true;
    const id = (this.fillId = (this.fillId || 0) + 1);
    // Read through a CPU-side copy: the plate stays on the GPU for fast per-frame drawing.
    if (this.fillSrc?.width !== w || this.fillSrc?.height !== h) {
      [this.fillSrc, this.fillSrcCtx] = canvas(w, h, { read: true });
    }
    this.fillSrcCtx.globalCompositeOperation = 'copy';
    this.fillSrcCtx.drawImage(this.plate, 0, 0);
    const src = this.fillSrcCtx.getImageData(0, 0, w, h).data;
    const known = this.known.slice();
    const done = (out, ow, oh) => {
      this.fillBusy = false;
      if (ow === this.w && oh === this.h) {
        if (out) {
          this.fillCtx.putImageData(new ImageData(out, ow, oh), 0, 0);
          this.fillReady = true;
        } else {
          this.fillCtx.clearRect(0, 0, ow, oh);
          this.fillReady = false;
        }
      }
      if (this.fillAgain) { this.fillAgain = false; this.#requestFill(performance.now()); }
    };
    if (this.fillWorker === undefined) {
      try {
        this.fillWorker = new Worker(new URL('./roomfill-worker.js', import.meta.url), { type: 'module' });
        this.fillWorker.onmessage = ({ data }) => {
          if (data.id === this.fillId) done(data.out && new Uint8ClampedArray(data.out), data.w, data.h);
          else this.fillBusy = false;
        };
        this.fillWorker.onerror = () => { this.fillWorker = null; this.fillBusy = false; };
      } catch {
        this.fillWorker = null;
      }
    }
    if (this.fillWorker) {
      this.fillWorker.postMessage({ id, src: src.buffer, w, h, known: known.buffer, gw: MASK_W, gh: MASK_H }, [src.buffer, known.buffer]);
    } else {
      done(fillRoom(src, w, h, known, MASK_W, MASK_H), w, h);
    }
  }

  #composite(source, st) {
    const { w, h } = this;
    const O = this.outCtx;
    const fx = this.fx;
    // The room stays live: the camera everywhere you are not, and only where you
    // are (plus a margin and anything joined to you, like your shadow) the room
    // picture, with moving camera noise so it doesn't look like a still photo.
    O.globalCompositeOperation = 'copy'; // never let a previous frame bleed through
    O.drawImage(source, 0, 0, w, h);
    O.globalCompositeOperation = 'source-over';
    this.#drawRoomPatch(O);

    // Person visibility per mask cell
    const vis = this.vis;
    if (st.phase === 'hidden') vis.fill(0);
    else if (st.phase === 'idle' || !fx) vis.fill(1);
    else fx.visibility(vis, st, this);

    const m = this.mask, img = this.maskImg.data;
    const gone = [];
    const vanishing = st.phase === 'vanishing';
    let any = false;
    for (let i = 0; i < m.length; i++) {
      const person = smooth(0.35, 0.65, m[i]);
      const a = person * vis[i];
      img[i * 4 + 3] = 255 * a;
      if (a > 0.004) any = true;
      if (vanishing && person > 0.5 && this.prevVis[i] > 0.5 && vis[i] <= 0.5) gone.push(i);
      this.prevVis[i] = vis[i];
    }
    if (gone.length && fx?.onDissolve) fx.onDissolve(gone, st, this);
    this.maskCtx.putImageData(this.maskImg, 0, 0);
    // with a real room, cut you out along the difference to it: sharp edges, hair included
    const sharp = any && this.#refineMatte(source, vis);

    for (const other of Object.values(this.instances)) if (other !== fx) other.drawUnder?.(O, st, this);
    fx?.drawUnder?.(O, st, this);

    if (any) {
      const L = this.layerCtx;
      L.globalCompositeOperation = 'copy';
      L.drawImage(source, 0, 0, w, h);
      L.globalCompositeOperation = 'destination-in';
      L.drawImage(sharp ? this.matteCanvas : this.maskCanvas, 0, 0, w, h);
      L.globalCompositeOperation = 'source-over';
      if (st.phase !== 'idle') fx?.styleLayer?.(L, st, this);
      if (st.phase !== 'idle' && fx?.drawPerson) fx.drawPerson(O, this.layer, st, this);
      else O.drawImage(this.layer, 0, 0);
    } else if (fx?.drawPerson && st.phase !== 'idle') {
      // nothing of you is visible: hand over an empty layer, not the scratch
      // copy the background learning left in it (that drew a ghost outline)
      this.layerCtx.clearRect(0, 0, w, h);
      fx.drawPerson(O, this.layer, st, this);
    }

    // leftovers of earlier effects (e.g. crows still flying) under the active one
    for (const other of Object.values(this.instances)) if (other !== fx && other.busy?.()) other.drawOver?.(O, { ...st, phase: 'idle' }, this);
    fx?.drawOver?.(O, st, this);
  }

  /** The room picture (with the camera's exposure and noise) where you are. */
  #drawRoomPatch(O) {
    const { w, h } = this, R = this.roomCtx;
    R.globalCompositeOperation = 'copy';
    const ex = this.roomSource ? this.exposure : 1;
    if (Math.abs(ex - 1) > 0.01) R.filter = `brightness(${ex.toFixed(3)})`;
    R.drawImage(this.plate, 0, 0);
    R.filter = 'none';
    R.globalCompositeOperation = 'source-over';
    if (this.fillReady) R.drawImage(this.fillCanvas, 0, 0); // never-seen parts of the room
    this.#addNoise(R);
    R.globalCompositeOperation = 'destination-in';
    R.drawImage(this.youCanvas, 0, 0, w, h);
    R.globalCompositeOperation = 'source-over';
    O.drawImage(this.roomCanvas, 0, 0);
  }

  /**
   * Moving grain matched to the camera's own noise. A still picture inside live
   * video gives itself away because its noise doesn't move; this adds it back.
   */
  #addNoise(R) {
    const sigma = this.noise;
    if (sigma < 0.6) return;
    const tiles = (this.noiseTiles ??= [noiseTile(), noiseTile(), noiseTile()]);
    const t = tiles[(Math.random() * tiles.length) | 0];
    const pat = R.createPattern(t, 'repeat');
    pat.setTransform(new DOMMatrix([1, 0, 0, 1, (Math.random() * NOISE_TILE) | 0, (Math.random() * NOISE_TILE) | 0]));
    // overlay with grey 128±e adds about 2·min(b, 1−b)·e: ~0.8·e on mid tones
    R.globalCompositeOperation = 'overlay';
    R.globalAlpha = Math.min(1, sigma / (0.8 * 40));
    R.fillStyle = pat;
    R.fillRect(0, 0, this.w, this.h);
    R.globalAlpha = 1;
    R.globalCompositeOperation = 'source-over';
  }

  /**
   * Difference matte: with a real empty room, anything near you that differs from
   * it is you. The segmenter's mask is only 256×144, so its edges are soft and
   * blocky; comparing the camera with the room at twice that size gives a sharp
   * edge (and catches hair and bits of you the segmenter misses). The segmenter
   * still decides the inside of you, where your colours may match the room.
   * Also measures the camera's noise for the room patch.
   * @returns {boolean} true if the matte was made (else use the plain mask)
   */
  #refineMatte(source, vis) {
    if (!this.roomSource || !this.youSrc) return false;
    const W2 = MATTE_W, H2 = MATTE_H, ex = this.exposure;
    if (this.plateSmallVersion !== this.plateVersion) {
      this.plateSmallCtx.globalCompositeOperation = 'copy';
      this.plateSmallCtx.drawImage(this.plate, 0, 0, W2, H2);
      this.plateSmallData = this.plateSmallCtx.getImageData(0, 0, W2, H2).data;
      this.plateSmallVersion = this.plateVersion;
    }
    if (this.liveSmallAt !== this.frame) {
      this.liveSmallCtx.globalCompositeOperation = 'copy';
      this.liveSmallCtx.drawImage(source, 0, 0, W2, H2);
    }
    const L = this.liveSmallCtx.getImageData(0, 0, W2, H2).data;
    const Pd = this.plateSmallData, m = this.mask, near = this.youGrow;
    const out = this.matteImg.data;
    const prevA = (this.prevMatte ??= new Float32Array(W2 * H2));
    const prevL = this.prevLiveSmall;
    const hist = (this.noiseHist ??= new Uint32Array(256));
    const measure = prevL && this.frame % 2 === 0; // the noise level barely changes: every other frame
    if (measure) hist.fill(0);
    let samples = 0;
    for (let y = 0; y < H2; y++) {
      // bilinear position in the mask grid
      const my = Math.min(MASK_H - 1, Math.max(0, y / 2 - 0.25));
      const y0 = my | 0, y1 = Math.min(MASK_H - 1, y0 + 1), fy = my - y0;
      const row = (y >> 1) * MASK_W;
      for (let x = 0; x < W2; x++) {
        const j = y * W2 + x, J = j * 4;
        const cell = row + (x >> 1);
        let a = 0;
        if (near[cell]) {
          const mx = Math.min(MASK_W - 1, Math.max(0, x / 2 - 0.25));
          const x0 = mx | 0, x1 = Math.min(MASK_W - 1, x0 + 1), fx = mx - x0;
          const seg = (m[y0 * MASK_W + x0] * (1 - fx) + m[y0 * MASK_W + x1] * fx) * (1 - fy) + (m[y1 * MASK_W + x0] * (1 - fx) + m[y1 * MASK_W + x1] * fx) * fy;
          if (seg >= 0.9) a = 1;
          else {
            const dd = Math.abs(L[J] - Pd[J] * ex) + Math.abs(L[J + 1] - Pd[J + 1] * ex) + Math.abs(L[J + 2] - Pd[J + 2] * ex);
            a = dd <= 30 ? 0 : dd >= 75 ? 1 : smooth(30, 75, dd);
          }
        } else if (measure && (j % 5) === 0) {
          // room you are far from: frame-to-frame change here is camera noise
          const dn = Math.abs(L[J + 1] - prevL[J + 1]);
          hist[dn > 255 ? 255 : dn]++;
          samples++;
        }
        const p = prevA[j];
        if (a === 0 && p < 0.004) { if (p) prevA[j] = 0; out[J + 3] = 0; continue; } // nothing here
        a = a * 0.7 + p * 0.3; // a little steadier from frame to frame
        prevA[j] = a;
        out[J + 3] = 255 * a * vis[cell];
      }
    }
    this.prevLiveSmall = L;
    this.matteCtx.putImageData(this.matteImg, 0, 0);
    if (samples > 500) {
      let k = 0, half = samples / 2, med = 0;
      for (; med < 256; med++) { k += hist[med]; if (k >= half) break; }
      // MAD → σ of one frame; the downscaled copy averaged ~4 camera pixels (×2)
      const down = Math.sqrt(Math.min(4, (this.w * this.h) / (W2 * H2)));
      const sigma = Math.min(10, ((1.4826 * Math.max(0.5, med)) / Math.SQRT2) * down);
      this.noise += (sigma - this.noise) * 0.25;
    }
    return true;
  }

  // ---------- helpers for effects ----------

  cellToPx(i, jitter = false) {
    const x = (i % MASK_W) + (jitter ? Math.random() : 0.5);
    const y = ((i / MASK_W) | 0) + (jitter ? Math.random() : 0.5);
    return [x * (this.w / MASK_W), y * (this.h / MASK_H)];
  }

  personCells(threshold = 0.5, step = 1) {
    const out = [];
    const m = this.mask;
    if (!m) return out;
    for (let y = 0; y < MASK_H; y += step) {
      for (let x = 0; x < MASK_W; x += step) if (m[y * MASK_W + x] > threshold) out.push(y * MASK_W + x);
    }
    return out;
  }

  personPoints(step = 3, threshold = 0.6) {
    const pts = this.personCells(threshold, step).map((i) => this.cellToPx(i));
    return pts.length ? pts : [[this.w / 2, this.h * 0.55]];
  }

  personCenter() {
    const b = this.personBounds();
    return { x: b.cx, y: b.cy };
  }

  /** Bounding box of the person in output pixels (falls back to a centred box). */
  personBounds() {
    const m = this.mask;
    let x0 = MASK_W, y0 = MASK_H, x1 = -1, y1 = -1, sx = 0, sy = 0, n = 0;
    if (m) {
      for (let y = 0; y < MASK_H; y += 2) {
        for (let x = 0; x < MASK_W; x += 2) {
          if (m[y * MASK_W + x] > 0.5) {
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
            sx += x; sy += y; n++;
          }
        }
      }
    }
    const kx = this.w / MASK_W, ky = this.h / MASK_H;
    if (!n) return { x: this.w * 0.3, y: this.h * 0.2, w: this.w * 0.4, h: this.h * 0.8, cx: this.w / 2, cy: this.h * 0.6 };
    return { x: x0 * kx, y: y0 * ky, w: (x1 - x0 + 1) * kx, h: (y1 - y0 + 1) * ky, cx: (sx / n) * kx, cy: (sy / n) * ky };
  }

  /** Forget the background plate (e.g. after the camera moved). */
  resetBackground() {
    this.roomRef = null;
    this.roomSource = null;
    this.plateReady = false;
    this.plateInit = false;
    this.fillReady = false;
    this.fillCtx?.clearRect(0, 0, this.w, this.h);
    this.stable?.fill(0);
    this.knownVersion = (this.knownVersion || 0) + 1;
    this.known?.fill(0);
  }
}
