// Body darkens, then breaks apart into crows that scatter; on return they fly back in.
import { Flock } from '../crows.js';
import {
  clamp01,
  smooth,
  valueNoise,
  noiseDissolve,
  uniform,
  vignette,
  tint,
} from './base.js';

export class CrowsEffect {
  static id = 'crows';
  static label = 'Murder of Crows';
  static vanishDur = 1.55;
  static appearDur = 1.9;

  constructor() {
    this.flock = new Flock();
  }

  begin(E, appearing) {
    this.flock.redEyes = E.settings.redEyes;
    if (!appearing) {
      // top of the body lifts off a little earlier
      const { MASK_W: W, MASK_H: H } = E;
      this.field = valueNoise(W, H);
      for (let i = 0; i < this.field.length; i++) {
        this.field[i] = clamp01(
          this.field[i] * 0.78 + (((i / W) | 0) / H) * 0.22,
        );
      }
    } else {
      const pts = E.personPoints(3, 0.6);
      const n = Math.round(E.settings.crowCount * 0.8);
      for (let i = 0; i < n; i++) {
        const [x, y] = pts[(Math.random() * pts.length) | 0];
        this.flock.spawnGathering(x, y, E.w, E.h, Math.random() * 0.45);
      }
    }
  }

  darkness(s) {
    if (s.phase === 'hidden') return 0.88;
    if (!s.appearing) return 0.88 * smooth(0, 0.23, s.t);
    return 0.88 * (1 - smooth(0.7, 1, s.t));
  }

  visibility(vis, s) {
    if (!s.appearing) noiseDissolve(vis, this.field, smooth(0.13, 0.94, s.t));
    else uniform(vis, smooth(0.32, 0.7, s.t));
  }

  onDissolve(cells, s, E) {
    let crows = Math.max(1, Math.round(E.settings.crowCount * s.dt * 1.3));
    let feathers = 4;
    const center = E.personCenter();
    for (const i of cells) {
      const [x, y] = E.cellToPx(i);
      if (crows > 0 && Math.random() < 0.08) {
        this.flock.spawnFleeing(x, y, center, E.h);
        crows--;
      } else if (feathers > 0 && Math.random() < 0.02) {
        this.flock.spawnFeather(x, y, E.h);
        feathers--;
      }
    }
  }

  styleLayer(L, s, E) {
    tint(L, E.w, E.h, 'rgb(6,4,10)', this.darkness(s));
  }

  drawOver(O, s, E) {
    // darkens the frame only while you're dissolving; once hidden the frame is the untouched empty room
    const v =
      s.phase === 'hidden' || s.phase === 'idle'
        ? 0
        : 0.6 * Math.sin(Math.PI * smooth(0, 1, s.t));
    vignette(O, E.w, E.h, v);
    this.flock.draw(O);
  }

  update(dt, E) {
    this.flock.update(dt, E.w, E.h);
  }

  busy() {
    return this.flock.alive > 0;
  }
}
