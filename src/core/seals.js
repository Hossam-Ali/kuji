// Hand-seal recognition from MediaPipe hand landmarks.
//
// Landmarks are expected in PIXEL space ({x, y}) so distances are not skewed
// by the frame's aspect ratio. Indices follow MediaPipe's 21-point hand model:
//   0 wrist | thumb 1-4 | index 5-8 | middle 9-12 | ring 13-16 | pinky 17-20

export const SEALS = {
  twoFinger: {
    label: 'One-hand seal',
    hint: 'Index + middle finger raised and pressed together, ring and pinky curled, thumb tucked.',
  },
  tiger: {
    label: 'Two-hand seal',
    hint: 'Both hands together, index + middle fingers of each hand pointing up.',
  },
  openPalm: {
    label: 'Open palm',
    hint: 'All five fingers spread, palm facing the camera.',
  },
  vSign: {
    label: 'V sign',
    hint: 'Index + middle finger raised and spread apart.',
  },
  fist: {
    label: 'Fist',
    hint: 'All fingers curled, knuckles to the camera.',
  },
  horns: {
    label: 'Horns',
    hint: 'Index + pinky raised, middle and ring curled.',
  },
  point: {
    label: 'Point up',
    hint: 'Only the index finger raised, pointing up.',
  },
  palmsTogether: {
    label: 'Palms together',
    hint: 'Both open hands pressed together, fingers pointing up.',
  },
};

const FINGERS = {
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
};

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function cosBetween(a, b, c, d) {
  // cosine of the angle between vectors a->b and c->d
  const ux = b.x - a.x, uy = b.y - a.y, vx = d.x - c.x, vy = d.y - c.y;
  const n = Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1;
  return (ux * vx + uy * vy) / n;
}

/** Per-hand geometric features. */
export function analyzeHand(lm) {
  const wrist = lm[0];
  const palm = dist(wrist, lm[9]) || 1; // wrist -> middle MCP, our unit length

  const fingers = {};
  for (const [name, [mcp, pip, dip, tip]] of Object.entries(FINGERS)) {
    const reach = dist(wrist, lm[tip]) / (dist(wrist, lm[pip]) || 1);
    const straight = cosBetween(lm[mcp], lm[pip], lm[pip], lm[tip]);
    fingers[name] = {
      extended: reach > 1.18 && straight > 0.55,
      curled: reach < 1.05 || dist(lm[tip], lm[mcp]) < 0.55 * palm,
      dir: { x: (lm[tip].x - lm[mcp].x) / palm, y: (lm[tip].y - lm[mcp].y) / palm },
    };
  }

  // Thumb: "out" when its tip is far from the index MCP and from the palm centre.
  const palmCenter = {
    x: (lm[0].x + lm[5].x + lm[9].x + lm[13].x + lm[17].x) / 5,
    y: (lm[0].y + lm[5].y + lm[9].y + lm[13].y + lm[17].y) / 5,
  };
  const thumbOut = dist(lm[4], lm[5]) > 0.62 * palm && dist(lm[4], palmCenter) > 0.85 * palm;

  // How tightly index and middle are pressed together (tip and DIP gap).
  const togetherness = (dist(lm[8], lm[12]) + dist(lm[7], lm[11])) / 2 / palm;

  // Overall pointing direction of the hand (wrist -> middle fingertip), image y points down.
  const pointing = { x: (lm[12].x - wrist.x) / palm, y: (lm[12].y - wrist.y) / palm };
  const up = pointing.y < -0.6 * Math.hypot(pointing.x, pointing.y);

  return { palm, fingers, thumbOut, togetherness, up, wrist, palmCenter };
}

function isTwoFinger(h, { strict = true } = {}) {
  const f = h.fingers;
  if (!(f.index.extended && f.middle.extended && f.ring.curled && f.pinky.curled)) return false;
  if (strict && h.togetherness > 0.42) return false;
  return true;
}

/**
 * Classify the seal shown by the detected hands.
 * @param {Array<Array<{x:number,y:number}>>} hands pixel-space landmarks, one array per hand
 * @returns {string|null} a key of SEALS, or null
 */
export function classifySeal(hands) {
  if (!hands || hands.length === 0) return null;
  const feats = hands.map(analyzeHand);

  if (feats.length >= 2) {
    const [a, b] = feats;
    const close = dist(a.palmCenter, b.palmCenter) < 1.8 * Math.max(a.palm, b.palm);
    if (close && a.up && b.up) {
      // Interlocked fingers confuse the tracker, so one clear two-finger hand is enough.
      const twoish = (h) => h.fingers.index.extended && h.fingers.middle.extended;
      const curledRest = (h) => h.fingers.ring.curled || h.fingers.pinky.curled;
      if ((isTwoFinger(a, { strict: false }) && twoish(b)) || (isTwoFinger(b, { strict: false }) && twoish(a)) ||
          (twoish(a) && twoish(b) && curledRest(a) && curledRest(b))) {
        return 'tiger';
      }
      const open = (h) => countExtended(h) >= 3;
      if (open(a) && open(b)) return 'palmsTogether';
    }
  }

  for (const h of feats) if (isTwoFinger(h) && h.up) return 'twoFinger';

  for (const h of feats) {
    const f = h.fingers;
    if (f.index.extended && f.middle.extended && f.ring.curled && f.pinky.curled && h.togetherness > 0.55) {
      return 'vSign';
    }
  }

  for (const h of feats) {
    const f = h.fingers;
    if (f.index.extended && f.pinky.extended && f.middle.curled && f.ring.curled) return 'horns';
  }

  for (const h of feats) {
    const f = h.fingers;
    if (f.index.extended && f.middle.curled && f.ring.curled && f.pinky.curled && h.up) return 'point';
  }

  for (const h of feats) {
    const f = h.fingers;
    if (f.index.extended && f.middle.extended && f.ring.extended && f.pinky.extended && h.thumbOut) {
      return 'openPalm';
    }
  }

  for (const h of feats) {
    const curled = ['index', 'middle', 'ring', 'pinky'].filter((n) => h.fingers[n].curled).length;
    if (curled >= 3 && countExtended(h) === 0) return 'fist';
  }

  return null;
}

function countExtended(h) {
  return ['index', 'middle', 'ring', 'pinky'].filter((n) => h.fingers[n].extended).length;
}

/**
 * Debounces per-frame classifications into "seal held" events.
 * A seal fires once it has been seen in most frames for `holdMs`, and must be
 * released before the same seal can fire again.
 */
export class SealTracker {
  constructor({ holdMs = 450, releaseMs = 350, cooldownMs = 1200, ratio = 0.7 } = {}) {
    Object.assign(this, { holdMs, releaseMs, cooldownMs, ratio });
    this.reset();
  }

  reset() {
    this.candidate = null;
    this.since = 0;
    this.lastSeen = 0;
    this.hits = 0;
    this.total = 0;
    this.fired = null; // seal that already fired and awaits release
    this.lastFire = -Infinity;
  }

  /** @returns {{seal:string|null, progress:number, fired:string|null}} */
  update(seal, now) {
    let fired = null;

    if (this.fired && seal !== this.fired && now - this.lastSeen > this.releaseMs) this.fired = null;

    if (seal) {
      if (seal !== this.candidate) {
        // Only switch candidates if the old one has gone quiet for a moment.
        if (!this.candidate || now - this.lastSeen > 120) {
          this.candidate = seal;
          this.since = now;
          this.hits = 0;
          this.total = 0;
        }
      }
      if (seal === this.candidate) this.lastSeen = now;
    }

    if (this.candidate) {
      this.total++;
      if (seal === this.candidate) this.hits++;
      if (now - this.lastSeen > this.releaseMs) {
        if (this.fired === this.candidate) this.fired = null;
        this.candidate = null;
      }
    }

    let progress = 0;
    if (this.candidate && this.candidate !== this.fired) {
      progress = Math.min(1, (now - this.since) / this.holdMs);
      const steady = this.total > 0 && this.hits / this.total >= this.ratio;
      if (progress >= 1 && steady && now - this.lastFire > this.cooldownMs) {
        fired = this.candidate;
        this.fired = this.candidate;
        this.lastFire = now;
      }
    }

    return { seal: this.candidate, progress, fired };
  }
}
