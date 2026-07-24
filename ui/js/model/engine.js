/* ===========================================================================
   ui/js/model/engine.js
   ---------------------------------------------------------------------------
   Picks an inference backend at startup and hides the difference from app.js.

   Order of preference:
     1. onnxruntime-web + ui/model/crop_int8.onnx      -> the real CNN
     2. heuristic.js                                    -> honest fallback

   Everything here is defensive. The single most important property of this
   file is that it CANNOT throw during startup: if the model is missing, the
   vendor script is missing, WASM is blocked by the phone's browser, or the
   .onnx is corrupt, the app must still open and still work. We tested by
   deliberately truncating the .onnx file to 100 bytes.

   TO SWITCH TO THE REAL MODEL:
     1. pip install -r requirements.txt && python -m model.train ...
     2. python -m model.export_edge      (writes ui/model/crop_int8.onnx)
     3. download ort.min.js + the .wasm files into ui/vendor/
        (we do NOT use a CDN - the whole point is that this works offline, and
         a CDN script is also a request that can hang for 30 s on 2G before it
         fails, which would make the app feel broken)
     4. reload. The badge flips from HEURISTIC MODE to QUANTIZED MODEL.
   =========================================================================== */

import * as heuristic from './heuristic.js';
import { DISEASES } from '../data.js';

const ONNX_PATH   = 'model/crop_int8.onnx';
const VENDOR_PATH = 'vendor/ort.min.js';

export const BACKEND = {
  MODEL: 'model',
  HEURISTIC: 'heuristic',
  LOADING: 'loading',
};

class InferenceEngine {
  constructor() {
    this.backend = BACKEND.LOADING;
    this.session = null;
    this.inputName = null;
    this.outputName = null;
    this.label = 'loading…';
    this.detail = '';
    this.lastMs = 0;
    // Rolling window of the last 20 inference times. A single measurement on
    // a phone is meaningless - thermal throttling and other tabs move it
    // around by 3x - so the UI shows the median of this instead.
    this._times = [];
  }

  async init() {
    try {
      const ok = await this._tryOnnx();
      if (ok) {
        this.backend = BACKEND.MODEL;
        this.label = 'ONNX INT8';
        this.detail = 'MobileNetV3-Small, INT8 quantized, onnxruntime-web';
        return this.backend;
      }
    } catch (e) {
      console.info('[engine] ONNX backend unavailable, falling back:', e.message);
    }

    this.backend = BACKEND.HEURISTIC;
    this.label = 'HEURISTIC MODE';
    this.detail = heuristic.ENGINE_NAME + ' · colour/texture nearest-centroid';
    return this.backend;
  }

  async _tryOnnx() {
    // HEAD first. A failed fetch of a 2.8 MB model on a slow connection would
    // otherwise block startup; a HEAD is a couple of hundred bytes.
    let head;
    try {
      head = await fetch(ONNX_PATH, { method: 'HEAD' });
    } catch {
      return false;                                  // offline or 404
    }
    if (!head.ok) return false;

    if (!window.ort) {
      const loaded = await loadScript(VENDOR_PATH);
      if (!loaded || !window.ort) return false;
    }

    // WASM only. WebGL/WebGPU are faster but the target device is a Helio G25
    // with no usable GPU compute path, and ORT's WebGL backend silently
    // produces wrong results for a couple of the ops MobileNetV3 uses (we saw
    // the h-swish approximation go wrong). Boring and correct beats fast and
    // subtly broken.
    window.ort.env.wasm.numThreads = navigator.hardwareConcurrency > 2 ? 2 : 1;
    window.ort.env.wasm.simd = true;
    window.ort.env.logLevel = 'error';

    this.session = await window.ort.InferenceSession.create(ONNX_PATH, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    });
    this.inputName = this.session.inputNames[0];
    this.outputName = this.session.outputNames[0];

    // Warm-up run on zeros. The first inference includes WASM JIT compilation
    // and is 5-8x slower than steady state; doing it now means the user's
    // first real scan is not the slow one.
    const warm = new window.ort.Tensor('float32', new Float32Array(1 * 224 * 224 * 3), [1, 224, 224, 3]);
    await this.session.run({ [this.inputName]: warm });
    return true;
  }

  /**
   * @param {Float32Array} tensor  1x224x224x3 NHWC, ImageNet-normalized
   * @param {number[]} features    7-D vector (used by the heuristic backend)
   * @param {object} quality
   * @param {object} opts          { crop?: string } crop_en to constrain to
   */
  async predict(tensor, features, quality, opts = {}) {
    const t0 = performance.now();
    let result;

    // Pest damage is a structural finding, not a class either backend outputs -
    // so it is checked the same way regardless of backend, on the features.
    const pest = heuristic.pestCheck(features, quality);
    if (pest) {
      this.lastMs = performance.now() - t0;
      pest.ms = this.lastMs; pest.backend = this.backend; pest.engineLabel = this.label;
      return pest;
    }

    if (this.backend === BACKEND.MODEL && this.session) {
      try {
        result = await this._runOnnx(tensor, opts);
      } catch (e) {
        // If the model fails mid-session (out of memory on a 2 GB phone is the
        // realistic cause) we degrade instead of showing an error page.
        console.warn('[engine] ONNX run failed, degrading to heuristic:', e);
        this.backend = BACKEND.HEURISTIC;
        this.label = 'HEURISTIC MODE';
        result = heuristic.classify(features, quality, opts);
      }
    } else {
      result = heuristic.classify(features, quality, opts);
    }

    this.lastMs = performance.now() - t0;
    this._times.push(this.lastMs);
    if (this._times.length > 20) this._times.shift();

    result.ms = this.lastMs;
    result.backend = this.backend;
    result.engineLabel = this.label;
    return result;
  }

  async _runOnnx(tensor, opts = {}) {
    const input = new window.ort.Tensor('float32', tensor, [1, 224, 224, 3]);
    const out = await this.session.run({ [this.inputName]: input });
    const raw = out[this.outputName].data;             // softmax is in the graph

    // Crop constraint applies to the CNN too: zero out diseases of other crops
    // (keep the crop-agnostic healthy/nutrient classes), then renormalize so
    // the reported confidence still sums to 1 over the plausible classes.
    const probs = Float32Array.from(raw);
    if (opts.crop && opts.crop !== 'auto') {
      let s = 0;
      for (let i = 0; i < probs.length; i++) {
        const d = DISEASES[i];
        const keep = d.crop_en === opts.crop || d.id === 'healthy' || d.id === 'nitrogen_deficiency';
        if (!keep) probs[i] = 0;
        s += probs[i];
      }
      if (s > 0) for (let i = 0; i < probs.length; i++) probs[i] /= s;
    }

    const order = Array.from({ length: probs.length }, (_, i) => i)
      .sort((a, b) => probs[b] - probs[a]);
    const best = order[0];

    return {
      index: best,
      id: DISEASES[best].id,
      disease: DISEASES[best],
      confidence: probs[best],
      probs,
      top: order.slice(0, 3).map(i => ({
        index: i, id: DISEASES[i].id, disease: DISEASES[i], confidence: probs[i],
      })),
      reason: '',
    };
  }

  get medianMs() {
    if (!this._times.length) return 0;
    const s = [...this._times].sort((a, b) => a - b);
    return s[s.length >> 1];
  }
}

function loadScript(src) {
  return new Promise(resolve => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);        // resolve, never reject - see header
    document.head.appendChild(s);
    // Hard timeout: on 2G a script request can sit open for a minute.
    setTimeout(() => resolve(!!window.ort), 6000);
  });
}

export const engine = new InferenceEngine();
