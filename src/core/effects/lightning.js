// You charge up with crackling electricity, a white flash, and you streak away leaving afterimages.
// Coming back, a bolt strikes where you stand.
import { canvas, rand, smooth, uniform, tint } from './base.js';

const VANISH_AT = 0.32; // s
const APPEAR_AT = 0.2; // s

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

function drawBolts(O, bolts, scale, alpha) {
  if (!bolts.length || alpha <= 0.01) return;
  O.save();
  O.globalAlpha = alpha;
  O.lineJoin = 'round';
  O.lineCap = 'round';
  for (const [color, width, blur] of [
    ['rgba(120,190,255,0.9)', 7, 22],
    ['#ffffff', 2.2, 6],
  ]) {
    O.strokeStyle = color;
    O.shadowColor = '#6fc3ff';
    O.shadowBlur = blur * scale;
    for (const b of bolts) {
      O.lineWidth = width * b.w * scale;
      O.beginPath();
      O.moveTo(b.pts[0][0], b.pts[0][1]);
      for (const [x, y] of b.pts) O.lineTo(x, y);
      O.stroke();
    }
  }
  O.restore();
}

export class LightningEffect {
  static id = 'lightning';
  static label = 'Flash Step';
  static vanishDur = 0.9;
  static appearDur = 0.85;

  begin(E, appearing) {
    this.appearing = appearing;
    this.age = 0;
    this.bolts = [];
    this.nextBolt = 0;
    this.dir = Math.random() < 0.5 ? -1 : 1;
    this.b = E.personBounds();
    if (!this.ghost || this.ghost.width !== E.w || this.ghost.height !== E.h)
      [this.ghost, this.ghostCtx] = canvas(E.w, E.h);
    this.ghostReady = false;
    this.flash = 0;
  }

  visibility(vis, s) {
    if (!s.appearing) uniform(vis, s.el < VANISH_AT ? 1 : 0);
    else uniform(vis, s.el < APPEAR_AT ? 0 : 1);
  }

  styleLayer(L, s, E) {
    // electric glow on the body
    const a = !s.appearing
      ? 0.75 * smooth(0, VANISH_AT, s.el)
      : 0.8 * (1 - smooth(APPEAR_AT, s.appearing ? 0.85 : 1, s.el));
    tint(L, E.w, E.h, '#9fd8ff', a * 0.6, 'source-atop');
    if (!s.appearing && s.el < VANISH_AT) {
      // remember how you looked for the afterimages
      this.ghostCtx.globalCompositeOperation = 'copy';
      this.ghostCtx.drawImage(L.canvas, 0, 0);
      this.ghostCtx.globalCompositeOperation = 'source-over';
      this.ghostReady = true;
    }
  }

  drawOver(O, s, E) {
    const { w, h } = E;
    const scale = h / 720;
    const b = this.b;

    if (s.phase === 'vanishing' || s.phase === 'appearing') {
      if (this.age >= this.nextBolt) {
        this.nextBolt = this.age + 0.05;
        this.bolts = [];
        if (!s.appearing && s.el < VANISH_AT + 0.05) {
          // crackles around the body, getting denser
          const n = 2 + Math.round(5 * smooth(0, VANISH_AT, s.el));
          for (let i = 0; i < n; i++) {
            const x = b.x + Math.random() * b.w,
              y = b.y + Math.random() * b.h;
            const a = rand(0, Math.PI * 2),
              l = rand(0.06, 0.16) * h;
            bolt(
              x,
              y,
              x + Math.cos(a) * l,
              y + Math.sin(a) * l,
              l * 0.35,
              4,
              false,
              this.bolts,
            );
          }
        }
        if (s.appearing && s.el < APPEAR_AT + 0.25) {
          const tx = b.cx + rand(-0.05, 0.05) * w;
          bolt(
            tx + rand(-0.15, 0.15) * w,
            -0.05 * h,
            tx,
            b.y + b.h * 0.6,
            0.12 * h,
            6,
            true,
            this.bolts,
          );
        }
      }
      drawBolts(O, this.bolts, scale, 1);
    }

    // afterimages streaking away
    if (
      !s.appearing &&
      this.ghostReady &&
      s.el >= VANISH_AT &&
      s.el < VANISH_AT + 0.45
    ) {
      const k = (s.el - VANISH_AT) / 0.45;
      O.save();
      for (let i = 5; i >= 1; i--) {
        O.globalAlpha = (1 - k) * 0.28 * (1 - i / 6);
        O.drawImage(this.ghost, this.dir * i * k * 0.12 * w, 0);
      }
      // speed lines
      O.globalAlpha = 0.8 * (1 - k);
      O.strokeStyle = '#e8f6ff';
      O.lineWidth = 2 * scale;
      for (let i = 0; i < 14; i++) {
        const y = b.y + Math.random() * b.h;
        const x0 = b.cx + this.dir * rand(0, 0.15) * w;
        O.beginPath();
        O.moveTo(x0, y);
        O.lineTo(x0 + this.dir * rand(0.15, 0.45) * w * (0.4 + k), y);
        O.stroke();
      }
      O.restore();
    }

    // flash
    const flashAt = s.appearing ? APPEAR_AT * 0.9 : VANISH_AT;
    let f = 0;
    if (s.phase === 'vanishing' || s.phase === 'appearing')
      f = s.el < flashAt ? 0 : 1 - smooth(flashAt, flashAt + 0.3, s.el);
    if (f > 0.01) {
      O.fillStyle = `rgba(235,246,255,${0.85 * f})`;
      O.fillRect(0, 0, w, h);
    }
  }

  update(dt) {
    this.age = (this.age || 0) + dt;
  }
}
