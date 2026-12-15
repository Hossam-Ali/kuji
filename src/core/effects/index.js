import { CrowsEffect } from './crows.js';
import { LogSwapEffect } from './smoke.js';
import { VortexEffect } from './vortex.js';
import { LeavesEffect } from './leaves.js';
import { DustEffect } from './dust.js';
import { CodeRainEffect } from './coderain.js';
import { SpeedEffect } from './speed.js';
import { RunAwayEffect } from './runaway.js';
import { OverthinkEffect } from './overthink.js';
import { RageEffect } from './rage.js';

export const EFFECTS = Object.fromEntries(
  [
    CrowsEffect,
    LogSwapEffect,
    VortexEffect,
    LeavesEffect,
    DustEffect,
    CodeRainEffect,
    SpeedEffect,
    RunAwayEffect,
    OverthinkEffect,
    RageEffect,
  ].map((E) => [E.id, E]),
);

/** id -> label, plus the two special actions a seal can have. */
export const SEAL_ACTIONS = {
  ...Object.fromEntries(Object.values(EFFECTS).map((E) => [E.id, E.label])),
  reappear: 'Reappear',
  none: 'Nothing',
};
