// Cartoon smoke cloud used by Log Swap (the puff hides the swap). Not offered on its own.
// LogSwap: same cloud, but a wooden log is left standing where you were, then topples over.
import { rand, smooth, uniform, easeOutBack, TAU } from './base.js';

const SWAP = 0.14; // seconds into the effect when the person is switched

export class SmokeEffect {
  static id = 'smoke';
  static label = 'Smoke Puff';
  static vanishDur = 1.35;
  static appearDur = 1.35;

  constructor() {
    this.puffs = [];
  }

  begin(E, appearing) {
    this.appearing = appearing;
    const b = E.personBounds();
    const cx = b.cx,
      cy = b.y + b.h * 0.45;
    const rx = Math.max(b.w * 0.55, E.h * 0.18),
      ry = Math.max(b.h * 0.5, E.h * 0.2);
    const base = Math.max(b.w, E.h * 0.3) * 0.2;
    // core puffs covering the body
    for (let i = 0; i < 30; i++) {
      const a = rand(0, TAU),
        r = Math.sqrt(Math.random());
      this.puffs.push({
        x: cx + Math.cos(a) * rx * r * 0.85,
        y: cy + Math.sin(a) * ry * r * 0.85,
        vx: Math.cos(a) * rand(0.02, 0.08) * E.h,
        vy: rand(-0.09, -0.02) * E.h,
        r: base * rand(0.7, 1.35),
        delay: rand(0, 0.07),
        age: 0,
        life: rand(0.85, 1.25),
      });
    }
    // wisps thrown outward
    for (let i = 0; i < 12; i++) {
      const a = rand(0, TAU);
      this.puffs.push({
        x: cx + Math.cos(a) * rx * 0.6,
        y: cy + Math.sin(a) * ry * 0.6,
        vx: Math.cos(a) * rand(0.35, 0.6) * E.h,
        vy: Math.sin(a) * rand(0.2, 0.45) * E.h - 0.05 * E.h,
        r: base * rand(0.3, 0.55),
        delay: rand(0.03, 0.1),
        age: 0,
        life: rand(0.5, 0.8),
        wisp: true,
      });
    }
  }

  visibility(vis, s) {
    const on = s.el >= SWAP;
    uniform(vis, s.appearing ? (on ? 1 : 0) : on ? 0 : 1);
  }

  #radius(p) {
    const t = p.age - p.delay;
    if (t <= 0) return 0;
    const grow = easeOutBack(Math.min(1, t / 0.22));
    const shrink = 1 - smooth(p.life * 0.55, p.life, t);
    return p.r * grow * shrink;
  }

  drawOver(O, s, E) {
    if (!this.puffs.length) return;
    // three passes so the puffs merge into one cloud: shadow, body, highlight
    const passes = [
      ['#b9b9c4', 0, 0.12, 1.0],
      ['#ececf1', 0, 0, 0.92],
      ['#ffffff', -0.25, -0.28, 0.45],
    ];
    for (const [color, ox, oy, k] of passes) {
      O.fillStyle = color;
      O.beginPath();
      for (const p of this.puffs) {
        const r = this.#radius(p) * k;
        if (r <= 0.5) continue;
        const R = this.#radius(p);
        O.moveTo(p.x + ox * R + r, p.y + oy * R);
        O.arc(p.x + ox * R, p.y + oy * R, r, 0, TAU);
      }
      O.fill();
    }
  }

  update(dt) {
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += dt;
      if (p.age > p.delay) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 1 - 2.2 * dt;
        p.vy *= 1 - 1.5 * dt;
      }
      if (p.age > p.delay + p.life) this.puffs.splice(i, 1);
    }
  }

  busy() {
    return this.puffs.length > 0;
  }
}

/** Procedural wooden log, drawn centred at the origin, standing upright. */
function drawLog(O, len, thick) {
  const w = thick,
    h = len;
  // bark body
  const g = O.createLinearGradient(-w / 2, 0, w / 2, 0);
  g.addColorStop(0, '#4d2c14');
  g.addColorStop(0.35, '#8a5a2f');
  g.addColorStop(0.6, '#9c6a39');
  g.addColorStop(1, '#3f2410');
  O.fillStyle = g;
  O.beginPath();
  O.roundRect(-w / 2, -h / 2, w, h, w * 0.18);
  O.fill();
  // bark grooves
  O.strokeStyle = 'rgba(40,22,8,0.55)';
  O.lineWidth = Math.max(1, w * 0.035);
  for (let i = 0; i < 6; i++) {
    const x = -w * 0.38 + (i / 5) * w * 0.76;
    O.beginPath();
    O.moveTo(x, -h / 2 + w * 0.2);
    for (let y = -h / 2 + w * 0.2; y < h / 2 - w * 0.1; y += h / 10) {
      O.lineTo(x + Math.sin(y * 0.05 + i * 2.1) * w * 0.05, y);
    }
    O.stroke();
  }
  // branch stub
  O.fillStyle = '#6e4422';
  O.beginPath();
  O.ellipse(w * 0.52, -h * 0.12, w * 0.16, w * 0.1, -0.5, 0, TAU);
  O.fill();
  // cut end with growth rings
  O.fillStyle = '#d9b27c';
  O.beginPath();
  O.ellipse(0, -h / 2 + w * 0.08, w * 0.5, w * 0.17, 0, 0, TAU);
  O.fill();
  O.strokeStyle = 'rgba(120,75,35,0.7)';
  O.lineWidth = Math.max(1, w * 0.02);
  for (const k of [0.38, 0.26, 0.14]) {
    O.beginPath();
    O.ellipse(0, -h / 2 + w * 0.08, w * k, w * 0.17 * (k / 0.5), 0, 0, TAU);
    O.stroke();
  }
}

export class LogSwapEffect extends SmokeEffect {
  static id = 'logSwap';
  static label = 'Log Swap';

  begin(E, appearing) {
    super.begin(E, appearing);
    if (!appearing) {
      const b = E.personBounds();
      this.log = {
        x: b.cx,
        ground: Math.min(E.h * 0.97, b.y + b.h),
        len: Math.max(b.h * 0.62, E.h * 0.35),
        age: 0,
        dir: Math.random() < 0.5 ? -1 : 1,
      };
      this.log.thick = this.log.len * 0.3;
    } else {
      this.log = null; // the smoke hides it as you come back
    }
  }

  drawOver(O, s, E) {
    const L = this.log;
    if (L && L.age > SWAP) {
      const t = L.age - SWAP;
      // stand for a beat, topple with gravity, small bounce, rest, fade
      const fall = smooth(0.35, 0.8, t);
      const angle = L.dir * (Math.PI / 2 - 0.12) * fall * fall;
      const bounce =
        t > 0.8 && t < 1.05 ? Math.sin(((t - 0.8) / 0.25) * Math.PI) * 0.05 : 0;
      const alpha = 1 - smooth(3.2, 3.8, t);
      O.save();
      O.globalAlpha = alpha;
      // pivot at the base of the log, on the ground
      O.translate(L.x, L.ground);
      O.rotate(angle - L.dir * bounce);
      O.translate(0, -L.len / 2);
      drawLog(O, L.len, L.thick);
      O.restore();
    }
    super.drawOver(O, s, E);
  }

  update(dt, E) {
    super.update(dt, E);
    if (this.log) {
      this.log.age += dt;
      if (this.log.age > SWAP + 3.8) this.log = null;
    }
  }

  busy() {
    return super.busy() || !!this.log;
  }
}
