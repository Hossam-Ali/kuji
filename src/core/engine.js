// The effect engine: takes camera frames, watches for hand seals and renders
// the "murder of crows" vanish / reappear effect over a reconstructed background.

import { classifySeal, SealTracker } from './seals.js';
import { Flock } from './crows.js';
import { DEFAULT_SETTINGS } from './settings.js';

const MASK_W = 256;
const MASK_H = 144;
const HAND_W = 640;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

// Timeline (seconds)
const VANISH = { darkenEnd: 0.35, dissolveStart: 0.2, dissolveEnd: 1.45 };
const REAPPEAR = { gatherEnd: 1.05, solidStart: 0.6, solidEnd: 1.35, lightEnd: 1.9 };

function canvas(w, h) {
  const c = new OffscreenCanvas(w, h);
  return [c, c.getContext('2d', { willReadFrequently: false })];
}

/** Smooth value noise in [0,1] on a w*h grid. */
function valueNoise(w, h, cells = 9) {
  const gw = cells + 2, gh = Math.ceil(cells * (h / w)) + 2;
  const g = Float32Array.from({ length: gw * gh }, Math.random);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = (y / h) * (gh - 2), iy = fy | 0, ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < w; x++) {
      const fx = (x / w) * (gw - 2), ix = fx | 0, tx = fx - ix, sx = tx * tx * (3 - 2 * tx);
      const a = g[iy * gw + ix], b = g[iy * gw + ix + 1];
      const c = g[(iy + 1) * gw + ix], d = g[(iy + 1) * gw + ix + 1];
      out[y * w + x] = (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
    }
  }
  return out;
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
    this.flock = new Flock();
    this.flock.redEyes = this.settings.redEyes;
    this.listeners = new Set();

    [this.handCanvas, this.handCtx] = canvas(HAND_W, 360);
    [this.maskSrc, this.maskSrcCtx] = canvas(MASK_W, MASK_H);
    [this.maskCanvas, this.maskCtx] = canvas(MASK_W, MASK_H); // person alpha * visibility
    [this.bgMaskCanvas, this.bgMaskCtx] = canvas(MASK_W, MASK_H); // inverse person alpha
    this.maskImg = new ImageData(MASK_W, MASK_H);
    this.bgMaskImg = new ImageData(MASK_W, MASK_H);
    this.mask = null; // latest Float32 person confidence

    this.phase = 'idle'; // idle | vanishing | hidden | reappearing
    this.phaseStart = 0;
    this.frame = 0;
    this.lastNow = 0;
    this.state = { seal: null, progress: 0, hands: [], phase: 'idle' };
  }

  setSettings(s) {
    this.settings = { ...this.settings, ...s };
    this.tracker.holdMs = this.settings.holdMs;
    this.flock.redEyes = this.settings.redEyes;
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
    [this.layer, this.layerCtx] = canvas(w, h);
    this.handCanvas.height = Math.round(HAND_W * (h / w));
    this.plateReady = false;
  }

  /** Manually trigger: 'vanish' | 'reappear' | 'toggle'. */
  trigger(action, now = performance.now()) {
    if (action === 'toggle') action = this.phase === 'idle' || this.phase === 'reappearing' ? 'vanish' : 'reappear';
    if (action === 'vanish' && (this.phase === 'idle' || this.phase === 'reappearing')) {
      this.#setPhase('vanishing', now);
      this.noise = valueNoise(MASK_W, MASK_H);
      // Top of the body goes a little earlier, like the crows are lifting off.
      for (let y = 0; y < MASK_H; y++) {
        for (let x = 0; x < MASK_W; x++) {
          const i = y * MASK_W + x;
          this.noise[i] = clamp01(this.noise[i] * 0.78 + (y / MASK_H) * 0.22);
        }
      }
      this.prevVis = new Float32Array(MASK_W * MASK_H).fill(1);
      this.#emit('vanish');
    } else if (action === 'reappear' && (this.phase === 'hidden' || this.phase === 'vanishing')) {
      this.#setPhase('reappearing', now);
      this.#spawnGatherers();
      this.#emit('reappear');
    }
  }

  #setPhase(p, now) {
    this.phase = p;
    this.phaseStart = now;
    this.state.phase = p;
    this.#emit('phase', { phase: p });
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
    const norm = this.vision.detectHands(hc, now);
    const hands = norm.map((lm) => lm.map((p) => ({ x: p.x * w, y: p.y * h })));
    const seal = classifySeal(hands);
    const t = this.tracker.update(seal, now);
    this.state.hands = hands;
    this.state.seal = t.seal;
    this.state.progress = t.progress;
    if (t.fired) this.#onSeal(t.fired, now);

    // Auto reappear
    const s = this.settings;
    if (this.phase === 'hidden' && s.autoReappearSec > 0 && now - this.phaseStart > s.autoReappearSec * 1000) {
      this.trigger('reappear', now);
    }

    // 2. Person mask (needed for the effect, and to keep the background plate fresh)
    const busy = this.phase !== 'idle' || this.flock.alive > 0;
    if (busy || this.frame % 3 === 0 || !this.plateReady) {
      this.maskSrcCtx.drawImage(source, 0, 0, MASK_W, MASK_H);
      const m = this.vision.segment(this.maskSrc, now);
      if (m) this.mask = m;
    }
    if (this.mask && (busy || this.frame % 3 === 0 || !this.plateReady)) this.#updatePlate(source);

    // 3. Phase timeline
    const el = (now - this.phaseStart) / 1000;
    if (this.phase === 'vanishing' && el > VANISH.dissolveEnd + 0.1) this.#setPhase('hidden', now);
    if (this.phase === 'reappearing' && el > REAPPEAR.lightEnd) this.#setPhase('idle', now);

    this.flock.update(dt, w, h);

    if (!busy || !this.mask) return { passthrough: true, state: this.state };

    // 4. Composite
    this.#composite(source, el, dt);
    return { passthrough: false, canvas: this.out, state: this.state };
  }

  #onSeal(seal, now) {
    const s = this.settings;
    this.#emit('seal', { seal });
    const idle = this.phase === 'idle' || this.phase === 'reappearing';
    if (idle && seal === s.vanishSeal) this.trigger('vanish', now);
    else if (!idle && (seal === s.reappearSeal || (s.sameSealToggles && seal === s.vanishSeal))) {
      this.trigger('reappear', now);
    }
  }

  /** Keep a background plate: real pixels where no person is, inpainted elsewhere. */
  #updatePlate(source) {
    const { w, h } = this;
    const m = this.mask, img = this.bgMaskImg.data;
    for (let i = 0; i < m.length; i++) {
      // dilate-ish: treat anything that is even slightly "person" as person
      img[i * 4 + 3] = 255 * (1 - smooth(0.12, 0.45, m[i]));
    }
    this.bgMaskCtx.putImageData(this.bgMaskImg, 0, 0);

    // background-only pixels of the current frame
    const L = this.layerCtx;
    L.globalCompositeOperation = 'copy';
    L.drawImage(source, 0, 0, w, h);
    L.globalCompositeOperation = 'destination-in';
    L.drawImage(this.bgMaskCanvas, 0, 0, w, h);
    L.globalCompositeOperation = 'source-over';

    const P = this.plateCtx;
    if (!this.plateReady) {
      // Push-pull fill: each pyramid level keeps its real background pixels and
      // fills its holes from the coarser (already hole-free) level below it,
      // so the area behind the person is smeared in from its surroundings.
      // Halve step by step so every level is a true average of the one above.
      const levels = [this.layer];
      while (levels.at(-1).width > 4 && levels.at(-1).height > 4) {
        const prev = levels.at(-1);
        const [c, cx] = canvas(Math.max(1, prev.width >> 1), Math.max(1, prev.height >> 1));
        cx.drawImage(prev, 0, 0, c.width, c.height);
        levels.push(c);
      }
      // Average colour of the visible background (un-premultiplied) as the base.
      const top = levels.at(-1);
      const px = top.getContext('2d').getImageData(0, 0, top.width, top.height).data;
      let r = 0, g = 0, b = 0, a = 0;
      for (let i = 0; i < px.length; i += 4) {
        const al = px[i + 3];
        r += px[i] * al; g += px[i + 1] * al; b += px[i + 2] * al; a += al;
      }
      const [base, bctx] = canvas(top.width, top.height);
      bctx.fillStyle = a ? `rgb(${r / a | 0},${g / a | 0},${b / a | 0})` : '#202020';
      bctx.fillRect(0, 0, base.width, base.height);
      let filled = base;
      for (let i = levels.length - 1; i >= 1; i--) {
        const lv = levels[i];
        const [tmp, tctx] = canvas(lv.width, lv.height);
        tctx.drawImage(lv, 0, 0);
        tctx.globalCompositeOperation = 'destination-over';
        tctx.drawImage(filled, 0, 0, tmp.width, tmp.height);
        filled = tmp;
      }
      P.globalCompositeOperation = 'copy';
      P.filter = 'blur(6px)';
      P.drawImage(filled, 0, 0, w, h);
      P.filter = 'none';
      P.globalCompositeOperation = 'source-over';
      P.drawImage(this.layer, 0, 0);
      this.plateReady = true;
    } else {
      P.globalAlpha = 0.35;
      P.drawImage(this.layer, 0, 0);
      P.globalAlpha = 1;
    }
  }

  #composite(source, el, dt) {
    const { w, h } = this;
    const O = this.outCtx;
    O.globalCompositeOperation = 'copy'; // never let a previous frame bleed through
    O.drawImage(this.plate, 0, 0);
    O.globalCompositeOperation = 'source-over';

    let darkness = 0;
    let visibility = 1; // 1 = fully there
    if (this.phase === 'vanishing') {
      darkness = 0.88 * smooth(0, VANISH.darkenEnd, el);
      visibility = 1 - smooth(VANISH.dissolveStart, VANISH.dissolveEnd, el);
    } else if (this.phase === 'hidden') {
      visibility = 0;
      darkness = 0.88;
    } else if (this.phase === 'reappearing') {
      visibility = smooth(REAPPEAR.solidStart, REAPPEAR.solidEnd, el);
      darkness = 0.88 * (1 - smooth(REAPPEAR.solidEnd, REAPPEAR.lightEnd, el));
    }

    // Person alpha = segmentation * dissolve
    const m = this.mask, img = this.maskImg.data, noise = this.noise;
    const thr = 1 - visibility; // pixels whose noise is below thr are gone
    const spawn = this.phase === 'vanishing';
    const center = spawn ? this.#personCenter() : null;
    const crowBudget = Math.round(this.settings.crowCount * dt * 1.3);
    let crowsLeft = crowBudget, feathersLeft = 4;
    for (let i = 0; i < m.length; i++) {
      const person = smooth(0.35, 0.65, m[i]);
      let vis = 1;
      if (noise && visibility < 1) vis = smooth(thr - 0.04, thr + 0.04, noise[i]);
      img[i * 4 + 3] = 255 * person * vis;
      if (spawn && person > 0.5 && this.prevVis[i] > 0.5 && vis <= 0.5) {
        const x = ((i % MASK_W) + 0.5) * (w / MASK_W);
        const y = (((i / MASK_W) | 0) + 0.5) * (h / MASK_H);
        if (crowsLeft > 0 && Math.random() < 0.08) {
          this.flock.spawnFleeing(x, y, center, h);
          crowsLeft--;
        } else if (feathersLeft > 0 && Math.random() < 0.02) {
          this.flock.spawnFeather(x, y, h);
          feathersLeft--;
        }
      }
      if (spawn) this.prevVis[i] = vis;
    }
    this.maskCtx.putImageData(this.maskImg, 0, 0);

    if (visibility > 0) {
      const L = this.layerCtx;
      L.globalCompositeOperation = 'copy';
      L.drawImage(source, 0, 0, w, h);
      L.globalCompositeOperation = 'destination-in';
      L.drawImage(this.maskCanvas, 0, 0, w, h);
      if (darkness > 0) {
        L.globalCompositeOperation = 'source-atop';
        L.fillStyle = `rgba(6,4,10,${darkness})`;
        L.fillRect(0, 0, w, h);
      }
      L.globalCompositeOperation = 'source-over';
      O.drawImage(this.layer, 0, 0);
    }

    // Vignette while the jutsu is active
    const v = this.phase === 'hidden' ? 0.25 : this.phase === 'vanishing'
      ? 0.25 * smooth(0, 0.4, el)
      : 0.25 * (1 - smooth(1.0, REAPPEAR.lightEnd, el));
    if (v > 0.01) {
      const g = O.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.6);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(10,0,4,${v * 2.4})`);
      O.fillStyle = g;
      O.fillRect(0, 0, w, h);
    }

    this.flock.draw(O);
  }

  #personCenter() {
    const m = this.mask;
    let sx = 0, sy = 0, n = 0;
    for (let y = 0; y < MASK_H; y += 4) {
      for (let x = 0; x < MASK_W; x += 4) {
        if (m[y * MASK_W + x] > 0.5) { sx += x; sy += y; n++; }
      }
    }
    if (!n) return { x: this.w / 2, y: this.h / 2 };
    return { x: (sx / n) * (this.w / MASK_W), y: (sy / n) * (this.h / MASK_H) };
  }

  #spawnGatherers() {
    const m = this.mask;
    const pts = [];
    if (m) {
      for (let y = 0; y < MASK_H; y += 3) {
        for (let x = 0; x < MASK_W; x += 3) {
          if (m[y * MASK_W + x] > 0.6) pts.push([(x + 0.5) * (this.w / MASK_W), (y + 0.5) * (this.h / MASK_H)]);
        }
      }
    }
    if (!pts.length) pts.push([this.w / 2, this.h * 0.55]);
    const n = Math.round(this.settings.crowCount * 0.8);
    for (let i = 0; i < n; i++) {
      const [x, y] = pts[(Math.random() * pts.length) | 0];
      this.flock.spawnGathering(x, y, this.w, this.h, Math.random() * 0.45);
    }
  }

  /** Forget the background plate (e.g. after the camera moved). */
  resetBackground() {
    this.plateReady = false;
  }
}
