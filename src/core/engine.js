// The effect engine: takes camera frames, watches for hand seals, keeps a
// background plate and runs the active vanish / appear effect over it.

import { classifySeal, SealTracker } from './seals.js';
import { DEFAULT_SETTINGS } from './settings.js';
import { EFFECTS } from './effects/index.js';
import { canvas, smooth } from './effects/base.js';

const MASK_W = 256;
const MASK_H = 144;
const HAND_W = 640;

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
    [this.layer, this.layerCtx] = canvas(w, h);
    this.handCanvas.height = Math.round(HAND_W * (h / w));
    this.plateReady = false;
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
    const visible = this.phase === 'idle' || this.phase === 'appearing';
    if (action === 'toggle') action = visible ? 'vanish' : 'reappear';
    if (!this.w || !this.mask) return;

    if (action === 'vanish' && visible) {
      const id = effectId || this.settings.hotkeyEffect || 'crows';
      this.fx = this.#effect(id);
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
      this.maskSrcCtx.drawImage(source, 0, 0, MASK_W, MASK_H);
      const m = this.vision.segment(this.maskSrc, now);
      if (m) this.mask = m;
      if (busy) this.colors = this.maskSrcCtx.getImageData(0, 0, MASK_W, MASK_H).data;
      if (this.mask) this.#updatePlate(source);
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
    const action = s.sealEffects?.[seal] ?? 'none';
    if (action === 'none') return;
    const visible = this.phase === 'idle' || this.phase === 'appearing';
    if (action === 'reappear') {
      if (!visible) this.trigger('reappear', undefined, now);
    } else if (visible) {
      this.trigger('vanish', action, now);
    } else if (s.anySealReappears) {
      // while hidden, any effect seal brings you back, using that seal's effect
      this.trigger('reappear', action, now);
    }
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

  /** Keep a background plate: real pixels where no person is, inpainted elsewhere. */
  #updatePlate(source) {
    const { w, h } = this;
    const m = this.mask, img = this.bgMaskImg.data;
    const known = (this.known ??= new Uint8Array(MASK_W * MASK_H));

    // Nobody in frame? Then the whole frame is the empty room: take it as-is.
    let personCells = 0;
    for (let i = 0; i < m.length; i++) if (m[i] > 0.5) personCells++;
    this.emptyFrames = personCells < m.length * 0.002 ? (this.emptyFrames || 0) + 1 : 0;
    if (this.emptyFrames >= 3) {
      this.plateCtx.globalCompositeOperation = 'copy';
      this.plateCtx.drawImage(source, 0, 0, w, h);
      this.plateCtx.globalCompositeOperation = 'source-over';
      known.fill(1);
      this.plateReady = true;
      if (this.wantEmptyRoom) {
        this.wantEmptyRoom = false;
        this.#emit('emptyRoom');
      }
      return;
    }

    const d = this.#dilatedMask();
    for (let i = 0; i < m.length; i++) {
      // anything even faintly "person" (after growing the mask) is off limits
      const bg = 1 - smooth(0.04, 0.2, d[i]);
      img[i * 4 + 3] = 255 * bg;
      if (bg > 0.98) known[i] = 1;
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

  #composite(source, st) {
    const { w, h } = this;
    const O = this.outCtx;
    const fx = this.fx;
    O.globalCompositeOperation = 'copy'; // never let a previous frame bleed through
    O.drawImage(this.plate, 0, 0);
    O.globalCompositeOperation = 'source-over';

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

    for (const other of Object.values(this.instances)) if (other !== fx) other.drawUnder?.(O, st, this);
    fx?.drawUnder?.(O, st, this);

    if (any) {
      const L = this.layerCtx;
      L.globalCompositeOperation = 'copy';
      L.drawImage(source, 0, 0, w, h);
      L.globalCompositeOperation = 'destination-in';
      L.drawImage(this.maskCanvas, 0, 0, w, h);
      L.globalCompositeOperation = 'source-over';
      if (st.phase !== 'idle') fx?.styleLayer?.(L, st, this);
      if (st.phase !== 'idle' && fx?.drawPerson) fx.drawPerson(O, this.layer, st, this);
      else O.drawImage(this.layer, 0, 0);
    } else if (fx?.drawPerson && st.phase !== 'idle') {
      fx.drawPerson(O, this.layer, st, this);
    }

    // leftovers of earlier effects (e.g. crows still flying) under the active one
    for (const other of Object.values(this.instances)) if (other !== fx && other.busy?.()) other.drawOver?.(O, { ...st, phase: 'idle' }, this);
    fx?.drawOver?.(O, st, this);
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
    this.plateReady = false;
    this.known?.fill(0);
  }
}
