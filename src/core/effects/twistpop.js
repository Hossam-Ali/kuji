// You twist and get squeezed into a single point, then vanish with a sharp crack:
// a white flash, a shock ring and a puff of smoke. Coming back is the reverse:
// crack first, then you untwist out of the point.
import { canvas, rand, smooth, uniform, TAU } from './base.js';

const SW = 320; // warp resolution (width)
const POP = 0.68; // when the crack happens (fraction of the vanish)

export class TwistPopEffect {
  static id = 'twistPop';
  static label = 'Twist & Pop';
  static vanishDur = 0.75;
  static appearDur = 0.7;

  begin(E, appearing) {
    this.appearing = appearing;
    const sh = Math.round(SW * (E.h / E.w));
    if (!this.src || this.src.height !== sh) {
      [this.src, this.srcCtx] = canvas(SW, sh, { read: true });
      [this.dst, this.dstCtx] = canvas(SW, sh);
      this.dstImg = new ImageData(SW, sh);
    }
    const b = E.personBounds();
    this.cx = b.cx;
    this.cy = b.y + b.h * 0.45;
    this.size = Math.max(b.w, b.h * 0.6);
    this.spin = Math.random() < 0.5 ? -1 : 1;
    this.popped = false;
    this.puffs = [];
  }

  /** 0 = you as normal, 1 = fully twisted into the point. */
  amount(s) {
    if (s.phase === 'hidden') return 1;
    if (s.phase === 'idle') return 0;
    if (s.appearing) return 1 - smooth(0.15, 1, s.t);
    return smooth(0, POP, s.t);
  }

  /** Seconds since the crack (negative before it). */
  sincePop(s) {
    const dur = s.appearing ? TwistPopEffect.appearDur : TwistPopEffect.vanishDur;
    const at = s.appearing ? 0.04 : POP * dur;
    return s.el - at;
  }

  visibility(vis, s) {
    uniform(vis, s.phase === 'hidden' ? 0 : 1);
  }

  drawPerson(O, layer, s, E) {
    const k = this.amount(s);
    if (k < 0.002) return O.drawImage(layer, 0, 0);
    if (k > 0.985) return;
    const { src, srcCtx, dstImg } = this;
    const W = src.width, H = src.height;
    srcCtx.clearRect(0, 0, W, H);
    srcCtx.drawImage(layer, 0, 0, W, H);
    const sp = srcCtx.getImageData(0, 0, W, H).data;
    const dp = dstImg.data;
    const cx = (this.cx / E.w) * W, cy = (this.cy / E.h) * H;
    const R = W * 0.6;
    const twist = 9 * k * k * this.spin; // radians at the centre
    // squeeze: much narrower than it is short, like being pulled through a tube
    const sqx = 1 + 14 * k * k * k, sqy = 1 + 5 * k * k * k;
    const fade = 1 - smooth(0.82, 0.98, k);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const dx = (x - cx) * sqx, dy = (y - cy) * sqy;
        const r = Math.hypot(dx, dy);
        const f = Math.max(0, 1 - r / R);
        const a = Math.atan2(dy, dx) + twist * f * f;
        const sx = (cx + Math.cos(a) * r) | 0, sy = (cy + Math.sin(a) * r) | 0;
        const o = (y * W + x) * 4;
        if (sx < 0 || sy < 0 || sx >= W || sy >= H) { dp[o + 3] = 0; continue; }
        const i = (sy * W + sx) * 4;
        dp[o] = sp[i]; dp[o + 1] = sp[i + 1]; dp[o + 2] = sp[i + 2];
        dp[o + 3] = sp[i + 3] * fade;
      }
    }
    this.dstCtx.putImageData(dstImg, 0, 0);
    O.drawImage(this.dst, 0, 0, E.w, E.h);
  }

  drawOver(O, s, E) {
    const scale = E.h / 720;
    const since = s.phase === 'vanishing' || s.phase === 'appearing' ? this.sincePop(s) : 99;
    if (!this.popped && since >= 0 && since < 1) {
      this.popped = true;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + rand(-0.3, 0.3);
        this.puffs.push({
          x: this.cx, y: this.cy,
          vx: Math.cos(a) * rand(120, 260) * scale, vy: Math.sin(a) * rand(90, 200) * scale - 30 * scale,
          r: rand(14, 26) * scale, grow: rand(70, 120) * scale, age: 0, life: rand(0.6, 0.95),
        });
      }
    }
    // shock ring: grows fast and thins out
    if (since >= 0 && since < 0.45) {
      const u = since / 0.45;
      O.save();
      O.strokeStyle = `rgba(240,240,240,${0.85 * (1 - u)})`;
      O.lineWidth = Math.max(1, 10 * (1 - u) * scale);
      O.shadowColor = '#ffffff';
      O.shadowBlur = 12 * scale;
      O.beginPath();
      O.arc(this.cx, this.cy, this.size * (0.08 + 0.75 * Math.sqrt(u)), 0, TAU);
      O.stroke();
      O.restore();
    }
    this.#drawPuffs(O);
    // the crack flash
    if (since >= 0 && since < 0.18) {
      const f = 1 - since / 0.18;
      O.fillStyle = `rgba(255,255,255,${0.55 * f})`;
      O.fillRect(0, 0, E.w, E.h);
      const g = O.createRadialGradient(this.cx, this.cy, 0, this.cx, this.cy, this.size * 0.5);
      g.addColorStop(0, `rgba(255,255,255,${f})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      O.fillStyle = g;
      O.fillRect(this.cx - this.size, this.cy - this.size, this.size * 2, this.size * 2);
    }
  }

  #drawPuffs(O) {
    for (const p of this.puffs) {
      const u = p.age / p.life;
      if (u >= 1) continue;
      const r = p.r + p.grow * p.age;
      const g = O.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      const a = 0.55 * (1 - u);
      g.addColorStop(0, `rgba(70,70,76,${a})`);
      g.addColorStop(0.6, `rgba(60,60,66,${a * 0.6})`);
      g.addColorStop(1, 'rgba(60,60,66,0)');
      O.fillStyle = g;
      O.beginPath();
      O.arc(p.x, p.y, r, 0, TAU);
      O.fill();
    }
  }

  update(dt) {
    if (!this.puffs) return;
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 1 - 2.5 * dt; p.vy *= 1 - 2.5 * dt;
      if (p.age >= p.life) this.puffs.splice(i, 1);
    }
  }

  busy() {
    return (this.puffs?.length ?? 0) > 0;
  }
}
