# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "numpy==2.5.3",
#   "scipy==1.18.1",
#   "rasterio==1.5.2",
#   "pillow==12.3.0",
#   "pmtiles==3.8.2",
#   "shapely==2.2.0",
#   "pyproj==3.8.0",
#   "osmium==4.4.0",
#   "pyshp==3.1.6",
# ]
# ///
"""Compare WebP and AVIF on a sample of basemap tiles: bytes, the error against the tile before encoding
(PSNR in decibels, higher is closer) and the seconds to encode.

    uv run tools/maps/compare_formats.py --work /Volumes/egypt-build/out/maps-work \
        --bbox "31.0,29.9,31.5,30.3;32.4,25.5,32.9,25.9;32.7,23.9,33.0,24.2" --zooms 8,10,12

It needs the stages of build_basemap.py up to `water`. It draws the sample tiles in both styles, encodes each
tile in every setting of SETTINGS and prints one line per setting. It writes nothing.
"""
from __future__ import annotations

import argparse
import io
import sys
import time
from pathlib import Path
from types import SimpleNamespace

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_basemap  # noqa: E402

# (label, format, options of Pillow's save)
SETTINGS = [
    ("webp q70", "WEBP", {"quality": 70, "method": 6}),
    ("webp q80", "WEBP", {"quality": 80, "method": 6}),
    ("webp q90", "WEBP", {"quality": 90, "method": 6}),
    ("avif q50", "AVIF", {"quality": 50, "speed": 6}),
    ("avif q60", "AVIF", {"quality": 60, "speed": 6}),
    ("avif q70", "AVIF", {"quality": 70, "speed": 6}),
    ("avif q80", "AVIF", {"quality": 80, "speed": 6}),
]


def psnr(a: np.ndarray, b: np.ndarray) -> float:
    error = np.mean((a.astype(np.float64) - b.astype(np.float64)) ** 2)
    return float("inf") if error == 0 else float(10 * np.log10(255.0 ** 2 / error))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--work", type=Path, required=True)
    parser.add_argument("--bbox", required=True, help="west,south,east,north; several boxes separated by ';'")
    parser.add_argument("--zooms", default="8,10,12")
    args = parser.parse_args()
    job_args = SimpleNamespace(
        work=args.work, styles=list(build_basemap.STYLES), max_zoom=build_basemap.MAX_ZOOM,
        zooms=[int(z) for z in args.zooms.split(",")],
        boxes=[tuple(float(v) for v in box.split(",")) for box in args.bbox.split(";")])

    # Keep the pixels of each tile in place of the encoded bytes.
    build_basemap.encode = lambda pixels: pixels
    tiles = []
    for job in build_basemap.tile_jobs(job_args):
        tiles += build_basemap.tile_job(job)
    print(f"{len(tiles)} tiles (both styles) of zooms {args.zooms}")
    print(f"{'setting':10} {'bytes per tile':>14} {'against webp q80':>17} {'PSNR dB':>8} {'seconds per tile':>17}")
    base = None
    for label, kind, options in SETTINGS:
        total, quality, start = 0, [], time.time()
        for _, _, _, _, pixels in tiles:
            buffer = io.BytesIO()
            Image.fromarray(pixels, "RGB").save(buffer, kind, **options)
            total += buffer.tell()
            quality.append(psnr(pixels, np.asarray(Image.open(io.BytesIO(buffer.getvalue())).convert("RGB"))))
        seconds = (time.time() - start) / len(tiles)
        if label == "webp q80":
            base = total
        relative = f"{total / base:.2f}" if base else ""
        print(f"{label:10} {total / len(tiles):14.0f} {relative:>17} {np.mean(quality):8.2f} {seconds:17.3f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
