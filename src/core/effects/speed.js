// A crackle of yellow-red lightning, then you blast sideways out of frame with a
// motion-blur smear and a trail of bolts behind you. Coming back, you streak in
// from the side and skid to a stop.
import { rand, smooth, uniform, TAU } from './base.js';

/** Jagged bolt between two points (midpoint displacement) with optional branches. */
export function bolt(x1, y1, x2, y2, rough, depth = 5, branches = true, out = []) {
  let pts = [
    [x1, y1],
    [x2, y2],
  ];
  let off = rough;
  for (let d = 0; d < depth; d++) {
    const next = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1],
        [bx, by] = pts[i];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const nx = -(by - ay) / len,
        ny = (bx - ax) / len;
      const k = (Math.random() * 2 - 1) * off;
      next.push([(ax + bx) / 2 + nx * k, (ay + by) / 2 + ny * k], pts[i]);
    }
    pts = next;
    off /= 2;
  }
  out.push({ pts, w: 1 });
  if (branches) {
    for (let i = 2; i < pts.length - 2; i += 3) {
      if (Math.random() < 0.25) {
        const [px, py] = pts[i];
        const a = Math.atan2(y2 - y1, x2 - x1) + rand(-1, 1);
        const l = Math.hypot(x2 - x1, y2 - y1) * rand(0.12, 0.3);
        const sub = [];
        bolt(
          px,
          py,
          px + Math.cos(a) * l,
          py + Math.sin(a) * l,
          rough * 0.35,
          3,
          false,
          sub,
        );
        sub.forEach((b) => {
          b.w = 0.5;
          out.push(b);
        });
      }
    }
  }
  return out;
}

const CHARGE = 0.12; // s of crackle before you go

export class SpeedEffect {
  static id = 'speedStreak';
  static label = 'Speed Streak';
  static vanishDur = 0.6;
  static appearDur = 0.55;

  begin(E, appearing) {
    this.appearing = appearing;
    this.b = E.personBounds();
    // leave through the nearer side of the frame (it's the shorter trip)
    this.dir = this.b.cx < E.w / 2 ? -1 : 1;
    this.bolts = [];
    this.nextBolt = 0;
    this.age = 0;
    this.sparks = [];
    const scale = E.h / 720;
    for (let i = 0; i < 6; i++) {
      this.sparks.push({
        x: this.b.cx + rand(-0.3, 0.3) * this.b.w, y: this.b.y + rand(0.1, 0.9) * this.b.h,
        vx: rand(-200, 200) * scale, vy: rand(-220, 40) * scale, age: 0, life: rand(0.2, 0.4),
      });
    }
  }

  /** Horizontal offset of your body as a fraction of the frame width (signed). */
  offset(s) {
    const dur = s.appearing ? SpeedEffect.appearDur : SpeedEffect.vanishDur;
    if (s.phase === 'hidden') return this.dir * 1.2;
    if (s.phase === 'idle') return 0;
    if (!s.appearing) {
      const u = Math.max(0, (s.el - CHARGE) / (dur - CHARGE));
      return this.dir * 1.1 * u * u; // accelerate away
    }
    const u = Math.min(1, s.el / (dur * 0.75));
    return this.dir * 1.1 * (1 - u) * (1 - u); // decelerate in
  }

  visibility(vis, s) {
    uniform(vis, s.phase === 'hidden' ? 0 : 1);
  }

  drawPerson(O, layer, s, E) {
    const off = this.offset(s) * E.w;
    if (Math.abs(off) < 0.5) return O.drawImage(layer, 0, 0);
    // motion blur: copies smeared back along the path, fading out
    const speed = Math.min(1, Math.abs(off) / (E.w * 0.25) + 0.25);
    const blur = 160 * (E.h / 720) * speed;
    const trail = s.appearing ? this.dir : -this.dir; // smear points back where you came from
    const N = 7;
    O.save();
    for (let i = N; i >= 1; i--) {
      O.globalAlpha = 0.16 * (1 - i / (N + 1));
      O.drawImage(layer, off + trail * blur * (i / N), 0);
    }
    O.globalAlpha = 1;
    O.drawImage(layer, off, 0);
    O.restore();
  }

  drawOver(O, s, E) {
    const scale = E.h / 720;
    if (s.phase === 'vanishing' || s.phase === 'appearing') {
      const off = this.offset(s) * E.w;
      const b = this.b;
      if (this.age >= this.nextBolt) {
        this.nextBolt = this.age + 0.04;
        this.bolts = [];
        const n = Math.min(14, 4 + Math.round(10 * Math.min(1, Math.abs(off) / (E.w * 0.3))));
        // bolts stream behind the body: from its trailing edge back along the path
        const trail = s.appearing ? this.dir : -this.dir;
        const edge = b.cx + off + trail * b.w * 0.35;
        const len = Math.max(0.12 * E.w, Math.abs(off) * 0.9);
        for (let i = 0; i < n; i++) {
          const y = b.y + rand(0.1, 0.95) * b.h;
          const x0 = edge + rand(-0.1, 0.1) * b.w;
          const x1 = x0 + trail * len * rand(0.4, 1);
          const out = [];
          bolt(x0, y, x1, y + rand(-0.06, 0.06) * E.h, 0.05 * E.h, 4, Math.random() < 0.4, out);
          const color = Math.random() < 0.6 ? 'y' : 'r';
          for (const bb of out) bb.c = color;
          this.bolts.push(...out);
        }
        // charging crackle on the body
        if (!s.appearing && s.el < CHARGE + 0.05) {
          for (let i = 0; i < 4; i++) {
            const x = b.x + Math.random() * b.w, y = b.y + Math.random() * b.h;
            const a = rand(0, TAU), l = rand(0.05, 0.12) * E.h;
            const out = [];
            bolt(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, l * 0.4, 3, false, out);
            for (const bb of out) bb.c = 'y';
            this.bolts.push(...out);
          }
        }
      }
      const fade = s.appearing ? 1 - smooth(0.7, 1, s.t) : 1 - smooth(0.85, 1, s.t);
      this.#drawBolts(O, scale, fade);
    }
    // a few sparks flicking off at the start
    O.save();
    O.globalCompositeOperation = 'lighter';
    O.strokeStyle = '#ffe066';
    O.lineWidth = 2 * scale;
    for (const p of this.sparks || []) {
      const u = p.age / p.life;
      if (u >= 1) continue;
      O.globalAlpha = 1 - u;
      O.beginPath();
      O.moveTo(p.x, p.y);
      O.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
      O.stroke();
    }
    O.restore();
  }

  #drawBolts(O, scale, alpha) {
    if (!this.bolts.length || alpha <= 0.01) return;
    O.save();
    O.globalAlpha = alpha;
    O.globalCompositeOperation = 'lighter';
    O.lineJoin = 'round';
    O.lineCap = 'round';
    const glow = { y: ['rgba(255,200,40,0.75)', '#ffb000'], r: ['rgba(255,60,40,0.7)', '#ff3a1e'] };
    for (const pass of [0, 1]) {
      for (const b of this.bolts) {
        const [col, shadow] = glow[b.c];
        O.strokeStyle = pass ? '#fff6d0' : col;
        O.shadowColor = shadow;
        O.shadowBlur = (pass ? 5 : 16) * scale;
        O.lineWidth = (pass ? 1.6 : 5) * b.w * scale;
        O.beginPath();
        O.moveTo(b.pts[0][0], b.pts[0][1]);
        for (const [x, y] of b.pts) O.lineTo(x, y);
        O.stroke();
      }
    }
    O.restore();
  }

  update(dt) {
    this.age = (this.age || 0) + dt;
    for (const p of this.sparks || []) {
      p.age += dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vy += 600 * dt;
    }
  }

  busy() {
    return false;
  }
}
