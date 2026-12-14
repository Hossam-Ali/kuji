// Procedural crow + feather particles, drawn with Canvas 2D paths (no image assets).

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);

/**
 * Draw one crow. Local space: beak points to +x, body length ~2 units.
 * @param {number} flap -1..1 wing position
 */
export function drawCrow(
  ctx,
  x,
  y,
  size,
  heading,
  flap,
  alpha = 1,
  eye = false,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  // Flip vertically when flying left so the crow is never upside-down.
  if (Math.cos(heading) < 0) ctx.scale(1, -1);
  ctx.scale(size, size);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#07060a';

  // Far wing (drawn first, a bit shorter)
  wing(ctx, flap * 0.75 - 0.15, 0.8);

  // Tail
  ctx.beginPath();
  ctx.moveTo(-0.7, -0.08);
  ctx.lineTo(-1.55, -0.32);
  ctx.lineTo(-1.45, -0.08);
  ctx.lineTo(-1.62, 0.04);
  ctx.lineTo(-1.42, 0.16);
  ctx.lineTo(-1.5, 0.36);
  ctx.lineTo(-0.7, 0.12);
  ctx.closePath();
  ctx.fill();

  // Body
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.95, 0.32, 0, 0, TAU);
  ctx.fill();

  // Head
  ctx.beginPath();
  ctx.arc(0.92, -0.1, 0.27, 0, TAU);
  ctx.fill();

  // Beak
  ctx.beginPath();
  ctx.moveTo(1.1, -0.2);
  ctx.quadraticCurveTo(1.45, -0.12, 1.58, 0.0);
  ctx.lineTo(1.12, 0.04);
  ctx.closePath();
  ctx.fill();

  if (eye) {
    ctx.fillStyle = '#c4141c';
    ctx.beginPath();
    ctx.arc(1.0, -0.15, 0.055, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#07060a';
  }

  // Near wing
  wing(ctx, flap, 1);

  ctx.restore();
}

function wing(ctx, flap, len) {
  // Wing rooted at the shoulder, sweeping back; flap moves the tip up/down.
  const tipY = -flap * 1.9 * len;
  const tipX = -0.55 * len - Math.abs(flap) * 0.25;
  ctx.beginPath();
  ctx.moveTo(0.35, -0.05);
  ctx.quadraticCurveTo(0.2, tipY * 0.6, tipX, tipY);
  // ragged primary feathers along the trailing edge
  const n = 5;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const bx = tipX + (-0.35 - tipX) * t;
    const by = tipY + (0.05 - tipY) * t;
    const nx = -(by - tipY) * 0.0 + (flap >= 0 ? 0.12 : -0.12);
    ctx.lineTo(bx - 0.12, by + nx * (1 - t) * 1.6);
    ctx.lineTo(bx, by);
  }
  ctx.lineTo(-0.2, 0.05);
  ctx.closePath();
  ctx.fill();
}

export function drawFeather(ctx, x, y, size, rot, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(size, size);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#0a090e';
  ctx.beginPath();
  ctx.moveTo(-1, 0);
  ctx.quadraticCurveTo(-0.2, -0.42, 1, -0.05);
  ctx.quadraticCurveTo(-0.1, 0.36, -1, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,50,70,0.6)';
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  ctx.moveTo(-1.15, 0.02);
  ctx.lineTo(0.9, -0.04);
  ctx.stroke();
  ctx.restore();
}

/** A flock of crows and drifting feathers. Units are output pixels, time in seconds. */
export class Flock {
  constructor() {
    this.crows = [];
    this.feathers = [];
    this.redEyes = true;
  }

  get alive() {
    return this.crows.length + this.feathers.length;
  }

  clear() {
    this.crows.length = 0;
    this.feathers.length = 0;
  }

  /** Crow bursting out of the body, flying away from `center`. */
  spawnFleeing(x, y, center, h) {
    const away = Math.atan2(y - center.y, x - center.x);
    const dir = away * 0.55 + (-Math.PI / 2) * 0.45 + rand(-0.6, 0.6); // biased upward
    const speed = rand(0.25, 0.55) * h;
    this.crows.push({
      x,
      y,
      vx: Math.cos(dir) * speed,
      vy: Math.sin(dir) * speed,
      ax: 0,
      ay: -0.12 * h,
      size: rand(0.018, 0.034) * h,
      grow: Math.random() < 0.22 ? rand(1.2, 2.4) : rand(0, 0.25), // some fly toward the camera
      phase: rand(0, TAU),
      flapHz: rand(5, 8),
      age: 0,
      life: rand(1.6, 2.6),
      eye: this.redEyes && Math.random() < 0.12,
      mode: 'flee',
    });
  }

  /** Crow flying in from off-screen to land at (tx, ty). */
  spawnGathering(tx, ty, w, h, delay) {
    const side = Math.floor(Math.random() * 3); // left, right, top
    const x = side === 0 ? -0.08 * w : side === 1 ? 1.08 * w : rand(0, w);
    const y = side === 2 ? -0.1 * h : rand(-0.1 * h, 0.7 * h);
    this.crows.push({
      x,
      y,
      sx: x,
      sy: y,
      tx,
      ty,
      cx: (x + tx) / 2 + rand(-0.25, 0.25) * w,
      cy: Math.min(y, ty) - rand(0.05, 0.3) * h,
      size: rand(0.02, 0.034) * h,
      phase: rand(0, TAU),
      flapHz: rand(6, 9),
      age: -delay,
      life: rand(0.75, 1.05),
      eye: this.redEyes && Math.random() < 0.12,
      mode: 'gather',
    });
  }

  spawnFeather(x, y, h) {
    this.feathers.push({
      x,
      y,
      vx: rand(-0.08, 0.08) * h,
      vy: rand(-0.12, 0.02) * h,
      size: rand(0.006, 0.013) * h,
      rot: rand(0, TAU),
      spin: rand(-3, 3),
      sway: rand(0, TAU),
      age: 0,
      life: rand(1.8, 3.4),
    });
  }

  update(dt, w, h) {
    for (let i = this.crows.length - 1; i >= 0; i--) {
      const c = this.crows[i];
      c.age += dt;
      if (c.mode === 'flee') {
        c.vx += c.ax * dt;
        c.vy += c.ay * dt;
        c.vx *= 1 + 0.9 * dt; // accelerate as they take off
        c.vy *= 1 + 0.9 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        const off =
          c.x < -0.2 * w || c.x > 1.2 * w || c.y < -0.25 * h || c.y > 1.2 * h;
        if (c.age > c.life || off) this.crows.splice(i, 1);
      } else if (c.age > c.life) {
        this.crows.splice(i, 1);
      }
    }
    for (let i = this.feathers.length - 1; i >= 0; i--) {
      const f = this.feathers[i];
      f.age += dt;
      f.vy += 0.05 * h * dt; // gentle gravity
      f.vx *= 1 - 0.6 * dt;
      f.vy *= 1 - 0.9 * dt;
      f.x += (f.vx + Math.sin(f.age * 3 + f.sway) * 0.03 * h) * dt;
      f.y += f.vy * dt;
      f.rot += f.spin * dt;
      if (f.age > f.life) this.feathers.splice(i, 1);
    }
  }

  draw(ctx) {
    for (const f of this.feathers) {
      const a = Math.min(1, (f.life - f.age) / 0.6);
      drawFeather(ctx, f.x, f.y, f.size, f.rot, a * 0.95);
    }
    for (const c of this.crows) {
      if (c.age < 0) continue;
      const flap = Math.sin(c.age * c.flapHz * TAU + c.phase);
      if (c.mode === 'flee') {
        const t = c.age / c.life;
        const size = c.size * (1 + c.grow * t * t);
        const alpha =
          t > 0.75 ? Math.max(0, (1 - t) / 0.25) : Math.min(1, c.age / 0.12);
        drawCrow(
          ctx,
          c.x,
          c.y,
          size,
          Math.atan2(c.vy, c.vx),
          flap,
          alpha,
          c.eye,
        );
      } else {
        // quadratic bezier from start to target; shrink and fade on arrival
        const t = Math.min(1, c.age / c.life);
        const e = t * t * (3 - 2 * t);
        const u = 1 - e;
        const x = u * u * c.sx + 2 * u * e * c.cx + e * e * c.tx;
        const y = u * u * c.sy + 2 * u * e * c.cy + e * e * c.ty;
        const dx = 2 * u * (c.cx - c.sx) + 2 * e * (c.tx - c.cx);
        const dy = 2 * u * (c.cy - c.sy) + 2 * e * (c.ty - c.cy);
        const size = c.size * (t > 0.8 ? 1 - (t - 0.8) * 3.5 : 1);
        drawCrow(
          ctx,
          x,
          y,
          Math.max(0.1, size),
          Math.atan2(dy, dx),
          flap,
          1,
          c.eye,
        );
      }
    }
  }
}
