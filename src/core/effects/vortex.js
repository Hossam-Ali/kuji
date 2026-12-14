// Space twists around your face and you're sucked into a point. Reverses to come back.
import { canvas, smooth, uniform, tint, TAU } from './base.js';

const SW = 320; // warp resolution (width)

export class VortexEffect {
  static id = 'vortex';
  static label = 'Vortex';
  static vanishDur = 1.3;
  static appearDur = 1.2;

  begin(E) {
    const sh = Math.round(SW * (E.h / E.w));
    if (!this.src || this.src.height !== sh) {
      [this.src, this.srcCtx] = canvas(SW, sh, { read: true });
      [this.dst, this.dstCtx] = canvas(SW, sh);
      this.dstImg = new ImageData(SW, sh);
    }
    const b = E.personBounds();
    // spin around the upper body / face
    this.cx = b.cx;
    this.cy = b.y + b.h * 0.33;
    this.spin = Math.random() < 0.5 ? -1 : 1;
  }

  amount(s) {
    if (s.phase === 'hidden') return 1;
    if (s.phase === 'idle') return 0;
    return s.appearing ? 1 - smooth(0, 1, s.t) : smooth(0, 1, s.t);
  }

  visibility(vis, s) {
    uniform(vis, s.phase === 'hidden' ? 0 : 1);
  }

  styleLayer(L, s, E) {
    tint(L, E.w, E.h, 'rgb(8,10,16)', 0.45 * this.amount(s));
  }

  drawPerson(O, layer, s, E) {
    const k = this.amount(s);
    if (k < 0.002) return O.drawImage(layer, 0, 0);
    if (k > 0.995) return;
    const { src, srcCtx, dstImg } = this;
    const W = src.width,
      H = src.height;
    srcCtx.clearRect(0, 0, W, H);
    srcCtx.drawImage(layer, 0, 0, W, H);
    const sp = srcCtx.getImageData(0, 0, W, H).data;
    const dp = dstImg.data;
    const cx = (this.cx / E.w) * W,
      cy = (this.cy / E.h) * H;
    const R = W * 0.75;
    const twist = 7 * k * this.spin;
    const pull = 1 + 9 * k * k * k; // content collapses toward the centre
    const fade = 1 - smooth(0.85, 1, k);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const dx = x - cx,
          dy = y - cy;
        const r = Math.hypot(dx, dy);
        const f = Math.max(0, 1 - r / R);
        const a = Math.atan2(dy, dx) + twist * f * f;
        const rs = r * pull;
        const sx = (cx + Math.cos(a) * rs) | 0,
          sy = (cy + Math.sin(a) * rs) | 0;
        const o = (y * W + x) * 4;
        if (sx < 0 || sy < 0 || sx >= W || sy >= H) {
          dp[o + 3] = 0;
          continue;
        }
        const i = (sy * W + sx) * 4;
        dp[o] = sp[i];
        dp[o + 1] = sp[i + 1];
        dp[o + 2] = sp[i + 2];
        dp[o + 3] = sp[i + 3] * fade;
      }
    }
    this.dstCtx.putImageData(dstImg, 0, 0);
    O.drawImage(this.dst, 0, 0, E.w, E.h);
  }

  drawOver(O, s, E) {
    const k = this.amount(s);
    if (s.phase === 'idle' || s.phase === 'hidden') return;
    const { h } = E;
    const cx = this.cx,
      cy = this.cy;
    const R = h * 0.55 * (0.4 + k);
    const rot = s.el * 5 * this.spin;
    // darkening shadow around the eye of the vortex
    const g = O.createRadialGradient(cx, cy, 0, cx, cy, R);
    g.addColorStop(0, `rgba(0,0,0,${0.55 * k})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    O.fillStyle = g;
    O.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    // spiral arms
    O.save();
    O.strokeStyle = `rgba(14,16,22,${0.55 * Math.sin(Math.PI * Math.min(1, k * 1.15))})`;
    O.lineWidth = Math.max(2, h / 240);
    for (let arm = 0; arm < 8; arm++) {
      O.beginPath();
      for (let j = 0; j <= 40; j++) {
        const u = j / 40;
        const r = R * (0.06 + 0.94 * u);
        const a = rot + (arm / 8) * TAU + this.spin * 2.2 * (1 - u);
        const x = cx + Math.cos(a) * r,
          y = cy + Math.sin(a) * r;
        j ? O.lineTo(x, y) : O.moveTo(x, y);
      }
      O.stroke();
    }
    O.restore();
    // the hole opens, then pinches shut
    const hole = h * 0.035 * Math.sin(Math.PI * smooth(0.45, 1, k));
    if (hole > 0.5) {
      O.fillStyle = '#050507';
      O.beginPath();
      O.arc(cx, cy, hole, 0, TAU);
      O.fill();
    }
  }
}
