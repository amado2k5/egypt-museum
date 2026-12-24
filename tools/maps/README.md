# tools/maps

The tools that draw the museum's own basemap of Egypt and that make the small geometry files of `schema/geo/`.
They run on the build Mac. Their large outputs are never in git.
[docs/engineering/07-maps.md](../../docs/engineering/07-maps.md) explains the method, the measured sizes and the
decisions.

| File | What it does |
|---|---|
| `fetch_margin.py` | Downloads the elevation and land cover tiles at the edge of the map that the harvest does not have |
| `build_basemap.py` | Draws the basemap in two styles and packs each as one PMTiles archive |
| `styles.json` | The colours of the two styles |
| `build_geo.py` | Writes the files of `schema/geo/` and checks them |
| `build_placemap.py` | Draws `site/static/map-egypt.svg`, the small map of Egypt on the pages of the records |
| `build_seats.ts` | Writes `derived/geo/seats.json`, the seats of the 27 governorates, which the atlas names first |
| `geodata.py` | Readers for OpenStreetMap and Natural Earth that both builders share |
| `serve.py` | A local web server with byte-range support, for the test page |
| `preview.html`, `preview.css`, `preview.js` | The test page: one archive in Leaflet |
| `basemap-layer.js` | The Leaflet layer for the archives. The atlas of the site uses the same code |
| `screenshots.ts` | Opens the test page in Chromium, WebKit and Firefox, saves screenshots, measures the time to draw |
| `locate_error.ts` | Measures how often the simplified districts give another answer than the full ones |

## Folders

| Folder | Use |
|---|---|
| `/Volumes/LaCie/egypt-museum-raw` | The harvest. Read only |
| `/Volumes/egypt-build/out/maps-work` | Work folder: downloaded margin tiles, intermediate rasters, tile stores, screenshots, reports |
| `/Volumes/egypt-build/out/tiles` | The two archives: `black-land.pmtiles` and `papyrus.pmtiles` |

Every script takes its folders as arguments. The Python scripts declare their packages at the top of the file, so
`uv run <script>` installs them. `build_basemap.py` uses at most 4 worker processes.

## Build the basemap

```sh
RAW=/Volumes/LaCie/egypt-museum-raw
WORK=/Volumes/egypt-build/out/maps-work
OUT=/Volumes/egypt-build/out/tiles

uv run tools/maps/fetch_margin.py --raw $RAW --work $WORK      # once: about 1.6 GB into $WORK/margin
uv run tools/maps/build_basemap.py --raw $RAW --work $WORK --out $OUT
```

The stages are `sources`, `mosaic`, `landcover`, `hillshade`, `water`, `tiles` and `pack`. Each stage reads what
the stages before it wrote to the work folder, so one stage can run again alone:

```sh
# after a change of styles.json: draw and pack again
uv run tools/maps/build_basemap.py --raw $RAW --work $WORK --out $OUT --stages tiles,pack

# a trial of some zooms or of some boxes (west,south,east,north; several boxes are separated by ';').
# The trial files are <style>-trial.pmtiles; the full archives stay as they are.
uv run tools/maps/build_basemap.py --raw $RAW --work $WORK --out $OUT --stages tiles,pack \
    --zooms 9,10,11,12 --bbox "31.0,29.8,31.5,30.3;32.4,25.5,32.9,25.9"
```

`--max-zoom 11` (or `10`) stops the archive at a lower zoom. `$WORK/report.json` holds the seconds of each stage
and the tiles and bytes of each zoom.

## Look at the result

```sh
python3 tools/maps/serve.py --tiles /Volumes/egypt-build/out/tiles --port 8787 &
open "http://127.0.0.1:8787/tools/maps/preview.html?style=papyrus&lat=30.06&lon=31.23&z=11"

PLAYWRIGHT_BROWSERS_PATH=/Volumes/egypt-build/pw-browsers \
  node tools/maps/screenshots.ts --out /Volumes/egypt-build/out/maps-work/screens --browsers chromium,webkit,firefox
```

Address parameters of the test page: `style` (`black-land` or `papyrus`), `lat`, `lon`, `z` (the zoom of the
map), `sharp` (`1` or `0`), `file` (another archive in the tile folder), `demo=0` (no sample markers).

## Build the geometry files

```sh
uv run tools/maps/build_geo.py --raw $RAW --work $WORK --out schema/geo
```

It needs the `landcover` stage of the basemap first (the lakes and the cultivated land come from its rasters). It
ends with assertions about the written files and stops with an error when one fails.

## Build the small map and the seats

```sh
uv run tools/maps/build_placemap.py --raw $RAW --work $WORK   # needs schema/geo and the harvest; stops above 40,000 bytes
EGYPT_WORK=/Volumes/egypt-build/out node tools/maps/build_seats.ts
```

## Rules that the tools keep

- Nothing is written to the harvest drive.
- No raster, tile or archive goes into git: `npm run check` refuses them.
- Intermediate rasters are compressed files that are written once in one piece. The work folder is a disk image
  on an external drive, and sparse files, memory mapping and many small writes are very slow there.
- HTTP requests identify themselves as `islam.museum research (https://islam.museum)`.
