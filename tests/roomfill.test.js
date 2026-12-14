import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillRoom } from '../src/core/roomfill.js';

// A "curtain": vertical stripes, 16 px period, with a person-shaped hole in the middle.
const W = 320,
  H = 180,
  GW = 64,
  GH = 36;
function scene() {
  const src = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = x % 16 < 8 ? 60 : 200,
        i = (y * W + x) * 4;
      src[i] = v;
      src[i + 1] = v;
      src[i + 2] = v;
      src[i + 3] = 255;
    }
  const known = new Uint8Array(GW * GH).fill(1);
  for (let y = 8; y < GH; y++)
    for (let x = 24; x < 40; x++) known[y * GW + x] = 0;
  return { src, known };
}

test('nothing to fill when the whole room is known', () => {
  const { src } = scene();
  assert.equal(
    fillRoom(src, W, H, new Uint8Array(GW * GH).fill(1), GW, GH),
    null,
  );
});

test('hole is filled with texture, not a flat smear, and stripes stay straight', () => {
  const { src, known } = scene();
  const out = fillRoom(src, W, H, known, GW, GH);
  // inside the hole: x 125..195, y 60..175
  let min = 255,
    max = 0,
    colDrift = 0,
    n = 0;
  for (let x = 125; x < 195; x++) {
    let first = -1;
    for (let y = 60; y < 175; y++) {
      const i = (y * W + x) * 4;
      assert.equal(out[i + 3], 255, 'hole fully covered');
      const v = out[i];
      min = Math.min(min, v);
      max = Math.max(max, v);
      if (first < 0) first = v;
      else {
        colDrift += Math.abs(v - first);
        n++;
      }
    }
  }
  assert.ok(max - min > 100, `stripes survive (contrast ${max - min})`);
  assert.ok(
    colDrift / n < 12,
    `each column stays the same top to bottom (drift ${(colDrift / n).toFixed(1)})`,
  );
});

test('known room is left untouched', () => {
  const { src, known } = scene();
  const out = fillRoom(src, W, H, known, GW, GH);
  assert.equal(out[(10 * W + 10) * 4 + 3], 0);
  assert.equal(out[(170 * W + 300) * 4 + 3], 0);
});
