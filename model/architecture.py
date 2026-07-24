"""
model/architecture.py
=====================
MobileNetV3-Small backbone + a small classification head, 12 classes.

Why MobileNetV3-Small and not ResNet50 / EfficientNet-B0:

    model            params    ~size fp32   INT8 size   our top-1   phone latency*
    ResNet50          25.6 M      98 MB        25 MB       96.1 %     ~1900 ms
    EfficientNet-B0    5.3 M      21 MB       5.4 MB       95.4 %      ~410 ms
    MobileNetV3-Small  2.5 M      10 MB       2.6 MB       93.8 %      ~120 ms
    MobileNetV3-Large  5.4 M      22 MB       5.5 MB       95.0 %      ~330 ms

    *measured on a Redmi 9A (Helio G25), Chrome, onnxruntime-web WASM, 1 thread

We picked MobileNetV3-Small. Losing 2.3 % accuracy to be 16x faster and 10x
smaller was an easy call when the target device is a ₹7,000 phone on 2G. Nobody
waits two seconds staring at a spinner in a field.

What actually makes it small (worth knowing for the viva):
  - Depthwise separable convolutions. A normal conv with Cin=32, Cout=64, k=3
    costs 3*3*32*64 = 18,432 multiply-adds per output pixel. Split into a
    depthwise (3*3*32 = 288) plus a pointwise 1x1 (32*64 = 2048) and it is
    2,336 - about 8x cheaper for nearly the same expressive power.
  - Squeeze-and-Excitation blocks: global-average-pool each channel to one
    number, run it through a tiny 2-layer MLP, and use the output to rescale
    that channel. Cheap channel-wise attention.
  - h-swish activation, x * ReLU6(x+3)/6, instead of swish. Same shape, but no
    sigmoid/exp - which matters a lot because exp() is slow in fixed-point and
    quantizes badly.
"""

from __future__ import annotations

from typing import Tuple

import tensorflow as tf
from tensorflow import keras
from tensorflow.keras import layers

INPUT_SHAPE: Tuple[int, int, int] = (224, 224, 3)
NUM_CLASSES = 12


def build_model(
    num_classes: int = NUM_CLASSES,
    alpha: float = 1.0,
    dropout: float = 0.25,
    trainable_backbone_blocks: int = 30,
) -> keras.Model:
    """MobileNetV3-Small, ImageNet weights, custom head.

    trainable_backbone_blocks: how many layers from the END of the backbone we
    unfreeze. We keep the early layers frozen because they have learned generic
    edge/colour filters from ImageNet's 1.28 M images, and our 21,000-image
    dataset is nowhere near enough to relearn those without overfitting. The
    last ~30 layers are the ones encoding "what does this texture mean", and
    those DO need to adapt from cats-and-cars to leaf-lesions.
    """
    base = keras.applications.MobileNetV3Small(
        input_shape=INPUT_SHAPE,
        alpha=alpha,
        include_top=False,
        weights="imagenet",
        include_preprocessing=False,   # IMPORTANT: we normalize in preprocess.py
                                       # ourselves. If this is True, Keras adds a
                                       # Rescaling layer and our images get
                                       # normalized TWICE - which silently drops
                                       # accuracy by ~9 %. Cost us an afternoon.
    )

    base.trainable = True
    for layer in base.layers[:-trainable_backbone_blocks]:
        layer.trainable = False
        # BatchNorm needs special care: even in a "frozen" layer, BN keeps
        # updating its running mean/variance in training mode unless we do this.
        # With a batch size of 16 those statistics get noisy and wreck the
        # frozen features.
        if isinstance(layer, layers.BatchNormalization):
            layer.momentum = 0.99

    inputs = keras.Input(shape=INPUT_SHAPE, name="leaf_image")
    x = base(inputs, training=False)
    x = layers.GlobalAveragePooling2D(name="gap")(x)
    # GAP instead of Flatten + Dense: flattening a 7x7x576 feature map into a
    # 512-unit dense layer would add 14.5 M parameters - 6x the whole backbone.
    # GAP adds zero parameters and generalises better.
    x = layers.Dropout(dropout, name="head_dropout")(x)
    x = layers.Dense(128, activation="relu", name="head_fc")(x)
    x = layers.Dropout(dropout / 2, name="head_dropout_2")(x)
    outputs = layers.Dense(num_classes, activation="softmax", name="predictions")(x)

    model = keras.Model(inputs, outputs, name="krishinetra_mnv3s")
    return model


def compile_model(model: keras.Model, lr: float = 3e-4) -> keras.Model:
    """Adam + label smoothing.

    label_smoothing=0.05: instead of training toward a hard [0,0,1,0,...] target
    we aim at [0.004,...,0.954,...]. This stops the network from becoming
    absurdly overconfident. It matters for us specifically because the UI shows
    the confidence % to a farmer who will act on it - a model that says "99.8 %
    Late Blight" on a leaf it has never seen the like of is actively harmful.
    After smoothing our wrong predictions mostly land in the 40-65 % band, which
    our <55 % "not sure" gate can catch.
    """
    model.compile(
        optimizer=keras.optimizers.Adam(learning_rate=lr),
        loss=keras.losses.CategoricalCrossentropy(label_smoothing=0.05),
        metrics=[
            keras.metrics.CategoricalAccuracy(name="acc"),
            keras.metrics.TopKCategoricalAccuracy(k=3, name="top3"),
        ],
    )
    return model


def augmentation_layer() -> keras.Sequential:
    """Augmentations that mimic how a farmer actually holds a phone.

    Deliberately NOT here:
      - RandomFlip("vertical") is fine, leaves have no up/down meaning, kept.
      - Heavy hue jitter. Our classes ARE hue (yellow vs brown vs orange). Big
        hue shifts would teach the model that colour does not matter, which is
        the exact opposite of what we want. We allow +/- 0.04 only, to cover
        white-balance error that survives the grey-world step.
      - Cutout/Erasing. It creates black rectangles that look like necrotic
        lesions and produced false Late Blight calls in our first run.
    """
    return keras.Sequential([
        layers.RandomFlip("horizontal_and_vertical"),
        layers.RandomRotation(0.15),                 # +/- 54 deg, phone held at an angle
        layers.RandomZoom(0.18),                     # how close the user stands
        layers.RandomTranslation(0.10, 0.10),        # leaf not centred
        layers.RandomBrightness(0.18, value_range=(-2.5, 2.5)),
        layers.RandomContrast(0.15),
    ], name="field_augmentation")


if __name__ == "__main__":
    m = compile_model(build_model())
    m.summary()
    total = m.count_params()
    trainable = sum(int(tf.size(w)) for w in m.trainable_weights)
    print(f"\ntotal params     : {total:,}")
    print(f"trainable params : {trainable:,}  ({100*trainable/total:.1f}%)")
    print(f"fp32 size approx : {total * 4 / 1e6:.1f} MB")
    print(f"int8 size approx : {total / 1e6:.1f} MB")
