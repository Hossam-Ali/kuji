// Original procedural music + sound effects, rendered with OfflineAudioContext.
// Nothing is sampled from existing recordings: the melody is an original phrase
// in the Japanese "in" scale, played by a synthesized breathy flute over a
// choir-like drone and deep drums.

const SR = 44100;

function impulse(ctx, seconds = 3.2, decay = 3) {
  const len = Math.round(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++)
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

function noiseBuffer(ctx, seconds = 2) {
  const len = Math.round(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

function bus(ctx) {
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const verb = ctx.createConvolver();
  verb.buffer = impulse(ctx);
  dry.connect(ctx.destination);
  wet.connect(verb).connect(ctx.destination);
  return { dry, wet };
}

/** Breathy end-blown flute: sine + soft harmonic + filtered breath, with bends and vibrato. */
function flute(ctx, out, noise, t, dur, midi, vel = 0.22) {
  const f = hz(midi);
  const o1 = ctx.createOscillator();
  const o2 = ctx.createOscillator();
  o2.type = 'triangle';
  const amp = ctx.createGain();
  const lfo = ctx.createOscillator();
  const lfoAmt = ctx.createGain();

  for (const o of [o1, o2]) {
    const mult = o === o2 ? 2 : 1;
    o.frequency.setValueAtTime(f * mult * 0.955, t);
    o.frequency.exponentialRampToValueAtTime(f * mult, t + 0.16);
  }
  lfo.frequency.value = 5.2;
  lfoAmt.gain.setValueAtTime(0, t);
  lfoAmt.gain.linearRampToValueAtTime(f * 0.012, t + dur);
  lfo.connect(lfoAmt);
  lfoAmt.connect(o1.frequency);

  const h2 = ctx.createGain();
  h2.gain.value = 0.12;
  o1.connect(amp);
  o2.connect(h2).connect(amp);

  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(vel, t + 0.09);
  amp.gain.setValueAtTime(vel * 0.85, t + Math.max(0.1, dur - 0.25));
  amp.gain.linearRampToValueAtTime(0, t + dur + 0.05);
  amp.connect(out);

  const b = ctx.createBufferSource();
  b.buffer = noise;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = f * 2;
  bp.Q.value = 6;
  const bg = ctx.createGain();
  bg.gain.setValueAtTime(0, t);
  bg.gain.linearRampToValueAtTime(vel * 0.9, t + 0.04);
  bg.gain.exponentialRampToValueAtTime(vel * 0.12, t + 0.3);
  bg.gain.linearRampToValueAtTime(0, t + dur);
  b.connect(bp).connect(bg).connect(out);

  for (const n of [o1, o2, lfo]) {
    n.start(t);
    n.stop(t + dur + 0.1);
  }
  b.start(t, Math.random());
  b.stop(t + dur + 0.1);
}

/** Choir-ish pad: detuned saws through vowel formants. */
function choir(ctx, out, t, dur, midis, vel = 0.05) {
  const sum = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1800;
  const f1 = ctx.createBiquadFilter();
  f1.type = 'peaking';
  f1.frequency.value = 650;
  f1.gain.value = 10;
  f1.Q.value = 2;
  const f2 = ctx.createBiquadFilter();
  f2.type = 'peaking';
  f2.frequency.value = 1100;
  f2.gain.value = 7;
  f2.Q.value = 3;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(vel, t + 2.5);
  env.gain.setValueAtTime(vel, t + dur - 3);
  env.gain.linearRampToValueAtTime(0, t + dur);
  sum.connect(lp).connect(f1).connect(f2).connect(env).connect(out);
  for (const m of midis) {
    for (const det of [-9, -3, 4, 10]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = hz(m);
      o.detune.value = det;
      const g = ctx.createGain();
      g.gain.value = 0.25;
      o.connect(g).connect(sum);
      o.start(t);
      o.stop(t + dur);
    }
  }
}

/** Big low drum. */
function drum(ctx, out, noise, t, vel = 0.9, pitch = 62) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.setValueAtTime(pitch * 1.9, t);
  o.frequency.exponentialRampToValueAtTime(pitch, t + 0.08);
  o.frequency.exponentialRampToValueAtTime(pitch * 0.8, t + 0.9);
  g.gain.setValueAtTime(vel, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 1.2);

  const n = ctx.createBufferSource();
  n.buffer = noise;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 900;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(vel * 0.6, t);
  ng.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
  n.connect(lp).connect(ng).connect(out);
  n.start(t, Math.random());
  n.stop(t + 0.2);
}

/** One harsh crow call. */
function caw(ctx, out, noise, t, base = 720, len = 0.26, vel = 0.35) {
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(base, t);
  o.frequency.linearRampToValueAtTime(base * 1.08, t + len * 0.25);
  o.frequency.exponentialRampToValueAtTime(base * 0.78, t + len);

  const am = ctx.createOscillator();
  am.frequency.value = 48 + Math.random() * 20;
  const amG = ctx.createGain();
  amG.gain.value = 0.45;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(vel, t + 0.025);
  env.gain.setValueAtTime(vel * 0.9, t + len * 0.6);
  env.gain.linearRampToValueAtTime(0, t + len);
  am.connect(amG).connect(env.gain);

  const n = ctx.createBufferSource();
  n.buffer = noise;
  const ng = ctx.createGain();
  ng.gain.value = 0.35;

  const f1 = ctx.createBiquadFilter();
  f1.type = 'bandpass';
  f1.frequency.value = 1300;
  f1.Q.value = 3;
  const f2 = ctx.createBiquadFilter();
  f2.type = 'bandpass';
  f2.frequency.value = 2600;
  f2.Q.value = 4;
  const mix = ctx.createGain();
  o.connect(mix);
  n.connect(ng).connect(mix);
  mix.connect(f1).connect(env);
  mix.connect(f2).connect(env);
  env.connect(out);

  o.start(t);
  o.stop(t + len + 0.05);
  am.start(t);
  am.stop(t + len + 0.05);
  n.start(t, Math.random());
  n.stop(t + len + 0.05);
}

/** Flock taking off: bursts of filtered noise at wing-beat rate. */
function flutter(ctx, out, noise, t, dur = 2.2, vel = 0.5, rate = 11) {
  const n = ctx.createBufferSource();
  n.buffer = noise;
  n.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 700;
  bp.Q.value = 0.7;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  const steps = Math.round(dur * rate);
  for (let i = 0; i < steps; i++) {
    const tt = t + i / rate + (Math.random() - 0.5) * 0.02;
    const v = vel * Math.pow(1 - i / steps, 1.4) * (0.6 + Math.random() * 0.4);
    g.gain.linearRampToValueAtTime(v, tt + 0.015);
    g.gain.linearRampToValueAtTime(v * 0.1, tt + 0.07);
  }
  n.connect(bp).connect(g).connect(out);
  n.start(t);
  n.stop(t + dur + 0.1);
}

/** ~26 s original cue. */
export async function renderTheme() {
  const dur = 26;
  const ctx = new OfflineAudioContext(2, SR * dur, SR);
  const { dry, wet } = bus(ctx);
  dry.gain.value = 0.8;
  wet.gain.value = 0.45;
  const noise = noiseBuffer(ctx);

  const D3 = 50,
    A2 = 45,
    D2 = 38;
  choir(ctx, dry, 0, dur, [D2, A2, D3], 0.035);
  choir(ctx, wet, 6, dur - 6, [D3 + 10, D3 + 7], 0.02);

  drum(ctx, dry, noise, 0.0, 1.0, 55);
  drum(ctx, wet, noise, 0.0, 0.5, 55);
  for (let b = 2; b < dur - 2; b += 2) {
    drum(ctx, dry, noise, b, 0.55, 62);
    drum(ctx, dry, noise, b + 0.42, 0.3, 66);
  }
  drum(ctx, dry, noise, 12, 0.9, 52);

  // original melody, D "in" scale (D Eb G A Bb) — [semitones above D4, beats]
  const D4 = 62,
    beat = 0.75;
  const phrase = [
    [7, 2],
    [8, 1],
    [7, 1],
    [5, 1.5],
    [1, 0.5],
    [0, 3],
    [-2, 1],
    [0, 1],
    [5, 1],
    [7, 2],
    [12, 1.5],
    [10, 0.5],
    [7, 4],
    [8, 1],
    [7, 1],
    [5, 2],
    [1, 1],
    [0, 1],
    [-5, 2],
    [0, 4],
  ];
  let t = 2.2;
  for (const [st, beats] of phrase) {
    const d = beats * beat;
    flute(ctx, dry, noise, t, d * 0.97, D4 + st);
    flute(ctx, wet, noise, t, d * 0.97, D4 + st, 0.12);
    t += d;
  }

  return ctx.startRendering();
}

/** Vanish sound: whoosh + flock + crows. */
export async function renderVanishSfx() {
  const dur = 4;
  const ctx = new OfflineAudioContext(2, SR * dur, SR);
  const { dry, wet } = bus(ctx);
  wet.gain.value = 0.5;
  const noise = noiseBuffer(ctx);

  const n = ctx.createBufferSource();
  n.buffer = noise;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(300, 0);
  lp.frequency.exponentialRampToValueAtTime(3500, 0.35);
  lp.frequency.exponentialRampToValueAtTime(400, 1.2);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, 0);
  g.gain.linearRampToValueAtTime(0.35, 0.3);
  g.gain.exponentialRampToValueAtTime(0.001, 1.4);
  n.connect(lp).connect(g).connect(dry);
  n.start(0);
  n.stop(1.5);

  flutter(ctx, dry, noise, 0.15, 2.4, 0.55);
  flutter(ctx, wet, noise, 0.25, 2.0, 0.3, 9);

  const calls = [
    [0.35, 760],
    [0.55, 640],
    [0.62, 820],
    [0.95, 700],
    [1.1, 600],
    [1.45, 780],
    [1.9, 690],
  ];
  for (const [t, f] of calls) {
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(dry);
    caw(ctx, pan, noise, t, f, 0.2 + Math.random() * 0.12, 0.22);
    caw(ctx, wet, noise, t, f, 0.22, 0.08);
  }
  return ctx.startRendering();
}

/** Reappear sound: flock arriving, a single call, one drum. */
export async function renderReappearSfx() {
  const dur = 3;
  const ctx = new OfflineAudioContext(2, SR * dur, SR);
  const { dry, wet } = bus(ctx);
  wet.gain.value = 0.5;
  const noise = noiseBuffer(ctx);
  flutter(ctx, dry, noise, 0, 1.3, 0.35, 12);
  caw(ctx, dry, noise, 0.25, 700, 0.24, 0.18);
  caw(ctx, wet, noise, 0.95, 620, 0.3, 0.1);
  drum(ctx, dry, noise, 1.05, 0.7, 58);
  drum(ctx, wet, noise, 1.05, 0.4, 58);
  return ctx.startRendering();
}

// ---------- per-effect sounds ----------

function noiseHit(
  ctx,
  out,
  noise,
  t,
  {
    type = 'lowpass',
    from = 4000,
    to = 300,
    q = 0.7,
    dur = 0.6,
    vel = 0.5,
    attack = 0.01,
  } = {},
) {
  const n = ctx.createBufferSource();
  n.buffer = noise;
  n.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vel, t + attack);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  n.connect(f).connect(g).connect(out);
  n.start(t, Math.random());
  n.stop(t + dur + 0.05);
}

/** Wooden knock: a few inharmonic partials with a fast decay. */
function knock(ctx, out, t, base = 190, vel = 0.5) {
  for (const [mult, v, d] of [
    [1, 1, 0.25],
    [2.76, 0.45, 0.12],
    [5.4, 0.2, 0.06],
  ]) {
    const o = ctx.createOscillator();
    o.frequency.value = base * mult;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel * v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + d + 0.02);
  }
}

function sweep(ctx, out, noise, t, dur, from, to, vel, q = 8) {
  const n = ctx.createBufferSource();
  n.buffer = noise;
  n.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vel, t + dur * 0.6);
  g.gain.linearRampToValueAtTime(0, t + dur);
  n.connect(f).connect(g).connect(out);
  n.start(t, Math.random());
  n.stop(t + dur + 0.05);
}

function rustle(ctx, out, noise, t, dur, vel) {
  const steps = Math.round(dur * 40);
  for (let i = 0; i < steps; i++) {
    const tt = t + (i / steps) * dur + Math.random() * 0.02;
    const env = Math.sin((i / steps) * Math.PI);
    noiseHit(ctx, out, noise, tt, {
      type: 'highpass',
      from: 2500 + Math.random() * 3000,
      to: 2000,
      q: 1,
      dur: 0.05,
      vel: vel * env * (0.4 + Math.random() * 0.6),
      attack: 0.003,
    });
  }
}

/** Short synth blip (for the digital effect). */
function bleep(ctx, out, t, freq, dur, vel, type = 'square') {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vel, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** Electric sizzle: lots of tiny bright noise ticks. */
function sizzle(ctx, out, noise, t, dur, vel, rate = 70) {
  const n = Math.round(dur * rate);
  for (let i = 0; i < n; i++) {
    const tt = t + Math.random() * dur;
    noiseHit(ctx, out, noise, tt, { type: 'highpass', from: 6000 + Math.random() * 3000, to: 4000, q: 0.8, dur: 0.02 + Math.random() * 0.03, vel: vel * (0.3 + Math.random() * 0.7), attack: 0.001 });
  }
}

/** A pitched tone that glides (kettle whistle, light-bulb ding). */
function whistle(ctx, out, t, dur, from, to, vel, type = 'sine') {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const vib = ctx.createOscillator();
  vib.frequency.value = 7;
  const vg = ctx.createGain();
  vg.gain.value = from * 0.012;
  vib.connect(vg).connect(o.frequency);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vel, t + dur * 0.2);
  g.gain.setValueAtTime(vel, t + dur * 0.85);
  g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(g).connect(out);
  o.start(t); vib.start(t);
  o.stop(t + dur + 0.02); vib.stop(t + dur + 0.02);
}

/** One running footstep: a soft thud with a scuff on top. */
function step(ctx, out, noise, t, vel) {
  knock(ctx, out, t, 95 + Math.random() * 20, vel);
  noiseHit(ctx, out, noise, t, { from: 1600, to: 400, dur: 0.07, vel: vel * 0.6, attack: 0.002 });
}

async function render(dur, build) {
  const ctx = new OfflineAudioContext(2, Math.round(SR * dur), SR);
  const { dry, wet } = bus(ctx);
  wet.gain.value = 0.5;
  const noise = noiseBuffer(ctx);
  build(ctx, dry, wet, noise);
  return ctx.startRendering();
}

const SFX = {
  codeRain: {
    vanish: () =>
      render(2.6, (c, d, w, n) => {
        for (let i = 0; i < 26; i++) {
          const t = 0.05 + i * 0.065 + Math.random() * 0.03;
          bleep(c, i % 3 ? d : w, t, 300 + Math.random() * 1400 - i * 25, 0.05, 0.08);
        }
        sweep(c, d, n, 0.1, 1.8, 2600, 300, 0.22, 2); // data draining away
        bleep(c, w, 1.9, 110, 0.5, 0.18, 'sawtooth');
      }),
    appear: () =>
      render(2.4, (c, d, w, n) => {
        for (let i = 0; i < 22; i++) {
          const t = 0.05 + i * 0.065 + Math.random() * 0.03;
          bleep(c, i % 3 ? d : w, t, 250 + Math.random() * 900 + i * 40, 0.05, 0.08);
        }
        sweep(c, d, n, 0.05, 1.6, 300, 2600, 0.22, 2);
      }),
  },
  speedStreak: {
    vanish: () =>
      render(2.2, (c, d, w, n) => {
        sizzle(c, d, n, 0, 0.14, 0.4, 120); // charge
        sweep(c, d, n, 0.1, 0.45, 600, 5000, 0.7, 2); // whoosh
        sweep(c, w, n, 0.1, 0.7, 400, 3000, 0.35, 1.5);
        sizzle(c, d, n, 0.12, 0.45, 0.3, 90); // bolts trailing
        noiseHit(c, w, n, 0.2, { from: 300, to: 50, dur: 1.2, vel: 0.4, attack: 0.05 }); // rumble
      }),
    appear: () =>
      render(2.2, (c, d, w, n) => {
        sweep(c, d, n, 0, 0.35, 5000, 700, 0.7, 2);
        sizzle(c, d, n, 0, 0.4, 0.3, 90);
        noiseHit(c, d, n, 0.32, { from: 1800, to: 200, dur: 0.35, vel: 0.45, attack: 0.02 }); // skid
      }),
  },
  runAway: {
    vanish: () =>
      render(2.8, (c, d, w, n) => {
        sweep(c, d, n, 0.15, 0.3, 500, 3500, 0.45, 3); // zip!
        for (let i = 0; i < 14; i++) {
          const t = 0.25 + i / 7;
          step(c, i % 2 ? d : w, n, t, 0.55 * Math.pow(0.82, i)); // footsteps fading into the distance
        }
      }),
    appear: () =>
      render(2.2, (c, d, w, n) => {
        for (let i = 0; i < 11; i++) {
          const t = 0.05 + i / 7;
          step(c, i % 2 ? d : w, n, t, 0.06 + 0.5 * Math.pow(i / 10, 2)); // getting closer
        }
        noiseHit(c, d, n, 1.6, { from: 2200, to: 300, dur: 0.3, vel: 0.35, attack: 0.01 }); // skid to a stop
      }),
  },
  overthink: {
    vanish: () =>
      render(3, (c, d, w, n) => {
        // a clock ticking faster and faster
        let t = 0.05, gap = 0.22;
        for (let i = 0; t < 1.85; i++) {
          bleep(c, d, t, i % 2 ? 2400 : 1800, 0.025, 0.12, 'square');
          t += gap;
          gap = Math.max(0.045, gap * 0.86);
        }
        // a wobbling, rising hum of thoughts
        whistle(c, w, 0.1, 1.8, 140, 420, 0.07, 'sawtooth');
        whistle(c, w, 0.1, 1.8, 147, 445, 0.05, 'sawtooth');
        // short circuit: pop, fizz, puff
        noiseHit(c, d, n, 1.88, { from: 5000, to: 200, dur: 0.35, vel: 0.7, attack: 0.003 });
        sizzle(c, d, n, 1.9, 0.35, 0.35, 120);
        drum(c, w, n, 1.9, 0.4, 50);
      }),
    appear: () =>
      render(2.2, (c, d, w, n) => {
        // the light bulb: click, then ding
        noiseHit(c, d, n, 0.15, { type: 'highpass', from: 3000, to: 2000, dur: 0.03, vel: 0.4, attack: 0.001 });
        bleep(c, d, 0.32, 1568, 0.9, 0.18, 'sine');
        bleep(c, w, 0.32, 2093, 1.1, 0.12, 'sine');
        bleep(c, w, 0.32, 3136, 0.6, 0.05, 'sine');
      }),
  },
  rage: {
    vanish: () =>
      render(3.2, (c, d, w, n) => {
        noiseHit(c, w, n, 0, { from: 220, to: 60, dur: 1.4, vel: 0.35, attack: 0.6 }); // growl / rumble
        whistle(c, d, 0.35, 0.95, 900, 2300, 0.09); // kettle whistle rising
        for (let t = 0.35; t < 1.25; t += 0.22) noiseHit(c, d, n, t, { type: 'highpass', from: 5000, to: 3000, dur: 0.18, vel: 0.3, attack: 0.01 }); // steam
        sweep(c, d, n, 1.2, 0.8, 200, 1400, 0.8, 0.8); // whoomph: up in flames
        noiseHit(c, w, n, 1.25, { from: 900, to: 80, dur: 1.4, vel: 0.5, attack: 0.05 });
        for (let i = 0; i < 40; i++) noiseHit(c, d, n, 1.3 + Math.random() * 1.2, { type: 'bandpass', from: 2500 + Math.random() * 2000, to: 1500, q: 2, dur: 0.02, vel: 0.25 * Math.random(), attack: 0.001 }); // crackle
      }),
    appear: () =>
      render(2.4, (c, d, w, n) => {
        sweep(c, d, n, 0, 0.6, 1400, 200, 0.6, 0.8); // flames
        for (let i = 0; i < 18; i++) noiseHit(c, d, n, Math.random() * 0.8, { type: 'bandpass', from: 3000, to: 1500, q: 2, dur: 0.02, vel: 0.2 * Math.random(), attack: 0.001 });
        noiseHit(c, d, n, 0.8, { type: 'highpass', from: 6000, to: 2500, dur: 0.8, vel: 0.3, attack: 0.08 }); // ...phew, cooling down
      }),
  },
  crows: { vanish: renderVanishSfx, appear: renderReappearSfx },
  logSwap: {
    vanish: () =>
      render(3, (c, d, w, n) => {
        noiseHit(c, d, n, 0.1, { from: 2500, to: 200, dur: 0.7, vel: 0.7 });
        noiseHit(c, w, n, 0.1, { from: 1800, to: 200, dur: 0.9, vel: 0.35 });
        knock(c, d, 0.95, 170, 0.55); // log hits the ground
        knock(c, w, 0.95, 170, 0.25);
        knock(c, d, 1.12, 200, 0.2); // little bounce
      }),
    appear: () =>
      render(2, (c, d, w, n) => {
        noiseHit(c, d, n, 0.08, { from: 2800, to: 250, dur: 0.6, vel: 0.65 });
      }),
  },
  vortex: {
    vanish: () =>
      render(2.5, (c, d, w, n) => {
        sweep(c, d, n, 0, 1.3, 200, 2400, 0.7, 6);
        sweep(c, w, n, 0, 1.3, 150, 1800, 0.35, 4);
        drum(c, d, n, 1.25, 0.6, 45); // the hole snaps shut
      }),
    appear: () =>
      render(2.5, (c, d, w, n) => {
        sweep(c, d, n, 0, 1.2, 2400, 200, 0.7, 6);
        sweep(c, w, n, 0, 1.2, 1800, 150, 0.35, 4);
      }),
  },
  leaves: {
    vanish: () =>
      render(2.5, (c, d, w, n) => {
        sweep(c, d, n, 0, 1.8, 400, 1500, 0.35, 1.5); // wind
        rustle(c, d, n, 0.05, 1.6, 0.25);
        rustle(c, w, n, 0.1, 1.5, 0.12);
      }),
    appear: () =>
      render(2.5, (c, d, w, n) => {
        sweep(c, d, n, 0, 1.7, 1500, 400, 0.35, 1.5);
        rustle(c, d, n, 0.05, 1.5, 0.25);
      }),
  },
  dust: {
    vanish: () =>
      render(2.8, (c, d, w, n) => {
        sweep(c, d, n, 0, 2.2, 3000, 900, 0.3, 1.2); // soft hiss blowing away
        sweep(c, w, n, 0.2, 2.2, 2200, 600, 0.2, 1);
      }),
    appear: () =>
      render(2.5, (c, d, w, n) => {
        sweep(c, d, n, 0, 1.8, 900, 3000, 0.3, 1.2);
      }),
  },
};

/** Sound for an effect: dir is 'vanish' or 'appear'. */
export function renderSfx(effectId, dir) {
  return (SFX[effectId] || SFX.crows)[dir]();
}

export const SFX_IDS = Object.keys(SFX);

/** Convert an AudioBuffer to transferable PCM. */
export function toPCM(buf) {
  const channels = [];
  for (let c = 0; c < buf.numberOfChannels; c++)
    channels.push(buf.getChannelData(c).slice());
  return { sampleRate: buf.sampleRate, channels };
}
