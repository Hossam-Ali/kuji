import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifySeal, SealTracker } from '../src/core/seals.js';

// Build a synthetic upright right hand (pixel coords, y down).
// ext: which of [index, middle, ring, pinky] are extended; thumbOut; spread = gap between index & middle
function hand({
  ext = [1, 1, 1, 1],
  thumbOut = true,
  spread = 0,
  ox = 300,
  oy = 400,
  s = 100,
} = {}) {
  const P = (x, y) => ({ x: ox + x * s, y: oy - y * s });
  const lm = new Array(21);
  lm[0] = P(0, 0);
  const bases = [-0.35, -0.1, 0.15, 0.38]; // MCP x for index..pinky
  const mcpY = [0.95, 1.0, 0.95, 0.85];
  bases.forEach((bx, f) => {
    const i = 5 + f * 4;
    let tipShift = 0;
    if (f === 0) tipShift = -spread / 2;
    if (f === 1) tipShift = spread / 2;
    lm[i] = P(bx, mcpY[f]);
    if (ext[f]) {
      lm[i + 1] = P(bx + tipShift * 0.4, mcpY[f] + 0.4);
      lm[i + 2] = P(bx + tipShift * 0.7, mcpY[f] + 0.7);
      lm[i + 3] = P(bx + tipShift, mcpY[f] + 0.95);
    } else {
      // curled: finger folds back toward the palm
      lm[i + 1] = P(bx, mcpY[f] + 0.3);
      lm[i + 2] = P(bx, mcpY[f] + 0.05);
      lm[i + 3] = P(bx, mcpY[f] - 0.15);
    }
  });
  if (ext[0] && ext[1] && !spread) {
    // pressed together: pull the two tips to the middle
    for (const k of [7, 8, 11, 12]) lm[k] = { x: ox - 0.22 * s, y: lm[k].y };
  }
  lm[1] = P(-0.3, 0.25);
  lm[2] = P(-0.5, 0.45);
  lm[3] = thumbOut ? P(-0.75, 0.6) : P(-0.35, 0.6);
  lm[4] = thumbOut ? P(-1.0, 0.75) : P(-0.15, 0.7);
  return lm;
}

test('one-hand seal: index + middle together, others curled', () => {
  assert.equal(
    classifySeal([hand({ ext: [1, 1, 0, 0], thumbOut: false })]),
    'twoFinger',
  );
});

test('V sign when the two fingers are spread', () => {
  assert.equal(
    classifySeal([hand({ ext: [1, 1, 0, 0], thumbOut: false, spread: 0.9 })]),
    'vSign',
  );
});

test('open palm', () => {
  assert.equal(
    classifySeal([hand({ ext: [1, 1, 1, 1], spread: 0.5 })]),
    'openPalm',
  );
});

test('fist', () => {
  assert.equal(
    classifySeal([hand({ ext: [0, 0, 0, 0], thumbOut: false })]),
    'fist',
  );
});

test('horns: index + pinky', () => {
  assert.equal(
    classifySeal([hand({ ext: [1, 0, 0, 1], thumbOut: false })]),
    'horns',
  );
});

test('point: index only', () => {
  assert.equal(
    classifySeal([hand({ ext: [1, 0, 0, 0], thumbOut: false })]),
    'point',
  );
});

test('three fingers: index + middle + ring, pinky curled', () => {
  assert.equal(
    classifySeal([hand({ ext: [1, 1, 1, 0], thumbOut: false, spread: 0.3 })]),
    'threeFingers',
  );
});

test('thumbs up: thumb raised, fingers curled', () => {
  const lm = hand({ ext: [0, 0, 0, 0], thumbOut: true });
  // raise the thumb above the knuckles
  lm[2] = { x: lm[2].x, y: lm[0].y - 60 };
  lm[3] = { x: lm[3].x, y: lm[0].y - 125 };
  lm[4] = { x: lm[4].x, y: lm[0].y - 170 };
  assert.equal(classifySeal([lm]), 'thumbsUp');
});

test('every seal works with one hand', async () => {
  const { SEALS } = await import('../src/core/seals.js');
  const oneHand = {
    twoFinger: hand({ ext: [1, 1, 0, 0], thumbOut: false }),
    vSign: hand({ ext: [1, 1, 0, 0], thumbOut: false, spread: 0.9 }),
    fist: hand({ ext: [0, 0, 0, 0], thumbOut: false }),
    horns: hand({ ext: [1, 0, 0, 1], thumbOut: false }),
    point: hand({ ext: [1, 0, 0, 0], thumbOut: false }),
    threeFingers: hand({ ext: [1, 1, 1, 0], thumbOut: false, spread: 0.3 }),
    openPalm: hand({ ext: [1, 1, 1, 1], spread: 0.5 }),
    thumbsUp: (() => {
      const lm = hand({ ext: [0, 0, 0, 0], thumbOut: true });
      lm[2] = { x: lm[2].x, y: lm[0].y - 60 };
      lm[3] = { x: lm[3].x, y: lm[0].y - 125 };
      lm[4] = { x: lm[4].x, y: lm[0].y - 170 };
      return lm;
    })(),
  };
  for (const seal of Object.keys(SEALS)) {
    assert.ok(oneHand[seal], `${seal} has a one-hand pose`);
    assert.equal(classifySeal([oneHand[seal]]), seal);
  }
});

test('fist with one finger half-open', () => {
  const lm = hand({ ext: [0, 0, 0, 0], thumbOut: false });
  lm[20] = { x: lm[20].x, y: lm[18].y - 10 }; // pinky tip a bit loose
  assert.equal(classifySeal([lm]), 'fist');
});

test('no hands -> null', () => {
  assert.equal(classifySeal([]), null);
});

test('tracker fires once after the hold time, then needs a release', () => {
  const t = new SealTracker({ holdMs: 400, releaseMs: 300, cooldownMs: 0 });
  let fired = [];
  for (let ms = 0; ms <= 1000; ms += 33) {
    const r = t.update('twoFinger', ms);
    if (r.fired) fired.push([r.fired, ms]);
  }
  assert.equal(fired.length, 1);
  assert.ok(fired[0][1] >= 400 && fired[0][1] < 450);
  for (let ms = 1033; ms <= 1500; ms += 33) t.update(null, ms); // release
  for (let ms = 1533; ms <= 2100; ms += 33) {
    const r = t.update('twoFinger', ms);
    if (r.fired) fired.push([r.fired, ms]);
  }
  assert.equal(fired.length, 2);
});

test('tracker ignores a flickering seal', () => {
  const t = new SealTracker({ holdMs: 400, ratio: 0.7 });
  let fired = 0;
  for (let i = 0, ms = 0; ms < 1000; i++, ms += 33) {
    if (t.update(i % 2 ? 'twoFinger' : null, ms).fired) fired++;
  }
  // 50% hit rate is below the 70% steadiness requirement
  assert.equal(fired, 0);
});
