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
"""Draw the museum's own raster basemap of Egypt in two styles and pack each as one PMTiles archive.

    uv run tools/maps/build_basemap.py --raw /Volumes/LaCie/egypt-museum-raw \
        --work /Volumes/egypt-build/out/maps-work --out /Volumes/egypt-build/out/tiles

Stages (run all, or name some with --stages):

  sources    index the elevation and land cover tiles and write two virtual mosaics
  mosaic     elevation: mosaic, warp to Web Mercator at zoom 10, halve down to zoom 4
  landcover  land cover: fractions of cultivated, scrub, built, water and wetland per pixel, zoom 12 to 4,
             and the list of zoom 11 and 12 tiles (cultivated or built land inside Egypt)
  hillshade  hill shading at every zoom
  water      rivers, canals and the border from OpenStreetMap; land and sea outside the data from Natural
             Earth; the depth tint of the water
  tiles      compose both styles and write the tiles as WebP files
  pack       pack the tiles of each style as one PMTiles archive and write the size report

Every stage reads the output of the stages before it from the work folder, so a stage can be run again alone.
Intermediate rasters are compressed files in <work>/layers/ (zooms 4 to 10) and <work>/hi/ (zooms 11 and 12).
Nothing is written to the harvest folder. The script uses at most 4 worker processes.

With --zooms or --bbox the tiles and pack stages make a trial: the files carry the suffix "-trial" and the full
archives stay as they are.
"""
from __future__ import annotations

import argparse
import io
import json
import math
import os
import sys
import time
import zipfile
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import geodata  # noqa: E402

# ----------------------------------------------------------------------------------------------------------
# The map: extent, zooms, tile size
# ----------------------------------------------------------------------------------------------------------

EXTENT = (24.0, 21.5, 37.5, 32.0)  # west, south, east, north in degrees
MIN_ZOOM = 4
BASE_ZOOM = 10   # every tile of zooms 4 to 10 is drawn
MAX_ZOOM = 12    # zooms 11 and 12 are drawn only where the land is cultivated or built
TILE = 512       # pixels on a side
BLOCK = 4        # a work block is 4 x 4 tiles of zoom 10
FADE_DEGREES = 0.35  # relief and land cover fade to flat over this distance inside the extent
# Outside the extent the whole map fades to the background colour of the style over this distance, in
# degrees of latitude. A degree of longitude counts as LON_SCALE degrees of latitude (the middle of Egypt).
OUTER_FADE = 1.2
LON_SCALE = math.cos(math.radians(27.0))
# The frame: the extent with the outer fade around it. Tiles are drawn for the frame; outside it the page shows
# its own background, which must be the background colour of the style.
FRAME = (EXTENT[0] - OUTER_FADE / LON_SCALE, EXTENT[1] - OUTER_FADE,
         EXTENT[2] + OUTER_FADE / LON_SCALE, EXTENT[3] + OUTER_FADE)
# A zoom 12 tile is kept when at least this share of its area is cultivated or built land.
HI_THRESHOLD = 0.004
HI_THRESHOLD_STORE = 0.002  # the land cover stage stores zoom 11 and 12 data down to this share
EARTH_RADIUS = 6378137.0
ORIGIN = math.pi * EARTH_RADIUS
LAYERS = ("cult", "scrub", "built", "water", "wet")
# ESA WorldCover classes behind each layer. 0 is "no data": inside the tiles it is open sea.
CLASSES = {"cult": (40, 10), "scrub": (20, 30), "built": (50,), "water": (80, 0), "wet": (90, 95)}
STYLES = ("black-land", "papyrus")
WEBP_QUALITY = 80
USER_AGENT = "islam.museum research (https://islam.museum)"

# The credit line of the archives. The wording of the first two parts is the wording that the licences ask for.
ATTRIBUTION = (
    "Relief: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH "
    "2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. "
    "Land cover: © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by "
    "ESA WorldCover consortium, CC BY 4.0. "
    "Rivers, canals and border: © OpenStreetMap contributors, ODbL 1.0. "
    "Seas and land outside the data: made with Natural Earth."
)


def resolution(z: int) -> float:
    """Web Mercator metres per pixel at zoom z."""
    return 2 * ORIGIN / (TILE * 2 ** z)


def tile_x(lon: float, z: int) -> float:
    return (lon + 180.0) / 360.0 * 2 ** z


def tile_y(lat: float, z: int) -> float:
    return (1.0 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2.0 * 2 ** z


def mercator(lon, lat):
    """Longitude and latitude in degrees to Web Mercator metres. Works on numbers and arrays."""
    x = np.asarray(lon, dtype=np.float64) * (ORIGIN / 180.0)
    y = np.log(np.tan((90.0 + np.asarray(lat, dtype=np.float64)) * (math.pi / 360.0))) * EARTH_RADIUS
    return x, y


def latitude_of(my):
    """Web Mercator y in metres to latitude in degrees."""
    return np.degrees(np.arctan(np.sinh(np.asarray(my, dtype=np.float64) / EARTH_RADIUS)))


def longitude_of(mx):
    return np.asarray(mx, dtype=np.float64) * (180.0 / ORIGIN)


class Grid:
    """The raster of one zoom: a whole number of tiles that covers the frame."""

    def __init__(self, z: int):
        bx0 = math.floor(tile_x(FRAME[0], BASE_ZOOM))
        bx1 = math.ceil(tile_x(FRAME[2], BASE_ZOOM))
        by0 = math.floor(tile_y(FRAME[3], BASE_ZOOM))
        by1 = math.ceil(tile_y(FRAME[1], BASE_ZOOM))
        self.z = z
        if z >= BASE_ZOOM:
            f = 2 ** (z - BASE_ZOOM)
            self.x0, self.y0, self.x1, self.y1 = bx0 * f, by0 * f, bx1 * f, by1 * f
            self.window = (0, 0, (bx1 - bx0) * f * TILE, (by1 - by0) * f * TILE)
        else:
            f = 2 ** (BASE_ZOOM - z)
            self.x0, self.y0 = bx0 // f, by0 // f
            self.x1, self.y1 = -(-bx1 // f), -(-by1 // f)
            # The part of this grid that the zoom 10 data covers: left, top, width, height in pixels.
            self.window = (bx0 * TILE // f - self.x0 * TILE, by0 * TILE // f - self.y0 * TILE,
                           (bx1 - bx0) * TILE // f, (by1 - by0) * TILE // f)
        self.nx, self.ny = self.x1 - self.x0, self.y1 - self.y0
        self.shape = (self.ny * TILE, self.nx * TILE)
        self.res = resolution(z)
        self.left = -ORIGIN + self.x0 * TILE * self.res
        self.top = ORIGIN - self.y0 * TILE * self.res

    def transform(self, px: int = 0, py: int = 0):
        from affine import Affine
        return Affine(self.res, 0, self.left + px * self.res, 0, -self.res, self.top - py * self.res)

    def pixel_x(self, lon: float) -> float:
        return (float(mercator(lon, 0)[0]) - self.left) / self.res

    def pixel_y(self, lat: float) -> float:
        return (self.top - float(mercator(0, lat)[1])) / self.res

    def extent_rect(self) -> tuple[int, int, int, int]:
        """The pixel rectangle of the extent in this grid: x0, y0, x1, y1 (rounded outwards, clipped)."""
        x0 = max(0, math.floor(self.pixel_x(EXTENT[0])))
        x1 = min(self.shape[1], math.ceil(self.pixel_x(EXTENT[2])))
        y0 = max(0, math.floor(self.pixel_y(EXTENT[3])))
        y1 = min(self.shape[0], math.ceil(self.pixel_y(EXTENT[1])))
        return x0, y0, x1, y1


def blocks() -> list[tuple[int, int, int, int]]:
    """Work blocks as rectangles of zoom 10 tiles relative to the grid: (tx, ty, ntx, nty)."""
    g = Grid(BASE_ZOOM)
    out = []
    for ty in range(0, g.ny, BLOCK):
        for tx in range(0, g.nx, BLOCK):
            out.append((tx, ty, min(BLOCK, g.nx - tx), min(BLOCK, g.ny - ty)))
    return out


def block_has_data(block: tuple[int, int, int, int]) -> bool:
    """True when a block touches the extent. Outside the extent the map shows no relief and no land cover."""
    west, south, east, north = block_lonlat(block)
    return west < EXTENT[2] and east > EXTENT[0] and south < EXTENT[3] and north > EXTENT[1]


def tile_in_frame(z: int, x: int, y: int) -> bool:
    """True when a tile touches the frame. Other tiles would hold the background colour only."""
    return (x + 1 > tile_x(FRAME[0], z) and x < tile_x(FRAME[2], z)
            and y + 1 > tile_y(FRAME[3], z) and y < tile_y(FRAME[1], z))


def block_lonlat(block: tuple[int, int, int, int]) -> tuple[float, float, float, float]:
    """West, south, east, north of a block in degrees."""
    g = Grid(BASE_ZOOM)
    tx, ty, ntx, nty = block
    west = g.left + tx * TILE * g.res
    east = west + ntx * TILE * g.res
    north = g.top - ty * TILE * g.res
    south = north - nty * TILE * g.res
    return (float(longitude_of(west)), float(latitude_of(south)), float(longitude_of(east)),
            float(latitude_of(north)))


# ----------------------------------------------------------------------------------------------------------
# The store: intermediate rasters as compressed files, always written in one piece
# ----------------------------------------------------------------------------------------------------------
# The work folder is on a disk image on a busy external drive. Sparse files, memory mapping and many small
# writes are very slow there (Python also asks macOS for a full disk flush each time it maps a file). So:
# a raster of zooms 4 to 10 is one compressed file, written once by the main process; the data of zooms 11
# and 12 is one compressed file per work block, written once by the worker that made it.

def layer_path(work: Path, layer: str, z: int) -> Path:
    return work / "layers" / f"{layer}-z{z:02d}.npz"


def write_npz(path: Path, arrays: dict[str, np.ndarray]) -> None:
    """Write arrays to one zip file with fast compression, through a temporary name."""
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(".part")
    with zipfile.ZipFile(part, "w", zipfile.ZIP_DEFLATED, compresslevel=1) as archive:
        for name, data in arrays.items():
            with archive.open(name + ".npy", "w", force_zip64=True) as handle:
                np.lib.format.write_array(handle, np.ascontiguousarray(data), allow_pickle=False)
    part.replace(path)


def save_layer(work: Path, layer: str, z: int, data: np.ndarray) -> None:
    write_npz(layer_path(work, layer, z), {"data": data})


def load_layer(work: Path, layer: str, z: int) -> np.ndarray:
    path = layer_path(work, layer, z)
    if not path.exists():
        raise SystemExit(f"{path} is missing: run the stage that makes it first")
    with np.load(path) as archive:
        return archive["data"]


def save_elevation(work: Path, z: int, metres: np.ndarray) -> None:
    """Elevation is kept in decimetres as 16-bit integers: it compresses far better than floating point."""
    save_layer(work, "dem", z, np.clip(np.rint(metres * 10.0), -32768, 32767).astype(np.int16))


def load_elevation(work: Path, z: int) -> np.ndarray:
    return load_layer(work, "dem", z).astype(np.float32) / np.float32(10.0)


def hi_path(work: Path, kind: str, z: int, block: tuple[int, int, int, int]) -> Path:
    """The file of one work block at zoom 11 or 12. `kind` is "landcover" or "shade"."""
    return work / "hi" / f"{kind}-z{z}-{block[0]:02d}-{block[1]:02d}.npz"


def halve(a: np.ndarray) -> np.ndarray:
    """Mean of each 2 x 2 group of pixels, in the type of the input."""
    h, w = a.shape
    if a.dtype == np.uint8:
        s = a.reshape(h // 2, 2, w // 2, 2).astype(np.uint16).sum(axis=(1, 3))
        return ((s + 2) // 4).astype(np.uint8)
    return a.reshape(h // 2, 2, w // 2, 2).mean(axis=(1, 3), dtype=np.float32)


def write_pyramid(work: Path, layer: str, data: np.ndarray, fill, save=None) -> None:
    """Save the zoom 10 raster of a layer and its halvings down to zoom 4. Outside the data the value is
    `fill`."""
    save = save or (lambda z, a: save_layer(work, layer, z, a))
    save(BASE_ZOOM, data)
    for z in range(BASE_ZOOM - 1, MIN_ZOOM - 1, -1):
        data = halve(data)
        g = Grid(z)
        out = np.full(g.shape, fill, data.dtype)
        left, top, width, height = g.window
        out[top:top + height, left:left + width] = data
        save(z, out)


def run_pool(function, jobs, workers: int, label: str, total: int | None = None):
    """Run jobs in at most 4 worker processes. Yields each result as it is ready, in any order. `jobs` may
    be a generator: only a few jobs are held in memory at a time."""
    workers = max(1, min(4, workers))
    total = total if total is not None else len(jobs)
    start = time.time()
    done = 0
    step = max(1, total // 10) if total else 0
    with ProcessPoolExecutor(max_workers=workers) as pool:
        waiting = set()
        source = iter(jobs)
        while True:
            while len(waiting) < workers + 2:
                job = next(source, None)
                if job is None:
                    break
                waiting.add(pool.submit(function, job))
            if not waiting:
                break
            finished, waiting = wait(waiting, return_when=FIRST_COMPLETED)
            for future in finished:
                done += 1
                if step and (done % step == 0 or done == total):
                    print(f"    {label}: {done}/{total} in {time.time() - start:.0f} s", flush=True)
                yield future.result()


# ----------------------------------------------------------------------------------------------------------
# Stage: sources
# ----------------------------------------------------------------------------------------------------------

def write_vrt(path: Path, files: list[Path], data_type: str) -> dict:
    """Write a GDAL virtual mosaic of tiles that share one pixel size. Returns its bounds."""
    import rasterio

    infos = []
    for file in files:
        with rasterio.open(file) as ds:
            infos.append((file, ds.transform, ds.width, ds.height, ds.block_shapes[0]))
    px, py = infos[0][1].a, -infos[0][1].e
    for file, t, *_ in infos:
        if abs(t.a - px) > 1e-12 or abs(-t.e - py) > 1e-12:
            raise SystemExit(f"{file} has another pixel size than the first tile")
    west = min(t.c for _, t, *_ in infos)
    north = max(t.f for _, t, *_ in infos)
    east = max(t.c + w * px for _, t, w, _, _ in infos)
    south = min(t.f - h * py for _, t, _, h, _ in infos)
    xsize, ysize = round((east - west) / px), round((north - south) / py)
    rows = [
        f'<VRTDataset rasterXSize="{xsize}" rasterYSize="{ysize}">',
        '  <SRS>EPSG:4326</SRS>',
        f'  <GeoTransform>{west!r}, {px!r}, 0.0, {north!r}, 0.0, {-py!r}</GeoTransform>',
        f'  <VRTRasterBand dataType="{data_type}" band="1">',
    ]
    for file, t, w, h, block in infos:
        xoff, yoff = round((t.c - west) / px), round((north - t.f) / py)
        rows += [
            '    <SimpleSource>',
            f'      <SourceFilename relativeToVRT="0">{file}</SourceFilename>',
            '      <SourceBand>1</SourceBand>',
            f'      <SourceProperties RasterXSize="{w}" RasterYSize="{h}" DataType="{data_type}" '
            f'BlockXSize="{block[1]}" BlockYSize="{block[0]}"/>',
            f'      <SrcRect xOff="0" yOff="0" xSize="{w}" ySize="{h}"/>',
            f'      <DstRect xOff="{xoff}" yOff="{yoff}" xSize="{w}" ySize="{h}"/>',
            '    </SimpleSource>',
        ]
    rows += ['  </VRTRasterBand>', '</VRTDataset>', '']
    path.write_text("\n".join(rows))
    return {"files": len(files), "west": west, "south": south, "east": east, "north": north,
            "width": xsize, "height": ysize}


def stage_sources(args) -> dict:
    raw, work = args.raw, args.work
    (work / "sources").mkdir(parents=True, exist_ok=True)
    dem = [p for p in sorted((raw / "datasets/elevation/copernicus-dem-glo30").glob("Copernicus_*_DEM.tif"))
           if not p.name.startswith("._")]
    dem += sorted((work / "margin/dem").glob("Copernicus_*_DEM.tif"))
    cover = [p for p in sorted((raw / "datasets/landcover/esa-worldcover-2021").glob("ESA_WorldCover_*_Map.tif"))
             if not p.name.startswith("._")]
    cover += sorted((work / "margin/worldcover").glob("ESA_WorldCover_*_Map.tif"))
    info = {
        "dem": write_vrt(work / "sources/dem.vrt", dem, "Float32"),
        "worldcover": write_vrt(work / "sources/worldcover.vrt", cover, "Byte"),
    }
    print(f"    elevation tiles: {info['dem']['files']}; land cover tiles: {info['worldcover']['files']}")
    return info


# ----------------------------------------------------------------------------------------------------------
# Stage: mosaic (elevation)
# ----------------------------------------------------------------------------------------------------------

def gdal_env():
    import rasterio
    return rasterio.Env(GDAL_NUM_THREADS="1", GDAL_CACHEMAX=384, GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR")


def warp_elevation(work: Path, z: int, px: int, py: int, width: int, height: int, resampling: str) -> np.ndarray:
    """Elevation in metres on the grid of zoom z, for the pixel rectangle given."""
    import rasterio
    from rasterio.warp import Resampling, reproject

    out = np.zeros((height, width), np.float32)
    with gdal_env(), rasterio.open(work / "sources/dem.vrt") as ds:
        reproject(rasterio.band(ds, 1), out, dst_transform=Grid(z).transform(px, py), dst_crs="EPSG:3857",
                  resampling=getattr(Resampling, resampling), num_threads=1)
    return out


def mosaic_block(job):
    work, block = job
    tx, ty, ntx, nty = block
    if not block_has_data(block):
        return block, np.zeros((nty * TILE, ntx * TILE), np.float32)
    return block, warp_elevation(work, BASE_ZOOM, tx * TILE, ty * TILE, ntx * TILE, nty * TILE, "average")


def stage_mosaic(args) -> dict:
    dem = np.zeros(Grid(BASE_ZOOM).shape, np.float32)
    for (tx, ty, ntx, nty), data in run_pool(mosaic_block, [(args.work, b) for b in blocks()], args.workers,
                                             "elevation blocks"):
        dem[ty * TILE:(ty + nty) * TILE, tx * TILE:(tx + ntx) * TILE] = data
    write_pyramid(args.work, "dem", dem, 0.0, save=lambda z, a: save_elevation(args.work, z, a))
    return {"shape": list(dem.shape), "min_m": float(dem.min()), "max_m": float(dem.max())}


# ----------------------------------------------------------------------------------------------------------
# Stage: landcover
# ----------------------------------------------------------------------------------------------------------

def egypt_tile_mask(raw: Path) -> np.ndarray:
    """True for each zoom 12 tile that touches Egypt (the union of the district polygons, widened by 2 km)."""
    import shapely
    from rasterio.features import rasterize
    from shapely.geometry import shape

    districts = geodata.read_json(raw / geodata.DISTRICT_POLYGONS)
    union = shapely.union_all([shape(f["geometry"]) for f in districts["features"]]).buffer(0.02)
    projected = shapely.transform(union, lambda c: np.column_stack(mercator(c[:, 0], c[:, 1])))
    g = Grid(MAX_ZOOM)
    from affine import Affine
    size = TILE * g.res
    transform = Affine(size, 0, g.left, 0, -size, g.top)
    return rasterize([(projected, 1)], out_shape=(g.ny, g.nx), transform=transform, all_touched=True,
                     dtype=np.uint8).astype(bool)


def landcover_block(job):
    """Land cover fractions of one block at zooms 12, 11 and 10. Returns the cultivated and built shares per
    zoom 12 tile."""
    import rasterio
    from rasterio.warp import Resampling, reproject
    from rasterio.windows import from_bounds

    work, block, allow = job
    tx, ty, ntx, nty = block
    f = 2 ** (MAX_ZOOM - BASE_ZOOM)
    if not block_has_data(block):
        empty = np.zeros((nty * f, ntx * f), np.float32)
        return block, np.zeros((len(LAYERS), nty * TILE, ntx * TILE), np.uint8), empty, empty
    g12 = Grid(MAX_ZOOM)
    px, py, width, height = tx * f * TILE, ty * f * TILE, ntx * f * TILE, nty * f * TILE
    west, south, east, north = block_lonlat(block)
    fractions = {}
    with gdal_env(), rasterio.open(work / "sources/worldcover.vrt") as ds:
        pad = 4 * ds.transform.a
        window = from_bounds(west - pad, south - pad, east + pad, north + pad, ds.transform)
        window = window.round_offsets().round_lengths().intersection(
            rasterio.windows.Window(0, 0, ds.width, ds.height))
        classes = ds.read(1, window=window)
        source_transform = ds.window_transform(window)
    present = np.flatnonzero(np.bincount(classes.ravel(), minlength=256))
    for layer in LAYERS:
        codes = [c for c in CLASSES[layer] if c in present]
        out = np.zeros((height, width), np.uint8)
        if codes:
            mask = classes == codes[0]
            for code in codes[1:]:
                mask |= classes == code
            source = mask.view(np.uint8) * np.uint8(255)
            with gdal_env():
                reproject(source, out, src_transform=source_transform, src_crs="EPSG:4326",
                          dst_transform=g12.transform(px, py), dst_crs="EPSG:3857",
                          resampling=Resampling.average, num_threads=1)
            del mask, source
        fractions[layer] = out
    del classes

    def tile_mean(a):
        return a.reshape(nty * f, TILE, ntx * f, TILE).mean(axis=(1, 3)) / 255.0

    cult, built = tile_mean(fractions["cult"]), tile_mean(fractions["built"])
    keep12 = allow & (cult + built >= HI_THRESHOLD_STORE)
    keep11 = keep12.reshape(nty * f // 2, 2, ntx * f // 2, 2).any(axis=(1, 3))
    stack12 = np.stack([fractions[layer] for layer in LAYERS])
    del fractions
    stack11 = np.stack([halve(a) for a in stack12])
    stack10 = np.stack([halve(a) for a in stack11])
    g11 = Grid(MAX_ZOOM - 1)
    for z, grid, keep, stack, ox, oy in ((MAX_ZOOM, g12, keep12, stack12, px, py),
                                         (MAX_ZOOM - 1, g11, keep11, stack11, px // 2, py // 2)):
        path = hi_path(work, "landcover", z, block)
        path.unlink(missing_ok=True)
        if keep.any():
            write_npz(path, {
                f"{grid.x0 + ox // TILE + i}_{grid.y0 + oy // TILE + j}":
                    stack[:, j * TILE:(j + 1) * TILE, i * TILE:(i + 1) * TILE]
                for j, i in zip(*np.nonzero(keep))})
    return block, stack10, cult.astype(np.float32), built.astype(np.float32)


def stage_landcover(args) -> dict:
    work = args.work
    (work / "layers").mkdir(parents=True, exist_ok=True)
    allow = egypt_tile_mask(args.raw)
    f = 2 ** (MAX_ZOOM - BASE_ZOOM)
    jobs = []
    for block in blocks():
        tx, ty, ntx, nty = block
        jobs.append((work, block, allow[ty * f:(ty + nty) * f, tx * f:(tx + ntx) * f]))
    g10, g12 = Grid(BASE_ZOOM), Grid(MAX_ZOOM)
    layers = np.zeros((len(LAYERS), *g10.shape), np.uint8)
    cult = np.zeros((g12.ny, g12.nx), np.float32)
    built = np.zeros((g12.ny, g12.nx), np.float32)
    for block, stack10, c, b in run_pool(landcover_block, jobs, args.workers, "land cover blocks"):
        tx, ty, ntx, nty = block
        layers[:, ty * TILE:(ty + nty) * TILE, tx * TILE:(tx + ntx) * TILE] = stack10
        cult[ty * f:(ty + nty) * f, tx * f:(tx + ntx) * f] = c
        built[ty * f:(ty + nty) * f, tx * f:(tx + ntx) * f] = b
    np.savez_compressed(work / "layers/hi-stats.npz", cult=cult, built=built, allow=allow)
    for i, layer in enumerate(LAYERS):
        write_pyramid(work, layer, layers[i], 0)
    masks = hi_masks(work, MAX_ZOOM)
    return {"zoom12_tiles": int(masks[12].sum()), "zoom11_tiles": int(masks[11].sum())}


def hi_masks(work: Path, max_zoom: int) -> dict[int, np.ndarray]:
    """The tiles of zooms 11 and 12 that are drawn: a boolean array per zoom, indexed [tile row, tile column]
    from the corner of the grid."""
    stats = np.load(work / "layers/hi-stats.npz")
    m12 = stats["allow"] & (stats["cult"] + stats["built"] >= HI_THRESHOLD)
    ny, nx = m12.shape
    m11 = m12.reshape(ny // 2, 2, nx // 2, 2).any(axis=(1, 3))
    out = {}
    if max_zoom >= 11:
        out[11] = m11
    if max_zoom >= 12:
        out[12] = m12
    return out


# ----------------------------------------------------------------------------------------------------------
# Stage: hillshade
# ----------------------------------------------------------------------------------------------------------

# Vertical exaggeration per zoom. Wide pixels flatten the slopes, so low zooms need more.
EXAGGERATION = {4: 26.0, 5: 19.0, 6: 14.0, 7: 10.5, 8: 8.0, 9: 6.0, 10: 4.6, 11: 3.8, 12: 3.2}
# Light from the north-west, with weaker lights from the west and the north (azimuth in degrees, weight).
LIGHTS = ((315.0, 0.6), (270.0, 0.2), (0.0, 0.2))
SLOPE_SHADE = 0.14  # steep ground is a little darker whatever its direction


def relief(elevation: np.ndarray, ground: np.ndarray, k: float) -> np.ndarray:
    """Signed hill shading in -1..1 (0 is flat ground) for the inside of `elevation` (one pixel less on each
    side). `ground` is the ground size of a pixel in metres for each row of the inside."""
    e = elevation
    scale = (k / (2.0 * ground)).astype(np.float32)[:, None]
    gx = (e[1:-1, 2:] - e[1:-1, :-2]) * scale    # rises to the east
    gy = (e[:-2, 1:-1] - e[2:, 1:-1]) * scale    # rises to the north
    out = np.zeros(gx.shape, np.float32)
    for azimuth, weight in LIGHTS:
        a = math.radians(azimuth)
        out += np.float32(weight) * np.tanh(-(gx * np.float32(math.sin(a)) + gy * np.float32(math.cos(a))))
    out -= np.float32(SLOPE_SHADE) * np.tanh(np.float32(0.5) * np.hypot(gx, gy))
    return np.clip(out, -1.0, 1.0)


def to_byte(r: np.ndarray) -> np.ndarray:
    return np.clip(np.rint(128.0 + 127.0 * r), 1, 255).astype(np.uint8)


def ground_size(z: int, row0: int, rows: int) -> np.ndarray:
    """Ground metres per pixel for `rows` rows of the grid of zoom z, from row0."""
    g = Grid(z)
    my = g.top - (np.arange(row0, row0 + rows) + 0.5) * g.res
    return g.res / np.cosh(my / EARTH_RADIUS)


def shade_whole(work: Path, z: int) -> None:
    """Hill shading of a whole zoom (4 to 10) from the elevation raster of that zoom, in strips."""
    dem = load_elevation(work, z)
    out = np.empty(dem.shape, np.uint8)
    h, w = dem.shape
    strip = 2048
    for y0 in range(0, h, strip):
        y1 = min(h, y0 + strip)
        a0, a1 = max(0, y0 - 1), min(h, y1 + 1)
        part = np.pad(dem[a0:a1], ((int(y0 == a0), int(a1 == y1)), (1, 1)), mode="edge")
        out[y0:y1] = to_byte(relief(part, ground_size(z, y0, y1 - y0), EXAGGERATION[z]))
    save_layer(work, "shade", z, out)


def shade_block(job) -> int:
    """Hill shading of the drawn tiles of one block at zoom 11 or 12, warped straight from the 30 m tiles."""
    from scipy.ndimage import gaussian_filter

    work, z, block, tiles = job  # tiles: (x, y) of the tiles to shade, all inside the block
    g = Grid(z)
    xs, ys = [t[0] for t in tiles], [t[1] for t in tiles]
    px, py = (min(xs) - g.x0) * TILE, (min(ys) - g.y0) * TILE
    width, height = (max(xs) - min(xs) + 1) * TILE, (max(ys) - min(ys) + 1) * TILE
    halo = 8
    resampling, sigma = ("cubic", 1.1) if z == MAX_ZOOM else ("bilinear", 0.6)
    e = warp_elevation(work, z, px - halo, py - halo, width + 2 * halo, height + 2 * halo, resampling)
    e = gaussian_filter(e, sigma)
    r = relief(e, ground_size(z, py - halo + 1, height + 2 * halo - 2), EXAGGERATION[z])
    shade = to_byte(r[halo - 1:halo - 1 + height, halo - 1:halo - 1 + width])
    write_npz(hi_path(work, "shade", z, block), {
        f"{x}_{y}": shade[(y - min(ys)) * TILE:(y - min(ys) + 1) * TILE, (x - min(xs)) * TILE:(x - min(xs) + 1) * TILE]
        for x, y in tiles})
    return len(tiles)


def hi_blocks(work: Path, max_zoom: int) -> list[tuple[int, tuple[int, int, int, int], list[tuple[int, int]]]]:
    """The drawn tiles of zooms 11 and 12 by work block: (zoom, block, [(x, y), ...])."""
    out = []
    for z, mask in hi_masks(work, max_zoom).items():
        g = Grid(z)
        f = 2 ** (z - BASE_ZOOM)
        for block in blocks():
            tx, ty, ntx, nty = block
            rows, cols = np.nonzero(mask[ty * f:(ty + nty) * f, tx * f:(tx + ntx) * f])
            if len(rows):
                out.append((z, block, [(g.x0 + tx * f + int(i), g.y0 + ty * f + int(j)) for j, i in zip(rows, cols)]))
    return out


def stage_hillshade(args) -> dict:
    work = args.work
    for z in range(MIN_ZOOM, BASE_ZOOM + 1):
        shade_whole(work, z)
        print(f"    hill shading of zoom {z} done", flush=True)
    for old in (work / "hi").glob("shade-*.npz"):
        old.unlink()
    jobs = [(work, z, block, tiles) for z, block, tiles in hi_blocks(work, args.max_zoom)]
    tiles = sum(run_pool(shade_block, jobs, args.workers, "hill shading blocks of zooms 11 and 12"))
    return {"blocks": len(jobs), "tiles": tiles}


# ----------------------------------------------------------------------------------------------------------
# Stage: water
# ----------------------------------------------------------------------------------------------------------

DEPTH_SIGMA_M = 2500.0  # the water turns from the shallow tint to the deep tint over about twice this distance
DEPTH_ZOOM = 8          # the depth tint is computed up to this zoom and enlarged for zooms 9 and 10


def natural_earth_layers(raw: Path, work: Path):
    """Land polygons, lake polygons and river lines of Natural Earth around the map, in Web Mercator."""
    import shapely
    from shapely.geometry import box

    folder = geodata.unpack_natural_earth(raw, work)
    g = Grid(MIN_ZOOM)
    west, east = float(longitude_of(g.left)), float(longitude_of(g.left + g.shape[1] * g.res))
    north, south = float(latitude_of(g.top)), float(latitude_of(g.top - g.shape[0] * g.res))
    frame = box(west - 1, south - 1, east + 1, north + 1)

    def project(geom):
        return shapely.transform(geom, lambda c: np.column_stack(mercator(c[:, 0], c[:, 1])))

    land = [project(geom.intersection(frame)) for _, geom in geodata.read_shapes(folder, "ne_10m_admin_0_countries")
            if geom.intersects(frame)]
    lakes = [project(geom.intersection(frame)) for _, geom in geodata.read_shapes(folder, "ne_10m_lakes")
             if geom.intersects(frame)]
    outside = frame.difference(box(*EXTENT))
    rivers = []
    for attrs, geom in geodata.read_shapes(folder, "ne_10m_rivers_lake_centerlines"):
        if attrs.get("scalerank", 9) > 6 or not geom.intersects(outside):
            continue
        clipped = geom.intersection(outside)
        for part in getattr(clipped, "geoms", [clipped]):
            if part.geom_type == "LineString" and len(part.coords) >= 2:
                rivers.append({"class": "outside_river", "coords": [list(c[:2]) for c in part.coords]})
    return land, lakes, rivers


def stage_water(args) -> dict:
    from PIL import Image
    from rasterio.features import rasterize
    from scipy.ndimage import gaussian_filter

    Image.MAX_IMAGE_PIXELS = None
    work = args.work
    (work / "vectors").mkdir(parents=True, exist_ok=True)

    osm = geodata.read_osm(args.raw)
    lines = geodata.water_line_classes(osm)
    land, lakes, outside_rivers = natural_earth_layers(args.raw, work)
    lines += outside_rivers
    (work / "vectors/lines.json").write_text(json.dumps({"features": lines}))
    counts: dict[str, int] = {}
    for feature in lines:
        counts[feature["class"]] = counts.get(feature["class"], 0) + 1
    print(f"    lines: {counts}", flush=True)

    # Water of each zoom 4 to 10: land cover inside the extent, Natural Earth outside it.
    for z in range(MIN_ZOOM, BASE_ZOOM + 1):
        g = Grid(z)
        is_land = rasterize([(geom, 1) for geom in land], out_shape=g.shape, transform=g.transform(),
                            dtype=np.uint8)
        if lakes:
            is_land[rasterize([(geom, 1) for geom in lakes], out_shape=g.shape, transform=g.transform(),
                              dtype=np.uint8) == 1] = 0
        water = np.where(is_land == 1, 0, 255).astype(np.uint8)
        del is_land
        x0, y0, x1, y1 = g.extent_rect()
        water[y0:y1, x0:x1] = load_layer(work, "water", z)[y0:y1, x0:x1]
        save_layer(work, "sea", z, water)
        del water

    # Depth tint: 0 at the shore and in narrow water, 255 far from the shore.
    for z in range(MIN_ZOOM, DEPTH_ZOOM + 1):
        g = Grid(z)
        water = load_layer(work, "sea", z)
        mid_res = g.res / math.cosh((g.top - g.shape[0] / 2 * g.res) / EARTH_RADIUS)
        sigma = max(1.5, DEPTH_SIGMA_M / mid_res)
        blurred = gaussian_filter((water >= 128).astype(np.float32), sigma)
        depth = np.clip((blurred - 0.5) / 0.45, 0.0, 1.0)
        save_layer(work, "depth", z, np.rint(depth * 255).astype(np.uint8))
    base_grid = Grid(DEPTH_ZOOM)
    base = load_layer(work, "depth", DEPTH_ZOOM)
    for z in range(DEPTH_ZOOM + 1, BASE_ZOOM + 1):
        g = Grid(z)
        f = 2 ** (z - DEPTH_ZOOM)
        big = np.asarray(Image.fromarray(base).resize((base.shape[1] * f, base.shape[0] * f), Image.BILINEAR))
        left, top = (g.x0 - base_grid.x0 * f) * TILE, (g.y0 - base_grid.y0 * f) * TILE
        save_layer(work, "depth", z, big[top:top + g.shape[0], left:left + g.shape[1]])
        del big
    return {"lines": counts}


# ----------------------------------------------------------------------------------------------------------
# Stage: tiles (compose per style, encode)
# ----------------------------------------------------------------------------------------------------------

# Line widths in tile pixels by class and zoom. A class is not drawn at a zoom that is not listed. A line is
# drawn at four times the size, so a width is rounded to a quarter of a pixel.
LINE_WIDTH = {
    "nile": {4: 2.8, 5: 2.8, 6: 3.0, 7: 3.0, 8: 3.0, 9: 2.6, 10: 2.2, 11: 2.0, 12: 2.0},
    "canal_main": {6: 0.9, 7: 1.1, 8: 1.3, 9: 1.5, 10: 1.7, 11: 2.0, 12: 2.2},
    "canal": {9: 0.7, 10: 0.9, 11: 1.2, 12: 1.5},
    "outside_river": {4: 1.4, 5: 1.4, 6: 1.5, 7: 1.6, 8: 1.7, 9: 1.8},
    "border": {4: 1.2, 5: 1.3, 6: 1.4, 7: 1.5, 8: 1.6, 9: 1.6, 10: 1.6, 11: 1.6, 12: 1.6},
}
LINE_OPACITY = {"nile": 1.0, "canal_main": 0.9, "canal": 0.55, "outside_river": 0.8, "border": 1.0}
# At low zooms the valley is a few pixels wide and its green is thin. A power below 1 on the cultivated share
# makes a part-covered pixel greener, so that the Black Land stays visible on the map of the whole country.
CULTIVATED_GAMMA = {4: 0.6, 5: 0.6, 6: 0.65, 7: 0.7, 8: 0.8, 9: 0.9}
SUPERSAMPLE = 4

_cache: dict = {}


def hex_rgb(value: str) -> np.ndarray:
    return np.array([int(value[i:i + 2], 16) for i in (1, 3, 5)], np.float32)


def load_style_values() -> dict:
    """The styles as written in styles.json."""
    return geodata.read_json(Path(__file__).resolve().parent / "styles.json")


def load_styles() -> dict:
    raw = load_style_values()
    styles = {}
    for name in STYLES:
        s = raw[name]
        styles[name] = {
            key: ({k: hex_rgb(v) for k, v in value.items()} if isinstance(value, dict)
                  else hex_rgb(value) if isinstance(value, str) and value.startswith("#") else value)
            for key, value in s.items()
        }
    return styles


def line_index(work: Path):
    """The line features in Web Mercator with a spatial index, loaded once per process."""
    if "lines" not in _cache:
        from shapely import STRtree
        from shapely.geometry import LineString

        features = geodata.read_json(work / "vectors/lines.json")["features"]
        geoms, classes = [], []
        for feature in features:
            c = np.asarray(feature["coords"], np.float64)
            mx, my = mercator(c[:, 0], c[:, 1])
            geoms.append(LineString(np.column_stack([mx, my])))
            classes.append(feature["class"])
        _cache["lines"] = (STRtree(geoms), geoms, classes)
    return _cache["lines"]


def draw_lines(work: Path, z: int, x: int, y: int) -> dict[str, np.ndarray]:
    """Coverage 0..1 of each line class in one tile, drawn at four times the size and reduced."""
    from PIL import Image, ImageDraw
    from shapely.geometry import box

    tree, geoms, classes = line_index(work)
    res = resolution(z)
    left, top = -ORIGIN + x * TILE * res, ORIGIN - y * TILE * res
    margin = 6 * res
    frame = box(left - margin, top - TILE * res - margin, left + TILE * res + margin, top + margin)
    canvases: dict[str, tuple] = {}
    for i in tree.query(frame):
        cls = classes[i]
        width = LINE_WIDTH[cls].get(z)
        if width is None:
            continue
        clipped = geoms[i].intersection(frame)
        if clipped.is_empty:
            continue
        if cls not in canvases:
            image = Image.new("L", (TILE * SUPERSAMPLE, TILE * SUPERSAMPLE), 0)
            canvases[cls] = (image, ImageDraw.Draw(image))
        draw = canvases[cls][1]
        for part in getattr(clipped, "geoms", [clipped]):
            if part.geom_type != "LineString":
                continue
            c = np.asarray(part.coords)
            pts = np.column_stack([(c[:, 0] - left) / res, (top - c[:, 1]) / res]) * SUPERSAMPLE
            w = max(1, round(width * SUPERSAMPLE))
            draw.line([tuple(p) for p in pts], fill=255, width=w, joint="curve")
    out = {}
    for cls, (image, _) in canvases.items():
        small = image.reduce(SUPERSAMPLE)
        out[cls] = np.asarray(small, np.float32) * (LINE_OPACITY[cls] / 255.0)
    return out


def fade_weights(z: int, x: int, y: int):
    """Two weights 0..1 for the pixels of one tile. The first is the weight of relief and land cover: 1 well
    inside the extent, 0 at its edge and outside. The second is the weight of the whole map against the
    background colour: 1 inside the extent, 0 at the edge of the frame. None stands for 1 everywhere."""
    res = resolution(z)
    lon = longitude_of(-ORIGIN + (x * TILE + np.arange(TILE) + 0.5) * res)
    lat = latitude_of(ORIGIN - (y * TILE + np.arange(TILE) + 0.5) * res)
    west, south, east, north = EXTENT

    def ramp(t):
        t = np.clip(t, 0.0, 1.0)
        return t * t * (3.0 - 2.0 * t)

    inner = outer = None
    if not (lon[0] >= west + FADE_DEGREES and lon[-1] <= east - FADE_DEGREES
            and lat[-1] >= south + FADE_DEGREES and lat[0] <= north - FADE_DEGREES):
        wx = ramp((lon - west) / FADE_DEGREES) * ramp((east - lon) / FADE_DEGREES)
        wy = ramp((lat - south) / FADE_DEGREES) * ramp((north - lat) / FADE_DEGREES)
        inner = (wy[:, None] * wx[None, :]).astype(np.float32)
    if not (lon[0] >= west and lon[-1] <= east and lat[-1] >= south and lat[0] <= north):
        dx = np.maximum(np.maximum(west - lon, lon - east), 0.0) * LON_SCALE
        dy = np.maximum(np.maximum(south - lat, lat - north), 0.0)
        outer = (1.0 - ramp(np.hypot(dy[:, None], dx[None, :]) / OUTER_FADE)).astype(np.float32)
    return inner, outer


def apply_fade(layers: dict[str, np.ndarray], z: int, x: int, y: int) -> dict[str, np.ndarray]:
    inner, outer = fade_weights(z, x, y)
    if inner is not None:
        for name in ("cult", "scrub", "built", "wet", "relief"):
            layers[name] = layers[name] * inner
    if outer is not None:
        layers["outer"] = outer
    return layers


def as_float(a: np.ndarray) -> np.ndarray:
    return a.astype(np.float32) / np.float32(255.0)


def enlarge(part: np.ndarray, f: int) -> np.ndarray:
    """Enlarge a raster f times with bilinear weights. `part` has a border of one pixel, which is cut off."""
    from PIL import Image

    h, w = part.shape
    big = Image.fromarray(part).resize((w * f, h * f), Image.BILINEAR)
    return np.asarray(big)[f:-f, f:-f]


def compose(style: dict, layers: dict[str, np.ndarray], lines: dict[str, np.ndarray], z: int) -> np.ndarray:
    """One tile in one style: an array of 512 x 512 x 3 bytes."""
    r = layers["relief"][..., None]
    lit, dark = np.clip(r, 0, 1), np.clip(-r, 0, 1)
    desert = style["desert"]
    shading = (desert["light"] - desert["flat"]) * lit + (desert["shadow"] - desert["flat"]) * dark
    colour = desert["flat"] + shading
    # Scrub and grass: a tint over the desert that keeps the relief.
    colour = colour + (style["scrub"] - desert["flat"]) * (layers["scrub"][..., None] * style["scrub_strength"])
    # Cultivated land: its own ramp, with weak relief, because the valley floor is flat.
    cult = style["cultivated"]
    k = style["relief_on_cultivated"]
    green = cult["flat"] + (cult["light"] - cult["flat"]) * (lit * k) + (cult["shadow"] - cult["flat"]) * (dark * k)
    a = layers["cult"][..., None]
    if z in CULTIVATED_GAMMA:
        a = a ** CULTIVATED_GAMMA[z]
    colour = colour * (1 - a) + green * a
    a = layers["wet"][..., None]
    colour = colour * (1 - a) + style["wetland"] * a
    a = layers["built"][..., None] * style["built_strength"]
    colour = colour * (1 - a) + (style["built"] + shading * 0.5) * a
    # Rivers and canals as lines, under the water bodies, so that a centre line does not show inside a lake.
    water = layers["water"][..., None]
    for cls, key in (("canal", "canal_line"), ("canal_main", "canal_line"), ("outside_river", "river_line"),
                     ("nile", "river_line")):
        if cls in lines:
            a = lines[cls][..., None] * (1 - water)
            colour = colour * (1 - a) + style[key] * a
    depth = layers["depth"][..., None]
    water_colour = style["water_shallow"] * (1 - depth) + style["water_deep"] * depth
    colour = colour * (1 - water) + water_colour * water
    # The shore: a thin line where water meets land.
    edge = (4.0 * water * (1 - water)) * style["coast_strength"]
    colour = colour * (1 - edge) + style["coast_line"] * edge
    if "border" in lines:
        a = lines["border"][..., None] * style["border_strength"]
        colour = colour * (1 - a) + style["border_line"] * a
    if "outer" in layers:
        colour = style["background"] + (colour - style["background"]) * layers["outer"][..., None]
    return np.clip(np.rint(colour), 0, 255).astype(np.uint8)


def encode(pixels: np.ndarray) -> bytes:
    from PIL import Image

    buffer = io.BytesIO()
    Image.fromarray(pixels, "RGB").save(buffer, "WEBP", quality=WEBP_QUALITY, method=6)
    return buffer.getvalue()


def render(work: Path, styles_wanted: list[str], z: int, x: int, y: int, layers: dict[str, np.ndarray]) -> list:
    if "styles" not in _cache:
        _cache["styles"] = load_styles()
    layers = apply_fade(layers, z, x, y)
    lines = draw_lines(work, z, x, y)
    return [(name, z, x, y, encode(compose(_cache["styles"][name], layers, lines, z))) for name in styles_wanted]


def tiles_row_job(job) -> list:
    """One row of tiles of a zoom from 4 to 10. The main process sends the rows of every layer."""
    work, styles_wanted, z, y, columns, rows = job
    out = []
    for x, offset in columns:
        part = {name: a[:, offset:offset + TILE] for name, a in rows.items()}
        layers = {name: as_float(part[name]) for name in ("cult", "scrub", "built", "wet")}
        layers["relief"] = (part["shade"].astype(np.float32) - 128.0) / 127.0
        layers["water"] = as_float(part["sea"])
        layers["depth"] = as_float(part["depth"])
        out += render(work, styles_wanted, z, x, y, layers)
    return out


def tiles_block_job(job) -> list:
    """The drawn tiles of one work block at zoom 11 or 12, from the files of that block."""
    work, styles_wanted, z, block, tiles, depth, depth_origin = job
    f = 2 ** (z - BASE_ZOOM)
    g = Grid(z)
    out = []
    with np.load(hi_path(work, "landcover", z, block)) as cover, np.load(hi_path(work, "shade", z, block)) as shade:
        for x, y in tiles:
            key = f"{x}_{y}"
            stack = cover[key]
            layers = {name: as_float(stack[i]) for i, name in enumerate(LAYERS)}
            layers["relief"] = (shade[key].astype(np.float32) - 128.0) / 127.0
            # The depth tint is smooth: enlarge the zoom 10 raster (sent with a border of one pixel).
            n = TILE // f
            by = ((y - g.y0) * TILE) // f - depth_origin[0]
            bx = ((x - g.x0) * TILE) // f - depth_origin[1]
            layers["depth"] = as_float(enlarge(depth[by:by + n + 2, bx:bx + n + 2], f))
            out += render(work, styles_wanted, z, x, y, layers)
    return out


class TileStore:
    """The drawn tiles of one style: one file of tile bytes and an index, written in sequence."""

    def __init__(self, work: Path, style: str, trial: bool):
        self.base = work / "tiles" / (style + ("-trial" if trial else ""))
        self.base.parent.mkdir(parents=True, exist_ok=True)
        self.index: dict[str, list[int]] = {}
        self.handle = None

    def open_write(self) -> None:
        self.handle = open(self.base.with_suffix(".bin"), "wb")

    def add(self, z: int, x: int, y: int, data: bytes) -> None:
        self.index[f"{z}/{x}/{y}"] = [self.handle.tell(), len(data)]
        self.handle.write(data)

    def close_write(self) -> None:
        self.handle.close()
        self.base.with_suffix(".json").write_text(json.dumps(self.index))

    def read_all(self):
        """Yield (z, x, y, bytes) of every tile in the store."""
        index = json.loads(self.base.with_suffix(".json").read_text())
        with open(self.base.with_suffix(".bin"), "rb") as handle:
            for key, (offset, length) in sorted(index.items(), key=lambda item: item[1][0]):
                handle.seek(offset)
                z, x, y = (int(v) for v in key.split("/"))
                yield z, x, y, handle.read(length)


def in_boxes(z: int, x: int, y: int, boxes) -> bool:
    if not boxes:
        return True
    return any(x + 1 > tile_x(b[0], z) and x < tile_x(b[2], z) and y + 1 > tile_y(b[3], z) and y < tile_y(b[1], z)
               for b in boxes)


def tile_jobs(args):
    """Generate the jobs of the tiles stage. Each job carries the data that its worker needs."""
    work = args.work
    for z in [z for z in args.zooms if z <= min(BASE_ZOOM, args.max_zoom)]:
        g = Grid(z)
        names = ("cult", "scrub", "built", "wet", "shade", "sea", "depth")
        data = None
        for j in range(g.ny):
            columns = [(g.x0 + i, i * TILE) for i in range(g.nx)
                       if tile_in_frame(z, g.x0 + i, g.y0 + j) and in_boxes(z, g.x0 + i, g.y0 + j, args.boxes)]
            if not columns:
                continue
            if data is None:
                data = {name: load_layer(work, name, z) for name in names}
            # Split a long row, so that one job is at most 16 tiles.
            for k in range(0, len(columns), 16):
                group = columns[k:k + 16]
                x0, x1 = group[0][1], group[-1][1] + TILE
                rows = {name: data[name][j * TILE:(j + 1) * TILE, x0:x1] for name in names}
                yield (work, args.styles, z, g.y0 + j, [(x, offset - x0) for x, offset in group], rows)
        del data
    hi = [(z, block, [t for t in tiles if in_boxes(z, t[0], t[1], args.boxes)])
          for z, block, tiles in hi_blocks(work, args.max_zoom) if z in args.zooms]
    hi = [item for item in hi if item[2]]
    if hi:
        depth = load_layer(work, "depth", BASE_ZOOM)
        padded = np.pad(depth, 1, mode="edge")
        for z, block, tiles in hi:
            tx, ty, ntx, nty = block
            part = padded[ty * TILE:(ty + nty) * TILE + 2, tx * TILE:(tx + ntx) * TILE + 2]
            yield (work, args.styles, z, block, tiles, part, (ty * TILE, tx * TILE))


def tile_job(job) -> list:
    return tiles_row_job(job) if len(job) == 6 else tiles_block_job(job)


def expected_tiles(work: Path, max_zoom: int) -> set[tuple[int, int, int]]:
    """Every tile of a full build, as (z, x, y)."""
    out = set()
    for z in range(MIN_ZOOM, min(BASE_ZOOM, max_zoom) + 1):
        g = Grid(z)
        out.update((z, g.x0 + i, g.y0 + j) for j in range(g.ny) for i in range(g.nx)
                   if tile_in_frame(z, g.x0 + i, g.y0 + j))
    for z, _, tiles in hi_blocks(work, max_zoom):
        out.update((z, x, y) for x, y in tiles)
    return out


def stage_tiles(args) -> dict:
    stores = {style: TileStore(args.work, style, args.trial) for style in args.styles}
    for store in stores.values():
        store.open_write()
    totals: dict[str, dict[int, list[int]]] = {style: {} for style in args.styles}
    jobs = tile_jobs(args)
    count = sum(1 for z, x, y in expected_tiles(args.work, args.max_zoom)
                if z in args.zooms and in_boxes(z, x, y, args.boxes))
    done = 0
    start = time.time()
    print(f"    {count} tiles to draw in {len(args.styles)} style(s)", flush=True)
    for results in run_pool(tile_job, jobs, args.workers, "tile jobs", total=0):
        for style, z, x, y, data in results:
            stores[style].add(z, x, y, data)
            entry = totals[style].setdefault(z, [0, 0])
            entry[0] += 1
            entry[1] += len(data)
        before = done
        done += len(results) // len(args.styles)
        if count and done * 20 // count != before * 20 // count:
            print(f"    tiles: {done}/{count} in {time.time() - start:.0f} s", flush=True)
    for store in stores.values():
        store.close_write()
    return {style: {str(z): {"tiles": v[0], "bytes": v[1]} for z, v in sorted(zs.items())}
            for style, zs in totals.items()}


# ----------------------------------------------------------------------------------------------------------
# Stage: pack
# ----------------------------------------------------------------------------------------------------------

def stage_pack(args) -> dict:
    from pmtiles.tile import Compression, TileType, zxy_to_tileid
    from pmtiles.writer import Writer

    args.out.mkdir(parents=True, exist_ok=True)
    report = {}
    wanted = None if args.trial else expected_tiles(args.work, args.max_zoom)
    for style in args.styles:
        store = TileStore(args.work, style, args.trial)
        tiles = {(z, x, y): data for z, x, y, data in store.read_all()}
        if wanted is not None and set(tiles) != wanted:
            raise SystemExit(f"{style}: the tile store holds {len(tiles)} tiles but a full build has "
                             f"{len(wanted)}; run the tiles stage again without --bbox and --zooms")
        entries = sorted((zxy_to_tileid(z, x, y), z) + ((z, x, y),) for z, x, y in tiles)
        per_zoom: dict[int, list[int]] = {}
        target = args.out / (style + ("-trial" if args.trial else "") + ".pmtiles")
        with open(target, "wb") as handle:
            writer = Writer(handle)
            for tile_id, z, key in entries:
                data = tiles[key]
                writer.write_tile(tile_id, data)
                entry = per_zoom.setdefault(z, [0, 0])
                entry[0] += 1
                entry[1] += len(data)
            west, south, east, north = FRAME
            header = {
                "tile_type": TileType.WEBP,
                "tile_compression": Compression.NONE,
                "min_lon_e7": int(west * 1e7), "min_lat_e7": int(south * 1e7),
                "max_lon_e7": int(east * 1e7), "max_lat_e7": int(north * 1e7),
                "center_zoom": 6, "center_lon_e7": int(30.8 * 1e7), "center_lat_e7": int(26.8 * 1e7),
            }
            metadata = {
                "name": f"egypt.islam.museum basemap: {style}",
                "description": "Hill shading, cultivated land, water and the border of Egypt. No labels.",
                "attribution": ATTRIBUTION,
                "type": "baselayer",
                "format": "webp",
                "tile_size": TILE,
                "style": style,
                "background": load_style_values()[style]["background"],
                "extent": list(EXTENT),
                "full_zoom": BASE_ZOOM,
                "version": "1",
            }
            writer.finalize(header, metadata)
        report[style] = {
            "file": str(target),
            "bytes": target.stat().st_size,
            "tiles": len(entries),
            "zooms": {str(z): {"tiles": v[0], "bytes": v[1]} for z, v in sorted(per_zoom.items())},
        }
        print(f"    {target.name}: {target.stat().st_size / 1e6:.1f} MB, {len(entries)} tiles", flush=True)
    return report


# ----------------------------------------------------------------------------------------------------------
# Main
# ----------------------------------------------------------------------------------------------------------

STAGES = {
    "sources": stage_sources,
    "mosaic": stage_mosaic,
    "landcover": stage_landcover,
    "hillshade": stage_hillshade,
    "water": stage_water,
    "tiles": stage_tiles,
    "pack": stage_pack,
}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--raw", type=Path, required=True, help="the harvest folder (read only)")
    parser.add_argument("--work", type=Path, required=True, help="folder for intermediate rasters and tiles")
    parser.add_argument("--out", type=Path, required=True, help="folder for the PMTiles archives")
    parser.add_argument("--stages", default="all", help="comma-separated stage names, or 'all'")
    parser.add_argument("--styles", default=",".join(STYLES), help="comma-separated style names")
    parser.add_argument("--max-zoom", type=int, default=MAX_ZOOM, choices=(10, 11, 12))
    parser.add_argument("--zooms", default=None, help="a trial: comma-separated zooms to draw")
    parser.add_argument("--bbox", default=None,
                        help="a trial: west,south,east,north to draw; several boxes are separated by ';'")
    parser.add_argument("--workers", type=int, default=4, help="worker processes, at most 4")
    args = parser.parse_args()
    args.styles = [s for s in args.styles.split(",") if s]
    for style in args.styles:
        if style not in STYLES:
            parser.error(f"unknown style {style}")
    # With --zooms or --bbox the tiles and pack stages make a trial: its files carry the suffix "-trial".
    args.trial = bool(args.zooms or args.bbox)
    args.zooms = ([int(z) for z in args.zooms.split(",")] if args.zooms
                  else list(range(MIN_ZOOM, args.max_zoom + 1)))
    args.boxes = ([tuple(float(v) for v in box.split(",")) for box in args.bbox.split(";")]
                  if args.bbox else None)
    names = list(STAGES) if args.stages == "all" else args.stages.split(",")
    for name in names:
        if name not in STAGES:
            parser.error(f"unknown stage {name}")
    args.work.mkdir(parents=True, exist_ok=True)
    os.environ.setdefault("OMP_NUM_THREADS", "1")

    report_path = args.work / "report.json"
    report = json.loads(report_path.read_text()) if report_path.exists() else {}
    for name in names:
        print(f"stage {name}", flush=True)
        start = time.time()
        result = STAGES[name](args)
        seconds = round(time.time() - start, 1)
        report[name + ("-trial" if args.trial and name in ("tiles", "pack") else "")] = {
            "seconds": seconds, "result": result}
        report_path.write_text(json.dumps(report, indent=2) + "\n")
        print(f"stage {name} done in {seconds} s", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
