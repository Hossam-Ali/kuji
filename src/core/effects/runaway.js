// Run away: a little crouch, then you sprint off into the distance, bobbing with
// each stride and kicking up dust, getting smaller and smaller until you're gone.
// Coming back, you run back in from the distance and grow to full size.
import { rand, smooth, uniform, canvas } from './base.js';

const CROUCH = 0.22; // s of wind-up before you run
const STEPS_PER_S = 7;

export class RunAwayEffect {
  static id = 'runAway';
  static label = 'Run Away';
  static vanishDur = 2.3;
  static appearDur = 1.8;

  constructor() {
    this.puffs = [];
  }

  begin(E, appearing) {
    this.appearing = appearing;
    const b = E.personBounds();
    this.b = b;
    // run towards a point on the "horizon", a bit to one side
    const side = Math.random() < 0.5 ? -1 : 1;
    this.vx = b.cx + (E.w / 2 - b.cx) * 0.5 + side * rand(0.06, 0.14) * E.w;
    this.vy = E.h * rand(0.38, 0.44);
    // the person's feet (or the bottom of the body when the frame cuts it off)
    this.footX = b.cx;
    this.footY = Math.min(E.h, b.y + b.h);
    this.nextPuff = 0;
    this.age = 0;
    // fade the bottom edge when the frame cuts you off, so a shrinking bust doesn't end in a hard line
    this.cut = b.y + b.h > E.h * 0.95;
    if (!this.tmp || this.tmp.width !== E.w || this.tmp.height !== E.h) [this.tmp, this.tmpCtx] = canvas(E.w, E.h);
  }

  /** Distance travelled 0..1 for this frame (0 = where you stand). */
  progress(s) {
    if (s.phase === 'hidden') return 1;
    if (s.phase === 'idle') return 0;
    if (!s.appearing) return Math.min(1, Math.max(0, (s.el - CROUCH) / (RunAwayEffect.vanishDur - CROUCH)) ** 0.9);
    return 1 - smooth(0, 1, Math.min(1, s.el / (RunAwayEffect.appearDur * 0.92)));
  }

  /** Perspective: size falls off with distance. */
  scaleAt(p) {
    return 1 / (1 + 9 * Math.pow(p, 1.6));
  }

  visibility(vis, s) {
    uniform(vis, s.phase === 'hidden' ? 0 : 1);
  }

  drawPerson(O, layer, s, E) {
    const p = this.progress(s);
    const k = this.scaleAt(p);
    let src = layer;
    if (this.cut && p > 0.02) {
      const T = this.tmpCtx;
      T.globalCompositeOperation = 'copy';
      T.drawImage(layer, 0, 0);
      T.globalCompositeOperation = 'destination-out';
      const g = T.createLinearGradient(0, E.h * 0.78, 0, E.h);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(0,0,0,${Math.min(1, p * 6)})`);
      T.fillStyle = g;
      T.fillRect(0, E.h * 0.78, E.w, E.h * 0.22);
      T.globalCompositeOperation = 'source-over';
      src = this.tmp;
    }
    // the feet travel from where you stand to the vanishing point
    const fx = this.footX + (this.vx - this.footX) * (1 - k) / (1 - this.scaleAt(1));
    const fy = this.footY + (this.vy - this.footY) * (1 - k) / (1 - this.scaleAt(1));
    // stride: a bounce and a sway, smaller the further away you are
    const running = s.phase !== 'idle' && (s.appearing || s.el > CROUCH);
    const ph = this.age * STEPS_PER_S * Math.PI;
    const bob = running ? Math.abs(Math.sin(ph)) * 0.035 * E.h * k * Math.min(1, p * 8 + 0.3) : 0;
    const tilt = running ? Math.sin(ph) * 0.05 * Math.min(1, p * 6 + 0.2) : 0;
    // crouch before the dash: squash down, then spring
    let sx = 1, sy = 1;
    if (!s.appearing && s.phase === 'vanishing' && s.el < CROUCH + 0.12) {
      const c = Math.sin(Math.min(1, s.el / (CROUCH + 0.12)) * Math.PI);
      sx = 1 + 0.05 * c;
      sy = 1 - 0.07 * c;
    }
    const fade = s.appearing ? smooth(0, 0.12, s.t) : 1 - smooth(0.88, 1, s.t);
    O.save();
    O.globalAlpha = fade;
    O.translate(fx, fy - bob);
    O.rotate(tilt);
    O.scale(k * sx, k * sy);
    O.translate(-this.footX, -this.footY);
    O.drawImage(src, 0, 0);
    O.restore();
    this.feet = { x: fx, y: fy, k, running };
  }

  drawOver(O, s, E) {
    // dust kicked up at your feet
    if (this.feet?.running && s.phase !== 'idle' && s.phase !== 'hidden' && this.age >= this.nextPuff && this.feet.k > 0.08) {
      this.nextPuff = this.age + 1 / STEPS_PER_S;
      const { x, y, k } = this.feet;
      const w = this.b.w * k;
      for (let i = 0; i < 3; i++) {
        this.puffs.push({
          x: x + rand(-0.3, 0.3) * w, y: y - rand(0, 0.05) * E.h * k,
          r: rand(0.04, 0.08) * E.h * k + 4, vx: rand(-40, 40) * k, vy: rand(-30, -8) * k,
          age: 0, life: rand(0.5, 0.9),
        });
      }
    }
    O.save();
    for (const q of this.puffs) {
      const u = q.age / q.life;
      if (u >= 1) continue;
      const r = q.r * (0.6 + u * 1.2);
      const g = O.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
      g.addColorStop(0, `rgba(196,180,156,${0.45 * (1 - u)})`);
      g.addColorStop(1, 'rgba(196,180,156,0)');
      O.fillStyle = g;
      O.beginPath();
      O.arc(q.x, q.y, r, 0, Math.PI * 2);
      O.fill();
    }
    O.restore();
  }

  update(dt) {
    this.age = (this.age || 0) + dt;
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const q = this.puffs[i];
      q.age += dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      if (q.age >= q.life) this.puffs.splice(i, 1);
    }
  }

  busy() {
    return this.puffs.length > 0;
  }
}
