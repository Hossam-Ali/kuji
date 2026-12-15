// Keyboard shortcuts for effects. A combo is stored as text, e.g. "Alt+Shift+Digit1":
// modifiers in a fixed order, then the physical key (KeyboardEvent.code), so it
// works the same on any keyboard layout and with Option on a Mac.

const MODS = ['Ctrl', 'Alt', 'Shift', 'Meta'];
const MOD_CODES = /^(Control|Alt|Shift|Meta|OS)(Left|Right)?$/;

/** Default keys: Alt+Shift+1 … 9, 0 for the effects, in the order they're listed. */
export function defaultKeys(effectIds) {
  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  const out = {};
  effectIds.forEach((id, i) => { if (i < digits.length) out[id] = `Alt+Shift+Digit${digits[i]}`; });
  out.reappear = '';
  return out;
}

/** The combo for a key press, or null for a bare modifier. */
export function comboFromEvent(e) {
  if (!e.code || MOD_CODES.test(e.code)) return null;
  const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Meta'].filter(Boolean);
  return [...mods, e.code].join('+');
}

/**
 * Can this combo be a shortcut? It needs Ctrl, Alt or Cmd (so it never fires
 * while you type), or be a function key F1–F12 on its own.
 */
export function isAllowedCombo(combo) {
  if (!combo) return false;
  const parts = combo.split('+');
  const code = parts.at(-1);
  if (/^F([1-9]|1[0-2])$/.test(code)) return true;
  return parts.some((p) => p === 'Ctrl' || p === 'Alt' || p === 'Meta');
}

/** Which binding (effect id or 'reappear') this key press matches, if any. */
export function matchKey(e, bindings) {
  const combo = comboFromEvent(e);
  if (!combo || !bindings) return null;
  for (const [id, c] of Object.entries(bindings)) if (c && c === combo) return id;
  return null;
}

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');

/** Human-readable combo: "⌥⇧1" on a Mac, "Alt+Shift+1" elsewhere. */
export function formatCombo(combo, mac = IS_MAC) {
  if (!combo) return '';
  const parts = combo.split('+');
  const code = parts.pop();
  const key = code
    .replace(/^Digit/, '')
    .replace(/^Key/, '')
    .replace(/^Numpad(\d)$/, 'Num $1')
    .replace(/^Arrow/, '')
    .replace('Backquote', '`').replace('Minus', '-').replace('Equal', '=')
    .replace('BracketLeft', '[').replace('BracketRight', ']').replace('Semicolon', ';')
    .replace('Backslash', '\\').replace('Quote', "'").replace('Comma', ',').replace('Period', '.').replace('Slash', '/');
  const sym = mac ? { Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Meta: '⌘' } : { Ctrl: 'Ctrl', Alt: 'Alt', Shift: 'Shift', Meta: 'Win' };
  const mods = MODS.filter((m) => parts.includes(m)).map((m) => sym[m]);
  return mac ? mods.join('') + key : [...mods, key].join('+');
}
