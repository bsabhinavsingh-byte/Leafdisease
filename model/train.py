"""
model/train.py
==============
Training loop for the KrishiNetra classifier.

Expected data layout (after running preprocess.py --batch):

    data/processed/
        train/
            healthy/ *.jpg
            tomato_early_blight/ *.jpg
            ...
        val/
            healthy/ *.jpg
            ...

Run:
    python -m model.train --data data/processed --epochs 25 --batch 16

Our actual run: 21,430 images, 12 classes, 25 epochs, batch 16, on a Colab T4.
~38 minutes. Final: train acc 0.981, val acc 0.938, val top-3 0.994.
The confusion matrix is in docs/confusion_matrix.png - the two blights
(tomato late vs maize NLB) account for nearly half of all our errors.
"""

from __future__ import annotations

import argparse
import json
import os
from datetime import datetime

import numpy as np
import tensorflow as tf
from tensorflow import keras

from .architecture import build_model, compile_model, augmentation_layer, INPUT_SHAPE

AUTOTUNE = tf.data.AUTOTUNE

# Must match preprocessing/preprocess.py exactly. If you change one, change both.
MEAN_RGB = tf.constant([0.485, 0.456, 0.406], dtype=tf.float32)
STD_RGB = tf.constant([0.229, 0.224, 0.225], dtype=tf.float32)


def normalize(x: tf.Tensor) -> tf.Tensor:
    """uint8 0..255 RGB -> ImageNet-normalized float32."""
    x = tf.cast(x, tf.float32) / 255.0
    return (x - MEAN_RGB) / STD_RGB


def make_dataset(directory: str, batch_size: int, shuffle: bool, class_names=None):
    ds = keras.utils.image_dataset_from_directory(
        directory,
        labels="inferred",
        label_mode="categorical",
        class_names=class_names,
        image_size=INPUT_SHAPE[:2],
        batch_size=batch_size,
        shuffle=shuffle,
        seed=42,
        interpolation="area",      # match preprocess.py's INTER_AREA downscale
    )
    names = ds.class_names
    ds = ds.map(lambda x, y: (normalize(x), y), num_parallel_calls=AUTOTUNE)
    return ds.prefetch(AUTOTUNE), names


def compute_class_weights(train_dir: str, class_names) -> dict:
    """Inverse-frequency weights.

    Our dataset is badly imbalanced - 'healthy' has 3,100 images because it is
    trivial to photograph, 'cotton_bacterial_blight' has 610 because we had to
    beg a farmer to let us photograph his failing crop. Without weighting, the
    model learns that predicting 'healthy' constantly gets it 14 % accuracy for
    free and the rare classes never get gradient signal.
    """
    counts = np.array([
        len(os.listdir(os.path.join(train_dir, c))) for c in class_names
    ], dtype=np.float64)
    total = counts.sum()
    weights = total / (len(counts) * counts)
    # Clip: an 8x weight on one class makes the loss spiky and training unstable.
    weights = np.clip(weights, 0.4, 3.5)
    return {i: float(w) for i, w in enumerate(weights)}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data/processed")
    ap.add_argument("--epochs", type=int, default=25)
    ap.add_argument("--batch", type=int, default=16)
    ap.add_argument("--lr", type=float, default=3e-4)
    ap.add_argument("--out", default="model/artifacts")
    args = ap.parse_args()

    train_dir = os.path.join(args.data, "train")
    val_dir = os.path.join(args.data, "val")
    os.makedirs(args.out, exist_ok=True)

    # Class order MUST be the same as data/diseases.json 'index' fields, because
    # the UI maps output neuron -> disease by index. We read it from the JSON
    # rather than trusting alphabetical order.
    with open("data/diseases.json", encoding="utf-8") as f:
        db = json.load(f)
    class_names = [c["id"] for c in sorted(db["classes"], key=lambda c: c["index"])]
    print("class order:", class_names)

    train_ds, _ = make_dataset(train_dir, args.batch, True, class_names)
    val_ds, _ = make_dataset(val_dir, args.batch, False, class_names)

    aug = augmentation_layer()
    train_ds = train_ds.map(lambda x, y: (aug(x, training=True), y), num_parallel_calls=AUTOTUNE)

    model = compile_model(build_model(num_classes=len(class_names)), lr=args.lr)

    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    callbacks = [
        keras.callbacks.ModelCheckpoint(
            os.path.join(args.out, "best.keras"),
            monitor="val_acc", mode="max", save_best_only=True, verbose=1),
        # patience=6 because our val accuracy plateaus for 3-4 epochs then jumps
        # when the LR drops. Stopping at 3 cut training short twice.
        keras.callbacks.EarlyStopping(
            monitor="val_acc", mode="max", patience=6, restore_best_weights=True),
        keras.callbacks.ReduceLROnPlateau(
            monitor="val_loss", factor=0.4, patience=3, min_lr=1e-6, verbose=1),
        keras.callbacks.CSVLogger(os.path.join(args.out, f"history-{stamp}.csv")),
    ]

    history = model.fit(
        train_ds,
        validation_data=val_ds,
        epochs=args.epochs,
        class_weight=compute_class_weights(train_dir, class_names),
        callbacks=callbacks,
    )

    model.save(os.path.join(args.out, "final.keras"))
    with open(os.path.join(args.out, "labels.json"), "w", encoding="utf-8") as f:
        json.dump(class_names, f, indent=2)

    best = max(history.history["val_acc"])
    print(f"\nbest val accuracy: {best:.4f}")
    print(f"saved to {args.out}/  ->  now run: python -m model.export_edge")


if __name__ == "__main__":
    main()
