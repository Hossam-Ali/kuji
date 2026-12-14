// Runs the room fill off the video thread so a vanish never stutters.
import { fillRoom } from './roomfill.js';

self.onmessage = ({ data: { id, src, w, h, known, gw, gh } }) => {
  const out = fillRoom(
    new Uint8ClampedArray(src),
    w,
    h,
    new Uint8Array(known),
    gw,
    gh,
  );
  self.postMessage(
    { id, w, h, out: out?.buffer ?? null },
    out ? [out.buffer] : [],
  );
};
