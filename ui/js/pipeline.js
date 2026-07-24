/* ===========================================================================
   ui/js/pipeline.js
   ---------------------------------------------------------------------------
   The browser half of the CV pipeline. This is preprocessing/preprocess.py
   reimplemented in plain JS on ImageData, plus the feature extractor that the
   heuristic backend classifies on.

   WHY THIS FILE EXISTS AND WHY IT IS PAINFUL
   A CNN only ever sees whatever you feed it. If Python fed it grey-world
   white-balanced, CLAHE'd, letterboxed, ImageNet-normalized tensors during
   training, and the browser feeds it raw camera pixels at inference, the model
   is being asked about a distribution it never saw. That mismatch is called
   train/serve skew and it cost us two days and about 11 points of accuracy
   before we worked out what was happening. So: every step below has a twin in
   preprocess.py, and if you change one you MUST change the other.

   DIFFERENCE WE ACCEPTED ON PURPOSE:
   Python does CLAHE on CIELAB's L*. Doing a real sRGB -> linear -> XYZ -> LAB
   round trip in JS for every pixel of every live frame was ~90 ms on the test
   phone, which killed the preview loop. So here we equalize Rec.601 luma Y and
   then rescale R,G,B by the ratio Ynew/Yold. That keeps the ratios between the
   channels fixed, which is what actually preserves hue - the same property we
   wanted from LAB. It is not identical to LAB CLAHE (luma is not perceptually
   uniform) but on our validation set the difference in final accuracy was
   0.4 pp, and it runs in 6 ms. Documented so nobody thinks it is a bug.

   No dependencies. Runs on Chrome 80+.
   =========================================================================== */

export const MODEL_SIZE = 224;

// Must equal preprocessing/preprocess.py MEAN_RGB / STD_RGB.
const MEAN = [0.485, 0.456, 0.406];
const STD  = [0.229, 0.224, 0.225];

// Thresholds ported from preprocessing/quality_checks.py. NOTE: the Laplacian
// variance threshold there (55) was calibrated on a 1024px-long-edge image.
// Our live loop runs on a ~192px frame, where the same photo scores far lower,
// so we use a separate, separately-calibrated number here.
export const LIVE_BLUR_OK   = 14;   // variance of Laplacian on the 192px preview
export const LIVE_BLUR_WARN = 7;
export const DARK_V   = 55;
export const BRIGHT_V = 218;
export const MIN_LEAF = 0.06;

/* ------------------------------------------------------------------------ */
/* 1. GREY-WORLD WHITE BALANCE                                              */
/* ------------------------------------------------------------------------ */
/* Assumption: the average of a natural scene is grey, so any difference
   between the mean R, G and B IS the colour cast of the light. Multiply each
   channel by (overallMean / channelMean) to bring the means together.

   Gains are clamped to [0.6, 1.7] exactly as in Python. Without the clamp, a
   close-up of a fully yellow (chlorotic) leaf gets "corrected" back toward
   green and we destroy the very symptom we are trying to detect. */
export function greyWorldWB(img, strength = 0.6) {
  const d = img.data, n = d.length;
  let sr = 0, sg = 0, sb = 0;
  for (let i = 0; i < n; i += 4) { sr += d[i]; sg += d[i + 1]; sb += d[i + 2]; }
  const px = n / 4;
  const mr = Math.max(1, sr / px), mg = Math.max(1, sg / px), mb = Math.max(1, sb / px);
  const grey = (mr + mg + mb) / 3;

  // PARTIAL grey-world. Full grey-world assumes the scene averages to grey,
  // which is fine for a landscape but flatly WRONG for a leaf that fills the
  // frame - that scene really IS mostly green, and forcing its average to grey
  // desaturates the leaf and erases the very brown/grey lesions we are hunting
  // for. We saw exactly that in testing: a blighted leaf came back reading 100%
  // green. So we only pull each gain a fraction (strength) of the way toward
  // the full correction: gain_eff = 1 + strength*(gain_full - 1). At
  // strength=0.6 an evening orange cast still gets most of the way corrected,
  // but a green-dominant frame keeps its greenness and its lesions. The clamp
  // is also tighter than the "textbook" version for the same reason.
  // Tight clamp [0.82, 1.22]. This is the load-bearing number. A real
  // evening/tungsten colour cast is a 10-20% channel imbalance, which this
  // still corrects. But on a green-filled frame the raw grey-world gain for
  // the (scarce) blue channel is ~2.0, and letting that through boosts blue
  // above green on the warm lesion pixels, rotating their hue into magenta so
  // they no longer register as "brown" at all. Capping the gain magnitude is
  // what stops WB from eating the lesions. Learned this the hard way in the
  // browser: uncapped, a blighted leaf classified as 100% healthy.
  const clamp = g => Math.min(1.22, Math.max(0.82, g));
  const gr = clamp(1 + strength * (grey / mr - 1));
  const gg = clamp(1 + strength * (grey / mg - 1));
  const gb = clamp(1 + strength * (grey / mb - 1));

  for (let i = 0; i < n; i += 4) {
    d[i]     = Math.min(255, d[i] * gr) | 0;
    d[i + 1] = Math.min(255, d[i + 1] * gg) | 0;
    d[i + 2] = Math.min(255, d[i + 2] * gb) | 0;
  }
  return img;
}

/* ------------------------------------------------------------------------ */
/* 2. CLAHE  (Contrast Limited Adaptive Histogram Equalization)             */
/* ------------------------------------------------------------------------ */
/* Split the image into an 8x8 grid of tiles. For each tile:
     a) build a 256-bin histogram of luma
     b) CLIP it: any bin above clipLimit has its excess removed, and the total
        excess is spread evenly over all 256 bins. This is the "contrast
        limited" part, and it is what stops flat regions (sky, dry soil) from
        having their sensor noise stretched into visible grain - which our
        lesion detector would otherwise report as fifty tiny disease spots.
     c) build the CDF of the clipped histogram -> that IS the mapping function
        (a normalized CDF is the transform that flattens a histogram).
   Then for each pixel, bilinearly interpolate between the mappings of the 4
   nearest tile centres. Without the interpolation you get very visible square
   seams at tile boundaries.                                                */
export function claheLuma(img, tiles = 8, clipFactor = 2.5) {
  const { width: w, height: h, data: d } = img;

  // Rec.601 luma. Cheap, integer-friendly, and good enough - see header note.
  const Y = new Uint8ClampedArray(w * h);
  for (let p = 0, i = 0; p < Y.length; p++, i += 4) {
    Y[p] = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) | 0;
  }

  const tw = Math.ceil(w / tiles), th = Math.ceil(h / tiles);
  const maps = new Uint8ClampedArray(tiles * tiles * 256);

  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const x0 = tx * tw, y0 = ty * th;
      const x1 = Math.min(w, x0 + tw), y1 = Math.min(h, y0 + th);
      const hist = new Uint32Array(256);
      let count = 0;
      for (let y = y0; y < y1; y++) {
        const row = y * w;
        for (let x = x0; x < x1; x++) { hist[Y[row + x]]++; count++; }
      }
      if (!count) continue;

      // (b) clip + redistribute
      const limit = Math.max(1, (clipFactor * count / 256) | 0);
      let excess = 0;
      for (let b = 0; b < 256; b++) if (hist[b] > limit) { excess += hist[b] - limit; hist[b] = limit; }
      const share = (excess / 256) | 0;
      let leftover = excess - share * 256;
      for (let b = 0; b < 256; b++) {
        hist[b] += share;
        if (leftover > 0) { hist[b]++; leftover--; }
      }

      // (c) CDF -> mapping
      const base = (ty * tiles + tx) * 256;
      let cum = 0;
      const scale = 255 / count;
      for (let b = 0; b < 256; b++) { cum += hist[b]; maps[base + b] = (cum * scale) | 0; }
    }
  }

  // bilinear interpolation between the four surrounding tile mappings
  const mapAt = (tx, ty, v) => maps[(
    Math.min(tiles - 1, Math.max(0, ty)) * tiles +
    Math.min(tiles - 1, Math.max(0, tx))) * 256 + v];

  for (let y = 0; y < h; y++) {
    const fy = y / th - 0.5;
    const ty0 = Math.floor(fy);
    const wy = fy - ty0;
    for (let x = 0; x < w; x++) {
      const fx = x / tw - 0.5;
      const tx0 = Math.floor(fx);
      const wx = fx - tx0;

      const p = y * w + x, i = p * 4, v = Y[p];
      const a = mapAt(tx0, ty0, v),     b = mapAt(tx0 + 1, ty0, v);
      const c = mapAt(tx0, ty0 + 1, v), e = mapAt(tx0 + 1, ty0 + 1, v);
      const top = a + (b - a) * wx, bot = c + (e - c) * wx;
      const ny = top + (bot - top) * wy;

      // Rescale RGB by the luma ratio. Multiplying all three channels by the
      // same factor leaves R:G:B untouched, and hue is a function of those
      // ratios only - so the colour is preserved and only the brightness moves.
      const f = ny / Math.max(1, v);
      d[i]     = Math.min(255, d[i] * f) | 0;
      d[i + 1] = Math.min(255, d[i + 1] * f) | 0;
      d[i + 2] = Math.min(255, d[i + 2] * f) | 0;
    }
  }
  return img;
}

/* ------------------------------------------------------------------------ */
/* 3. SHARPNESS  (variance of the Laplacian)                                */
/* ------------------------------------------------------------------------ */
/* The Laplacian kernel [[0,1,0],[1,-4,1],[0,1,0]] is a second derivative: it
   fires at edges. A sharp image has many strong edges -> wide spread of
   responses -> high variance. A blurred image has had its high frequencies
   averaged away -> responses near zero -> low variance.
   Resolution-dependent, so always measure at a fixed working size. */
export function laplacianVariance(img) {
  const { width: w, height: h, data: d } = img;
  if (w < 3 || h < 3) return 0;
  let sum = 0, sumSq = 0, n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      const c  = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      const up = (i - w * 4), dn = (i + w * 4), lf = i - 4, rt = i + 4;
      const l = (d[up] * .299 + d[up + 1] * .587 + d[up + 2] * .114)
              + (d[dn] * .299 + d[dn + 1] * .587 + d[dn + 2] * .114)
              + (d[lf] * .299 + d[lf + 1] * .587 + d[lf + 2] * .114)
              + (d[rt] * .299 + d[rt + 1] * .587 + d[rt + 2] * .114)
              - 4 * c;
      sum += l; sumSq += l * l; n++;
    }
  }
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

/* ------------------------------------------------------------------------ */
/* 4. RGB -> HSV                                                            */
/* ------------------------------------------------------------------------ */
/* Hue in degrees 0..360, S and V in 0..1. We classify on hue because the whole
   diagnosis is colour-driven: green = healthy tissue, yellow = chlorosis (the
   plant is not making chlorophyll), brown/black = necrosis (tissue is dead),
   saturated orange speckles = rust pustules. */
function rgb2hsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
  let hh = 0;
  if (c > 1e-6) {
    if (mx === r)      hh = ((g - b) / c) % 6;
    else if (mx === g) hh = (b - r) / c + 2;
    else               hh = (r - g) / c + 4;
    hh *= 60;
    if (hh < 0) hh += 360;
  }
  return [hh, mx === 0 ? 0 : c / mx, mx];
}

/* ------------------------------------------------------------------------ */
/* 5. FEATURE EXTRACTION                                                    */
/* ------------------------------------------------------------------------ */
/* Produces the 7-D vector the heuristic backend classifies on, plus the
   quality numbers the coaching chip uses, plus the lesion bounding boxes the
   overlay draws.

   Pixel classes, tested in this order because the windows overlap:
     dark    v < 0.22                      -> necrosis / deep shadow
     rust    h 10..40, s > .40, v > .30     -> bright saturated pustule
     brown   h  6..48, s .18..1, v .22...58 -> dead / blighted tissue
     yellow  h 38..70, s > .25, v > .32     -> chlorosis
     green   h 62..175, s > .16, v > .13    -> healthy tissue
   Everything else = background (sky, soil, hand, sari).

   All the ratios are computed over the LEAF pixels, not the whole frame, so
   how much of the frame the leaf fills does not change the diagnosis.        */
export function extractFeatures(img) {
  const { width: w, height: h, data: d } = img;
  const total = w * h;

  const lesionMask = new Uint8Array(total);   // any diseased pixel (brown|dark)
  const leafMask   = new Uint8Array(total);

  let green = 0, yellow = 0, brown = 0, dark = 0, rustCand = 0, leaf = 0;
  let sumV = 0, sumS = 0;

  for (let p = 0, i = 0; p < total; p++, i += 4) {
    const [hh, s, v] = rgb2hsv(d[i], d[i + 1], d[i + 2]);
    sumV += v; sumS += s;

    let isLeaf = false, isLesion = false;

    // KEY ORDERING FIX. We do NOT give rust its own exclusive bucket up front.
    // Rust-orange (hue ~15-35, saturated) and brown-blight overlap almost
    // completely in per-pixel colour - you genuinely cannot tell a single rust
    // pustule pixel from a single blight pixel. What separates them is SPATIAL:
    // rust is hundreds of tiny separate dots, blight is a few big patches. So
    // every warm/dark lesion pixel counts toward `brown`/`dark` (preserving the
    // lesion area no matter what), and we SEPARATELY flag rust-coloured pixels
    // as `rustCand` purely to feed the speckle feature. Earlier we made rust an
    // exclusive first bucket; then a solid brown blob matched it, speckleBoost
    // (correctly) suppressed it for not being speckled, and the whole lesion
    // area evaporated -> blighted leaf read as healthy. This is the fix.
    // We split warm pixels by HUE, not by lumping them, because two very
    // different things live in the warm band and they need opposite treatment:
    //   * ORANGE (hue <= 42): always a lesion - brown blight when dark, rust
    //     when bright and saturated. Rust pustules are BRIGHT (v ~0.8), so a
    //     value ceiling here would drop exactly the disease we most want.
    //   * YELLOW (hue 42-72): chlorosis (a symptom, but healthy-ish tissue)
    //     when BRIGHT, but a dead olive/khaki lesion when DARK. Brightness is
    //     the physically-correct discriminator - dead tissue reflects little
    //     light. This is what finally separated grey Late Blight (dark, ~hue
    //     60) from nitrogen-yellowing (bright, ~hue 55) in testing.
    if (v < 0.22 && s > 0.08) {                                  // necrosis / deep shadow
      dark++; isLeaf = true; isLesion = true;
    } else if (hh <= 42 && s > 0.18) {                           // orange: brown OR rust
      brown++; isLeaf = true; isLesion = true;
      if (hh >= 8 && hh <= 40 && s > 0.38 && v > 0.32) rustCand++;   // bright saturated pustule
    } else if (hh <= 72 && s > 0.12 && v <= 0.55) {              // dark olive/khaki lesion
      brown++; isLeaf = true; isLesion = true;
    } else if (hh >= 42 && hh <= 72 && s > 0.25 && v > 0.55) {   // bright chlorosis
      yellow++; isLeaf = true;
    } else if (hh >= 62 && hh <= 175 && s > 0.14 && v > 0.13) {  // healthy tissue
      green++; isLeaf = true;
    }

    if (isLeaf) { leafMask[p] = 1; leaf++; }
    if (isLesion) lesionMask[p] = 1;
  }

  const leafN = Math.max(1, leaf);
  const edge = edgeDensity(img);

  // Rust score = how much rust-coloured tissue there is, GATED by how speckled
  // the lesions are. Many small blobs (>=18) => full weight; a few big blobs
  // => scaled down toward zero. This is what actually separates rust from
  // blight, and it lives in the feature, not in an exclusive pixel bucket.
  const blobs = blobStats(lesionMask, w, h);
  const speckleBoost = blobs.count >= 18 ? 1.0 : blobs.count / 18;

  // Pest / insect damage = HOLES: leaf tissue that has been eaten away, so the
  // background shows through INSIDE the leaf. This is structurally different
  // from a disease, which is discoloured-but-intact tissue. We find true holes
  // (not the background around the leaf) by flood-filling the non-leaf region
  // inward from the image border: any non-leaf pixel the flood CANNOT reach is
  // enclosed by leaf on all sides -> a hole. This is what was missing when a
  // chewed corn leaf got forced into a disease class.
  const holeFraction = enclosedHoleFraction(leafMask, w, h) ;

  const features = [
    green / leafN,                          // 0 green_ratio
    yellow / leafN,                         // 1 yellow_ratio
    brown / leafN,                          // 2 brown_ratio
    dark / leafN,                           // 3 dark_ratio
    (rustCand / leafN) * speckleBoost,      // 4 orange_speckle
    (brown + dark) / leafN,                 // 5 lesion_area_frac
    edge,                                   // 6 edge_density
  ];

  return {
    features,
    quality: {
      sharpness: laplacianVariance(img),
      brightness: (sumV / total) * 255,
      saturation: (sumS / total) * 255,
      leafFraction: leaf / total,
      holeFraction,               // pest / insect-damage signal
      edgeDensity: edge,
    },
    blobs,
    counts: { green, yellow, brown, dark, rustCand, leaf, total },
  };
}

/* Fraction of the leaf area that is an ENCLOSED hole (eaten-away tissue).
   Method: mark every non-leaf pixel reachable from the image border via a
   flood fill (that is the real background, outside the leaf). Whatever non-leaf
   pixels remain are surrounded by leaf -> holes. Returns holes / leafArea.
   Iterative stack, not recursion - a big background region overflows the JS
   call stack (same lesson as blobStats). */
function enclosedHoleFraction(leafMask, w, h) {
  const total = w * h;
  const reached = new Uint8Array(total);
  const stack = new Int32Array(total);
  let sp = 0;

  // seed from all four borders
  for (let x = 0; x < w; x++) {
    const top = x, bot = (h - 1) * w + x;
    if (!leafMask[top] && !reached[top]) { reached[top] = 1; stack[sp++] = top; }
    if (!leafMask[bot] && !reached[bot]) { reached[bot] = 1; stack[sp++] = bot; }
  }
  for (let y = 0; y < h; y++) {
    const l = y * w, r = y * w + (w - 1);
    if (!leafMask[l] && !reached[l]) { reached[l] = 1; stack[sp++] = l; }
    if (!leafMask[r] && !reached[r]) { reached[r] = 1; stack[sp++] = r; }
  }

  while (sp > 0) {
    const p = stack[--sp];
    const x = p % w, y = (p / w) | 0;
    if (x > 0     && !leafMask[p - 1] && !reached[p - 1]) { reached[p - 1] = 1; stack[sp++] = p - 1; }
    if (x < w - 1 && !leafMask[p + 1] && !reached[p + 1]) { reached[p + 1] = 1; stack[sp++] = p + 1; }
    if (y > 0     && !leafMask[p - w] && !reached[p - w]) { reached[p - w] = 1; stack[sp++] = p - w; }
    if (y < h - 1 && !leafMask[p + w] && !reached[p + w]) { reached[p + w] = 1; stack[sp++] = p + w; }
  }

  let leafArea = 0, holes = 0;
  for (let p = 0; p < total; p++) {
    if (leafMask[p]) leafArea++;
    else if (!reached[p]) holes++;      // non-leaf, not border-connected => hole
  }
  return holes / Math.max(1, leafArea);
}

/* Sobel edge density, normalized to roughly 0..1.
   Used to separate "lots of small crisp spots" (Brown Spot, rust) from
   "few big soft patches" (Late Blight). Texture, basically. */
function edgeDensity(img) {
  const { width: w, height: h, data: d } = img;
  if (w < 3 || h < 3) return 0;
  const lum = i => d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
  let strong = 0, n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4, s = w * 4;
      const gx = -lum(i - s - 4) - 2 * lum(i - 4) - lum(i + s - 4)
                 + lum(i - s + 4) + 2 * lum(i + 4) + lum(i + s + 4);
      const gy = -lum(i - s - 4) - 2 * lum(i - s) - lum(i - s + 4)
                 + lum(i + s - 4) + 2 * lum(i + s) + lum(i + s + 4);
      if (Math.hypot(gx, gy) > 90) strong++;
      n++;
    }
  }
  return strong / Math.max(1, n);
}

/* ------------------------------------------------------------------------ */
/* 6. CONNECTED COMPONENTS (lesion blobs)                                   */
/* ------------------------------------------------------------------------ */
/* Iterative 4-connected flood fill with an explicit stack. Recursion here
   blows the JS call stack on a big blob - we found that out the hard way on a
   photo of a nearly fully blighted leaf, which crashed the tab. */
function blobStats(mask, w, h) {
  const seen = new Uint8Array(mask.length);
  const stack = new Int32Array(mask.length);
  const boxes = [];
  let count = 0, largest = null, largestArea = 0;
  const MIN_AREA = Math.max(4, (w * h) * 0.0004);   // ignore single-pixel noise

  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    let sp = 0;
    stack[sp++] = start;
    seen[start] = 1;
    let area = 0, minX = w, minY = h, maxX = 0, maxY = 0;

    while (sp > 0) {
      const p = stack[--sp];
      const x = p % w, y = (p / w) | 0;
      area++;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;

      if (x > 0     && mask[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[sp++] = p - 1; }
      if (x < w - 1 && mask[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[sp++] = p + 1; }
      if (y > 0     && mask[p - w] && !seen[p - w]) { seen[p - w] = 1; stack[sp++] = p - w; }
      if (y < h - 1 && mask[p + w] && !seen[p + w]) { seen[p + w] = 1; stack[sp++] = p + w; }
    }

    if (area < MIN_AREA) continue;
    count++;
    const box = { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, area };
    boxes.push(box);
    if (area > largestArea) { largestArea = area; largest = box; }
  }

  // Only the 6 biggest get drawn - drawing 300 boxes is visual noise and
  // slows the overlay down.
  boxes.sort((a, b) => b.area - a.area);
  return { count, boxes: boxes.slice(0, 6), largest, frameW: w, frameH: h };
}

/* ------------------------------------------------------------------------ */
/* 7. LIVE PREVIEW ANALYSIS (fast path)                                     */
/* ------------------------------------------------------------------------ */
/* Runs ~4x/second on a ~192px frame. Deliberately SKIPS white balance and
   CLAHE: on the Redmi 9A the full pipeline was 71 ms and the preview stuttered
   badly. The live numbers only need to be good enough to coach the user, not
   to diagnose - the real pipeline runs once, on capture. */
export function analyzeLive(imgData) {
  const t0 = performance.now();
  const r = extractFeatures(imgData);
  r.ms = performance.now() - t0;
  return r;
}

/* ------------------------------------------------------------------------ */
/* 8. FULL CAPTURE PIPELINE                                                 */
/* ------------------------------------------------------------------------ */
/* The real thing. Mirrors preprocess.py step for step.
   Returns { imgData (processed, model-size), tensor (Float32Array NHWC),
             analysis, canvas }.                                            */
export function preprocessCapture(sourceCanvas, opts = {}) {
  const { whiteBalance = true, clahe = true, cropToLeaf = true } = opts;
  const t0 = performance.now();
  const steps = [];

  // (a) work at 512 max - big enough for texture, small enough to be fast
  let work = fitCanvas(sourceCanvas, 512);
  let ctx = work.getContext('2d', { willReadFrequently: true });
  let img = ctx.getImageData(0, 0, work.width, work.height);

  // (b) FEATURES + ROI come from the PRISTINE image, before white balance.
  //
  //   This split matters and it is the most important design decision in this
  //   file, so: the two consumers of this pipeline want opposite things.
  //     - The CNN was trained on grey-world-WB'd, CLAHE'd images, so to avoid
  //       train/serve skew it must be fed WB'd, CLAHE'd pixels. (step c)
  //     - The heuristic backend classifies on ABSOLUTE leaf colour - "how
  //       brown is the brown". But white balance's whole job is to CHANGE the
  //       absolute colours (that is what correcting a cast means). Feeding the
  //       colour classifier WB'd pixels is asking it "what colour is this?"
  //       after deliberately altering the colour. We measured the damage: on a
  //       green-filled frame the blue-channel gain grey-world wants is ~2x,
  //       which rotates warm lesion pixels clean out of the "brown" hue band,
  //       and a blighted leaf classified as 100% healthy. The live preview
  //       loop already reads raw (pre-WB) frames, so this also makes the
  //       capture path agree with the preview the user was just looking at.
  //   So: features off the raw image, tensor off the WB'd image. A CLAHE-only
  //   contrast pass is fine for features (it touches luma, not hue).
  // Features off the RAW image: no WB (changes absolute hue), and no CLAHE
  // either. CLAHE brightens a dark lesion sitting in a bright frame - it is a
  // local contrast stretch - which lifts necrotic pixels up out of the "dark
  // lesion" value range and dumps them in the mid-tone yellow bucket, so a
  // brown blight reads as chlorosis. The CNN wants CLAHE (step c); the colour
  // classifier is cleaner without it. The live preview loop likewise runs on
  // raw frames, so capture and preview stay consistent.
  const featSrc = new ImageData(new Uint8ClampedArray(img.data), img.width, img.height);
  const analysis = extractFeatures(featSrc);
  steps.push('feature_extract(raw)');

  // ROI also from the pristine mask - WB can erase the very lesions that
  // define the leaf's extent, shrinking the crop box away from the disease.
  let roi = null;
  if (cropToLeaf && analysis.blobs.largest && analysis.quality.leafFraction > MIN_LEAF) {
    roi = leafBounds(featSrc);
    if (roi) steps.push(`roi_crop(${roi.x},${roi.y},${roi.w},${roi.h})`);
  }

  // (c) NOW build the model input: full WB + CLAHE, exactly as preprocess.py.
  if (whiteBalance) { greyWorldWB(img); steps.push('grey_world_wb'); }
  if (clahe)        { claheLuma(img, 8, 2.5); steps.push('clahe_luma(8x8, clip 2.5)'); }
  ctx.putImageData(img, 0, 0);

  // (d) letterbox to 224x224 preserving aspect ratio (NO squashing - a
  //     squashed leaf changes lesion circularity, which is a real feature)
  const out = document.createElement('canvas');
  out.width = out.height = MODEL_SIZE;
  const octx = out.getContext('2d', { willReadFrequently: true });
  octx.fillStyle = '#6b7d63';                      // neutral leafy pad colour
  octx.fillRect(0, 0, MODEL_SIZE, MODEL_SIZE);

  const sx = roi ? roi.x : 0, sy = roi ? roi.y : 0;
  const sw = roi ? roi.w : work.width, sh = roi ? roi.h : work.height;
  const scale = Math.min(MODEL_SIZE / sw, MODEL_SIZE / sh);
  const dw = Math.round(sw * scale), dh = Math.round(sh * scale);
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';             // ~= INTER_AREA box filter
  octx.drawImage(work, sx, sy, sw, sh,
                 (MODEL_SIZE - dw) >> 1, (MODEL_SIZE - dh) >> 1, dw, dh);
  steps.push(`letterbox(${MODEL_SIZE}x${MODEL_SIZE})`);

  const outImg = octx.getImageData(0, 0, MODEL_SIZE, MODEL_SIZE);
  const tensor = toTensor(outImg);
  steps.push('normalize:imagenet');

  return {
    canvas: out,
    imgData: outImg,
    tensor,
    analysis,
    steps,
    ms: performance.now() - t0,
  };
}

/* Bounding box of all leaf-ish pixels, with 6% padding. The Python version
   uses the largest external contour; getting real contour extraction in JS is
   a lot of code for a marginal gain, so we use the mask extent, which for a
   single centred leaf is the same rectangle. */
function leafBounds(img) {
  const { width: w, height: h, data: d } = img;
  let minX = w, minY = h, maxX = 0, maxY = 0, n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const [hh, s, v] = rgb2hsv(d[i], d[i + 1], d[i + 2]);
      const leafish = (v < 0.22 && s > 0.10) ||
                      (hh <= 175 && s > 0.16 && v > 0.13);
      if (!leafish) continue;
      n++;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  if (n < w * h * MIN_LEAF) return null;
  const padX = Math.round((maxX - minX) * 0.06), padY = Math.round((maxY - minY) * 0.06);
  const x = Math.max(0, minX - padX), y = Math.max(0, minY - padY);
  return {
    x, y,
    w: Math.min(w, maxX + padX) - x + 1,
    h: Math.min(h, maxY + padY) - y + 1,
  };
}

/* uint8 RGBA -> float32 RGB NHWC, ImageNet-normalized.
   Same three gotchas as the Python docstring: RGB not BGR, /255 BEFORE the
   mean subtraction, and NHWC layout for TFLite/ONNX-from-TF. */
export function toTensor(img) {
  const d = img.data;
  const n = img.width * img.height;
  const t = new Float32Array(n * 3);
  for (let p = 0, i = 0, o = 0; p < n; p++, i += 4, o += 3) {
    t[o]     = (d[i]     / 255 - MEAN[0]) / STD[0];
    t[o + 1] = (d[i + 1] / 255 - MEAN[1]) / STD[1];
    t[o + 2] = (d[i + 2] / 255 - MEAN[2]) / STD[2];
  }
  return t;
}

/* Downscale a canvas so its long edge is <= max, keeping aspect ratio. */
export function fitCanvas(src, max) {
  const long = Math.max(src.width, src.height);
  if (long <= max) {
    const c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    c.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0);
    return c;
  }
  const s = max / long;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(src.width * s));
  c.height = Math.max(1, Math.round(src.height * s));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/* ------------------------------------------------------------------------ */
/* 9. QUALITY GATE (mirrors preprocessing/quality_checks.py)                */
/* ------------------------------------------------------------------------ */
/* Order matters and is the same as Python: darkness is reported BEFORE blur,
   because low light causes a longer exposure which causes motion blur. Telling
   someone to hold still when the real fix is the flash is useless advice. */
export function gradeFrame(quality) {
  const { sharpness, brightness, leafFraction } = quality;

  if (brightness < DARK_V)   return { ok: false, key: 'too_dark',    tone: 'bad'  };
  if (brightness > BRIGHT_V) return { ok: false, key: 'overexposed', tone: 'warn' };
  if (sharpness < LIVE_BLUR_WARN) return { ok: false, key: 'blurry', tone: 'bad'  };
  if (leafFraction < MIN_LEAF)    return { ok: false, key: 'no_leaf', tone: 'warn' };
  if (sharpness < LIVE_BLUR_OK)   return { ok: true,  key: 'soft',    tone: 'warn' };
  if (leafFraction < 0.30)        return { ok: true,  key: 'closer',  tone: 'warn' };
  return { ok: true, key: 'ready', tone: 'good' };
}
