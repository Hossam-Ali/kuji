// Rage quit: you turn red and start to shake, an anger mark throbs on your
// forehead and steam blasts out of your ears, you glow like a stove, and then you
// go up in flames from the feet up, leaving embers and smoke.
// Coming back, flames rise and reveal you, still red hot, and you cool down with a
// last hiss of steam.
import { rand, smooth, valueNoise, headOf, canvas, TAU } from './base.js';

const MAX = 1400;
const BURN0 = 1.25, BURN1 = 2.05; // s: when the flames eat you (vanish)

function sprite(stops) {
  const [c, g] = canvas(64, 64);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return c;
}

export class RageEffect {
  static id = 'rage';
  static label = 'Rage Quit';
  static vanishDur = 2.5;
  static appearDur = 1.9;

  constructor() {
    this.p = []; // flames, embers, smoke, steam
    this.sprites = {
      hot: sprite([[0, 'rgba(255,236,150,0.95)'], [0.3, 'rgba(255,170,30,0.75)'], [0.7, 'rgba(255,80,0,0.25)'], [1, 'rgba(255,60,0,0)']]),
      mid: sprite([[0, 'rgba(255,150,20,0.85)'], [0.45, 'rgba(240,70,0,0.45)'], [1, 'rgba(200,30,0,0)']]),
      cool: sprite([[0, 'rgba(220,50,0,0.6)'], [1, 'rgba(120,10,0,0)']]),
      smoke: sprite([[0, 'rgba(70,64,62,0.4)'], [1, 'rgba(70,64,62,0)']]),
      steam: sprite([[0, 'rgba(255,255,255,0.75)'], [0.5, 'rgba(240,240,245,0.35)'], [1, 'rgba(240,240,245,0)']]),
    };
  }

  begin(E, appearing) {
    const { MASK_W: W, MASK_H: H } = E;
    this.appearing = appearing;
    this.head = headOf(E);
    this.b = E.personBounds();
    this.age = 0;
    this.nextSteam = 0;
    // burn order: from the bottom up, ragged
    const n = valueNoise(W, H, 10);
    this.field = new Float32Array(W * H);
    for (let i = 0; i < this.field.length; i++) this.field[i] = (1 - ((i / W) | 0) / H) * 0.6 + n[i] * 0.4;
    this.cells = E.personCells(0.6, 2);
  }

  /** Red-hot amount 0..1 (tint, glow). */
  heat(s) {
    if (s.phase === 'idle' || s.phase === 'hidden') return 0;
    if (!s.appearing) return smooth(0.05, 1.1, s.el);
    return 1 - smooth(0.7, 1.7, s.el);
  }

  visibility(vis, s) {
    if (s.phase === 'hidden') return vis.fill(0);
    const f = this.field;
    if (!s.appearing) {
      const prog = smooth(BURN0, BURN1, s.el) * 1.08;
      for (let i = 0; i < vis.length; i++) vis[i] = smooth(prog - 0.03, prog + 0.03, f[i]);
    } else {
      const prog = smooth(0.1, 0.8, s.el) * 1.08;
      for (let i = 0; i < vis.length; i++) vis[i] = 1 - smooth(prog - 0.03, prog + 0.03, f[i]);
    }
  }

  styleLayer(L, s, E) {
    const k = this.heat(s);
    if (k <= 0.01) return;
    L.globalCompositeOperation = 'source-atop';
    L.globalAlpha = 0.6 * k;
    L.fillStyle = '#ff2a10';
    L.fillRect(0, 0, E.w, E.h);
    // white-hot at the very end, just before the flames
    const hot = s.appearing ? 0 : smooth(BURN0 - 0.2, BURN0 + 0.3, s.el) * 0.35;
    if (hot > 0.01) {
      L.globalAlpha = hot;
      L.fillStyle = '#ffb040';
      L.fillRect(0, 0, E.w, E.h);
    }
    L.globalAlpha = 1;
    L.globalCompositeOperation = 'source-over';
  }

  drawPerson(O, layer, s, E) {
    const k = this.heat(s);
    const shake = 0.012 * E.h * (s.appearing ? k * 0.4 : smooth(0.2, 1.2, s.el));
    const dx = rand(-1, 1) * shake, dy = rand(-1, 1) * shake * 0.5;
    O.save();
    if (k > 0.05) {
      // glowing like a stove
      O.shadowColor = `rgba(255,70,0,${0.85 * k})`;
      O.shadowBlur = 34 * (E.h / 720) * k;
    }
    O.drawImage(layer, dx, dy);
    O.restore();
  }

  onDissolve(cells, s, E) {
    for (let j = 0; j < cells.length && this.p.length < MAX; j += 2) this.#flame(E, ...E.cellToPx(cells[j], true));
  }

  #flame(E, x, y, big = 1) {
    const sc = E.h / 720;
    this.p.push({ t: 'fire', x, y, vx: rand(-25, 25) * sc, vy: rand(-200, -110) * sc, r: rand(22, 44) * sc * big, age: 0, life: rand(0.4, 0.75), seed: rand(0, TAU) });
    if (Math.random() < 0.15) this.p.push({ t: 'ember', x, y, vx: rand(-60, 60) * sc, vy: rand(-260, -130) * sc, r: rand(1.5, 3) * sc, age: 0, life: rand(0.8, 1.6), seed: rand(0, TAU) });
    if (Math.random() < 0.04) this.p.push({ t: 'smoke', x, y: y - 90 * sc, vx: rand(-20, 20) * sc, vy: rand(-90, -50) * sc, r: rand(35, 60) * sc, age: 0, life: rand(1.2, 2), seed: 0 });
  }

  #steam(E, strength) {
    const { x, y, r } = this.head;
    const sc = E.h / 720;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        this.p.push({
          t: 'steam', x: x + side * r * 0.95, y: y + r * 0.1,
          vx: side * rand(140, 260) * sc * strength, vy: rand(-170, -80) * sc * strength,
          r: rand(10, 20) * sc, age: 0, life: rand(0.5, 0.9), seed: 0,
        });
      }
    }
  }

  drawOver(O, s, E) {
    const sc = E.h / 720;
    const { x: hx, y: hy, r } = this.head;
    if (s.phase === 'vanishing' || s.phase === 'appearing') {
      // steam blasts out of the ears in pulses (vanish), one long sigh (appear)
      const steamy = s.appearing ? s.el > 0.8 && s.el < 1.5 : s.el > 0.35 && s.el < BURN0;
      if (steamy && this.age >= this.nextSteam && this.p.length < MAX) {
        this.nextSteam = this.age + (s.appearing ? 0.07 : 0.22);
        this.#steam(E, s.appearing ? 0.6 : 0.7 + 0.5 * smooth(0.35, BURN0, s.el));
      }
      // embers rising off you as you heat up
      if (!s.appearing && s.el > 0.6 && s.el < BURN0 && Math.random() < 0.6) {
        const b = this.b;
        this.p.push({ t: 'ember', x: b.x + Math.random() * b.w, y: b.y + rand(0.3, 1) * b.h, vx: rand(-30, 30) * sc, vy: rand(-160, -80) * sc, r: rand(1.5, 2.5) * sc, age: 0, life: rand(0.6, 1.2), seed: rand(0, TAU) });
      }
      // a wall of flames along the burning edge (eating you, or revealing you)
      const front = s.appearing ? (s.el < 0.95 ? smooth(0.1, 0.8, s.el) * 1.08 : -1) : s.el > BURN0 - 0.05 && s.el < BURN1 + 0.1 ? smooth(BURN0, BURN1, s.el) * 1.08 : -1;
      if (front >= 0 && this.cells?.length) {
        const prog = front;
        for (let k = 0; k < 60 && this.p.length < MAX; k++) {
          const i = this.cells[(Math.random() * this.cells.length) | 0];
          if (Math.abs(this.field[i] - prog) < 0.05) this.#flame(E, ...E.cellToPx(i, true), s.appearing ? 0.8 : 1);
        }
      }
      // the anger mark on your forehead
      const mark = s.appearing ? 1 - smooth(0.6, 1.2, s.el) : smooth(0.15, 0.35, s.el) * (1 - smooth(BURN0, BURN0 + 0.3, s.el));
      if (mark > 0.01) this.#angerMark(O, hx + r * 0.6, hy - r * 0.75, r * 0.38 * (1 + 0.15 * Math.sin(this.age * 16)), mark, sc);
    }

    // particles
    O.save();
    for (const p of this.p) {
      const u = p.age / p.life;
      if (u >= 1) continue;
      if (p.t === 'fire') {
        O.globalCompositeOperation = 'lighter';
        const img = u < 0.3 ? this.sprites.hot : u < 0.65 ? this.sprites.mid : this.sprites.cool;
        const rr = p.r * (1 - u * 0.6);
        O.globalAlpha = 0.8 * (1 - smooth(0.55, 1, u));
        O.drawImage(img, p.x - rr, p.y - rr * 1.6, rr * 2, rr * 3);
      } else if (p.t === 'ember') {
        O.globalCompositeOperation = 'lighter';
        O.globalAlpha = (1 - u) * (0.6 + 0.4 * Math.sin(p.age * 30 + p.seed));
        O.fillStyle = '#ffb347';
        O.fillRect(p.x, p.y, p.r * 2, p.r * 2);
      } else {
        O.globalCompositeOperation = 'source-over';
        const img = p.t === 'steam' ? this.sprites.steam : this.sprites.smoke;
        const rr = p.r * (1 + u * (p.t === 'steam' ? 3 : 1.5));
        O.globalAlpha = (1 - u) * (p.t === 'steam' ? 0.9 : 0.8);
        O.drawImage(img, p.x - rr, p.y - rr, rr * 2, rr * 2);
      }
    }
    O.restore();
  }

  #angerMark(O, x, y, r, a, sc) {
    // the classic throbbing-vein mark: four bulging corners around a cross
    O.save();
    O.globalAlpha = a;
    O.translate(x, y);
    O.strokeStyle = '#e8121c';
    O.lineWidth = Math.max(2, r * 0.28);
    O.lineCap = 'round';
    for (let q = 0; q < 4; q++) {
      O.save();
      O.rotate(q * (Math.PI / 2));
      O.beginPath();
      O.moveTo(r * 0.18, -r * 0.95);
      O.quadraticCurveTo(r * 0.25, -r * 0.25, r * 0.95, -r * 0.18);
      O.stroke();
      O.restore();
    }
    O.restore();
  }

  update(dt) {
    this.age = (this.age || 0) + dt;
    for (let i = this.p.length - 1; i >= 0; i--) {
      const p = this.p[i];
      p.age += dt;
      if (p.t === 'fire') { p.vx += Math.sin(p.age * 9 + p.seed) * 60 * dt; p.vy -= 60 * dt; }
      if (p.t === 'ember') p.vx += Math.sin(p.age * 5 + p.seed) * 80 * dt;
      if (p.t === 'steam') { p.vx *= 0.94; p.vy *= 0.96; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.age >= p.life) this.p.splice(i, 1);
    }
  }

  busy() {
    return this.p.length > 0;
  }
}
