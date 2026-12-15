// You turn into green light and dissolve from the top down into falling columns
// of glowing glyphs, as if you'd been unplugged from the picture. Coming back,
// the rain pours down and builds you again, head first.
import { rand, smooth, tint, valueNoise } from './base.js';

const GLYPHS = '0123456789ABCDEFHKLMNPRTXZ=+*<>:.¦|ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎ';
const pick = () => GLYPHS[(Math.random() * GLYPHS.length) | 0];

export class CodeRainEffect {
  static id = 'codeRain';
  static label = 'Code Rain';
  static vanishDur = 2.0;
  static appearDur = 1.8;

  begin(E, appearing) {
    this.appearing = appearing;
    const b = E.personBounds();
    const scale = E.h / 720;
    this.cell = Math.max(12, Math.round(20 * scale)); // glyph size (px)
    // rain covers you plus a margin; a column every glyph width
    this.x0 = Math.max(0, b.x - b.w * 0.18);
    this.x1 = Math.min(E.w, b.x + b.w * 1.18);
    this.top = b.y;
    this.bottom = Math.min(E.h, b.y + b.h);
    this.cols = [];
    for (let x = this.x0; x < this.x1; x += this.cell) {
      this.cols.push(this.#column(x + this.cell / 2, E, true));
    }
    // ragged dissolve edge: each mask column leads or lags a little
    this.edge = valueNoise(E.MASK_W, 1, 14);
    this.spawning = true;
  }

  #column(x, E, first) {
    const scale = E.h / 720;
    const len = 6 + ((Math.random() * 16) | 0);
    return {
      x,
      // first wave starts staggered above the person, later ones just above the frame
      y: first ? this.top - rand(0, 0.7) * E.h : -rand(0, 0.25) * E.h,
      speed: rand(300, 700) * scale,
      len,
      glyphs: Array.from({ length: len }, pick),
      swap: 0,
    };
  }

  /** How far the dissolve line has travelled down the person (0..1). */
  line(s) {
    if (s.phase === 'hidden') return 1;
    if (s.phase === 'idle') return 0;
    return s.appearing ? smooth(0.15, 0.85, s.t) : smooth(0.12, 0.7, s.t);
  }

  visibility(vis, s, E) {
    const W = E.MASK_W, H = E.MASK_H;
    if (s.phase === 'hidden') return vis.fill(0);
    const top = (this.top / E.h) * H, bottom = (this.bottom / E.h) * H;
    const p = this.line(s);
    const soft = 3;
    for (let x = 0; x < W; x++) {
      // vanish: everything above the line is gone; appear: everything above it is back
      const at = top - 6 + (bottom - top + 12) * p + (this.edge[x] - 0.5) * 10;
      for (let y = 0; y < H; y++) {
        const above = 1 - smooth(at - soft, at + soft, y);
        vis[y * W + x] = s.appearing ? above : 1 - above;
      }
    }
  }

  styleLayer(L, s, E) {
    // you turn into green light first (and stay green until fully rebuilt)
    const g = s.appearing ? 1 - smooth(0.75, 1, s.t) : smooth(0, 0.25, s.t);
    tint(L, E.w, E.h, '#1fbf4a', 0.55 * g, 'source-atop');
    tint(L, E.w, E.h, '#00140a', 0.25 * g, 'source-atop');
  }

  drawOver(O, s, E) {
    if (s.phase === 'idle' || s.phase === 'hidden') return;
    const c = this.cell;
    // rain fades in, then drains away at the end
    const fade = s.appearing
      ? smooth(0, 0.12, s.t) * (1 - smooth(0.85, 1, s.t))
      : smooth(0, 0.15, s.t) * (1 - smooth(0.9, 1, s.t));
    if (fade < 0.01) return;
    O.save();
    O.font = `bold ${c}px ui-monospace, "Courier New", monospace`;
    O.textAlign = 'center';
    O.textBaseline = 'middle';
    for (const col of this.cols) {
      for (let k = 0; k < col.len; k++) {
        const y = col.y - k * c;
        if (y < -c || y > E.h + c) continue;
        const head = k === 0;
        const a = fade * (head ? 1 : 0.85 * (1 - k / col.len));
        if (a < 0.02) continue;
        O.globalAlpha = a;
        O.fillStyle = head ? '#e8ffe8' : k < 3 ? '#7dff9a' : '#21c24e';
        O.shadowColor = '#2bff6a';
        O.shadowBlur = head ? c * 0.9 : c * 0.35;
        O.fillText(col.glyphs[k], col.x, y);
      }
    }
    O.restore();
    // a thin bright seam where you're being converted
    const p = this.line(s);
    if (p > 0.02 && p < 0.98) {
      const y = this.top - 30 + (this.bottom - this.top + 60) * p;
      const gr = O.createLinearGradient(0, y - c, 0, y + c);
      gr.addColorStop(0, 'rgba(60,255,120,0)');
      gr.addColorStop(0.5, `rgba(160,255,190,${0.35 * fade})`);
      gr.addColorStop(1, 'rgba(60,255,120,0)');
      O.fillStyle = gr;
      O.fillRect(this.x0, y - c, this.x1 - this.x0, 2 * c);
    }
  }

  update(dt, E) {
    if (!this.cols) return;
    const ph = E.phase;
    // keep raining until late in the effect, then let the columns drain out
    const st = (E.phaseStart != null && E.fx === this) ? (performance.now() - E.phaseStart) / 1000 : 99;
    const dur = this.appearing ? CodeRainEffect.appearDur : CodeRainEffect.vanishDur;
    this.spawning = (ph === 'vanishing' || ph === 'appearing') && E.fx === this && st < dur * (this.appearing ? 0.7 : 0.6);
    for (let i = 0; i < this.cols.length; i++) {
      const col = this.cols[i];
      col.y += col.speed * dt;
      col.swap -= dt;
      if (col.swap <= 0) {
        col.swap = rand(0.05, 0.2);
        col.glyphs[(Math.random() * col.len) | 0] = pick();
      }
      // shift the trail as the head advances one cell
      if (col.y - col.len * this.cell > E.h) {
        if (this.spawning) this.cols[i] = this.#column(col.x, E, false);
      }
    }
  }

  busy() {
    return false;
  }
}
