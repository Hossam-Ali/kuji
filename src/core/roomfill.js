// Fills the parts of the room the camera has never seen (where you were standing)
// with real texture from beside them, instead of a flat smear.
//
// Inside a hole each pixel is copied from the room to its left or right, using one
// fixed offset per hole so vertical structure (curtain folds, door frames, shelves)
// stays straight. Near the edge of the hole the copy fades into a mirror image of
// the pixels just outside it, so there is no visible outline where you stood.
// Pure pixel code: no DOM, so it runs in a page, a worker or Node.

/** Reflect v into [lo, hi) like a mirror at each end (continuous, never jumps). */
function fold(v, lo, hi) {
  const n = hi - lo,
    p = 2 * n;
  let t = (v - lo) % p;
  if (t < 0) t += p;
  return lo + (t < n ? t : p - 1 - t);
}

const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * @param {Uint8ClampedArray} src RGBA of the learned room, w*h
 * @param {number} w
 * @param {number} h
 * @param {Uint8Array} known 1 where the real room has been seen, on a gw*gh grid
 * @param {number} gw
 * @param {number} gh
 * @returns {Uint8ClampedArray|null} RGBA fill (alpha = how much of the hole), or null if nothing to fill
 */
export function fillRoom(src, w, h, known, gw, gh) {
  // 1. Soft "unknown" field on the grid (3x3 box blur), sampled bilinearly at full res.
  const u = new Float32Array(gw * gh);
  let holes = 0;
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      let s = 0,
        n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= gh) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= gw) continue;
          s += known[yy * gw + xx] ? 0 : 1;
          n++;
        }
      }
      u[y * gw + x] = s / n;
      if (!known[y * gw + x]) holes++;
    }
  }
  if (!holes) return null;

  const N = w * h;
  const b = new Float32Array(N); // > 0: not a trustworthy source pixel
  const gx0 = new Int32Array(w),
    gx1 = new Int32Array(w),
    fxs = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const g = Math.min(gw - 1, Math.max(0, ((x + 0.5) * gw) / w - 0.5));
    gx0[x] = g | 0;
    gx1[x] = Math.min(gw - 1, gx0[x] + 1);
    fxs[x] = g - gx0[x];
  }
  for (let y = 0; y < h; y++) {
    const g = Math.min(gh - 1, Math.max(0, ((y + 0.5) * gh) / h - 0.5));
    const y0 = (g | 0) * gw,
      y1 = Math.min(gh - 1, (g | 0) + 1) * gw,
      fy = g - (g | 0);
    for (let x = 0; x < w; x++) {
      const a = u[y0 + gx0[x]] + (u[y0 + gx1[x]] - u[y0 + gx0[x]]) * fxs[x];
      const c = u[y1 + gx0[x]] + (u[y1 + gx1[x]] - u[y1 + gx0[x]]) * fxs[x];
      b[y * w + x] = a + (c - a) * fy;
    }
  }

  // 2. Connected holes on the grid -> one copy offset per hole.
  const lab = new Int32Array(gw * gh);
  const comps = [null];
  const queue = new Int32Array(gw * gh);
  for (let i = 0; i < gw * gh; i++) {
    if (known[i] || lab[i]) continue;
    const id = comps.length;
    let x0 = gw,
      x1 = -1,
      y0 = gh,
      y1 = -1,
      qh = 0,
      qt = 0;
    queue[qt++] = i;
    lab[i] = id;
    while (qh < qt) {
      const j = queue[qh++],
        x = j % gw,
        y = (j / gw) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && !known[j - 1] && !lab[j - 1]) {
        lab[j - 1] = id;
        queue[qt++] = j - 1;
      }
      if (x < gw - 1 && !known[j + 1] && !lab[j + 1]) {
        lab[j + 1] = id;
        queue[qt++] = j + 1;
      }
      if (y > 0 && !known[j - gw] && !lab[j - gw]) {
        lab[j - gw] = id;
        queue[qt++] = j - gw;
      }
      if (y < gh - 1 && !known[j + gw] && !lab[j + gw]) {
        lab[j + gw] = id;
        queue[qt++] = j + gw;
      }
    }
    const kx = w / gw,
      ky = h / gh,
      pad = 2;
    const px0 = Math.max(0, (x0 - pad) * kx),
      px1 = Math.min(w, (x1 + 1 + pad) * kx);
    const py0 = Math.max(0, (y0 - pad) * ky);
    const mid = (px0 + px1) / 2,
      m = 4;
    comps.push({
      mid,
      x0: Math.floor(px0),
      x1: Math.ceil(px1),
      seam: Math.max(10, (px1 - px0) * 0.06),
      dl: Math.ceil(mid - px0 + m), // left half copies from this far left
      dr: Math.ceil(px1 - mid + m), // right half copies from this far right
      du: Math.ceil(h - py0 + m),
    });
  }
  // grow labels by 2 cells so the feathered rim of a hole finds its hole
  let labD = lab;
  for (let pass = 0; pass < 2; pass++) {
    const nx = new Int32Array(labD);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        if (labD[i]) continue;
        nx[i] =
          (x > 0 && labD[i - 1]) ||
          (x < gw - 1 && labD[i + 1]) ||
          (y > 0 && labD[i - gw]) ||
          (y < gh - 1 && labD[i + gw]) ||
          0;
      }
    }
    labD = nx;
  }

  // 3. Distance to the top / bottom edge of each vertical run of hole pixels.
  const BIG = 30000;
  const dTop = new Int16Array(N),
    dBot = new Int16Array(N);
  for (let x = 0; x < w; x++) {
    let run = BIG;
    for (let y = 0; y < h; y++) {
      const i = y * w + x;
      if (b[i] > 0) {
        if (y > 0 && b[i - w] === 0) run = 0;
        else if (run !== BIG) run++;
        dTop[i] = run;
      } else run = BIG;
    }
    run = BIG;
    for (let y = h - 1; y >= 0; y--) {
      const i = y * w + x;
      if (b[i] > 0) {
        if (y < h - 1 && b[i + w] === 0) run = 0;
        else if (run !== BIG) run++;
        dBot[i] = run;
      } else run = BIG;
    }
  }

  // 4. Local lighting of the trustworthy room: per-cell average of valid pixels,
  // box-blurred (normalized), sampled bilinearly. Copies are shifted to the
  // lighting interpolated across each row of the hole, so a patch copied from a
  // darker corner doesn't look like a shadow where you stood.
  const LR = 3;
  const sum = [
    new Float32Array(gw * gh),
    new Float32Array(gw * gh),
    new Float32Array(gw * gh),
    new Float32Array(gw * gh),
  ];
  {
    const cw = w / gw,
      ch = h / gh;
    for (let y = 0; y < h; y += 2) {
      const cy = Math.min(gh - 1, (y / ch) | 0);
      for (let x = 0; x < w; x += 2) {
        const i = y * w + x;
        if (b[i] !== 0) continue;
        const c = cy * gw + Math.min(gw - 1, (x / cw) | 0),
          I = i * 4;
        sum[0][c] += src[I];
        sum[1][c] += src[I + 1];
        sum[2][c] += src[I + 2];
        sum[3][c]++;
      }
    }
    const tmp = new Float32Array(gw * gh);
    for (const arr of sum) {
      for (let y = 0; y < gh; y++) {
        for (let x = 0; x < gw; x++) {
          let v = 0;
          for (
            let k = Math.max(0, x - LR), e = Math.min(gw - 1, x + LR);
            k <= e;
            k++
          )
            v += arr[y * gw + k];
          tmp[y * gw + x] = v;
        }
      }
      for (let x = 0; x < gw; x++) {
        for (let y = 0; y < gh; y++) {
          let v = 0;
          for (
            let k = Math.max(0, y - LR), e = Math.min(gh - 1, y + LR);
            k <= e;
            k++
          )
            v += tmp[k * gw + x];
          arr[y * gw + x] = v;
        }
      }
    }
  }
  const S0 = sum[0],
    S1 = sum[1],
    S2 = sum[2],
    S3 = sum[3];
  const light = (x, y, o) => {
    const g1 = Math.min(gw - 1, Math.max(0, ((x + 0.5) * gw) / w - 0.5));
    const g2 = Math.min(gh - 1, Math.max(0, ((y + 0.5) * gh) / h - 0.5));
    const xa = g1 | 0,
      ya = g2 | 0,
      xb = xa + 1 < gw ? xa + 1 : xa,
      yb = ya + 1 < gh ? ya + 1 : ya;
    const fx = g1 - xa,
      fy = g2 - ya;
    const w00 = (1 - fx) * (1 - fy),
      w10 = fx * (1 - fy),
      w01 = (1 - fx) * fy,
      w11 = fx * fy;
    const c00 = ya * gw + xa,
      c10 = ya * gw + xb,
      c01 = yb * gw + xa,
      c11 = yb * gw + xb;
    const n = S3[c00] * w00 + S3[c10] * w10 + S3[c01] * w01 + S3[c11] * w11;
    if (n < 1e-3) return false;
    o[0] = (S0[c00] * w00 + S0[c10] * w10 + S0[c01] * w01 + S0[c11] * w11) / n;
    o[1] = (S1[c00] * w00 + S1[c10] * w10 + S1[c01] * w01 + S1[c11] * w11) / n;
    o[2] = (S2[c00] * w00 + S2[c10] * w10 + S2[c01] * w01 + S2[c11] * w11) / n;
    return true;
  };
  const La = [0, 0, 0],
    Le = [0, 0, 0],
    Lt = [0, 0, 0],
    Ls = [0, 0, 0];
  const MAXC = 60;

  const out = new Uint8ClampedArray(N * 4);
  const F = Math.max(12, w * 0.03); // width of the mirror blend at the hole's edge
  const ok = (j) => j >= 0 && b[j] === 0;
  const kx = gw / w,
    ky = gh / h;
  // fallback colour: average of valid pixels
  let ar = 0,
    ag = 0,
    ab = 0,
    an = 0;
  for (let i = 0; i < N; i += 7)
    if (b[i] === 0) {
      ar += src[i * 4];
      ag += src[i * 4 + 1];
      ab += src[i * 4 + 2];
      an++;
    }
  const fb = an ? [ar / an, ag / an, ab / an] : [110, 110, 110];

  for (let y = 0; y < h; y++) {
    const row = y * w;
    let x = 0;
    while (x < w) {
      if (b[row + x] === 0) {
        x++;
        continue;
      }
      const a = x;
      while (x < w && b[row + x] > 0) x++;
      const e = x; // run [a, e)
      const hasA = a > 0 && light(a - 1, y, La),
        hasE = e < w && light(e, y, Le);
      for (let px = a; px < e; px++) {
        const i = row + px;
        const comp =
          comps[labD[((y * ky) | 0) * gw + ((px * kx) | 0)]] || comps[1];
        let r, g, bl;
        // target lighting: interpolated along the row between the hole's two edges
        let haveT = true;
        if (hasA && hasE) {
          const f = (px - a + 0.5) / (e - a);
          for (let c = 0; c < 3; c++) Lt[c] = La[c] + (Le[c] - La[c]) * f;
        } else if (hasA) {
          Lt[0] = La[0];
          Lt[1] = La[1];
          Lt[2] = La[2];
        } else if (hasE) {
          Lt[0] = Le[0];
          Lt[1] = Le[1];
          Lt[2] = Le[2];
        } else haveT = false;

        // translated copy from each side (folded back at the frame edge so it never
        // runs out of room), blended across a soft seam in the middle of the hole
        let jl = -1,
          jr = -1;
        if (comp) {
          if (comp.x0 >= 8) {
            const sx = fold(px - comp.dl, 0, comp.x0);
            if (ok(row + sx)) jl = row + sx;
          }
          if (w - comp.x1 >= 8) {
            const sx = fold(px + comp.dr, comp.x1, w);
            if (ok(row + sx)) jr = row + sx;
          }
        }
        let t = comp
          ? smooth(comp.mid - comp.seam, comp.mid + comp.seam, px)
          : 0.5;
        if (jl < 0) t = 1;
        if (jr < 0) t = 0;
        if (jl >= 0 || jr >= 0) {
          r = 0;
          g = 0;
          bl = 0;
          for (let side = 0; side < 2; side++) {
            const j = side ? jr : jl,
              wt = side ? t : 1 - t;
            if (j < 0 || wt <= 0) continue;
            const J = j * 4;
            let cr = 0,
              cg = 0,
              cb = 0;
            if (haveT && light(j - row, y, Ls)) {
              cr = Math.max(-MAXC, Math.min(MAXC, Lt[0] - Ls[0]));
              cg = Math.max(-MAXC, Math.min(MAXC, Lt[1] - Ls[1]));
              cb = Math.max(-MAXC, Math.min(MAXC, Lt[2] - Ls[2]));
            }
            r += (src[J] + cr) * wt;
            g += (src[J + 1] + cg) * wt;
            bl += (src[J + 2] + cb) * wt;
          }
        } else if (haveT) {
          r = Lt[0];
          g = Lt[1];
          bl = Lt[2];
        } else {
          // nothing beside it: copy from above, else a plain average
          let ju = -1;
          if (comp)
            for (let k = 1; k <= 2 && ju < 0; k++) {
              const sy = y - k * comp.du;
              if (sy >= 0 && ok(sy * w + px)) ju = sy * w + px;
            }
          if (ju >= 0) {
            r = src[ju * 4];
            g = src[ju * 4 + 1];
            bl = src[ju * 4 + 2];
          } else [r, g, bl] = fb;
        }

        // mirror the pixels just outside the nearest edge, fading into the copy
        const dl = a > 0 ? px - a : BIG,
          dr = e < w ? e - 1 - px : BIG;
        const dt = dTop[i],
          db = dBot[i];
        const d = Math.min(dl, dr, dt, db);
        if (d < F) {
          let j = -1;
          if (d === dl) j = row + (2 * a - 1 - px);
          else if (d === dr) j = row + (2 * e - 1 - px);
          else if (d === dt) {
            const sy = y - 2 * dt - 1;
            if (sy >= 0) j = sy * w + px;
          } else {
            const sy = y + 2 * db + 1;
            if (sy < h) j = sy * w + px;
          }
          if (j >= 0 && j < N && ok(j)) {
            const k = 1 - smooth(0, F, d),
              J = j * 4;
            r += (src[J] - r) * k;
            g += (src[J + 1] - g) * k;
            bl += (src[J + 2] - bl) * k;
          }
        }
        const O = i * 4;
        out[O] = r;
        out[O + 1] = g;
        out[O + 2] = bl;
        out[O + 3] = 255 * smooth(0.06, 0.4, b[i]);
      }
    }
  }
  return out;
}
