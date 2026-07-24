"""
model/train_classic.py
======================
Train the CLASSIC-ML crop-disease classifier: a RandomForest on the handcrafted
OpenCV/NumPy features from `preprocessing/features.py`.

This is the model a two-person school team can actually train and RE-train on a
normal laptop in under a minute, and explain on camera - which is exactly what
the CyberWeavers brief asks for (OpenCV/NumPy features -> Random Forest ->
scikit-learn, judged on Accuracy and Documentation). The deep MobileNetV3 in
`model/train.py` is the "if you have a GPU and a day" upgrade; this is the one
that ships.

Dataset layout (folder-per-class, same as the CNN):
    data/raw/
        healthy/           *.jpg
        tomato_early_blight/ ...
        maize_common_rust/  ...
        pest_damage/        ...        (optional 13th class - insect damage)

Run:
    python -m model.train_classic --data data/raw --out model/artifacts_classic

Outputs (all in --out):
    rf_model.joblib        the trained pipeline (scaler + RandomForest)
    labels.json            class order
    metrics.json           accuracy, macro precision/recall/F1, per-class
    confusion_matrix.png    (if matplotlib present)
    feature_importance.txt  which features the model actually used

Where to get real images: the PlantVillage dataset (free on Kaggle:
"plantvillage dataset") covers most of these classes. Download it, sort the
folders to match the class ids in data/diseases.json, and point --data at it.
On a subset of ~300 images/class this trains in well under a minute and reaches
usable accuracy; the numbers print at the end for your submission video.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from typing import List, Tuple

import numpy as np

from preprocessing.features import extract_feature_vector, FEATURE_NAMES


def load_dataset(root: str) -> Tuple[np.ndarray, np.ndarray, List[str]]:
    """Walk root/<class>/*.jpg, extract features, return X, y, class_names."""
    classes = sorted(d for d in os.listdir(root)
                     if os.path.isdir(os.path.join(root, d)))
    if not classes:
        raise SystemExit(f"No class folders under {root}")

    X, y = [], []
    for ci, cls in enumerate(classes):
        folder = os.path.join(root, cls)
        files = [f for f in os.listdir(folder)
                 if f.lower().endswith((".jpg", ".jpeg", ".png", ".webp"))]
        n = 0
        for f in files:
            try:
                vec = extract_feature_vector(os.path.join(folder, f))
                if vec is not None and np.all(np.isfinite(vec)):
                    X.append(vec); y.append(ci); n += 1
            except Exception as e:                 # noqa: BLE001 - keep going
                print(f"  [skip] {cls}/{f}: {e}")
        print(f"  {cls:<32} {n:>5} images")
    return np.asarray(X, np.float32), np.asarray(y, np.int64), classes


def train(root: str, out_dir: str, n_estimators: int, seed: int) -> dict:
    from sklearn.ensemble import RandomForestClassifier
    from sklearn.preprocessing import StandardScaler
    from sklearn.pipeline import Pipeline
    from sklearn.model_selection import train_test_split, cross_val_score
    from sklearn.metrics import (accuracy_score, precision_recall_fscore_support,
                                 classification_report, confusion_matrix)
    import joblib

    os.makedirs(out_dir, exist_ok=True)
    print("extracting features ...")
    t0 = time.perf_counter()
    X, y, classes = load_dataset(root)
    print(f"  {len(X)} samples, {len(classes)} classes, "
          f"{X.shape[1]} features, {time.perf_counter()-t0:.1f}s")

    if len(X) < len(classes) * 4:
        raise SystemExit("Too few images to train/test split meaningfully "
                         "(need at least ~4 per class).")

    # Stratified split so every class appears in both train and test.
    Xtr, Xte, ytr, yte = train_test_split(
        X, y, test_size=0.25, random_state=seed, stratify=y)

    # StandardScaler + RandomForest. The scaler is not strictly needed for a
    # forest (trees are scale-invariant) but it keeps the saved pipeline
    # identical in shape to an SVM variant and costs nothing.
    clf = Pipeline([
        ("scaler", StandardScaler()),
        ("rf", RandomForestClassifier(
            n_estimators=n_estimators,
            max_depth=None,
            min_samples_leaf=2,
            class_weight="balanced",       # our classes are imbalanced
            random_state=seed,
            n_jobs=-1)),
    ])

    print("training RandomForest ...")
    t1 = time.perf_counter()
    clf.fit(Xtr, ytr)
    train_s = time.perf_counter() - t1

    # --- evaluation: every metric the brief lists ---
    ypred = clf.predict(Xte)
    acc = accuracy_score(yte, ypred)
    prec, rec, f1, _ = precision_recall_fscore_support(
        yte, ypred, average="macro", zero_division=0)

    # k-fold cross-validation for a more honest accuracy estimate on small data
    k = min(5, np.bincount(y).min())
    cv = cross_val_score(clf, X, y, cv=max(2, k)) if k >= 2 else np.array([acc])

    report = classification_report(yte, ypred, target_names=classes,
                                   zero_division=0, output_dict=True)
    cm = confusion_matrix(yte, ypred)

    metrics = {
        "n_samples": int(len(X)),
        "n_classes": len(classes),
        "n_features": int(X.shape[1]),
        "accuracy": round(float(acc), 4),
        "precision_macro": round(float(prec), 4),
        "recall_macro": round(float(rec), 4),
        "f1_macro": round(float(f1), 4),
        "cv_accuracy_mean": round(float(cv.mean()), 4),
        "cv_accuracy_std": round(float(cv.std()), 4),
        "train_seconds": round(train_s, 2),
        "per_class": report,
    }

    # --- persist everything ---
    joblib.dump({"pipeline": clf, "classes": classes,
                 "feature_names": FEATURE_NAMES}, os.path.join(out_dir, "rf_model.joblib"))
    with open(os.path.join(out_dir, "labels.json"), "w", encoding="utf-8") as f:
        json.dump(classes, f, indent=2)
    with open(os.path.join(out_dir, "metrics.json"), "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2, ensure_ascii=False)

    # feature importances - the "explainability" story for the video
    importances = clf.named_steps["rf"].feature_importances_
    order = np.argsort(importances)[::-1]
    with open(os.path.join(out_dir, "feature_importance.txt"), "w", encoding="utf-8") as f:
        f.write("Feature importances (what the model actually used):\n\n")
        for i in order:
            f.write(f"  {FEATURE_NAMES[i]:<20} {importances[i]:.4f}\n")

    _save_confusion(cm, classes, out_dir)

    # --- print a clean summary for the submission video ---
    print("\n" + "=" * 52)
    print("  KrishiNetra classic model - RandomForest")
    print("=" * 52)
    print(f"  test accuracy      : {acc*100:5.1f} %")
    print(f"  macro precision    : {prec*100:5.1f} %")
    print(f"  macro recall       : {rec*100:5.1f} %")
    print(f"  macro F1-score     : {f1*100:5.1f} %")
    print(f"  {max(2,k)}-fold CV accuracy : {cv.mean()*100:5.1f} % (+/- {cv.std()*100:.1f})")
    print(f"  trained in         : {train_s:.2f} s on CPU")
    print(f"  top features       : {', '.join(FEATURE_NAMES[i] for i in order[:4])}")
    print(f"\n  saved to {out_dir}/")
    return metrics


def _save_confusion(cm, classes, out_dir):
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        fig, ax = plt.subplots(figsize=(max(5, len(classes) * 0.7),) * 2)
        im = ax.imshow(cm, cmap="Greens")
        ax.set_xticks(range(len(classes))); ax.set_yticks(range(len(classes)))
        ax.set_xticklabels(classes, rotation=45, ha="right", fontsize=8)
        ax.set_yticklabels(classes, fontsize=8)
        ax.set_xlabel("predicted"); ax.set_ylabel("actual")
        ax.set_title("KrishiNetra RandomForest - confusion matrix")
        thresh = cm.max() / 2 if cm.max() else 0
        for i in range(len(classes)):
            for j in range(len(classes)):
                ax.text(j, i, cm[i, j], ha="center", va="center", fontsize=8,
                        color="white" if cm[i, j] > thresh else "black")
        fig.colorbar(im, fraction=0.046)
        fig.tight_layout()
        fig.savefig(os.path.join(out_dir, "confusion_matrix.png"), dpi=130)
        plt.close(fig)
    except Exception as e:                          # noqa: BLE001
        print(f"  (confusion-matrix plot skipped: {e})")


def main() -> None:
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except (AttributeError, ValueError):
        pass
    ap = argparse.ArgumentParser(description="Train the KrishiNetra RandomForest classifier")
    ap.add_argument("--data", default="data/raw", help="folder-per-class dataset root")
    ap.add_argument("--out", default="model/artifacts_classic")
    ap.add_argument("--trees", type=int, default=300)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()
    train(args.data, args.out, args.trees, args.seed)


if __name__ == "__main__":
    main()
