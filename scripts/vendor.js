// Refresh the bundled MediaPipe runtime + models (they are committed, so this is
// only needed when upgrading). Run: npm install && npm run vendor
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';

const src = 'node_modules/@mediapipe/tasks-vision';
mkdirSync('vendor/mediapipe/wasm', { recursive: true });
for (const f of ['vision_bundle.mjs', 'LICENSE'])
  copyFileSync(`${src}/${f}`, `vendor/mediapipe/${f}`);
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'])
  copyFileSync(`${src}/wasm/${f}`, `vendor/mediapipe/wasm/${f}`);

const models = {
  'hand_landmarker.task':
    'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task',
  'selfie_segmenter.tflite':
    'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
};
mkdirSync('models', { recursive: true });
for (const [name, url] of Object.entries(models)) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  writeFileSync(`models/${name}`, Buffer.from(await res.arrayBuffer()));
  console.log('fetched', name);
}
