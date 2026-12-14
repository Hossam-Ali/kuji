// You crumble into specks of your own colours that drift away on the wind; they blow back in to return.
import { rand, smooth, valueNoise, noiseDissolve } from './base.js';

const MAX = 9000;

export class DustEffect {
  static id = 'dust';
  static label = 'Drift Away';
  static vanishDur = 1.9;
  static appearDur = 1.7;
  static needsColors = true;

  constructor() {
    this.p = [];
  }

  begin(E, appearing) {
    const { MASK_W: W, MASK_H: H } = E;
    this.wind = Math.random() < 0.5 ? -1 : 1;
    const n = valueNoise(W, H, 12);
    // sweep across the body in the wind direction, roughened by noise
    this.field = new Float32Array(W * H);
    for (let i = 0; i < this.field.length; i++) {
      const x = (i % W) / W;
      const along = this.wind > 0 ? 1 - x : x;
      this.field[i] = along * 0.6 + n[i] * 0.4;
    }
    if (appearing) {
      // specks blow back in and land; a cell shows once its specks arrive
      const cells = E.personCells(0.6);
      const want = Math.min(MAX, cells.length * 2);
      for (let k = 0; k < want; k++) {
        const i = cells[(Math.random() * cells.length) | 0];
        const [tx, ty] = E.cellToPx(i, true);
        const arrive =
          (1 - this.field[i]) * 0.75 * this.constructor.appearDur + 0.1;
        const travel = rand(0.5, 0.9);
        this.p.push({
          mode: 'in',
          tx,
          ty,
          sx: tx + this.wind * rand(0.15, 0.45) * E.w,
          sy: ty + rand(-0.12, 0.08) * E.h,
          delay: Math.max(0, arrive - travel),
          life: travel,
          age: 0,
          size: rand(1.2, 2.6) * (E.h / 720),
          color: this.#color(E, i),
        });
      }
    }
  }

  #color(E, i) {
    const c = E.colors;
    if (!c) return 'rgb(120,110,100)';
    return `rgb(${c[i * 4]},${c[i * 4 + 1]},${c[i * 4 + 2]})`;
  }

  visibility(vis, s) {
    if (!s.appearing)
      noiseDissolve(vis, this.field, smooth(0.05, 0.95, s.t), 0.03);
    else
      noiseDissolve(
        vis,
        this.field.map((v) => 1 - v),
        1 - smooth(0.05, 0.85, s.t),
        0.03,
      );
  }

  onDissolve(cells, s, E) {
    const scale = E.h / 720;
    for (const i of cells) {
      if (this.p.length >= MAX) break;
      const [cx, cy] = E.cellToPx(i, true);
      const color = this.#color(E, i);
      for (let k = 0; k < 3; k++) {
        this.p.push({
          mode: 'out',
          x: cx + rand(-2, 2) * scale,
          y: cy + rand(-2, 2) * scale,
          vx: this.wind * rand(0.08, 0.3) * E.h,
          vy: rand(-0.14, 0.01) * E.h,
          age: 0,
          life: rand(0.9, 1.8),
          size: rand(1.2, 3) * scale,
          color,
          seed: Math.random() * 10,
        });
      }
    }
  }

  drawOver(O) {
    for (const p of this.p) {
      if (p.mode === 'out') {
        O.globalAlpha = 1 - smooth(p.life * 0.4, p.life, p.age);
        O.fillStyle = p.color;
        O.fillRect(p.x, p.y, p.size, p.size);
      } else if (p.age >= p.delay) {
        const u = Math.min(1, (p.age - p.delay) / p.life);
        const e = 1 - Math.pow(1 - u, 2);
        const x = p.sx + (p.tx - p.sx) * e,
          y = p.sy + (p.ty - p.sy) * e + Math.sin(u * 6) * 4 * (1 - u);
        O.globalAlpha = smooth(0, 0.3, u) * (1 - smooth(0.9, 1, u));
        O.fillStyle = p.color;
        O.fillRect(x, y, p.size, p.size);
      }
    }
    O.globalAlpha = 1;
  }

  update(dt, E) {
    const h = E.h;
    for (let i = this.p.length - 1; i >= 0; i--) {
      const p = this.p[i];
      p.age += dt;
      if (p.mode === 'out') {
        p.vx += this.wind * 0.12 * h * dt; // the wind picks up
        p.vy += Math.sin(p.age * 4 + p.seed) * 0.08 * h * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.age > p.life) this.p.splice(i, 1);
      } else if (p.age > p.delay + p.life) {
        this.p.splice(i, 1);
      }
    }
  }

  busy() {
    return this.p.length > 0;
  }
}
