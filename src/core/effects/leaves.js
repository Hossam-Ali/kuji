// A whirlwind of leaves spins up around you and carries you away; it spins back to return you.
import {
  rand,
  smooth,
  valueNoise,
  noiseDissolve,
  uniform,
  TAU,
} from './base.js';

const COLORS = [
  '#3f7d2c',
  '#5c9e31',
  '#7fb33a',
  '#a9c43f',
  '#c9b23a',
  '#6b8f23',
  '#2f6b2a',
];

function drawLeaf(O, x, y, size, rot, color, alpha) {
  O.save();
  O.translate(x, y);
  O.rotate(rot);
  O.scale(size, size);
  O.globalAlpha = alpha;
  O.fillStyle = color;
  O.beginPath();
  O.moveTo(-1, 0);
  O.quadraticCurveTo(-0.1, -0.62, 1, 0);
  O.quadraticCurveTo(-0.1, 0.62, -1, 0);
  O.fill();
  O.strokeStyle = 'rgba(30,50,15,0.55)';
  O.lineWidth = 0.07;
  O.beginPath();
  O.moveTo(-1.25, 0);
  O.lineTo(0.85, 0);
  O.stroke();
  O.restore();
}

export class LeavesEffect {
  static id = 'leaves';
  static label = 'Leaf Whirlwind';
  static vanishDur = 1.6;
  static appearDur = 1.6;

  constructor() {
    this.leaves = [];
  }

  begin(E, appearing) {
    const b = E.personBounds();
    this.cx = b.cx;
    this.base = b.y + b.h * 0.9;
    this.spin = Math.random() < 0.5 ? -1 : 1;
    const H = E.h;
    if (!appearing) {
      this.field = valueNoise(E.MASK_W, E.MASK_H, 7);
      // whirlwind wrapping the body
      for (let i = 0; i < 130; i++)
        this.#spawn(
          E,
          b.cx,
          b.y + Math.random() * b.h,
          Math.random() * 0.4,
          b.w * rand(0.4, 0.8),
        );
    } else {
      // leaves spiral inward and settle on you
      for (let i = 0; i < 160; i++) {
        const y = b.y + Math.random() * b.h;
        this.leaves.push({
          mode: 'in',
          cy: y,
          a: rand(0, TAU),
          r0: rand(0.35, 0.7) * E.w,
          rf: b.w * rand(0.05, 0.4),
          delay: rand(0, 0.5),
          age: 0,
          life: rand(0.8, 1.05),
          size: rand(0.02, 0.034) * H,
          color: COLORS[(Math.random() * COLORS.length) | 0],
          rot: rand(0, TAU),
        });
      }
    }
  }

  #spawn(E, x, y, delay = 0, r = null) {
    const H = E.h;
    this.leaves.push({
      mode: 'out',
      cy: y,
      a: rand(0, TAU),
      r: r ?? Math.abs(x - this.cx) + rand(0.02, 0.06) * H,
      w: rand(4, 7),
      dr: rand(0.12, 0.35) * H,
      rise: rand(0.1, 0.3) * H,
      delay,
      age: 0,
      life: rand(1.4, 2.2),
      size: rand(0.02, 0.036) * H,
      color: COLORS[(Math.random() * COLORS.length) | 0],
      rot: rand(0, TAU),
    });
  }

  visibility(vis, s) {
    if (!s.appearing) noiseDissolve(vis, this.field, smooth(0.15, 0.85, s.t));
    else uniform(vis, smooth(0.45, 0.9, s.t));
  }

  onDissolve(cells, s, E) {
    let n = Math.max(1, Math.round(160 * s.dt * 1.6));
    for (const i of cells) {
      if (n <= 0) break;
      if (Math.random() < 0.1) {
        const [x, y] = E.cellToPx(i);
        this.#spawn(E, x, y);
        n--;
      }
    }
  }

  drawOver(O) {
    for (const l of this.leaves) {
      if (l.age < l.delay) continue;
      const t = l.age - l.delay;
      let x, y, depth;
      if (l.mode === 'out') {
        const a = l.a + this.spin * l.w * t;
        const r = l.r + l.dr * t * t;
        x = this.cx + Math.cos(a) * r;
        depth = Math.sin(a); // -1 back … 1 front
        y = l.cy - l.rise * t * t + depth * r * 0.12;
      } else {
        const u = Math.min(1, t / l.life);
        const e = 1 - Math.pow(1 - u, 3);
        const a = l.a + this.spin * 9 * e;
        const r = l.r0 + (l.rf - l.r0) * e;
        x = this.cx + Math.cos(a) * r;
        depth = Math.sin(a);
        y = l.cy + depth * r * 0.1;
      }
      const alpha =
        l.mode === 'out'
          ? 1 - smooth(l.life * 0.7, l.life, t)
          : 1 - smooth(l.life * 0.85, l.life, t);
      drawLeaf(
        O,
        x,
        y,
        l.size * (1 + 0.3 * depth),
        l.rot + t * 6,
        l.color,
        alpha * (0.75 + 0.25 * depth),
      );
    }
  }

  update(dt) {
    for (let i = this.leaves.length - 1; i >= 0; i--) {
      const l = this.leaves[i];
      l.age += dt;
      if (l.age > l.delay + l.life) this.leaves.splice(i, 1);
    }
  }

  busy() {
    return this.leaves.length > 0;
  }
}
