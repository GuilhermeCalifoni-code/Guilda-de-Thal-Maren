#!/usr/bin/env python3
"""Compare Stage A in RGB; save a highlighted difference for every unequal pair.

Run from repo root: python scripts/compare-shots.py
Pillow is only a local image-analysis tool (not an application dependency).
The numeric gate is strict (<0.05% per pair). Visual classification is manual:
a passing percentage never authorizes layout, text or color changes.
Raster masks use the intersection of visible raster geometry from both renders;
foreground UI is excluded. Geometry is recorded by scripts/shots.mjs.
"""
from pathlib import Path
import json
import math
import argparse
from PIL import Image, ImageChops, ImageDraw

root = Path("shots")
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--before", default="a-antes")
parser.add_argument("--after", default="a-depois")
parser.add_argument("--diff", default="a-diff")
args = parser.parse_args()
before, after, diff_dir = (root / name for name in (args.before, args.after, args.diff))
threshold = 0.05
paths_before = {p.relative_to(before) for p in before.rglob("*.png")}
paths_after = {p.relative_to(after) for p in after.rglob("*.png")}
if not paths_before or paths_before != paths_after:
    raise SystemExit(f"Invalid screenshot sets: only before={paths_before-paths_after}; only after={paths_after-paths_before}")
def raster_mask(path, size):
    metadata = path.with_suffix(".rasters.json")
    if not metadata.is_file():
        raise SystemExit(f"Missing raster metadata: {metadata}")
    shapes = json.loads(metadata.read_text())
    union = Image.new("L", size)
    def bounds(r):
        return (math.floor(r["x"]), math.floor(r["y"]), math.ceil(r["right"])-1, math.ceil(r["bottom"])-1)
    for shape in shapes:
        layer = Image.new("L", size)
        draw = ImageDraw.Draw(layer)
        draw.rectangle(bounds(shape["box"]), fill=255)
        for protected in shape["protect"]:
            draw.rectangle(bounds(protected), fill=0)
        union = ImageChops.lighter(union, layer)
    return union

results = []
for path in sorted(paths_before):
    a = Image.open(before / path).convert("RGB")
    b = Image.open(after / path).convert("RGB")
    if a.size != b.size:
        raise SystemExit(f"Different dimensions: {path}: {a.size} vs {b.size}")
    raw_delta = ImageChops.difference(a, b)
    rasters = ImageChops.darker(raster_mask(before / path, a.size), raster_mask(after / path, b.size))
    delta = Image.composite(Image.new("RGB", a.size), raw_delta, rasters)
    raw_data = raw_delta.get_flattened_data() if hasattr(raw_delta, "get_flattened_data") else raw_delta.getdata()
    raw_pixels = sum(pixel != (0, 0, 0) for pixel in raw_data)
    pixel_data = delta.get_flattened_data() if hasattr(delta, "get_flattened_data") else delta.getdata()
    pixels = sum(pixel != (0, 0, 0) for pixel in pixel_data)
    masked_pixels = rasters.histogram()[255]
    total = a.width * a.height - masked_pixels
    if total <= 0: raise SystemExit(f"All pixels masked: {path}")
    percent = pixels / total * 100
    entry = {
        "pair": path.as_posix(),
        "different_pixels": pixels,
        "raw_different_pixels": raw_pixels,
        "masked_pixels": masked_pixels,
        "total_pixels": total,
        "percent": percent,
        "numeric_gate": percent < threshold,
        "visual_review": "identical" if not pixels else "manual_review_required",
        "bbox": delta.getbbox(),
        "max_channel_difference": max(high for _, high in delta.getextrema()),
    }
    if not raw_pixels:
        (diff_dir / path).unlink(missing_ok=True)
    if raw_pixels:
        # A dimmed, neutral baseline preserves spatial context. Every changed
        # pixel is magenta, even when the original RGB delta is only one level.
        mask = ImageChops.lighter(ImageChops.lighter(*delta.split()[:2]), delta.split()[2]).point(lambda v: 255 if v else 0)
        background = a.convert("L").point(lambda v: v // 4).convert("RGB")
        raw_mask = ImageChops.lighter(ImageChops.lighter(*raw_delta.split()[:2]), raw_delta.split()[2]).point(lambda v: 255 if v else 0)
        excluded_diff = ImageChops.darker(raw_mask, rasters)
        background = Image.composite(Image.new("RGB", a.size, "#459dff"), background, excluded_diff)
        overlay = Image.composite(Image.new("RGB", a.size, "#ff43b5"), background, mask)
        bounds = raw_delta.getbbox()
        draw = ImageDraw.Draw(overlay)
        x0, y0, x1, y1 = bounds
        draw.rectangle((max(0, x0-4), max(0, y0-4), min(a.width-1, x1+3), min(a.height-1, y1+3)), outline="#ffe080", width=2)
        target = diff_dir / path
        target.parent.mkdir(parents=True, exist_ok=True)
        overlay.save(target)
        entry["diff_image"] = target.as_posix()
    results.append(entry)
diff_dir.mkdir(parents=True, exist_ok=True)
report = {"threshold_percent_exclusive": threshold, "pairs": results, "numeric_gate_passed": all(r["numeric_gate"] for r in results)}
(diff_dir / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
for item in results:
    print(f'{item["pair"]}: {item["different_pixels"]}/{item["total_pixels"]} ({item["percent"]:.6f}%, masked={item["masked_pixels"]}, raw_diff={item["raw_different_pixels"]}) {"PASS" if item["numeric_gate"] else "FAIL"}')
print("Numeric gate:", "PASS" if report["numeric_gate_passed"] else "FAIL")
raise SystemExit(0 if report["numeric_gate_passed"] else 1)
