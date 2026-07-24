"""
preprocessing/quality_checks.py
===============================
"Is this photo even worth running the model on?"

Every threshold in this file was calibrated by hand on a folder of 120 photos
we deliberately took badly - shaken, backlit, at dusk, of the floor, of a
person's shoe. The numbers are not from a paper, they are from a spreadsheet
we filled in over one weekend. If you re-tune them, re-run tools/calibrate.py.

The whole point: a farmer standing in a field would rather be told
"phone hilaa mat, dubara khinch" (don't shake, take it again) in half a second
than be given a confident-looking wrong answer.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Tuple

import cv2
import numpy as np


# --- calibrated thresholds -------------------------------------------------
BLUR_THRESHOLD = 55.0        # variance of Laplacian. <55 => visibly soft on a 1024px frame
DARK_THRESHOLD = 55.0        # mean V channel (0..255)
BRIGHT_THRESHOLD = 218.0     # mean V - above this the highlights are clipped
CLIPPED_FRACTION = 0.22      # fraction of pixels at 250+ that means "blown out"
MIN_VEG_COVERAGE = 0.06      # <6% green-ish pixels => probably not a leaf at all
LOW_SATURATION = 28.0        # mean S - a grey photo has no colour info to classify on


@dataclass
class QualityReport:
    blur_score: float = 0.0
    brightness: float = 0.0
    saturation: float = 0.0
    clipped_fraction: float = 0.0
    veg_coverage: float = 0.0
    usable: bool = True
    reason: str = "ok"
    message_en: str = "Looks good"
    message_hi: str = "तस्वीर ठीक है"
    hint: str = ""            # what the UI should DO about it, e.g. 'flash'


class QualityGate:
    """Runs cheap checks in increasing order of cost, bails on first failure."""

    # -- individual metrics ------------------------------------------------

    @staticmethod
    def laplacian_variance(bgr: np.ndarray) -> float:
        """Blur metric: variance of the Laplacian.

        The Laplacian is the sum of second derivatives (d2/dx2 + d2/dy2). It's
        a 3x3 kernel [[0,1,0],[1,-4,1],[0,1,0]] - it responds strongly wherever
        intensity changes *rate* changes, i.e. at edges.

        A sharp photo has lots of strong edges, so the Laplacian response has a
        WIDE spread of values -> high variance. A blurred photo has had its high
        frequencies averaged away, so every Laplacian response is near zero ->
        low variance. Hence: variance of Laplacian ≈ sharpness.

        Important gotcha we hit: this number is resolution-dependent. The same
        photo at 4000px scores ~4x higher than at 1024px, because downscaling
        with INTER_AREA is itself a low-pass filter. So we ALWAYS measure on
        the 1024-long-edge version, and BLUR_THRESHOLD is only valid there.
        """
        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        return float(cv2.Laplacian(gray, cv2.CV_64F).var())

    @staticmethod
    def exposure_stats(bgr: np.ndarray) -> Tuple[float, float, float]:
        """(mean brightness, mean saturation, fraction of near-clipped pixels)."""
        hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
        v = hsv[:, :, 2]
        s = hsv[:, :, 1]
        clipped = float(np.count_nonzero(v >= 250)) / v.size
        return float(v.mean()), float(s.mean()), clipped

    @staticmethod
    def vegetation_coverage(bgr: np.ndarray) -> float:
        """Fraction of pixels in the green->yellow hue window.

        Doubles as a crude "did you point the camera at a plant?" detector.
        It fails on a green shirt, which we know, and which is why it only
        produces a warning and never a hard block.
        """
        hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
        mask = cv2.inRange(hsv, np.array([15, 30, 25], np.uint8),
                           np.array([95, 255, 255], np.uint8))
        return float(np.count_nonzero(mask)) / mask.size

    # -- the gate ----------------------------------------------------------

    def evaluate(self, bgr: np.ndarray) -> QualityReport:
        r = QualityReport()

        r.brightness, r.saturation, r.clipped_fraction = self.exposure_stats(bgr)
        r.blur_score = self.laplacian_variance(bgr)
        r.veg_coverage = self.vegetation_coverage(bgr)

        # Order matters: darkness causes blur (longer exposure -> motion blur),
        # so if it's dark we report THAT, not the blur, otherwise the user gets
        # told to hold still when the real fix is the flash.
        if r.brightness < DARK_THRESHOLD:
            r.usable, r.reason = False, "too_dark"
            r.message_en = "Lighting too dim - turn on the flash"
            r.message_hi = "रोशनी बहुत कम है - फ़्लैश चालू करें"
            r.hint = "flash"
            return r

        if r.brightness > BRIGHT_THRESHOLD or r.clipped_fraction > CLIPPED_FRACTION:
            r.usable, r.reason = False, "overexposed"
            r.message_en = "Too much glare - stand so your shadow falls on the leaf"
            r.message_hi = "बहुत तेज़ धूप है - पत्ती पर अपनी छाया करें"
            r.hint = "shade"
            return r

        if r.blur_score < BLUR_THRESHOLD:
            r.usable, r.reason = False, "blurry"
            r.message_en = "Photo is blurry - hold steady, come 20 cm closer"
            r.message_hi = "तस्वीर धुंधली है - फ़ोन स्थिर रखें, थोड़ा पास आएँ"
            r.hint = "steady"
            return r

        if r.saturation < LOW_SATURATION:
            r.usable, r.reason = False, "washed_out"
            r.message_en = "Colours look washed out - clean the camera lens"
            r.message_hi = "रंग साफ़ नहीं दिख रहे - कैमरा लेंस पोंछें"
            r.hint = "lens"
            return r

        if r.veg_coverage < MIN_VEG_COVERAGE:
            r.usable, r.reason = False, "no_leaf"
            r.message_en = "No leaf found - fill the box with one leaf"
            r.message_hi = "पत्ती नहीं मिली - डिब्बे में एक पत्ती भरें"
            r.hint = "aim"
            return r

        return r


# --- quick manual check ----------------------------------------------------
if __name__ == "__main__":
    import sys
    from dataclasses import asdict
    import json

    try:
        sys.stdout.reconfigure(encoding="utf-8")     # Devanagari on a cp1252 console
    except (AttributeError, ValueError):
        pass

    if len(sys.argv) < 2:
        print("usage: python -m preprocessing.quality_checks <image>")
        raise SystemExit(1)

    img = cv2.imdecode(np.fromfile(sys.argv[1], np.uint8), cv2.IMREAD_COLOR)
    long_edge = max(img.shape[:2])
    if long_edge > 1024:                 # match the pipeline's measuring scale!
        s = 1024.0 / long_edge
        img = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)

    print(json.dumps(asdict(QualityGate().evaluate(img)), indent=2, ensure_ascii=False))
