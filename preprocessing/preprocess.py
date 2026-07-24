"""
preprocessing/preprocess.py
===========================
KrishiNetra - crop leaf image preprocessing pipeline.
Team ByteBuffers, Class XII-A.

This is the file that turns "a photo taken by a farmer at 2 PM with a cracked
₹7000 phone camera" into "a 224x224x3 float32 tensor the CNN was actually
trained on".

Pipeline order (order matters, we tested swapping steps and it got worse):

    1. EXIF-safe load + orientation fix
    2. Quality gate        -> blur / exposure / is-there-even-a-leaf
    3. Grey-World white balance   (kills the yellow tint of evening light)
    4. BGR -> CIELAB, CLAHE on L only, LAB -> BGR   (local contrast)
    5. Non-local-means denoise (light) OR bilateral  (kills sensor noise, keeps edges)
    6. Leaf ROI crop via HSV vegetation mask + largest contour
    7. Letterbox resize to 224x224 (aspect ratio preserved - NO squashing)
    8. Normalize to the exact stats the model was trained with

Run it standalone:
    python -m preprocessing.preprocess --input samples/leaf.jpg --out out/ --debug

Import it:
    from preprocessing.preprocess import CropImagePreprocessor
    pre = CropImagePreprocessor()
    tensor, report = pre.run("leaf.jpg")
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from dataclasses import dataclass, field, asdict
from typing import Optional, Tuple, Dict, Any

import cv2
import numpy as np

from .quality_checks import QualityGate, QualityReport

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

# 224x224 because MobileNetV3-Small's default input is 224 and we did NOT want
# to retrain the whole backbone at a custom resolution on a school laptop.
TARGET_SIZE: Tuple[int, int] = (224, 224)

# ImageNet statistics. MobileNetV3 weights are ImageNet-pretrained, so during
# transfer learning we froze the first 8 blocks and kept the original
# normalization. If you fine-tune the whole net on your own data, recompute
# these over YOUR training set and update both here AND in ui/js/pipeline.js.
# (Getting these two out of sync cost us two days. See README §6.)
MEAN_RGB = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD_RGB = np.array([0.229, 0.224, 0.225], dtype=np.float32)

# HSV window for "this pixel is plant tissue" - covers healthy green through
# chlorotic yellow. OpenCV packs Hue into 0..179 (not 0..359) so it fits in a
# uint8, which is why these numbers look half of what you'd expect.
#            H     S    V
VEG_LOWER = np.array([15, 30, 25], dtype=np.uint8)    # yellow-ish
VEG_UPPER = np.array([95, 255, 255], dtype=np.uint8)  # blue-green


@dataclass
class PreprocessConfig:
    target_size: Tuple[int, int] = TARGET_SIZE

    # CLAHE. clip_limit is the important knob: too high and we amplify JPEG
    # blocking artifacts into fake "lesion speckles", too low and the pipeline
    # does nothing for backlit photos. 2.5 was the sweet spot over ~200 images.
    clahe_clip_limit: float = 2.5
    clahe_tile_grid: Tuple[int, int] = (8, 8)

    # Denoise. 'bilateral' is ~30x faster than 'nlm' and good enough for phone
    # JPEGs; we use nlm only in the offline training-data build.
    denoise_method: str = "bilateral"          # 'bilateral' | 'nlm' | 'none'
    bilateral_d: int = 7
    bilateral_sigma_color: float = 45.0
    bilateral_sigma_space: float = 45.0

    white_balance: bool = True
    auto_crop_leaf: bool = True
    crop_padding: float = 0.06                 # 6% margin so we don't cut lesions at the leaf edge

    run_quality_gate: bool = True
    strict: bool = False                       # if True, raise instead of warn on bad quality


@dataclass
class PreprocessReport:
    """Everything the UI / logs need to explain what happened to the image."""
    source: str = ""
    original_shape: Tuple[int, int, int] = (0, 0, 0)
    quality: Dict[str, Any] = field(default_factory=dict)
    steps_applied: list = field(default_factory=list)
    leaf_coverage: float = 0.0      # fraction of frame that looked like vegetation
    roi_box: Optional[Tuple[int, int, int, int]] = None
    elapsed_ms: float = 0.0
    ok: bool = True
    message_en: str = "OK"
    message_hi: str = "ठीक है"

    def to_json(self) -> str:
        return json.dumps(asdict(self), indent=2, ensure_ascii=False)


class CropImagePreprocessor:
    """The whole pipeline, as one reusable object.

    Kept as a class (not loose functions) mainly so the CLAHE object is created
    once instead of per-image - cv2.createCLAHE allocates its lookup tables on
    construction and calling it in a loop over 5000 training images was
    measurably slower.
    """

    def __init__(self, config: Optional[PreprocessConfig] = None):
        self.cfg = config or PreprocessConfig()
        self._clahe = cv2.createCLAHE(
            clipLimit=self.cfg.clahe_clip_limit,
            tileGridSize=self.cfg.clahe_tile_grid,
        )
        self._gate = QualityGate()

    # -- 1. LOAD -----------------------------------------------------------

    @staticmethod
    def load_bgr(path: str) -> np.ndarray:
        """Read an image as BGR uint8, honouring EXIF rotation.

        cv2.imread silently ignores the EXIF orientation tag, which is why
        phone photos taken in portrait came out sideways for us. IMREAD_COLOR
        combined with cv2.IMREAD_IGNORE_ORIENTATION being *off* by default in
        4.x means we get the rotation applied - but we assert the shape anyway
        because different OpenCV builds disagree about this.
        """
        if not os.path.exists(path):
            raise FileNotFoundError(f"No image at: {path}")

        # np.fromfile + imdecode instead of cv2.imread: imread chokes on
        # non-ASCII paths on Windows, and half our test images were in a folder
        # called "फसल_नमूने".
        buf = np.fromfile(path, dtype=np.uint8)
        img = cv2.imdecode(buf, cv2.IMREAD_COLOR)
        if img is None:
            raise ValueError(f"OpenCV could not decode this file (corrupt / not an image): {path}")
        return img

    # -- 3. WHITE BALANCE --------------------------------------------------

    @staticmethod
    def grey_world_white_balance(bgr: np.ndarray) -> np.ndarray:
        """Grey-World assumption: the average of a natural scene is grey.

        So if the mean of the B, G, R channels differ, that difference IS the
        colour cast of the light source. We scale each channel by
        (overall_mean / channel_mean) to push all three means together.

        Why this matters here: our classifier keys heavily on hue (yellow =
        chlorosis, brown = necrosis, orange = rust pustules). A photo shot at
        golden hour has every pixel pushed ~15 degrees toward orange, and the
        model was reading healthy leaves as rust-infected. This one function
        fixed about 40% of our false positives in evening test shots.

        Caveat we ran into: on a photo that is genuinely mostly one colour
        (extreme close-up of a fully yellow leaf) Grey-World over-corrects and
        drags it back toward green. We clamp the per-channel gain to [0.6, 1.7]
        to stop it destroying real symptoms.
        """
        img = bgr.astype(np.float32)
        means = img.reshape(-1, 3).mean(axis=0)          # [meanB, meanG, meanR]
        means[means < 1.0] = 1.0                          # guard: never divide by ~0
        grey = means.mean()
        gains = np.clip(grey / means, 0.6, 1.7)
        img *= gains                                      # broadcast over H,W
        return np.clip(img, 0, 255).astype(np.uint8)

    # -- 4. CLAHE ----------------------------------------------------------

    def clahe_lab(self, bgr: np.ndarray) -> np.ndarray:
        """Contrast Limited Adaptive Histogram Equalization, on L* only.

        THE IMPORTANT BIT: we convert BGR -> CIELAB and equalize only the L
        (lightness) channel, then convert back.

        Why not just equalize B, G and R? Because RGB channels are correlated
        with both brightness AND colour. Equalizing them independently applies
        three *different* non-linear curves to the three channels, which moves
        the pixel to a different hue. A brown necrotic lesion would come back
        out reddish-purple. CIELAB deliberately separates lightness (L, 0..100)
        from chromaticity (a*: green<->red, b*: blue<->yellow), so touching L
        alone changes how bright the pixel is without changing what colour it
        is. That's exactly the property we want, because every downstream
        feature we compute is a hue threshold.

        (The BGR->LAB conversion itself is: gamma-decode sRGB, multiply by the
        3x3 sRGB->XYZ matrix under a D65 white point, then the non-linear
        cube-root compression f(t)=t^(1/3) that makes LAB perceptually uniform.
        OpenCV does all of that in cvtColor and scales L to 0..255 for uint8.)

        'Adaptive' = it equalizes 8x8 tiles separately, so a photo that is
        half in shadow and half in sunlight gets both halves fixed. 'Contrast
        Limited' = the histogram is clipped at clipLimit and the clipped mass
        redistributed, which stops flat regions (sky, soil) from getting their
        noise blown up into visible grain.
        """
        lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
        l, a, b = cv2.split(lab)
        l_eq = self._clahe.apply(l)              # only L is touched. a,b untouched => hue preserved
        return cv2.cvtColor(cv2.merge((l_eq, a, b)), cv2.COLOR_LAB2BGR)

    # -- 5. DENOISE --------------------------------------------------------

    def denoise(self, bgr: np.ndarray) -> np.ndarray:
        """Edge-preserving noise reduction.

        Cheap phone sensors in low light produce chroma noise that our lesion
        blob detector happily reports as 50 tiny diseased spots. A plain
        Gaussian blur would kill the noise but also soften genuine lesion
        boundaries, and lesion *edge sharpness* is one of our features.

        Bilateral filter = Gaussian in space AND in intensity. Two pixels are
        averaged together only if they are both close together and similar in
        value, so it smooths within a region but refuses to smooth across an
        edge. sigma_color=45 is roughly "treat pixels within 45 grey levels as
        the same surface".
        """
        m = self.cfg.denoise_method
        if m == "none":
            return bgr
        if m == "nlm":
            # Non-local means: much better, ~1.5 s per image on our laptop.
            # Offline dataset prep only, never in the live path.
            return cv2.fastNlMeansDenoisingColored(bgr, None, 6, 6, 7, 21)
        return cv2.bilateralFilter(
            bgr,
            self.cfg.bilateral_d,
            self.cfg.bilateral_sigma_color,
            self.cfg.bilateral_sigma_space,
        )

    # -- 6. LEAF ROI -------------------------------------------------------

    @staticmethod
    def vegetation_mask(bgr: np.ndarray) -> np.ndarray:
        """Binary mask of 'plant-ish' pixels, cleaned with morphology."""
        hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
        mask = cv2.inRange(hsv, VEG_LOWER, VEG_UPPER)

        # Opening (erode->dilate) removes salt-and-pepper specks of background
        # that happened to fall in the hue window (dry soil is yellowish!).
        # Closing (dilate->erode) then fills the holes that dark necrotic
        # patches punch through the middle of a leaf - those holes ARE the
        # disease, we must not let them split the leaf into two contours.
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
        mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, k, iterations=1)
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k, iterations=3)
        return mask

    def find_leaf_roi(self, bgr: np.ndarray) -> Tuple[Optional[Tuple[int, int, int, int]], float]:
        """Largest vegetation contour -> padded bounding box + coverage ratio."""
        mask = self.vegetation_mask(bgr)
        h, w = mask.shape
        coverage = float(np.count_nonzero(mask)) / float(h * w)

        contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not contours:
            return None, coverage

        biggest = max(contours, key=cv2.contourArea)
        # Reject if the "leaf" is a speck - probably a green bottle cap or noise.
        if cv2.contourArea(biggest) < 0.04 * h * w:
            return None, coverage

        x, y, bw, bh = cv2.boundingRect(biggest)
        pad_x, pad_y = int(bw * self.cfg.crop_padding), int(bh * self.cfg.crop_padding)
        x0, y0 = max(0, x - pad_x), max(0, y - pad_y)
        x1, y1 = min(w, x + bw + pad_x), min(h, y + bh + pad_y)
        return (x0, y0, x1, y1), coverage

    # -- 7. RESIZE ---------------------------------------------------------

    @staticmethod
    def letterbox(bgr: np.ndarray, size: Tuple[int, int]) -> np.ndarray:
        """Resize to `size` keeping aspect ratio, padding with edge-ish grey.

        cv2.resize straight to 224x224 squashes a 4:3 photo, and a squashed
        leaf changes the shape features (lesion circularity is one of ours).
        So: scale by min(sw/w, sh/h), then pad. We pad with the median colour
        of the image border rather than black, because a hard black frame
        creates a huge artificial gradient that the first conv layer picks up
        as an edge.

        INTER_AREA for downscaling - it box-averages the source pixels, which
        is the correct anti-aliased answer. INTER_LINEAR would alias and turn
        fine rust pustules into moire.
        """
        th, tw = size
        h, w = bgr.shape[:2]
        scale = min(tw / w, th / h)
        nw, nh = max(1, int(round(w * scale))), max(1, int(round(h * scale)))

        interp = cv2.INTER_AREA if scale < 1.0 else cv2.INTER_LINEAR
        resized = cv2.resize(bgr, (nw, nh), interpolation=interp)

        border = np.concatenate([
            bgr[0, :, :], bgr[-1, :, :], bgr[:, 0, :], bgr[:, -1, :]
        ], axis=0)
        pad_val = np.median(border, axis=0).astype(np.uint8).tolist()

        canvas = np.full((th, tw, 3), pad_val, dtype=np.uint8)
        top, left = (th - nh) // 2, (tw - nw) // 2
        canvas[top:top + nh, left:left + nw] = resized
        return canvas

    # -- 8. NORMALIZE ------------------------------------------------------

    @staticmethod
    def to_tensor(bgr224: np.ndarray, batched: bool = True) -> np.ndarray:
        """uint8 BGR HWC  ->  float32 RGB NHWC, ImageNet-normalized.

        Three separate gotchas live in these four lines:
          1. OpenCV is BGR, every pretrained net expects RGB. Forgetting this
             does not crash - it just quietly costs you ~12% accuracy, because
             the net sees every leaf as blue-ish. We only caught it by printing
             a saliency map.
          2. Scale to 0..1 BEFORE subtracting the mean - the ImageNet mean is
             expressed in 0..1 units, not 0..255.
          3. Keras/TFLite want NHWC (batch, 224, 224, 3). PyTorch wants NCHW.
             We export to TFLite/ONNX-from-TF, so NHWC. If you swap to a torch
             backbone, add a .transpose(0, 3, 1, 2) here.
        """
        rgb = cv2.cvtColor(bgr224, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
        rgb = (rgb - MEAN_RGB) / STD_RGB
        return rgb[np.newaxis, ...] if batched else rgb          # (1, 224, 224, 3)

    # -- ORCHESTRATION -----------------------------------------------------

    def run(
        self,
        image: "str | np.ndarray",
        debug_dir: Optional[str] = None,
    ) -> Tuple[Optional[np.ndarray], PreprocessReport]:
        """Full pipeline. Returns (tensor, report).

        `tensor` is None if the quality gate rejected the image in strict mode.
        The report always comes back populated so the UI can show the user a
        useful message instead of a spinner that never ends.
        """
        t0 = time.perf_counter()
        rep = PreprocessReport()

        if isinstance(image, str):
            rep.source = image
            bgr = self.load_bgr(image)
        else:
            rep.source = "<ndarray>"
            bgr = image.copy()

        rep.original_shape = bgr.shape

        # --- huge images: pre-shrink before anything expensive ---
        # A 48 MP phone photo is 8000px wide. Bilateral filtering that takes
        # 11 seconds. We cap the long edge at 1024 first; every measurement we
        # take afterwards is scale-invariant (ratios, not pixel counts), so
        # this changes nothing about the result and makes it ~40x faster.
        long_edge = max(bgr.shape[:2])
        if long_edge > 1024:
            s = 1024.0 / long_edge
            bgr = cv2.resize(bgr, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
            rep.steps_applied.append(f"downscale x{s:.3f}")

        stages = {"00_input": bgr.copy()}

        # --- 2. quality gate ---
        if self.cfg.run_quality_gate:
            q: QualityReport = self._gate.evaluate(bgr)
            rep.quality = asdict(q)
            if not q.usable:
                rep.ok = False
                rep.message_en = q.message_en
                rep.message_hi = q.message_hi
                rep.elapsed_ms = (time.perf_counter() - t0) * 1000.0
                if self.cfg.strict:
                    raise ValueError(f"Quality gate rejected image: {q.message_en}")
                # Non-strict: we still process it, but the caller knows the
                # confidence should be treated with suspicion. Real farmers do
                # not get a second chance at a photo when it's raining.

        # --- 3. white balance ---
        if self.cfg.white_balance:
            bgr = self.grey_world_white_balance(bgr)
            rep.steps_applied.append("grey_world_wb")
            stages["01_white_balance"] = bgr.copy()

        # --- 4. CLAHE ---
        bgr = self.clahe_lab(bgr)
        rep.steps_applied.append(
            f"clahe_lab(clip={self.cfg.clahe_clip_limit}, tiles={self.cfg.clahe_tile_grid})")
        stages["02_clahe"] = bgr.copy()

        # --- 5. denoise ---
        bgr = self.denoise(bgr)
        rep.steps_applied.append(f"denoise:{self.cfg.denoise_method}")
        stages["03_denoise"] = bgr.copy()

        # --- 6. ROI ---
        if self.cfg.auto_crop_leaf:
            box, coverage = self.find_leaf_roi(bgr)
            rep.leaf_coverage = round(coverage, 4)
            if box is not None:
                x0, y0, x1, y1 = box
                rep.roi_box = box
                bgr = bgr[y0:y1, x0:x1]
                rep.steps_applied.append(f"roi_crop{box}")
                stages["04_roi"] = bgr.copy()
            else:
                rep.steps_applied.append("roi_crop:skipped(no leaf contour)")

        # --- 7 & 8 ---
        bgr224 = self.letterbox(bgr, self.cfg.target_size)
        stages["05_resized"] = bgr224.copy()
        tensor = self.to_tensor(bgr224)
        rep.steps_applied.append(f"letterbox{self.cfg.target_size}")
        rep.steps_applied.append("normalize:imagenet")

        rep.elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        if debug_dir:
            os.makedirs(debug_dir, exist_ok=True)
            for name, img in stages.items():
                cv2.imwrite(os.path.join(debug_dir, f"{name}.jpg"), img)

        return tensor, rep


# ---------------------------------------------------------------------------
# Batch helper - used to build the training set from raw folder-per-class data
# ---------------------------------------------------------------------------

def preprocess_folder(src_dir: str, dst_dir: str, config: Optional[PreprocessConfig] = None) -> Dict[str, int]:
    """Walk src_dir/<class_name>/*.jpg, write processed 224x224 JPEGs to dst_dir.

    We keep the output as JPEG rather than .npy because 12 classes x ~1800
    images of float32 tensors is 2.7 GB and our laptops have 256 GB SSDs that
    were already full of Minecraft.
    """
    cfg = config or PreprocessConfig()
    cfg.denoise_method = "nlm"       # offline: we can afford the good denoiser
    pre = CropImagePreprocessor(cfg)
    counts: Dict[str, int] = {}

    for cls in sorted(os.listdir(src_dir)):
        cls_src = os.path.join(src_dir, cls)
        if not os.path.isdir(cls_src):
            continue
        cls_dst = os.path.join(dst_dir, cls)
        os.makedirs(cls_dst, exist_ok=True)
        n = 0
        for fname in os.listdir(cls_src):
            if not fname.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
                continue
            try:
                _, _ = pre.run(os.path.join(cls_src, fname))
                bgr = pre.load_bgr(os.path.join(cls_src, fname))
                out = pre.letterbox(pre.denoise(pre.clahe_lab(
                    pre.grey_world_white_balance(bgr))), cfg.target_size)
                cv2.imwrite(os.path.join(cls_dst, fname), out, [cv2.IMWRITE_JPEG_QUALITY, 95])
                n += 1
            except Exception as e:                      # noqa: BLE001 - we want the loop to survive
                print(f"  [skip] {cls}/{fname}: {e}")
        counts[cls] = n
        print(f"{cls:<38} {n:>5} images")
    return counts


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def _main() -> None:
    # The report carries Hindi (Devanagari) strings and we print them. The
    # default Windows console codepage is cp1252, which cannot encode those and
    # throws UnicodeEncodeError. Reconfigure stdout to UTF-8 up front so this
    # runs on a stock school-lab Windows box, not just our Linux Colab.
    try:
        sys.stdout.reconfigure(encoding="utf-8")     # Python 3.7+
    except (AttributeError, ValueError):
        pass

    ap = argparse.ArgumentParser(description="KrishiNetra leaf image preprocessing")
    ap.add_argument("--input", "-i", required=True, help="image file OR folder-per-class directory")
    ap.add_argument("--out", "-o", default="out", help="output directory")
    ap.add_argument("--debug", action="store_true", help="dump every intermediate stage as JPEG")
    ap.add_argument("--batch", action="store_true", help="treat --input as a dataset root")
    ap.add_argument("--no-wb", action="store_true", help="disable grey-world white balance")
    ap.add_argument("--clip", type=float, default=2.5, help="CLAHE clip limit")
    args = ap.parse_args()

    cfg = PreprocessConfig(white_balance=not args.no_wb, clahe_clip_limit=args.clip)

    if args.batch:
        counts = preprocess_folder(args.input, args.out, cfg)
        print(f"\nDone. {sum(counts.values())} images across {len(counts)} classes -> {args.out}")
        return

    pre = CropImagePreprocessor(cfg)
    tensor, report = pre.run(args.input, debug_dir=os.path.join(args.out, "stages") if args.debug else None)

    print(report.to_json())
    if tensor is not None:
        print(f"\ntensor shape : {tensor.shape}      dtype: {tensor.dtype}")
        print(f"tensor range : [{tensor.min():.3f}, {tensor.max():.3f}]  (expect roughly -2.2 .. +2.6)")
        np.save(os.path.join(args.out, "tensor.npy"), tensor)
        print(f"saved        : {os.path.join(args.out, 'tensor.npy')}")


if __name__ == "__main__":
    _main()
