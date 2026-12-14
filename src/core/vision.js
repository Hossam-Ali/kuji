// Loads MediaPipe (bundled with the extension, nothing is fetched remotely)
// and wraps hand tracking + person segmentation behind one small API.

import {
  FilesetResolver,
  HandLandmarker,
  ImageSegmenter,
} from '../../vendor/mediapipe/vision_bundle.mjs';

const root = new URL('../../', import.meta.url).href;

// MediaPipe's WASM prints its internal glog lines ("I1214 …", "W1214 … OpenGL error
// checking is disabled", "… NORM_RECT without IMAGE_DIMENSIONS …") via console.log/warn.
// They are harmless, but Chrome lists every warning on the extension's Errors page.
// Drop info/warning lines; keep MediaPipe's real errors ("E…"/"F…") and everything else.
const GLOG_NOISE = /^[IW]\d{4} \d{2}:\d{2}:\d{2}\.\d+ +\d+ [\w.]+:\d+\]/;
const QUIET = /^Graph successfully started running\.?$/;
for (const level of ['log', 'info', 'warn']) {
  const original = console[level].bind(console);
  console[level] = (...args) => {
    const first = typeof args[0] === 'string' ? args[0] : '';
    if (GLOG_NOISE.test(first) || QUIET.test(first)) return;
    original(...args);
  };
}

async function create(Task, fileset, options) {
  try {
    return await Task.createFromOptions(fileset, {
      ...options,
      baseOptions: { ...options.baseOptions, delegate: 'GPU' },
    });
  } catch (err) {
    console.warn('[kuji] GPU delegate failed, falling back to CPU', err);
    return Task.createFromOptions(fileset, {
      ...options,
      baseOptions: { ...options.baseOptions, delegate: 'CPU' },
    });
  }
}

export class Vision {
  async init() {
    const fileset = await FilesetResolver.forVisionTasks(
      root + 'vendor/mediapipe/wasm',
    );
    [this.hands, this.segmenter] = await Promise.all([
      create(HandLandmarker, fileset, {
        baseOptions: { modelAssetPath: root + 'models/hand_landmarker.task' },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      }),
      create(ImageSegmenter, fileset, {
        baseOptions: {
          modelAssetPath: root + 'models/selfie_segmenter.tflite',
        },
        runningMode: 'VIDEO',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      }),
    ]);
    this.lastTs = 0;
    return this;
  }

  #ts(now) {
    // MediaPipe requires strictly increasing timestamps.
    this.lastTs = Math.max(this.lastTs + 1, Math.round(now));
    return this.lastTs;
  }

  /**
   * @returns {Array<{landmarks: Array<{x,y,z}>, side: 'right'|'left'|null}>} normalized landmarks per hand
   * `side` is the person's real hand. On our raw (unmirrored) camera frames,
   * MediaPipe's "Right"/"Left" label already matches the person's own hand
   * (confirmed with a real webcam), so it is used as-is.
   */
  detectHands(image, now) {
    const res = this.hands.detectForVideo(image, this.#ts(now));
    const labels = res.handedness || res.handednesses || [];
    return (res.landmarks || []).map((landmarks, i) => {
      const name = labels[i]?.[0]?.categoryName;
      const side = name === 'Right' ? 'right' : name === 'Left' ? 'left' : null;
      return { landmarks, side };
    });
  }

  /**
   * Person confidence mask for a (small) image.
   * @returns {Float32Array|null} width*height values in 0..1
   */
  segment(image, now) {
    let out = null;
    this.segmenter.segmentForVideo(image, this.#ts(now), (res) => {
      const m = res.confidenceMasks?.[0];
      if (m) out = m.getAsFloat32Array().slice(); // copy: the mask is freed after the callback
    });
    return out;
  }

  close() {
    this.hands?.close();
    this.segmenter?.close();
  }
}
