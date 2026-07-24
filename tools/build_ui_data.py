"""
tools/build_ui_data.py
======================
Generates ui/js/data.js from data/diseases.json.

Why generate instead of fetch()?
The web app has to work from a plain folder and, more importantly, offline from
the service worker cache. A fetch() of a .json file is one more request that can
fail; embedding the DB in a .js file that is already being loaded means the app
literally cannot start in a state where it has the UI but not the disease data.
It also dodges CORS entirely when someone opens index.html directly to peek.

Run this after ANY edit to data/diseases.json:
    python tools/build_ui_data.py
"""

from __future__ import annotations

import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "data", "diseases.json")
DST = os.path.join(ROOT, "ui", "js", "data.js")

HEADER = """// ===========================================================================
//  ui/js/data.js   ***  GENERATED FILE - DO NOT EDIT BY HAND  ***
//  Source      : data/diseases.json
//  Regenerate  : python tools/build_ui_data.py
//  Generated   : {stamp}
// ===========================================================================
"""


def main() -> int:
    with open(SRC, encoding="utf-8") as f:
        db = json.load(f)

    classes = sorted(db["classes"], key=lambda c: c["index"])

    # Integrity checks - cheap, and they have caught real mistakes twice.
    indices = [c["index"] for c in classes]
    if indices != list(range(len(classes))):
        print(f"ERROR: class indices are not 0..{len(classes)-1} contiguous: {indices}")
        return 1
    for c in classes:
        if len(c["signature"]) != len(db["_meta"]["signature_dims"]):
            print(f"ERROR: {c['id']} signature has {len(c['signature'])} dims, "
                  f"expected {len(db['_meta']['signature_dims'])}")
            return 1

    from datetime import datetime
    body = (
        HEADER.format(stamp=datetime.now().isoformat(timespec="seconds"))
        + "\nexport const DB_META = "
        + json.dumps(db["_meta"], ensure_ascii=False, indent=2)
        + ";\n\nexport const DISEASES = "
        + json.dumps(classes, ensure_ascii=False, indent=2)
        + ";\n\nexport const LABELS = DISEASES.map(d => d.id);\n"
        + "export const SIGNATURES = DISEASES.map(d => d.signature);\n"
        + "export const byId = id => DISEASES.find(d => d.id === id) || null;\n"
        + "export const byIndex = i => DISEASES[i] || null;\n"
    )

    os.makedirs(os.path.dirname(DST), exist_ok=True)
    with open(DST, "w", encoding="utf-8") as f:
        f.write(body)

    print(f"wrote {DST}")
    print(f"  {len(classes)} classes, {os.path.getsize(DST)/1024:.1f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
