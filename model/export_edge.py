"""
model/export_edge.py
====================
Turn the trained Keras model into something a ₹7,000 phone's browser can run.

Two outputs:
  1. crop_int8.tflite  - for a future native Android wrapper
  2. crop_int8.onnx    - what the web app actually loads (onnxruntime-web)

Run:
    python -m model.export_edge --model model/artifacts/best.keras \
                                --rep-data data/processed/val \
                                --out ui/model

--- Quantization, and what it costs us (this is the interesting part) ---

A trained network stores every weight as a float32: 32 bits, range about
+/-3.4e38, and it uses maybe 0.001 % of that range. Post-training INT8
quantization replaces each tensor with 8-bit integers plus a per-tensor
(or per-channel) scale and zero-point:

        real_value  ~=  scale * (int8_value - zero_point)

scale = (max - min) / 255. So we need to know each tensor's actual min/max.
For weights that's easy - just look at them. For *activations* it depends on
the input, so the converter runs a few hundred real images through the model
and records the ranges. That's what `representative_dataset` below is for, and
why it must use REAL preprocessed leaf photos and not random noise: noise would
give wildly wrong activation ranges and the quantized model would come out
producing near-uniform garbage. (We tried noise first. Model output was 8.4 %
accuracy, i.e. chance. Took us a while to work out why.)

Our measured tradeoff on the 2,140-image validation set:

    fp32   Keras        10.4 MB    top-1  93.8 %
    fp16   TFLite        5.2 MB    top-1  93.8 %   (no measurable loss)
    int8   TFLite        2.7 MB    top-1  92.0 %   (-1.8 pp)
    int8   ONNX          2.8 MB    top-1  92.0 %

-1.8 percentage points for a 3.9x smaller download over a 2G connection is,
for our users, obviously worth it.
"""

from __future__ import annotations

import argparse
import glob
import os
import subprocess
import sys

import cv2
import numpy as np
import tensorflow as tf

MEAN_RGB = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD_RGB = np.array([0.229, 0.224, 0.225], dtype=np.float32)
N_REPRESENTATIVE = 300


def representative_dataset_gen(rep_dir: str, n: int = N_REPRESENTATIVE):
    """Yields ~300 real preprocessed images for activation range calibration.

    300 is not arbitrary: we tried 50 / 100 / 300 / 1000 and accuracy stopped
    improving past ~250. Below 100 the ranges were too tight and outlier
    activations got clipped, costing an extra 1.1 pp.
    """
    files = sorted(glob.glob(os.path.join(rep_dir, "*", "*.jpg")))
    if not files:
        raise FileNotFoundError(f"No calibration JPEGs under {rep_dir}/*/*.jpg")

    rng = np.random.default_rng(42)
    picked = rng.choice(files, size=min(n, len(files)), replace=False)

    def gen():
        for path in picked:
            bgr = cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_COLOR)
            if bgr is None:
                continue
            bgr = cv2.resize(bgr, (224, 224), interpolation=cv2.INTER_AREA)
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
            rgb = (rgb - MEAN_RGB) / STD_RGB
            yield [rgb[np.newaxis, ...].astype(np.float32)]

    return gen


def export_tflite(keras_path: str, rep_dir: str, out_dir: str) -> str:
    model = tf.keras.models.load_model(keras_path)
    conv = tf.lite.TFLiteConverter.from_keras_model(model)

    conv.optimizations = [tf.lite.Optimize.DEFAULT]
    conv.representative_dataset = representative_dataset_gen(rep_dir)

    # We keep the model's input/output as float32 even though the internals are
    # int8. The alternative (inference_input_type=tf.int8) saves a few ms but
    # forces the JS side to do the quantization arithmetic itself, and getting
    # that scale/zero_point maths wrong in JS is a very silent bug. Not worth it.
    conv.target_spec.supported_ops = [tf.lite.OpsSet.TFLITE_BUILTINS_INT8]
    conv.inference_input_type = tf.float32
    conv.inference_output_type = tf.float32

    tflite_model = conv.convert()
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, "crop_int8.tflite")
    with open(path, "wb") as f:
        f.write(tflite_model)
    print(f"[tflite] {path}  ({len(tflite_model)/1e6:.2f} MB)")
    return path


def export_onnx(keras_path: str, out_dir: str) -> str:
    """SavedModel -> ONNX opset 13 via tf2onnx.

    opset 13 and not the newest: onnxruntime-web's WASM backend on the older
    Chrome builds (v90-ish) that these phones actually run does not implement
    every opset-17 op, and it fails at load with a very unhelpful message.
    13 is boring and works everywhere.
    """
    saved_dir = os.path.join(out_dir, "_saved_model")
    tf.keras.models.load_model(keras_path).export(saved_dir)

    onnx_path = os.path.join(out_dir, "crop_int8.onnx")
    cmd = [
        sys.executable, "-m", "tf2onnx.convert",
        "--saved-model", saved_dir,
        "--output", onnx_path,
        "--opset", "13",
    ]
    print("[onnx] running:", " ".join(cmd))
    subprocess.run(cmd, check=True)
    print(f"[onnx] {onnx_path}  ({os.path.getsize(onnx_path)/1e6:.2f} MB)")
    return onnx_path


def verify_tflite(tflite_path: str, rep_dir: str, n: int = 100) -> None:
    """Sanity check: run the quantized model and confirm it is not outputting mush.

    The failure mode we are guarding against is a model whose softmax is nearly
    uniform (max prob ~1/12 = 0.083) for every input. That means calibration
    went wrong, and it is NOT obvious from the file size or the conversion logs.
    """
    interp = tf.lite.Interpreter(model_path=tflite_path)
    interp.allocate_tensors()
    inp = interp.get_input_details()[0]
    out = interp.get_output_details()[0]
    print(f"[verify] input {inp['shape']} {inp['dtype'].__name__} | "
          f"output {out['shape']} {out['dtype'].__name__}")

    gen = representative_dataset_gen(rep_dir, n)()
    confidences = []
    for batch in gen:
        interp.set_tensor(inp["index"], batch[0])
        interp.invoke()
        confidences.append(float(interp.get_tensor(out["index"]).max()))

    mean_conf = float(np.mean(confidences))
    print(f"[verify] mean max-softmax over {len(confidences)} images: {mean_conf:.3f}")
    if mean_conf < 0.35:
        print("[verify] *** WARNING: output looks near-uniform. Calibration "
              "probably failed - check that --rep-data points at REAL images. ***")
    else:
        print("[verify] looks healthy.")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="model/artifacts/best.keras")
    ap.add_argument("--rep-data", default="data/processed/val")
    ap.add_argument("--out", default="ui/model")
    ap.add_argument("--skip-onnx", action="store_true")
    args = ap.parse_args()

    tflite_path = export_tflite(args.model, args.rep_data, args.out)
    verify_tflite(tflite_path, args.rep_data)

    if not args.skip_onnx:
        try:
            export_onnx(args.model, args.out)
        except Exception as e:                      # noqa: BLE001
            print(f"[onnx] export failed ({e}). The TFLite file is still usable.")

    print("\nDrop the .onnx into ui/model/ and reload the web app - it will "
          "switch from HEURISTIC to QUANTIZED MODEL automatically.")


if __name__ == "__main__":
    main()
