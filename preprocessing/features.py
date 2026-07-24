"""
preprocessing/features.py
=========================
Handcrafted feature extraction for the CLASSIC-ML classifier (RandomForest /
SVM). This is the Python twin of the 7-D feature vector that `ui/js/pipeline.js`
computes in the browser, plus a few extra features we can afford offline where
we are not on a ~4 Hz live loop.

Why handcrafted features + RandomForest at all, when we also have the CNN:
  - The CyberWeavers brief explicitly calls for it (OpenCV/NumPy preprocessing,
    K-means segmentation, handcrafted colour/texture features, Random Forest,
    scikit-learn). RF is named as the highest-precision classic model for crop
    disease in the brief.
  - It TRAINS IN SECONDS on a normal laptop CPU — no GPU, no hours of waiting -
    so it is the model a two-person school team can actually train, retrain,
    and demonstrate live in a submission video.
  - The features are human-readable, so the model is explainable: you can say
    "it keyed on brown lesion area and edge density", which the CNN cannot.

The feature vector (17-D) - every value is scale-invariant (a ratio or a
normalized statistic), so image size does not change it:

    0  green_ratio          fraction of leaf that is healthy green
    1  yellow_ratio         chlorosis
    2  brown_ratio          brown/blight lesion
    3  dark_ratio           necrotic / very dark lesion
    4  orange_speckle       rust-coloured, speckle-weighted
    5  lesion_area_frac     total diseased fraction (brown+dark)
    6  edge_density         Sobel edge fraction (texture)
    7  hole_fraction        enclosed holes -> insect/pest damage
    8  hue_mean             mean hue over leaf pixels (0..1)
    9  hue_std              hue spread (mottling/mosaic tends to be high)
    10 sat_mean             mean saturation
    11 val_mean             mean brightness
    12 val_std              brightness spread (patchiness)
    13 lesion_blob_count    number of distinct lesion blobs (normalized)
    14 largest_blob_frac    biggest single lesion / leaf area
    15 laplacian_var        blur/sharpness (also a texture cue)
    16 leaf_fraction        how much of the frame is leaf

Use:
    from preprocessing.features import extract_feature_vector, FEATURE_NAMES
    vec = extract_feature_vector("leaf.jpg")          # -> np.ndarray (17,)
"""

from __future__ import annotations

import os
from typing import List, Optional, Tuple

import cv2
import numpy as np

FEATURE_NAMES: List[str] = [
    "green_ratio", "yellow_ratio", "brown_ratio", "dark_ratio",
    "orange_speckle", "lesion_area_frac", "edge_density", "hole_fraction",
    "hue_mean", "hue_std", "sat_mean", "val_mean", "val_std",
    "lesion_blob_count", "largest_blob_frac", "laplacian_var", "leaf_fraction",
]
N_FEATURES = len(FEATURE_NAMES)


# --- pixel classification, identical thresholds to ui/js/pipeline.js ---------
# OpenCV HSV: H in 0..179, S/V in 0..255. The JS side uses H 0..359, S/V 0..1,
# so every threshold here is the JS one rescaled (H*0.5, S*255, V*255).

def _classify_pixels(hsv: np.ndarray):
    """Return boolean masks (green, yellow, brown, dark, rust, leaf, lesion)."""
    H = hsv[:, :, 0].astype(np.float32)          # 0..179
    S = hsv[:, :, 1].astype(np.float32) / 255.0  # 0..1
    V = hsv[:, :, 2].astype(np.float32) / 255.0  # 0..1
    Hd = H * 2.0                                  # back to 0..359 to match JS

    dark   = (V < 0.22) & (S > 0.08)
    orange = (Hd <= 42) & (S > 0.18) & ~dark
    rust   = orange & (Hd >= 8) & (Hd <= 40) & (S > 0.38) & (V > 0.32)
    brown2 = (Hd <= 72) & (S > 0.12) & (V <= 0.55) & ~dark & ~orange
    brown  = (orange & (V >= 0.15) & (V <= 0.60)) | brown2
    yellow = (Hd >= 42) & (Hd <= 72) & (S > 0.25) & (V > 0.55) & ~brown
    green  = (Hd >= 62) & (Hd <= 175) & (S > 0.14) & (V > 0.13) & ~brown & ~yellow

    lesion = brown | dark
    leaf   = green | yellow | brown | dark
    return green, yellow, brown, dark, rust, leaf, lesion


def _enclosed_hole_fraction(leaf_mask: np.ndarray) -> float:
    """Fraction of leaf area that is an enclosed hole (eaten tissue).

    Same idea as the JS version: flood the background inward from the border;
    non-leaf pixels the flood cannot reach are holes surrounded by leaf. We use
    OpenCV's floodFill on the inverted mask, which is the fast C implementation
    of exactly that border flood.
    """
    h, w = leaf_mask.shape
    non_leaf = (leaf_mask == 0).astype(np.uint8)
    # floodFill needs a mask 2px larger than the image.
    ff = non_leaf.copy()
    ffmask = np.zeros((h + 2, w + 2), np.uint8)
    # flood from every border pixel that is background
    for x in range(w):
        if ff[0, x]:     cv2.floodFill(ff, ffmask, (x, 0), 2)
        if ff[h - 1, x]: cv2.floodFill(ff, ffmask, (x, h - 1), 2)
    for y in range(h):
        if ff[y, 0]:     cv2.floodFill(ff, ffmask, (0, y), 2)
        if ff[y, w - 1]: cv2.floodFill(ff, ffmask, (w - 1, y), 2)
    holes = int(np.count_nonzero(ff == 1))       # background not reached => hole
    leaf_area = int(np.count_nonzero(leaf_mask))
    return holes / max(1, leaf_area)


def _blob_stats(lesion_mask: np.ndarray) -> Tuple[int, float]:
    """(number of lesion blobs above min area, largest-blob fraction of leaf)."""
    num, labels, stats, _ = cv2.connectedComponentsWithStats(
        lesion_mask.astype(np.uint8), connectivity=4)
    if num <= 1:
        return 0, 0.0
    areas = stats[1:, cv2.CC_STAT_AREA]           # skip background label 0
    min_area = max(4, int(0.0004 * lesion_mask.size))
    kept = areas[areas >= min_area]
    total = lesion_mask.size
    largest = float(areas.max()) / total if areas.size else 0.0
    return int(kept.size), largest


def extract_features_bgr(bgr: np.ndarray) -> np.ndarray:
    """17-D feature vector from a BGR uint8 image (already the ROI leaf ideally)."""
    # work at a fixed size so texture stats are comparable across images
    long_edge = max(bgr.shape[:2])
    if long_edge > 512:
        s = 512.0 / long_edge
        bgr = cv2.resize(bgr, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)

    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    green, yellow, brown, dark, rust, leaf, lesion = _classify_pixels(hsv)

    leaf_n = max(1, int(np.count_nonzero(leaf)))
    total = bgr.shape[0] * bgr.shape[1]

    blob_count, largest_frac = _blob_stats(lesion)
    speckle_boost = min(1.0, blob_count / 18.0)

    # texture: Sobel edge density + Laplacian variance
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    edge_density = float(np.mean(np.hypot(gx, gy) > 90))
    lap_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())

    # hue/sat/val stats OVER LEAF PIXELS ONLY
    Hn = (hsv[:, :, 0].astype(np.float32) / 179.0)[leaf]
    Sn = (hsv[:, :, 1].astype(np.float32) / 255.0)[leaf]
    Vn = (hsv[:, :, 2].astype(np.float32) / 255.0)[leaf]
    if Hn.size == 0:
        Hn = np.zeros(1, np.float32); Sn = Hn; Vn = Hn

    hole_frac = _enclosed_hole_fraction(leaf.astype(np.uint8))

    vec = np.array([
        np.count_nonzero(green) / leaf_n,
        np.count_nonzero(yellow) / leaf_n,
        np.count_nonzero(brown) / leaf_n,
        np.count_nonzero(dark) / leaf_n,
        (np.count_nonzero(rust) / leaf_n) * speckle_boost,
        np.count_nonzero(lesion) / leaf_n,
        edge_density,
        hole_frac,
        float(Hn.mean()), float(Hn.std()),
        float(Sn.mean()), float(Vn.mean()), float(Vn.std()),
        min(1.0, blob_count / 30.0),
        largest_frac,
        min(1.0, lap_var / 2000.0),                # normalized sharpness
        leaf_n / total,
    ], dtype=np.float32)
    return vec


def extract_feature_vector(path: str, roi_crop: bool = True) -> Optional[np.ndarray]:
    """Load an image, (optionally) crop to the leaf, extract the 17-D features.

    IMPORTANT: we do NOT run grey-world white balance before extracting, and
    this is deliberate - it mirrors the browser (`pipeline.js` extracts features
    on the raw, pre-WB image). White balance's whole job is to change absolute
    colour, but every feature here IS an absolute-colour statistic, so WB'ing
    first corrupts them (it pushes brown lesions out of the leaf mask, and the
    hole detector then counts them as holes -> a leaf with lesions reports 68%
    "holes"). WB is for the CNN's tensor, not for these handcrafted features.
    We keep only the ROI crop, which just centres the leaf.
    """
    buf = np.fromfile(path, dtype=np.uint8)
    bgr = cv2.imdecode(buf, cv2.IMREAD_COLOR)
    if bgr is None:
        return None

    if roi_crop:
        try:
            from .preprocess import CropImagePreprocessor, PreprocessConfig
            pre = CropImagePreprocessor(PreprocessConfig(run_quality_gate=False))
            box, _ = pre.find_leaf_roi(bgr)        # ROI on RAW image, no WB
            if box is not None:
                x0, y0, x1, y1 = box
                bgr = bgr[y0:y1, x0:x1]
        except Exception:
            pass                                   # features still work uncropped

    return extract_features_bgr(bgr)


if __name__ == "__main__":
    import sys, json
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except (AttributeError, ValueError):
        pass
    if len(sys.argv) < 2:
        print("usage: python -m preprocessing.features <image>")
        raise SystemExit(1)
    v = extract_feature_vector(sys.argv[1])
    if v is None:
        print("could not read image"); raise SystemExit(1)
    print(json.dumps({n: round(float(x), 4) for n, x in zip(FEATURE_NAMES, v)}, indent=2))
