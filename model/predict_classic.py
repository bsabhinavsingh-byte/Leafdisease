"""
model/predict_classic.py
=======================
Load the trained RandomForest and classify a single leaf image. This is the
script to run on camera in the submission video - it shows the model making a
real prediction, with the confidence and the reason (top feature values).

Run:
    python -m model.predict_classic --image samples/leaf.jpg
    python -m model.predict_classic --image myleaf.jpg --model model/artifacts_classic/rf_model.joblib
"""

from __future__ import annotations

import argparse
import json
import os
import sys

import numpy as np

from preprocessing.features import extract_feature_vector, FEATURE_NAMES


def predict(image_path: str, model_path: str) -> dict:
    import joblib
    bundle = joblib.load(model_path)
    clf, classes = bundle["pipeline"], bundle["classes"]

    vec = extract_feature_vector(image_path)
    if vec is None:
        raise SystemExit(f"Could not read image: {image_path}")

    proba = clf.predict_proba(vec.reshape(1, -1))[0]
    order = np.argsort(proba)[::-1]
    best = int(order[0])

    # a short human reason from the most-important non-trivial feature values
    reason_bits = []
    for name, val in sorted(zip(FEATURE_NAMES, vec), key=lambda kv: -kv[1]):
        if name in ("green_ratio", "leaf_fraction", "laplacian_var"):
            continue
        if val > 0.05:
            reason_bits.append(f"{name}={val:.2f}")
        if len(reason_bits) >= 3:
            break

    return {
        "prediction": classes[best],
        "confidence": round(float(proba[best]), 3),
        "top3": [{"class": classes[int(i)], "prob": round(float(proba[i]), 3)}
                 for i in order[:3]],
        "reason": ", ".join(reason_bits) or "mostly healthy green tissue",
    }


def main() -> None:
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except (AttributeError, ValueError):
        pass
    ap = argparse.ArgumentParser()
    ap.add_argument("--image", "-i", required=True)
    ap.add_argument("--model", "-m", default="model/artifacts_classic/rf_model.joblib")
    args = ap.parse_args()

    if not os.path.exists(args.model):
        raise SystemExit(f"No trained model at {args.model}. Run model.train_classic first.")

    result = predict(args.image, args.model)
    print(json.dumps(result, indent=2, ensure_ascii=False))
    print(f"\n  -> {result['prediction'].upper()}  "
          f"({result['confidence']*100:.0f}% confidence)")


if __name__ == "__main__":
    main()
