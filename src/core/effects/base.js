// Shared helpers for effects.
//
// Effect interface (all methods optional except visibility):
//   static id, label, vanishDur, appearDur (seconds)
//   begin(E, appearing)                    – called when a vanish/appear starts
//   visibility(vis, s, E)                  – fill vis[MASK_W*MASK_H] with 0..1 person visibility
//   onDissolve(cells, s, E)                – mask cells that just disappeared this frame (vanish only)
//   styleLayer(L, s, E)                    – tint the person layer (2D ctx, source-atop is handy)
//   drawPerson(O, layer, s, E)             – draw the person layer yourself (e.g. warps)
//   drawUnder(O, s, E) / drawOver(O, s, E) – draw before / after the person
//   update(dt, E)                          – advance particles
//   busy()                                 – true while leftovers still need drawing
// `s` = { phase, appearing, t (0..1 of this phase), el (s since phase start), dt }
// `E` = the Engine: w, h, MASK_W, MASK_H, mask, colors (RGBA of the frame at mask size),
//       settings, personBounds(), personCenter(), cellToPx(i)

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
export const rand = (a, b) => a + Math.random() * (b - a);
export const easeOutBack = (t) =>
  1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);
export const TAU = Math.PI * 2;

/** @param {{read?: boolean}} [opts] read: pixels are read back (getImageData) every frame */
export function canvas(w, h, { read = false } = {}) {
  const c = new OffscreenCanvas(w, h);
  return [
    c,
    c.getContext('2d', read ? { willReadFrequently: true } : undefined),
  ];
}

/** Smooth value noise in [0,1] on a w*h grid. */
export function valueNoise(w, h, cells = 9) {
  const gw = cells + 2,
    gh = Math.ceil(cells * (h / w)) + 2;
  const g = Float32Array.from({ length: gw * gh }, Math.random);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = (y / h) * (gh - 2),
      iy = fy | 0,
      ty = fy - iy,
      sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < w; x++) {
      const fx = (x / w) * (gw - 2),
        ix = fx | 0,
        tx = fx - ix,
        sx = tx * tx * (3 - 2 * tx);
      const a = g[iy * gw + ix],
        b = g[iy * gw + ix + 1];
      const c = g[(iy + 1) * gw + ix],
        d = g[(iy + 1) * gw + ix + 1];
      out[y * w + x] = (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
    }
  }
  return out;
}

/** Cells whose field value is below `progress` are gone. */
export function noiseDissolve(vis, field, progress, soft = 0.04) {
  for (let i = 0; i < vis.length; i++)
    vis[i] = smooth(progress - soft, progress + soft, field[i]);
}

export function uniform(vis, v) {
  vis.fill(v);
}

export function vignette(O, w, h, strength, rgb = '10,0,4') {
  if (strength <= 0.01) return;
  const g = O.createRadialGradient(
    w / 2,
    h / 2,
    h * 0.35,
    w / 2,
    h / 2,
    Math.hypot(w, h) * 0.6,
  );
  g.addColorStop(0, `rgba(${rgb},0)`);
  g.addColorStop(1, `rgba(${rgb},${Math.min(1, strength)})`);
  O.fillStyle = g;
  O.fillRect(0, 0, w, h);
}

export function tint(L, w, h, color, alpha, op = 'source-atop') {
  if (alpha <= 0.005) return;
  L.globalCompositeOperation = op;
  L.globalAlpha = alpha;
  L.fillStyle = color;
  L.fillRect(0, 0, w, h);
  L.globalAlpha = 1;
  L.globalCompositeOperation = 'source-over';
}

/**
 * Where the head is, in output pixels: the top band of the person mask.
 * @returns {{x:number, y:number, r:number}} centre and radius
 */
export function headOf(E) {
  const m = E.mask, W = E.MASK_W, H = E.MASK_H;
  const kx = E.w / W, ky = E.h / H;
  let top = -1;
  if (m) {
    for (let y = 0; y < H && top < 0; y++) {
      let n = 0;
      for (let x = 0; x < W; x++) if (m[y * W + x] > 0.5) n++;
      if (n >= 3) top = y;
    }
  }
  if (top < 0) return { x: E.w / 2, y: E.h * 0.3, r: E.h * 0.12 };
  // the head is the top ~20% of the frame below the top of the person
  const band = Math.round(H * 0.2);
  let sx = 0, n = 0, x0 = W, x1 = -1;
  for (let y = top; y < Math.min(H, top + band); y++) {
    for (let x = 0; x < W; x++) {
      if (m[y * W + x] > 0.5) { sx += x; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; }
    }
  }
  const cx = n ? (sx / n) * kx : E.w / 2;
  const r = Math.max(E.h * 0.07, Math.min(E.h * 0.2, ((x1 - x0) / 2) * kx * 0.85));
  return { x: cx, y: top * ky + r, r };
}
