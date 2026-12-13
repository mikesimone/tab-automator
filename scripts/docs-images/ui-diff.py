#!/usr/bin/env python3
"""Compare two folders of screenshots made by ui-compare.mjs.

    python3 scripts/docs-images/ui-diff.py /tmp/ui-before /tmp/ui-after /tmp/ui-diff

Prints one line per image with the share of pixels that changed, and for every image that
differs writes BEFORE | AFTER | DIFF (changed pixels in magenta) into the output folder.
Exit code 1 when anything differs.
"""
import sys
from pathlib import Path

from PIL import Image, ImageChops

before, after, out = (Path(p) for p in sys.argv[1:4])
out.mkdir(parents=True, exist_ok=True)
THRESHOLD = 24  # per-channel difference that counts as a change (ignores antialiasing noise)

changed = 0
for a in sorted(before.rglob("*.png")):
    rel = a.relative_to(before)
    b = after / rel
    if not b.exists():
        print(f"MISSING  {rel}")
        changed += 1
        continue
    ia, ib = Image.open(a).convert("RGB"), Image.open(b).convert("RGB")
    size_note = "" if ia.size == ib.size else f" size {ia.size}->{ib.size}"
    w, h = max(ia.width, ib.width), max(ia.height, ib.height)
    pa, pb = Image.new("RGB", (w, h)), Image.new("RGB", (w, h))
    pa.paste(ia), pb.paste(ib)
    mask = ImageChops.difference(pa, pb).convert("L").point(lambda v: 255 if v > THRESHOLD else 0)
    n = mask.histogram()[255]
    pct = 100 * n / (w * h)
    if n == 0 and not size_note:
        print(f"same     {rel}")
        continue
    changed += 1
    print(f"DIFF     {rel}  {pct:.2f}%{size_note}")
    hl = pb.copy()
    hl.paste((255, 0, 255), mask=mask)
    sheet = Image.new("RGB", (w * 3 + 20, h), (128, 128, 128))
    sheet.paste(pa, (0, 0)), sheet.paste(pb, (w + 10, 0)), sheet.paste(hl, (2 * w + 20, 0))
    dest = out / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(dest)

sys.exit(1 if changed else 0)
