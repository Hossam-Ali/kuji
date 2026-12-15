import { CrowsEffect } from './crows.js';
import { LogSwapEffect } from './smoke.js';
import { LightningEffect } from './lightning.js';
import { VortexEffect } from './vortex.js';
import { LeavesEffect } from './leaves.js';
import { DustEffect } from './dust.js';
import { CodeRainEffect } from './coderain.js';
import { PortalEffect } from './portal.js';
import { TwistPopEffect } from './twistpop.js';
import { SpeedEffect } from './speed.js';

export const EFFECTS = Object.fromEntries(
  [
    CrowsEffect,
    LogSwapEffect,
    LightningEffect,
    VortexEffect,
    LeavesEffect,
    DustEffect,
    CodeRainEffect,
    PortalEffect,
    TwistPopEffect,
    SpeedEffect,
  ].map((E) => [E.id, E]),
);

/** id -> label, plus the two special actions a seal can have. */
export const SEAL_ACTIONS = {
  ...Object.fromEntries(Object.values(EFFECTS).map((E) => [E.id, E.label])),
  reappear: 'Reappear',
  none: 'Nothing',
};
