"""Fetch the elevation and land cover tiles that the map margin needs and the harvest does not hold.

The harvest holds the Copernicus GLO-30 tiles and the ESA WorldCover tiles that touch Egypt. The basemap also
shows a margin around the country (24 to 37.5 east, 21.5 to 32 north). Without the margin tiles the relief
would stop on a degree line, and the Hala'ib coast east of 36 degrees would have no relief.

This script downloads the missing tiles from the two public buckets into the work folder. It never writes to
the harvest folder. A tile that the bucket does not have (open sea) is recorded as absent and is not asked for
again. Run it again at any time: finished files are skipped.

    uv run python tools/maps/fetch_margin.py --raw /Volumes/LaCie/egypt-museum-raw \
        --work /Volumes/egypt-build/out/maps-work

Licences: Copernicus DEM GLO-30 (free with attribution, see docs/engineering/07-maps.md); ESA WorldCover 2021 v200
(CC BY 4.0).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

USER_AGENT = "islam.museum research (https://islam.museum)"
DEM_URL = "https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif"
WORLDCOVER_URL = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/{name}.tif"
# The map extent in degrees: west, south, east, north. Keep it equal to EXTENT in build_basemap.py.
EXTENT = (24.0, 21.5, 37.5, 32.0)


def dem_name(lat: int, lon: int) -> str:
    return f"Copernicus_DSM_COG_10_N{lat:02d}_00_E{lon:03d}_00_DEM"


def worldcover_name(lat: int, lon: int) -> str:
    return f"ESA_WorldCover_10m_2021_v200_N{lat:02d}E{lon:03d}_Map"


def wanted_tiles(extent: tuple[float, float, float, float]) -> tuple[list[str], list[str]]:
    """Names of the 1-degree elevation tiles and the 3-degree land cover tiles that touch the extent."""
    west, south, east, north = extent
    dem = [dem_name(lat, lon)
           for lat in range(math.floor(south), math.ceil(north))
           for lon in range(math.floor(west), math.ceil(east))]
    cover = [worldcover_name(lat, lon)
             for lat in range(3 * math.floor(south / 3), math.ceil(north), 3)
             for lon in range(3 * math.floor(west / 3), math.ceil(east), 3)]
    return dem, cover


def fetch(url: str, target: Path) -> dict:
    """Download one file. Returns a manifest line. A 404 answer means that the tile does not exist."""
    part = target.with_suffix(target.suffix + ".part")
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(3):
        try:
            digest = hashlib.sha256()
            size = 0
            with urllib.request.urlopen(request, timeout=120) as answer, open(part, "wb") as out:
                while True:
                    block = answer.read(1 << 20)
                    if not block:
                        break
                    out.write(block)
                    digest.update(block)
                    size += len(block)
            part.rename(target)
            return {"file": target.name, "url": url, "bytes": size, "sha256": digest.hexdigest(), "state": "saved"}
        except urllib.error.HTTPError as error:
            part.unlink(missing_ok=True)
            if error.code in (403, 404):
                return {"file": target.name, "url": url, "state": "absent"}
            last = f"HTTP {error.code}"
        except OSError as error:
            part.unlink(missing_ok=True)
            last = str(error)
        time.sleep(2 + 3 * attempt)
    return {"file": target.name, "url": url, "state": "failed", "error": last}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--raw", type=Path, required=True, help="the harvest folder (read only)")
    parser.add_argument("--work", type=Path, required=True, help="the work folder; tiles go to <work>/margin/")
    parser.add_argument("--workers", type=int, default=4, help="parallel downloads, at most 4")
    args = parser.parse_args()

    dem_have = {p.stem for p in (args.raw / "datasets/elevation/copernicus-dem-glo30").glob("Copernicus_*.tif")}
    cover_have = {p.stem for p in (args.raw / "datasets/landcover/esa-worldcover-2021").glob("ESA_*.tif")}
    dem_dir = args.work / "margin" / "dem"
    cover_dir = args.work / "margin" / "worldcover"
    dem_dir.mkdir(parents=True, exist_ok=True)
    cover_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = args.work / "margin" / "manifest.jsonl"
    known: dict[str, dict] = {}
    if manifest_path.exists():
        for line in manifest_path.read_text().splitlines():
            row = json.loads(line)
            known[row["file"]] = row

    dem_names, cover_names = wanted_tiles(EXTENT)
    jobs: list[tuple[str, Path]] = []
    for name in dem_names:
        if name not in dem_have:
            jobs.append((DEM_URL.format(name=name), dem_dir / f"{name}.tif"))
    for name in cover_names:
        if name not in cover_have:
            jobs.append((WORLDCOVER_URL.format(name=name), cover_dir / f"{name}.tif"))
    todo = [(url, path) for url, path in jobs
            if not path.exists() and known.get(path.name, {}).get("state") != "absent"]
    print(f"margin tiles: {len(jobs)} wanted, {len(jobs) - len(todo)} done or absent, {len(todo)} to fetch")

    failed = 0
    with ThreadPoolExecutor(max_workers=max(1, min(4, args.workers))) as pool:
        for row in pool.map(lambda job: fetch(*job), todo):
            known[row["file"]] = row
            print(f"  {row['state']:7} {row['file']} {row.get('bytes', '')}")
            failed += row["state"] == "failed"
    manifest_path.write_text("".join(json.dumps(known[k], sort_keys=True) + "\n" for k in sorted(known)))
    saved = sum(1 for r in known.values() if r["state"] == "saved")
    absent = sum(1 for r in known.values() if r["state"] == "absent")
    total = sum(r.get("bytes", 0) for r in known.values())
    print(f"margin tiles: {saved} saved ({total / 1e6:.0f} MB), {absent} absent (sea), {failed} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
