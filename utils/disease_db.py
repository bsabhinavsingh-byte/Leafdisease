"""
utils/disease_db.py
===================
Thin, cached accessor over data/diseases.json.

Exists so that nothing else in the codebase ever hardcodes a class index or a
remedy string. We learned this after the class order in train.py drifted out of
sync with the order in the old hardcoded JS list and the app confidently told a
test user their healthy wheat had cotton blight.
"""

from __future__ import annotations

import json
import os
from functools import lru_cache
from typing import Any, Dict, List, Optional

DB_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                       "data", "diseases.json")


@lru_cache(maxsize=1)
def _load() -> Dict[str, Any]:
    with open(DB_PATH, encoding="utf-8") as f:
        return json.load(f)


def meta() -> Dict[str, Any]:
    return _load()["_meta"]


@lru_cache(maxsize=1)
def classes() -> List[Dict[str, Any]]:
    """Classes sorted by model output index. This ordering is load-bearing."""
    return sorted(_load()["classes"], key=lambda c: c["index"])


@lru_cache(maxsize=1)
def labels() -> List[str]:
    return [c["id"] for c in classes()]


def by_index(i: int) -> Dict[str, Any]:
    cls = classes()
    if not 0 <= i < len(cls):
        raise IndexError(f"class index {i} out of range 0..{len(cls)-1}")
    return cls[i]


def by_id(disease_id: str) -> Optional[Dict[str, Any]]:
    return next((c for c in classes() if c["id"] == disease_id), None)


def signatures():
    """(N, 7) float array of hand-tuned class centroids, for the heuristic backend."""
    import numpy as np
    return np.array([c["signature"] for c in classes()], dtype=np.float32)


def localised(cls: Dict[str, Any], lang: str = "en") -> Dict[str, Any]:
    """Flatten a class record into one language. lang is 'en' or 'hi'."""
    suffix = "hi" if lang == "hi" else "en"
    out = {"id": cls["id"], "index": cls["index"], "pathogen": cls["pathogen"],
           "urgency": cls["urgency"], "severity": cls["severity_default"]}
    for key in ("crop", "name", "symptoms", "organic", "chemical", "prevention"):
        out[key] = cls[f"{key}_{suffix}"]
    return out


if __name__ == "__main__":
    print(f"db version {meta()['version']}, {len(classes())} classes\n")
    for c in classes():
        print(f"  [{c['index']:>2}] {c['id']:<32} {c['crop_en']:<10} {c['name_en']}")
