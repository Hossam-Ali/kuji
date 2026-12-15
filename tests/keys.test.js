import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comboFromEvent, isAllowedCombo, matchKey, formatCombo } from '../src/core/keys.js';
import { DEFAULT_SETTINGS, keyBindingsOf } from '../src/core/settings.js';
import { EFFECTS } from '../src/core/effects/index.js';

const ev = (code, mods = {}) => ({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods });

test('combo from a key press (physical key, fixed modifier order)', () => {
  assert.equal(comboFromEvent(ev('Digit1', { altKey: true, shiftKey: true })), 'Alt+Shift+Digit1');
  assert.equal(comboFromEvent(ev('KeyR', { metaKey: true, ctrlKey: true })), 'Ctrl+Meta+KeyR');
  assert.equal(comboFromEvent(ev('ShiftLeft', { shiftKey: true })), null); // just a modifier
});

test('only combos that never fire while typing are allowed', () => {
  assert.ok(isAllowedCombo('Alt+Shift+Digit1'));
  assert.ok(isAllowedCombo('Meta+KeyJ'));
  assert.ok(isAllowedCombo('F8'));
  assert.ok(!isAllowedCombo('KeyA'));
  assert.ok(!isAllowedCombo('Shift+KeyA'));
  assert.ok(!isAllowedCombo('F13'));
});

test('a key press finds its effect', () => {
  const b = { runAway: 'Alt+Shift+Digit8', rage: '', reappear: 'Alt+Shift+Backquote' };
  assert.equal(matchKey(ev('Digit8', { altKey: true, shiftKey: true }), b), 'runAway');
  assert.equal(matchKey(ev('Backquote', { altKey: true, shiftKey: true }), b), 'reappear');
  assert.equal(matchKey(ev('Digit8', { altKey: true }), b), null); // missing Shift
  assert.equal(matchKey(ev('Digit0', { altKey: true, shiftKey: true }), b), null); // cleared
});

test('readable on Mac and elsewhere', () => {
  assert.equal(formatCombo('Alt+Shift+Digit8', true), '⌥⇧8');
  assert.equal(formatCombo('Alt+Shift+Digit8', false), 'Alt+Shift+8');
  assert.equal(formatCombo('Ctrl+Meta+KeyR', false), 'Ctrl+Win+R');
  assert.equal(formatCombo('Alt+Backslash', false), 'Alt+\\');
  assert.equal(formatCombo('', false), '');
});

test('every effect has a distinct two-key default', () => {
  const keys = DEFAULT_SETTINGS.keyBindings;
  for (const c of Object.values(keys)) if (c) assert.equal(c.split('+').length, 2, c);
  for (const id of Object.keys(EFFECTS)) assert.ok(keys[id], `no default key for ${id}`);
  const used = Object.values(keys).filter(Boolean);
  assert.equal(new Set(used).size, used.length);
});

test('saved keys keep your choices and gain new effects', () => {
  const k = keyBindingsOf({ keyBindings: { crows: 'Ctrl+KeyJ', rage: '' } });
  assert.equal(k.crows, 'Ctrl+KeyJ');
  assert.equal(k.rage, ''); // you cleared it: stays cleared
  assert.equal(k.runAway, 'Alt+Digit8'); // added since: gets its default
});
