// Overthinking: question marks, spirals and gears start circling your head, faster
// and faster, your head throbs and you shake, the thoughts tangle into a scribble
// cloud that swallows you, and it short-circuits with a pop and a puff of smoke.
// Coming back, a light bulb switches on and the tangle unravels to reveal you.
import { rand, smooth, uniform, headOf, TAU } from './base.js';

const GLYPHS = ['?', '?', '?', '!', '…', '??', '?!', '#'];
const SPIN = ['spiral', 'gear', 'loop'];

export class OverthinkEffect {
  static id = 'overthink';
  static label = 'Overthinking';
  static vanishDur = 2.6;
  static appearDur = 1.8;

  constructor() {
    this.smoke = [];
    this.sparks = [];
  }

  begin(E, appearing) {
    this.appearing = appearing;
    this.head = headOf(E);
    this.b = E.personBounds();
    this.age = 0;
    this.popped = false;
    // the thoughts: glyphs and doodles on wobbly orbits around the head
    this.thoughts = [];
    for (let i = 0; i < 26; i++) {
      const kind = Math.random() < 0.65 ? 'glyph' : SPIN[(Math.random() * SPIN.length) | 0];
      this.thoughts.push({
        kind, glyph: GLYPHS[(Math.random() * GLYPHS.length) | 0],
        a: rand(0, TAU), orbit: rand(1.3, 2.2), tiltY: rand(0.35, 0.6),
        speed: rand(0.6, 1.3) * (Math.random() < 0.5 ? -1 : 1), size: rand(0.32, 0.6),
        born: appearing ? 0 : rand(0, 0.9), wob: rand(0, TAU), hue: Math.random() < 0.2 ? 'r' : 'w',
      });
    }
    // the scribble tangle: random loopy strokes, stored as unit offsets
    this.scribble = [];
    for (let i = 0; i < 46; i++) {
      // a loopy pen stroke that wanders around inside the cloud (unit circle)
      const pts = [];
      let x = rand(-0.6, 0.6), y = rand(-0.6, 0.6), a = rand(0, TAU);
      for (let j = 0; j < 18; j++) {
        a += rand(0.6, 1.5) * (j % 5 < 3 ? 1 : -1);
        x += Math.cos(a) * 0.32;
        y += Math.sin(a) * 0.32;
        const d = Math.hypot(x, y);
        if (d > 1) { x /= d; y /= d; a += Math.PI * 0.8; }
        pts.push([x, y]);
      }
      this.scribble.push({ pts, w: rand(2, 4), dark: Math.random() < 0.75, wob: rand(0, TAU) });
    }
  }

  /** How much of you is still there (vanish) / back (appear). */
  visibility(vis, s) {
    if (s.phase === 'hidden') return uniform(vis, 0);
    if (!s.appearing) return uniform(vis, 1 - smooth(1.85, 1.95, s.el));
    uniform(vis, smooth(0.35, 1.1, s.el));
  }

  /** The cloud's size around the head (0 = none, 1 = swallows the body). */
  cloud(s) {
    if (s.phase === 'idle' || s.phase === 'hidden') return 0;
    if (!s.appearing) return smooth(1.0, 1.75, s.el) * (1 - smooth(1.85, 2.0, s.el));
    return 1 - smooth(0.3, 1.2, s.el);
  }

  styleLayer(L, s, E) {
    // stress: go a little pale and grey as the thinking piles up
    const k = s.appearing ? 0.35 * (1 - smooth(0.4, 1.4, s.el)) : 0.45 * smooth(0.2, 1.6, s.el);
    if (k <= 0.01) return;
    L.globalCompositeOperation = 'source-atop';
    L.globalAlpha = k;
    L.fillStyle = '#5a5f78';
    L.fillRect(0, 0, E.w, E.h);
    L.globalAlpha = 1;
    L.globalCompositeOperation = 'source-over';
  }

  drawPerson(O, layer, s, E) {
    // nervous shake, harder as it builds
    const k = s.appearing ? 0.4 * (1 - smooth(0.3, 1.0, s.el)) : smooth(0.3, 1.8, s.el);
    const amp = 0.008 * E.h * k;
    O.drawImage(layer, rand(-1, 1) * amp, rand(-1, 1) * amp * 0.6);
  }

  drawOver(O, s, E) {
    const { x: hx, y: hy, r } = this.head;
    const scale = E.h / 720;
    const active = s.phase === 'vanishing' || s.phase === 'appearing';

    if (active) {
      // headache: throbbing lines at the temples
      const throb = s.appearing ? 0 : smooth(0.2, 0.6, s.el) * (1 - smooth(1.4, 1.8, s.el));
      if (throb > 0.01) {
        const pulse = 0.5 + 0.5 * Math.sin(this.age * 18);
        O.save();
        O.strokeStyle = `rgba(255,70,70,${0.9 * throb})`;
        O.lineWidth = 4 * scale;
        O.lineCap = 'round';
        for (const side of [-1, 1]) {
          for (let i = -1; i <= 1; i++) {
            const a = (side < 0 ? Math.PI : 0) + i * 0.35 - side * 0.5;
            const r0 = r * (1.05 + 0.08 * pulse), r1 = r * (1.3 + 0.15 * pulse);
            O.beginPath();
            O.moveTo(hx + Math.cos(a) * r0, hy + Math.sin(a) * r0);
            O.lineTo(hx + Math.cos(a) * r1, hy + Math.sin(a) * r1);
            O.stroke();
          }
        }
        O.restore();
      }

      // the thoughts circling the head
      const spin = s.appearing ? 1.2 * (1 - smooth(0, 0.8, s.el)) : 1 + 5 * smooth(0.2, 1.7, s.el);
      const show = s.appearing ? 1 - smooth(0.2, 0.9, s.el) : 1 - smooth(1.7, 1.9, s.el);
      if (show > 0.01) {
        // tighten towards the head as the cloud closes in
        const pull = s.appearing ? 1 : 1 - 0.5 * smooth(1.2, 1.8, s.el);
        O.save();
        O.textAlign = 'center';
        O.textBaseline = 'middle';
        for (const t of this.thoughts) {
          const life = s.appearing ? 1 : smooth(t.born, t.born + 0.25, s.el);
          if (life <= 0) continue;
          const a = t.a + this.age * t.speed * spin;
          const R = r * t.orbit * pull * (s.appearing ? 1 + smooth(0, 0.9, s.el) * 1.5 : 1);
          const x = hx + Math.cos(a) * R;
          const y = hy - r * 0.35 + Math.sin(a) * R * t.tiltY + Math.sin(this.age * 3 + t.wob) * r * 0.08;
          const sz = t.size * r * life;
          O.globalAlpha = show * life * (0.75 + 0.25 * Math.sin(a)); // dimmer behind the head
          this.#thought(O, t, x, y, sz, a, scale);
        }
        O.restore();
      }

      // the scribble tangle
      const c = this.cloud(s);
      if (c > 0.01) {
        const b = this.b;
        // grows from the head to cover the whole body
        const cx = hx + (b.cx - hx) * c * 0.7, cy = hy + (b.cy - hy) * c * 0.7;
        const rx = r * 1.5 + (b.w * 0.62 - r * 1.5) * c, ry = r * 1.3 + (b.h * 0.58 - r * 1.3) * c;
        O.save();
        O.lineCap = 'round';
        O.lineJoin = 'round';
        // the tangle boils: each stroke wobbles a little
        const boil = Math.floor(this.age * 14);
        for (let i = 0; i < this.scribble.length; i++) {
          const sc = this.scribble[i];
          if (i / this.scribble.length > c * 1.4) break;
          const ox = Math.sin(boil * 1.7 + sc.wob) * 0.03, oy = Math.cos(boil * 2.3 + sc.wob) * 0.03;
          O.strokeStyle = sc.dark ? 'rgba(20,20,26,0.95)' : 'rgba(240,240,248,0.9)';
          O.lineWidth = sc.w * scale * (1 + 0.6 * c);
          O.beginPath();
          const P = sc.pts.map(([px, py]) => [cx + (px + ox) * rx, cy + (py + oy) * ry]);
          O.moveTo(P[0][0], P[0][1]);
          for (let j = 1; j < P.length - 1; j++) {
            const mx = (P[j][0] + P[j + 1][0]) / 2, my = (P[j][1] + P[j + 1][1]) / 2;
            O.quadraticCurveTo(P[j][0], P[j][1], mx, my);
          }
          O.stroke();
        }
        O.restore();
      }

      // pop: the tangle short-circuits
      if (!s.appearing && !this.popped && s.el >= 1.88) {
        this.popped = true;
        const b = this.b;
        for (let i = 0; i < 26; i++) {
          const a = rand(0, TAU), v = rand(250, 650) * scale;
          this.sparks.push({ x: b.cx, y: b.cy - b.h * 0.1, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: rand(0.25, 0.5) });
        }
        for (let i = 0; i < 14; i++) {
          this.smoke.push({ x: b.cx + rand(-0.25, 0.25) * b.w, y: b.cy + rand(-0.3, 0.2) * b.h, r: rand(0.06, 0.12) * E.h, vy: rand(-60, -25) * scale, vx: rand(-20, 20) * scale, age: 0, life: rand(1, 1.6) });
        }
        // one last question mark drifting up
        this.smoke.push({ glyph: '?', x: hx, y: hy - r, r: r * 0.7, vy: -45 * scale, vx: 0, age: 0, life: 1.6 });
      }

      // coming back: the light bulb switches on above your head
      if (s.appearing) {
        const on = smooth(0.15, 0.35, s.el) * (1 - smooth(1.4, 1.75, s.el));
        if (on > 0.01) this.#bulb(O, hx, hy - r * 2.1, r * 0.55, on, s.el, scale);
      }
    }

    // smoke, sparks and the last "?"
    O.save();
    for (const p of this.sparks) {
      const u = p.age / p.life;
      if (u >= 1) continue;
      O.globalAlpha = 1 - u;
      O.strokeStyle = '#ffe680';
      O.lineWidth = 2.5 * scale;
      O.beginPath();
      O.moveTo(p.x, p.y);
      O.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04);
      O.stroke();
    }
    for (const p of this.smoke) {
      const u = p.age / p.life;
      if (u >= 1) continue;
      if (p.glyph) {
        O.globalAlpha = (1 - u) * 0.9;
        O.fillStyle = '#fff';
        O.font = `800 ${Math.round(p.r * 1.4)}px system-ui, sans-serif`;
        O.textAlign = 'center';
        O.fillText(p.glyph, p.x, p.y);
        continue;
      }
      const rr = p.r * (0.7 + u * 0.9);
      const g = O.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr);
      g.addColorStop(0, `rgba(120,120,130,${0.55 * (1 - u)})`);
      g.addColorStop(1, 'rgba(120,120,130,0)');
      O.globalAlpha = 1;
      O.fillStyle = g;
      O.beginPath();
      O.arc(p.x, p.y, rr, 0, TAU);
      O.fill();
    }
    O.restore();
  }

  #thought(O, t, x, y, sz, a, scale) {
    if (t.kind === 'glyph') {
      O.font = `900 ${Math.max(10, Math.round(sz * 2.4))}px system-ui, sans-serif`;
      O.lineWidth = 4 * scale;
      O.strokeStyle = 'rgba(0,0,0,0.6)';
      O.strokeText(t.glyph, x, y);
      O.fillStyle = t.hue === 'r' ? '#ff5a5a' : '#ffffff';
      O.fillText(t.glyph, x, y);
      return;
    }
    O.save();
    O.translate(x, y);
    O.rotate(a * 2);
    O.lineWidth = Math.max(1.5, 3 * scale);
    O.strokeStyle = '#fff';
    O.beginPath();
    if (t.kind === 'spiral') {
      for (let k = 0; k <= 40; k++) {
        const ang = k * 0.45, rr = (k / 40) * sz * 0.7;
        k ? O.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr) : O.moveTo(0, 0);
      }
    } else if (t.kind === 'gear') {
      const teeth = 8;
      for (let k = 0; k <= teeth * 2; k++) {
        const ang = (k / (teeth * 2)) * TAU, rr = sz * (k % 2 ? 0.45 : 0.6);
        k ? O.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr) : O.moveTo(rr, 0);
      }
      O.moveTo(sz * 0.18, 0);
      O.arc(0, 0, sz * 0.18, 0, TAU);
    } else {
      // tangled loop
      for (let k = 0; k <= 30; k++) {
        const ang = (k / 30) * TAU * 2;
        const X = Math.cos(ang) * sz * 0.5 + Math.cos(ang * 3) * sz * 0.15, Y = Math.sin(ang) * sz * 0.35;
        k ? O.lineTo(X, Y) : O.moveTo(X, Y);
      }
    }
    O.stroke();
    O.restore();
  }

  #bulb(O, x, y, r, on, el, scale) {
    const flick = el < 0.35 ? (Math.sin(el * 90) > 0 ? 1 : 0.3) : 1;
    O.save();
    O.globalAlpha = on;
    // glow
    const g = O.createRadialGradient(x, y, 0, x, y, r * 3);
    g.addColorStop(0, `rgba(255,240,150,${0.55 * flick})`);
    g.addColorStop(1, 'rgba(255,240,150,0)');
    O.fillStyle = g;
    O.beginPath();
    O.arc(x, y, r * 3, 0, TAU);
    O.fill();
    // glass
    O.fillStyle = flick > 0.5 ? '#fff3a0' : '#c9c39a';
    O.strokeStyle = '#3a3426';
    O.lineWidth = 2.5 * scale;
    O.beginPath();
    O.arc(x, y, r, Math.PI * 0.8, Math.PI * 2.2);
    O.lineTo(x + r * 0.45, y + r * 1.15);
    O.lineTo(x - r * 0.45, y + r * 1.15);
    O.closePath();
    O.fill();
    O.stroke();
    // base
    O.fillStyle = '#8a8f98';
    O.fillRect(x - r * 0.45, y + r * 1.15, r * 0.9, r * 0.45);
    O.strokeRect(x - r * 0.45, y + r * 1.15, r * 0.9, r * 0.45);
    // rays
    O.strokeStyle = `rgba(255,230,120,${flick})`;
    O.lineWidth = 3 * scale;
    O.lineCap = 'round';
    for (let k = 0; k < 7; k++) {
      const a = Math.PI + (k / 6) * Math.PI;
      O.beginPath();
      O.moveTo(x + Math.cos(a) * r * 1.35, y + Math.sin(a) * r * 1.35);
      O.lineTo(x + Math.cos(a) * r * 1.8, y + Math.sin(a) * r * 1.8);
      O.stroke();
    }
    O.restore();
  }

  update(dt) {
    this.age = (this.age || 0) + dt;
    for (const list of [this.smoke, this.sparks]) {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.age += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (list === this.sparks) { p.vx *= 0.92; p.vy = p.vy * 0.92 + 400 * dt; }
        if (p.age >= p.life) list.splice(i, 1);
      }
    }
  }

  busy() {
    return this.smoke.length > 0 || this.sparks.length > 0;
  }
}
