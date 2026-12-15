// Main-world content script. Wraps navigator.mediaDevices.getUserMedia so that
// the camera track a video-call site receives is our processed canvas track.
// All ML + rendering happens in an extension-origin iframe (engine.html).
// If anything fails, the original camera passes through untouched.
(() => {
  if (window.__kujiHooked) return;
  window.__kujiHooked = true;
  const md = navigator.mediaDevices;
  if (!md || typeof md.getUserMedia !== 'function') return;

  const cfg = { enabled: true, base: null, volume: 0.7, sfx: true, playLocal: true, shareAudio: false };
  const waiters = [];
  const pipelines = new Set();

  document.addEventListener('kuji:config', (e) => {
    try { Object.assign(cfg, JSON.parse(e.detail)); } catch {}
    waiters.splice(0).forEach((f) => f());
  });
  document.addEventListener('kuji:command', (e) => engine?.command(String(e.detail)));
  document.dispatchEvent(new CustomEvent('kuji:hello'));

  const configReady = () =>
    cfg.base ? Promise.resolve() : new Promise((r) => { waiters.push(r); setTimeout(r, 2000); });

  // ---------- engine iframe client ----------
  let engine = null;
  class EngineClient {
    constructor(base) {
      this.origin = new URL(base).origin;
      this.ready = false;
      this.failed = false;
      this.pending = new Map();
      this.nextId = 1;
      this.tickers = new Map();
      this.up = false; // the frame has started talking to us
      const f = (this.frame = document.createElement('iframe'));
      f.src = base + 'src/engine/engine.html';
      f.setAttribute('aria-hidden', 'true');
      f.tabIndex = -1;
      f.style.cssText =
        'position:fixed!important;left:-20px!important;top:-20px!important;width:2px!important;height:2px!important;' +
        'opacity:0!important;pointer-events:none!important;border:0!important;';
      window.addEventListener('message', (e) => {
        if (e.origin !== this.origin || e.source !== f.contentWindow || !e.data?.kuji) return;
        const m = e.data;
        if (!this.up) { this.up = true; for (const tk of this.tickers.values()) this.#remoteTicker(tk, true); }
        if (m.kuji === 'tick') return this.tickers.get(m.id)?.onTick();
        if (m.kuji === 'ready') this.ready = true;
        else if (m.kuji === 'failed') { this.failed = true; console.warn('[kuji] engine failed:', m.error); }
        else if (m.kuji === 'audio') sound.setPCM(m.name, m.pcm);
        else if (m.kuji === 'event') sound.handle(m.type, m.effect);
        else if (m.kuji === 'result') {
          const res = this.pending.get(m.id);
          if (res) { this.pending.delete(m.id); res(m); }
        }
      });
      (document.body || document.documentElement).appendChild(f);
    }
    process(bitmap, w, h, cam) {
      const id = this.nextId++;
      return new Promise((resolve) => {
        this.pending.set(id, resolve);
        this.frame.contentWindow.postMessage({ kuji: 'frame', id, bitmap, w, h, cam }, this.origin, [bitmap]);
        setTimeout(() => {
          if (this.pending.delete(id)) resolve({ passthrough: true, timeout: true });
        }, 1000);
      });
    }
    command(action) {
      this.frame.contentWindow?.postMessage({ kuji: 'command', action }, this.origin);
    }
    /**
     * Call fn about fps times a second. Ticks come from a worker in the engine
     * frame (an extension page), because call sites like Meet forbid the page
     * from starting workers itself (Trusted Types). Until those ticks arrive, or
     * if they stop, a page timer stands in.
     */
    ticker(fps, fn) {
      const tk = { id: this.nextId++, fps, fn, remote: false, last: 0, timer: 0 };
      const local = () => { clearInterval(tk.timer); tk.timer = setInterval(fn, 1000 / fps); };
      tk.onTick = () => {
        tk.last = performance.now();
        if (!tk.remote) { tk.remote = true; clearInterval(tk.timer); }
        fn();
      };
      local();
      // watchdog: fall back to the page timer if the frame goes quiet
      tk.watch = setInterval(() => {
        if (tk.remote && performance.now() - tk.last > 1500) { tk.remote = false; local(); }
      }, 1000);
      this.tickers.set(tk.id, tk);
      if (this.up) this.#remoteTicker(tk, true);
      return () => {
        clearInterval(tk.timer);
        clearInterval(tk.watch);
        this.tickers.delete(tk.id);
        this.#remoteTicker(tk, false);
      };
    }
    #remoteTicker(tk, on) {
      this.frame.contentWindow?.postMessage({ kuji: 'ticker', id: tk.id, fps: on ? tk.fps : 0 }, this.origin);
    }
  }

  // ---------- sound: plays locally and/or into the call ----------
  const sound = {
    ctx: null,
    pcm: {},
    buffers: {},
    mixDest: null, // MediaStreamAudioDestination feeding the call's mic track
    music: null,
    getCtx() {
      if (!this.ctx) this.ctx = new AudioContext();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    },
    setPCM(name, pcm) {
      this.pcm[name] = pcm;
      delete this.buffers[name];
    },
    buffer(name) {
      const pcm = this.pcm[name];
      if (!pcm) return null;
      if (!this.buffers[name]) {
        const ctx = this.getCtx();
        const b = ctx.createBuffer(pcm.channels.length, pcm.channels[0].length, pcm.sampleRate);
        pcm.channels.forEach((c, i) => b.copyToChannel(c, i));
        this.buffers[name] = b;
      }
      return this.buffers[name];
    },
    play(name, gain = 1) {
      const buf = this.buffer(name);
      if (!buf || (!cfg.playLocal && !(cfg.shareAudio && this.mixDest))) return null;
      const ctx = this.getCtx();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = gain * (cfg.volume ?? 0.7);
      src.connect(g);
      if (cfg.playLocal) g.connect(ctx.destination);
      if (cfg.shareAudio && this.mixDest) g.connect(this.mixDest);
      src.start();
      return { src, g };
    },
    stopMusic(fade) {
      const m = this.music;
      if (!m) return;
      const t = this.ctx.currentTime;
      m.g.gain.setValueAtTime(m.g.gain.value, t);
      m.g.gain.linearRampToValueAtTime(0, t + fade);
      m.src.stop(t + fade + 0.05);
      this.music = null;
    },
    handle(type, effect = 'crows') {
      if (type === 'vanish') {
        if (cfg.sfx !== false) this.play(`sfx:${effect}:vanish`);
        this.stopMusic(0.2);
        this.music = this.play('music', 0.9);
      } else if (type === 'reappear') {
        if (cfg.sfx !== false) this.play(`sfx:${effect}:appear`);
        this.stopMusic(2.5);
      }
    },
  };

  // Replace the mic track with (mic + effect sounds) so the call hears them.
  function wrapAudio(stream) {
    const real = stream.getAudioTracks()[0];
    const ctx = sound.getCtx();
    const dest = ctx.createMediaStreamDestination();
    ctx.createMediaStreamSource(new MediaStream([real])).connect(dest);
    sound.mixDest = dest;
    const outTrack = dest.stream.getAudioTracks()[0];
    disguise(outTrack, real, () => ({}));
    return outTrack;
  }

  // ---------- make our canvas track look like the camera track ----------
  function disguise(outTrack, realTrack, sizeOf) {
    const own = (name, value) => Object.defineProperty(outTrack, name, { value, configurable: true, writable: true });
    Object.defineProperty(outTrack, 'label', { get: () => realTrack.label, configurable: true });
    own('getSettings', () => ({ ...realTrack.getSettings(), ...sizeOf() }));
    own('getCapabilities', () => realTrack.getCapabilities?.() ?? {});
    own('getConstraints', () => realTrack.getConstraints());
    own('applyConstraints', (c) => realTrack.applyConstraints(c));
    const stop = outTrack.stop.bind(outTrack);
    own('stop', () => { stop(); realTrack.stop(); outTrack.dispatchEvent(new Event('kuji-stopped')); });
    realTrack.addEventListener('ended', () => { stop(); outTrack.dispatchEvent(new Event('ended')); });
  }

  // ---------- one processed camera ----------
  function wrap(stream) {
    const real = stream.getVideoTracks()[0];
    const s = real.getSettings();
    const fps = Math.min(30, s.frameRate || 30);

    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = new MediaStream([real]);
    video.play().catch(() => {});

    const canvas = document.createElement('canvas');
    canvas.width = s.width || 1280;
    canvas.height = s.height || 720;
    const ctx = canvas.getContext('2d', { alpha: false });
    const outTrack = canvas.captureStream(fps).getVideoTracks()[0];
    disguise(outTrack, real, () => ({ width: canvas.width, height: canvas.height }));

    engine ??= new EngineClient(cfg.base);
    let inflight = false;
    let effectActive = false;
    let running = true;

    const tick = () => {
      if (!running || video.readyState < 2) return;
      const w = video.videoWidth, h = video.videoHeight;
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }

      const useEngine = cfg.enabled !== false && engine.ready && !engine.failed;
      if (!useEngine || !effectActive) ctx.drawImage(video, 0, 0, w, h);
      if (!useEngine || inflight) return;

      inflight = true;
      createImageBitmap(video)
        .then((bmp) => engine.process(bmp, w, h, real.label))
        .then((res) => {
          inflight = false;
          if (!running) return;
          effectActive = !res.passthrough && !!res.bitmap;
          if (res.bitmap) {
            if (effectActive) ctx.drawImage(res.bitmap, 0, 0, w, h);
            res.bitmap.close();
          }
        })
        .catch(() => { inflight = false; effectActive = false; });
    };

    const stopTicker = engine.ticker(fps, tick);
    const pipeline = { stop: () => { running = false; stopTicker(); video.srcObject = null; pipelines.delete(pipeline); } };
    pipelines.add(pipeline);
    outTrack.addEventListener('kuji-stopped', pipeline.stop);
    outTrack.addEventListener('ended', pipeline.stop);

    return outTrack;
  }

  const original = md.getUserMedia.bind(md);
  const hooked = async function getUserMedia(constraints) {
    const stream = await original(constraints);
    try {
      await configReady();
      if (cfg.enabled === false || !cfg.base) return stream;
      const hasVideo = stream.getVideoTracks().length > 0;
      const hasAudio = stream.getAudioTracks().length > 0;
      if (!hasVideo && !(hasAudio && cfg.shareAudio)) return stream;
      const video = hasVideo ? [wrap(stream)] : [];
      const audio = hasAudio ? (cfg.shareAudio ? [wrapAudio(stream)] : stream.getAudioTracks()) : [];
      return new MediaStream([...video, ...audio]);
    } catch (err) {
      console.warn('[kuji] passing camera through untouched:', err);
      return stream;
    }
  };
  Object.defineProperty(md, 'getUserMedia', { value: hooked, configurable: true, writable: true });
})();
