import { renderTheme, renderVanishSfx, renderReappearSfx } from './theme.js';
import { loadCustomMusic } from './settings.js';

let cachedSfx = null;
let cachedTheme = null;

async function decodeDataUrl(dataUrl) {
  const bytes = await (await fetch(dataUrl)).arrayBuffer();
  return new OfflineAudioContext(2, 1, 44100).decodeAudioData(bytes);
}

/** @returns {Promise<{music: AudioBuffer|null, vanish: AudioBuffer, reappear: AudioBuffer}>} */
export async function loadSoundBank(settings) {
  cachedSfx ??= Promise.all([renderVanishSfx(), renderReappearSfx()]);
  const [vanish, reappear] = await cachedSfx;

  let music = null;
  if (settings.music === 'custom') {
    const custom = await loadCustomMusic();
    if (custom) {
      try {
        music = await decodeDataUrl(custom.dataUrl);
      } catch (e) {
        console.warn('[kuji] could not decode your audio file, using the built-in theme', e);
      }
    }
  }
  if (!music && settings.music !== 'off') {
    cachedTheme ??= renderTheme();
    music = await cachedTheme;
  }
  return { music, vanish, reappear };
}

/** Plays the sound bank in response to engine events (used by the Dojo page). */
export class AudioDirector {
  constructor() {
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.recordDest = this.ctx.createMediaStreamDestination();
    this.master.connect(this.recordDest);
    this.bank = null;
    this.music = null;
  }

  async load(settings) {
    this.settings = settings;
    this.master.gain.value = settings.volume;
    this.bank = await loadSoundBank(settings);
  }

  #play(buf, gain = 1) {
    if (!buf) return null;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(this.master);
    src.start();
    return { src, g };
  }

  handle(event) {
    if (!this.bank) return;
    if (event.type === 'vanish') {
      if (this.settings.sfx) this.#play(this.bank.vanish);
      this.stopMusic(0.2);
      this.music = this.#play(this.bank.music, 0.9);
    } else if (event.type === 'reappear') {
      if (this.settings.sfx) this.#play(this.bank.reappear);
      this.stopMusic(2.5);
    }
  }

  stopMusic(fade = 1) {
    const m = this.music;
    if (!m) return;
    const t = this.ctx.currentTime;
    m.g.gain.setValueAtTime(m.g.gain.value, t);
    m.g.gain.linearRampToValueAtTime(0, t + fade);
    m.src.stop(t + fade + 0.05);
    this.music = null;
  }
}
