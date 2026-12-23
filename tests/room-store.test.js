import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickRoom, roomKey } from '../src/core/room-store.js';

const rooms = {
  [roomKey('FaceTime HD Camera', 1280, 720)]: { dataUrl: 'dojo', savedAt: 100 },
  [roomKey('FaceTime HD Camera', 1920, 1080)]: { dataUrl: 'newer', savedAt: 200 },
  [roomKey('FaceTime HD Camera', 640, 480)]: { dataUrl: 'square', savedAt: 300 },
  [roomKey('USB Cam | Pro', 1280, 720)]: { dataUrl: 'usb', savedAt: 50 },
};

test('the exact camera and size wins', () => {
  assert.equal(pickRoom(rooms, roomKey('FaceTime HD Camera', 1280, 720)).dataUrl, 'dojo');
});

test('a call at another size uses the newest room of the same camera and shape', () => {
  assert.equal(pickRoom(rooms, roomKey('FaceTime HD Camera', 640, 360)).dataUrl, 'newer');
  assert.equal(pickRoom(rooms, roomKey('FaceTime HD Camera', 320, 240)).dataUrl, 'square');
});

test('another camera, or no room of that shape, gives nothing', () => {
  assert.equal(pickRoom(rooms, roomKey('Other Cam', 1280, 720)), null);
  assert.equal(pickRoom(rooms, roomKey('USB Cam | Pro', 720, 720)), null);
  assert.equal(pickRoom(rooms, roomKey('USB Cam | Pro', 960, 540)).dataUrl, 'usb');
});
