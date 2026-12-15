// A ring of spinning orange sparks tears open around you; you fade away through
// it and it spins shut. Coming back, the ring opens and you step out of it.
import { rand, smooth, tint, uniform, easeOutBack, TAU } from './base.js';

const MAX_SPARKS = 900;

export class PortalEffect {
  static id = 'portal';
  static label = 'Spark Portal';
  static vanishDur = 2.2;
  static appearDur = 2.0;

  begin(E, appearing) {
    this.appearing = appearing;
    const b = E.personBounds();
    const scale = E.h / 720;
    this.cx = b.cx;
    this.cy = b.y + b.h * 0.5;
    this.rx = Math.max(b.w * 0.62, 140 * scale);
    this.ry = Math.max(b.h * 0.56, 170 * scale);
    // keep it on screen
    this.rx = Math.min(this.rx, Math.max(this.cx, E.w - this.cx) * 1.05);
    this.ry = Math.min(this.ry, E.h * 0.62);
    this.spin = Math.random() < 0.5 ? -1 : 1;
    this.sparks ??= [];
    this.open = 0;
    this.carry = 0;
  }

  /** Ring size 0..1: opens fast with a little overshoot, closes at the end. */
  ring(s) {
    if (s.phase === 'idle' || s.phase === 'hidden') return 0;
    const t = s.t;
    const opening = easeOutBack(smooth(0, 0.3, t));
    const closing = 1 - smooth(0.68, 0.98, t);
    return Math.max(0, opening * closing);
  }

  visibility(vis, s) {
    if (s.phase === 'hidden') return uniform(vis, 0);
    if (s.phase === 'idle') return uniform(vis, 1);
    // vanish: fade out inside the open ring; appear: fade in while it's open
    uniform(vis, s.appearing ? smooth(0.35, 0.6, s.t) : 1 - smooth(0.38, 0.63, s.t));
  }

  styleLayer(L, s, E) {
    // warm rim light from the sparks
    tint(L, E.w, E.h, '#ff9a3c', 0.28 * this.open, 'source-atop');
  }

  drawOver(O, s, E) {
    this.open = this.ring(s);
    const k = this.open;
    const scale = E.h / 720;
    O.save();
    O.globalCompositeOperation = 'lighter';
    if (k > 0.01) {
      // glowing rim
      O.shadowColor = '#ff8a1e';
      O.shadowBlur = 24 * scale;
      for (const [col, lw] of [['rgba(255,140,40,0.55)', 9], ['rgba(255,214,140,0.9)', 2.5]]) {
        O.strokeStyle = col;
        O.lineWidth = lw * scale;
        O.beginPath();
        O.ellipse(this.cx, this.cy, this.rx * k, this.ry * k, 0, 0, TAU);
        O.stroke();
      }
      O.shadowBlur = 0;
    }
    // sparks: short tails along their spin
    O.lineCap = 'round';
    for (const p of this.sparks) {
      const life = 1 - p.age / p.life;
      if (life <= 0) continue;
      const r = p.r * p.k;
      const x = this.cx + Math.cos(p.a) * this.rx * r;
      const y = this.cy + Math.sin(p.a) * this.ry * r + p.drop;
      const ta = p.a - p.w * 0.045;
      const tx = this.cx + Math.cos(ta) * this.rx * r;
      const ty = this.cy + Math.sin(ta) * this.ry * r + p.drop - p.vy * 0.03;
      O.strokeStyle = p.color;
      O.globalAlpha = Math.min(1, life * 1.4);
      O.lineWidth = p.size * scale;
      O.beginPath();
      O.moveTo(tx, ty);
      O.lineTo(x, y);
      O.stroke();
    }
    O.restore();
  }

  update(dt, E) {
    const sparks = (this.sparks ??= []);
    // emit while the ring is open (more when it's bigger)
    if (this.open > 0.05 && E.fx === this) {
      this.carry += dt * 1600 * this.open;
      while (this.carry >= 1 && sparks.length < MAX_SPARKS) {
        this.carry -= 1;
        const hot = Math.random() < 0.25;
        sparks.push({
          a: rand(0, TAU),
          r: rand(0.96, 1.06),
          k: this.open,
          w: this.spin * rand(4, 6.5), // rad/s around the ring
          age: 0,
          life: rand(0.25, 0.6),
          drop: 0,
          vy: rand(20, 90) * (E.h / 720),
          size: rand(1.2, 3),
          color: hot ? '#fff2c0' : Math.random() < 0.5 ? '#ffb43c' : '#ff7d1a',
        });
      }
      this.carry = Math.min(this.carry, 1);
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.age += dt;
      p.a += p.w * dt;
      p.drop += p.vy * dt; // a little gravity
      p.r += 0.12 * dt; // fly slightly outward
      if (p.age >= p.life) sparks.splice(i, 1);
    }
  }

  busy() {
    return (this.sparks?.length ?? 0) > 0;
  }
}
