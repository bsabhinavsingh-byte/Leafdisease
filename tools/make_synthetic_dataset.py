"""
tools/make_synthetic_dataset.py
==============================
Generates a small SYNTHETIC, labelled leaf dataset so the classic-ML training
pipeline (model/train_classic.py) can be run and demonstrated WITHOUT first
downloading the 2 GB PlantVillage set.

These are procedurally drawn approximations - green tissue with class-typical
lesions - NOT real photos. They are enough to prove the training pipeline works
end to end and to sanity-check the feature extractor. For real accuracy numbers
in your submission, retrain on real PlantVillage images (see model/train_classic.py).

Run:
    python tools/make_synthetic_dataset.py --out data/raw_synth --per-class 45
    python -m model.train_classic --data data/raw_synth
"""

from __future__ import annotations

import argparse
import os
import numpy as np
import cv2

CLASSES = ["healthy", "rust", "blight", "nitrogen", "pest_damage", "brown_spot"]


def _leaf_base(rng, w=360, h=460):
    """Textured green leaf with a lighting gradient and a midrib."""
    img = np.zeros((h, w, 3), np.uint8)
    yy, xx = np.mgrid[0:h, 0:w]
    tex = (np.sin(xx * 0.06) * 8 + np.cos(yy * 0.05) * 8
           + rng.normal(0, 9, (h, w)))
    img[:, :, 0] = np.clip(55 + tex - 5, 20, 200)               # B
    img[:, :, 1] = np.clip(150 + tex - (yy - h / 2) * 0.06, 40, 240)  # G
    img[:, :, 2] = np.clip(45 + tex, 20, 200)                   # R
    # midrib + a few veins
    cv2.line(img, (w // 2, 8), (w // 2, h - 8), (40, 90, 35), 3)
    for _ in range(6):
        y0 = rng.integers(30, h - 30)
        cv2.line(img, (w // 2, y0), (int(rng.integers(20, w - 20)),
                 int(rng.integers(20, h - 20))), (40, 85, 32), 1)
    return img


def _spots(img, rng, color, n, rmin, rmax):
    for _ in range(n):
        c = (int(rng.integers(30, img.shape[1] - 30)),
             int(rng.integers(30, img.shape[0] - 30)))
        r = int(rng.integers(rmin, rmax))
        cv2.circle(img, c, r, color, -1)


def make(cls, rng):
    img = _leaf_base(rng)
    h, w = img.shape[:2]
    if cls == "healthy":
        pass
    elif cls == "rust":                       # many small saturated-orange dots
        _spots(img, rng, (25, 110, 200), rng.integers(120, 200), 2, 4)
    elif cls == "blight":                     # few big grey-brown patches
        _spots(img, rng, (70, 85, 95), rng.integers(4, 8), 26, 46)
    elif cls == "nitrogen":                   # uniform yellowing, no lesions
        yy, xx = np.mgrid[0:h, 0:w]
        img[:, :, 0] = np.clip(60 + np.sin(xx * 0.05) * 8, 30, 200)
        img[:, :, 1] = np.clip(175 + np.cos(yy * 0.05) * 8, 60, 240)
        img[:, :, 2] = np.clip(180 + np.sin(xx * 0.05) * 8, 60, 240)
    elif cls == "pest_damage":                # holes eaten through
        for _ in range(int(rng.integers(6, 11))):
            c = (int(rng.integers(40, w - 40)), int(rng.integers(40, h - 40)))
            pts = []
            base = rng.integers(16, 30)
            for a in np.arange(0, 6.3, 0.5):
                rr = base * (0.7 + rng.random() * 0.5)
                pts.append([int(c[0] + np.cos(a) * rr), int(c[1] + np.sin(a) * rr)])
            cv2.fillPoly(img, [np.array(pts, np.int32)], (14, 14, 14))
    elif cls == "brown_spot":                 # many small brown target spots
        for _ in range(int(rng.integers(18, 30))):
            c = (int(rng.integers(30, w - 30)), int(rng.integers(30, h - 30)))
            cv2.circle(img, c, int(rng.integers(6, 11)), (40, 70, 100), -1)
            cv2.circle(img, c, int(rng.integers(2, 4)), (60, 90, 120), -1)
    # mild per-image brightness/colour jitter so the RF can't cheat on a constant
    img = np.clip(img.astype(np.int16) + rng.integers(-12, 12), 0, 255).astype(np.uint8)
    return img


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/raw_synth")
    ap.add_argument("--per-class", type=int, default=45)
    ap.add_argument("--seed", type=int, default=7)
    args = ap.parse_args()

    rng = np.random.default_rng(args.seed)
    for cls in CLASSES:
        d = os.path.join(args.out, cls)
        os.makedirs(d, exist_ok=True)
        for i in range(args.per_class):
            img = make(cls, rng)
            cv2.imwrite(os.path.join(d, f"{cls}_{i:03d}.jpg"), img,
                        [cv2.IMWRITE_JPEG_QUALITY, 92])
        print(f"  {cls:<14} {args.per_class} images -> {d}")
    print(f"\nDone. Now: python -m model.train_classic --data {args.out}")


if __name__ == "__main__":
    main()
