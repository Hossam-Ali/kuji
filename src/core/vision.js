// Loads MediaPipe (bundled with the extension, nothing is fetched remotely)
// and wraps hand tracking + person segmentation behind one small API.

import { FilesetResolver, HandLandmarker, ImageSegmenter } from '../../vendor/mediapipe/vision_bundle.mjs';

const root = new URL('../../', import.meta.url).href;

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
    const fileset = await FilesetResolver.forVisionTasks(root + 'vendor/mediapipe/wasm');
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
        baseOptions: { modelAssetPath: root + 'models/selfie_segmenter.tflite' },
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

  /** @returns {Array<Array<{x,y,z}>>} normalized landmarks per hand */
  detectHands(image, now) {
    const res = this.hands.detectForVideo(image, this.#ts(now));
    return res.landmarks || [];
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
