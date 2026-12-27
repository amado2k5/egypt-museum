# Maps: the basemap, the geometry files and the place functions

This note records what the maps of the museum are made from, how they are made, what was measured, and why.
All numbers come from the build of 23 December 2026 on the build Mac. The tools are in `tools/maps/`.

| Part | Where it is | In git |
|---|---|---|
| The basemap in two styles | `/Volumes/egypt-build/out/tiles/black-land.pmtiles`, `papyrus.pmtiles`; assets of the release `media-packs`; served from R2 at `/tiles/` | No; their names, sizes and SHA-256 are in `derived/tiles/tiles.json` |
| The small geometry files | `schema/geo/*.json` | Yes |
| The place functions | `tools/ingest/lib/geo.ts` | Yes |
| The tools | `tools/maps/` | Yes |
| Work files, reports, screenshots | `/Volumes/egypt-build/out/maps-work/` | No |

## 1. The basemap

### 1.1 What it shows

One raster map of Egypt with no labels: hill shading, the cultivated land against the desert (the Black Land
against the Red Land), scrub, built land, wetland, the Nile and its two Delta branches, the main canals, Lake
Nasser and the other lakes, the Suez Canal, the two seas with a shore line, and the border of the country as a thin
line. The site draws every name and every marker over it.

The map has the same content in two styles, one for each theme of the site.

### 1.2 Sources

| Source | Used for | Licence | Source address |
|---|---|---|---|
| Copernicus DEM GLO-30 (30 m elevation), 152 tiles of 1 degree | Hill shading | Free, with the credit of section 4 | `https://copernicus-dem-30m.s3.amazonaws.com/` |
| ESA WorldCover 2021 v200 (10 m land cover), 20 tiles of 3 degrees | Cultivated land, scrub, built land, wetland, water bodies | CC BY 4.0 | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/` |
| OpenStreetMap, planet file of 2026-12-21, cut to Egypt (D368) | The lines of the Nile and the canals; the land border | ODbL 1.0 | `https://osm-planet-eu-central-1.s3.amazonaws.com/planet/pbf/2026/planet-261221.osm.pbf` |
| Natural Earth 1:10m (countries, lakes, rivers) | Land, sea and rivers outside the data extent | Public domain | `https://naciscdn.org/naturalearth/10m/` |
| geoBoundaries EGY ADM2 | Only to decide which zoom 11 and 12 tiles are inside Egypt. Nothing of it is drawn | CC BY 3.0 IGO | see `schema/geo/README.md` |

The harvest holds 106 of the elevation tiles and 16 of the land cover tiles: those that touch Egypt.
`tools/maps/fetch_margin.py` downloaded the other 46 elevation tiles and 4 land cover tiles from the same public
buckets into the work folder (50 files, 1,612 MB, 74 s). 2 elevation squares are not in the bucket (N22 E037 and
N25 E035): on the map both are in the Red Sea. An absent square is drawn as flat ground under the sea.

Land cover classes used: cropland (40) and tree cover (10) are "cultivated"; shrubland (20) and grassland (30) are
"scrub"; built-up (50); permanent water (80) and "no data" (0, which is open sea in this data) are water;
herbaceous wetland (90) and mangroves (95) are "wetland".

### 1.3 Extent, zooms and tiles

- **Data extent**: 24 to 37.5 east, 21.5 to 32 north. Relief and land cover fade to flat ground over the last
  0.35 degrees inside this extent.
- **Frame**: outside the extent the whole map fades to the background colour of its style over 1.2 degrees of
  latitude (1.35 degrees of longitude). The frame is 22.65 to 38.85 east, 20.3 to 33.2 north. Between the extent
  and the edge of the frame the map shows only land and sea from Natural Earth. Outside the frame there are no
  tiles: the page shows its own background.
- **Projection and tiles**: Web Mercator, tiles of 512 by 512 pixels, WebP at quality 80.
- **Zooms 4 to 10** for the whole frame: 2,749 tiles.
- **Zooms 11 and 12** only where the land is cultivated or built: a zoom 12 tile is drawn when cultivated and
  built land together cover at least 0.4% of it and it touches Egypt; a zoom 11 tile is drawn when one of its four
  children is. That gives 823 tiles of zoom 11 and 2,139 tiles of zoom 12.
- One archive holds 5,711 tiles.

A tile of 512 pixels at zoom z shows the ground at the detail of a common 256 pixel tile at zoom z + 1. At
latitude 27 a pixel of zoom 10 is about 68 m on the ground, and a pixel of zoom 12 about 17 m.

### 1.4 How it is made

`tools/maps/build_basemap.py` has seven stages. Each stage reads what the stages before it left in the work
folder, so one stage can run again alone.

| Stage | What it does | Seconds |
|---|---|---:|
| `sources` | Lists the elevation and land cover tiles and writes two virtual mosaics (GDAL VRT files) | 10.5 |
| `mosaic` | Warps the elevation to Web Mercator at zoom 10 with the average of the source pixels, then halves it down to zoom 4 | 144.9 |
| `landcover` | For each layer (cultivated, scrub, built, water, wetland): the share of each zoom 12 pixel that the 10 m data covers, then halved to zoom 11, 10 … 4. Counts the cultivated and built share of every zoom 12 tile | 840.1 |
| `hillshade` | Hill shading at every zoom: zooms 4 to 10 from the elevation of that zoom; zooms 11 and 12 straight from the 30 m tiles, only for the tiles that are drawn | 348.9 |
| `water` | Sorts the OpenStreetMap waterways into the Nile, main canals and other canals; reads the land border; makes the sea and the "depth" tint | 23.8 |
| `tiles` | Composes every tile in both styles and encodes it | 349.6 |
| `pack` | Writes each style as one PMTiles archive with its credit line in the metadata | 1.2 |

The times are those of the last run of each stage. They add up to 1,719 seconds (about 29 minutes), with 4
worker processes, while other jobs kept the machine busy.

**Hill shading.** The slope of the ground is lit from the north-west (weight 0.6), from the west (0.2) and from
the north (0.2). Each light gives `tanh(slope towards the light)`, so steep rock does not burn out. Steep ground
is also made a little darker whatever its direction. The vertical exaggeration falls with the zoom, from 26 at
zoom 4 to 3.2 at zoom 12, because wide pixels flatten the slopes. The result is a number from −1 (shadow) to 1
(light), and 0 is flat ground.

**Composition of a tile**, in this order:

1. Desert: the shading moves the colour from `flat` towards `light` or `shadow`.
2. Scrub: a weak tint over the desert.
3. Cultivated land: its own ramp with only 30% of the relief, because the valley floor is flat. At zooms 4 to 9
   the cultivated share is raised to a power below 1 (0.6 at zoom 4 to 0.9 at zoom 9), so that the narrow valley
   stays visible on the map of the whole country.
4. Wetland, then built land.
5. The lines of the canals and of the Nile, drawn four times larger and reduced (smooth edges). A line is hidden
   where a water body covers it. The Nile line is 2.75 to 3 pixels wide at zooms 4 to 8, so that the river stays
   visible on the map of the whole country, and 2 to 2.5 pixels wide at zooms 9 to 12, where the water of the
   land cover shows the real river.
6. Water bodies: the colour goes from `water_shallow` at the shore, and in rivers and narrow lakes, to
   `water_deep` about 5 km from the shore. Then a thin shore line.
7. The border.
8. The fade to the background colour outside the extent.

Dry rivers (wadis) of OpenStreetMap are not drawn: they are not water. A canal is a "main canal" when it has a
waterway relation or when the ways of its name add up to 15 km or more: 235 ways are main canals and 5,179 are
other canals. Other canals are drawn from zoom 9, main canals from zoom 6.

### 1.5 The two styles

The colours are in `tools/maps/styles.json`. After a change, run the stages `tiles` and `pack` again.

| Colour | Black Land | Papyrus |
|---|---|---|
| Background (the page behind the map) | `#0c0a07` | `#f6efe0` |
| Desert: shadow, flat, light | `#090705`, `#1a150e`, `#3a2f20` | `#d3c19b`, `#f2e9d4`, `#fffcf3` |
| Cultivated: shadow, flat, light | `#0a1c12`, `#0f2c1b`, `#174029` | `#a3b884`, `#b9cb9a`, `#c9d8ac` |
| Scrub (strength) | `#1c2014` (0.45) | `#dfe0bd` (0.5) |
| Built land (strength) | `#2b2620` (0.7) | `#d8c8b2` (0.75) |
| Wetland | `#12302f` | `#a9c9b8` |
| Water at the shore and in rivers | `#24449c` | `#7fa6c6` |
| Water far from the shore | `#16233f` | `#b3cbdb` |
| River line, canal line | `#24449c`, `#1f3a85` | `#6f99bd`, `#86abc8` |
| Shore line (strength) | `#2f4f9f` (0.3) | `#6a90b0` (0.5) |
| Border (strength) | `#8a7440` (0.75) | `#7d6b45` (0.8) |

Black Land is dark and has low contrast: the desert is a very dark warm brown, the cultivated land a deep
green-black, the water a dark lapis blue. Papyrus has pale sand relief, soft green and muted blue.

The background of each style is the `--bg` token of the design system. The element that holds the map must have
this background, because the map fades into it. The design system gives `--bg-sunken` to "the map frame": a
frame around the map can keep that colour, but the element under the tiles needs `--bg`.

**Contrast of what the site draws over the map** (WCAG contrast ratio, computed from the colour values):

| Drawn over the map | Against | Black Land | Papyrus |
|---|---|---:|---:|
| A name in `--text` | The water at the shore (the strongest area colour) | 7.1 | 6.9 |
| A name in `--text` | The river line | 7.1 | 5.9 |
| A name in `--text-muted` | The water at the shore | 4.0 | 3.3 |
| A marker in `--heading` (gold; red ochre) | The water at the shore | 4.2 | 2.9 |
| A marker in `--heading` | The cultivated land (light; shadow) | 5.5 | 3.5 |

So the atlas must write names on the map in `--text`, never in `--text-muted`. A marker in red ochre over water
in the Papyrus style is below 3:1: give markers a ring in `--text` or a halo in `--bg`. The test page draws names
with a halo in the background colour.

### 1.6 Measured size

| Zoom | Tiles | Black Land, bytes | Papyrus, bytes | Black Land, bytes a tile | Papyrus, bytes a tile |
|---:|---:|---:|---:|---:|---:|
| 4 | 2 | 5,606 | 7,570 | 2,803 | 3,785 |
| 5 | 6 | 16,146 | 22,800 | 2,691 | 3,800 |
| 6 | 12 | 47,598 | 72,348 | 3,966 | 6,029 |
| 7 | 36 | 159,414 | 260,160 | 4,428 | 7,227 |
| 8 | 144 | 596,696 | 1,001,042 | 4,144 | 6,952 |
| 9 | 528 | 2,221,652 | 3,764,806 | 4,208 | 7,130 |
| 10 | 2,021 | 8,075,324 | 13,620,388 | 3,996 | 6,739 |
| 11 | 823 | 6,132,968 | 11,379,358 | 7,452 | 13,827 |
| 12 | 2,139 | 13,727,648 | 25,627,336 | 6,418 | 11,981 |
| **Archive** | **5,711** | **30,423,795** | **55,204,289** | | |

Both archives are far below the budget of 250 MB a style: Black Land is 30.4 MB and Papyrus is 55.2 MB, with
zoom 12 included.

### 1.7 Measured time to draw in a browser

`tools/maps/screenshots.ts` opens the test page in three browser engines through Playwright, at three zooms of
Cairo and the Delta, of Luxor and of Aswan, and at one zoom of the whole country, in both styles: 20 views for
each engine. It measures the time from the start of the navigation until every tile in view is drawn. The page
and the archives came from `tools/maps/serve.py` on the same machine, so the time of a real network is not in
these numbers.

| Engine | Screen | Tiles in a view | Median | Shortest | Longest | Tile errors |
|---|---|---:|---:|---:|---:|---:|
| Chromium | 1280 by 800, 2 device pixels a CSS pixel | 24 to 30 | 290 ms | 54 ms | 9,645 ms | 0 |
| WebKit | 1280 by 800, 2 device pixels a CSS pixel | 24 to 30 | 297 ms | 103 ms | 9,801 ms | 0 |
| Firefox | 1280 by 800, 1 device pixel a CSS pixel | 6 to 12 | 239 ms | 145 ms | 1,036 ms | 0 |

These numbers are from the last of three runs. The medians of the three runs were 241 to 455 ms for Chromium,
189 to 297 ms for WebKit and 141 to 239 ms for Firefox. In the last run the first view of Chromium took 9.6 s
and the first view of WebKit 9.8 s, and 9 more of the 60 views took 1.0 to 2.0 s. The machine ran other jobs at
the same time. The cause of the long views was not examined.

The map zooms of the views are 7, 9 and 11 for Cairo and the Delta, 8, 10 and 12 for Luxor and for Aswan, and 6
for the whole country. Chromium and WebKit ran with a dense screen, so they read the archive zoom of the same
number. Firefox ran with a common screen, so it read the archive zoom one below (section 1.9). The 60
screenshots and the two reports are in `/Volumes/egypt-build/out/maps-work/screens/`.

What the screenshots show, in both styles and in all three engines:

- **Egypt, zoom 6.** The country is an island with soft edges on the background of the page. The relief of the
  Eastern Desert and of Sinai is visible. The Delta and the valley are a green band with the Nile as a blue line
  in it, Lake Nasser has its real shape, and the border is a thin line. The names and the markers of the test
  page are easy to read.
- **Cairo and the Delta, zooms 7 and 9.** The Delta is deep green-black (Black Land) or soft green (Papyrus)
  against the desert. The two branches, the main canals, the northern lakes and the Suez Canal are visible. The
  towns are small patches of another tone.
- **Cairo, zoom 11.** The built land of Cairo stands out from the fields. The islands of the Nile are separate
  from the banks.
- **Luxor, zooms 8, 10 and 12.** The valley is a ribbon between two deserts. At zoom 12 the Theban hills show
  their wadis, and no line is visible where zoom 12 tiles end and enlarged zoom 10 tiles begin.
- **Aswan, zooms 8, 10 and 12.** Lake Nasser is darker far from the shore. At zoom 12 the islands of the
  cataract, the two dams and the narrow band of fields are visible.

### 1.8 WebP or AVIF

`tools/maps/compare_formats.py` encoded 186 sample tiles (both styles; zooms 8, 10 and 12; Cairo, Luxor, Aswan)
with Pillow 12.3.0 and compared each result with the tile before encoding.

| Setting | Bytes a tile | Against WebP 80 | PSNR, dB | Seconds a tile |
|---|---:|---:|---:|---:|
| WebP quality 70 | 9,216 | 0.71 | 36.86 | 0.040 |
| **WebP quality 80** | 13,047 | 1.00 | 38.05 | 0.042 |
| WebP quality 90 | 25,143 | 1.93 | 40.24 | 0.066 |
| AVIF quality 50 | 9,800 | 0.75 | 38.23 | 0.129 |
| AVIF quality 60 | 13,581 | 1.04 | 39.15 | 0.148 |
| AVIF quality 70 | 18,029 | 1.38 | 39.96 | 0.134 |

At the same error AVIF is about 25% smaller than WebP and takes about 3 times as long to encode. AVIF tiles
were not tested in a browser. The archives are WebP: see the decisions.

### 1.9 How the site shows it

`tools/maps/basemap-layer.js` is the Leaflet layer for the archives. The test page
(`tools/maps/preview.html`) uses it, and the atlas must use the same code.

```js
import { basemapLayer } from './basemap-layer.js';
const layer = basemapLayer(L, pmtiles, '/tiles/black-land.pmtiles');
layer.addTo(map);
```

- It needs Leaflet 1.9.4 and PMTiles 4.5.0, and a server that answers byte-range requests.
- **Missing tiles of zooms 11 and 12.** Where the archive has no tile, the layer draws the part of the zoom 11
  or zoom 10 tile that covers the same ground. The visitor sees no hole, only less detail in the open desert.
- **Dense screens.** On a screen with more than 1.5 device pixels a CSS pixel the layer shows a tile on 256 CSS
  pixels (sharp; map zoom = archive zoom). On other screens it shows a tile on 512 CSS pixels (map zoom =
  archive zoom + 1), which needs a quarter of the requests. So the map zooms of the site run from 4 or 5 to 12
  or 13, and one more zoom is enlarged by Leaflet.
- **Background.** Give the map element the `background` of the style (section 1.5).
- **Limits.** The header of the archive holds the frame as its bounds. The test page sets them as the
  `maxBounds` of the map, and it sets the lowest zoom of the map to the lowest zoom of the layer.
- **Credit.** The metadata of the archive holds the full credit line (section 4).

## 2. The geometry files

`tools/maps/build_geo.py` writes the six files of `schema/geo/` and then checks them. `schema/geo/README.md`
describes each file, its source and its licence. Measured results:

| File | Bytes | Limit of the brief | Content |
|---|---:|---:|---|
| `egypt-outline.json` | 8,370 | 300 to 500 points | 450 points |
| `nile.json` | 16,804 | | 411 + 112 + 135 points |
| `governorates.json` | 145,394 | 150 KB | 27 governorates, 7,923 points |
| `districts.json` | 885,223 | 900 KB | 365 districts, 47,056 points |
| `water.json` | 36,315 | | 11 lakes, 1 canal line |
| `cultivated.json` | 190,337 | 200 KB | 150 polygons, 10,646 points |

**The Nile.** The line is the main stream of the three OpenStreetMap waterway relations of the Nile (the river,
the Rosetta branch, the Damietta branch). The ways make one tree with three ends and one fork at 31.1419 east,
30.1712 north. Kilometre 0 is where the line crosses latitude 22 north. The kilometres of a branch continue from
the kilometre of the fork, so a larger number is always farther down the river.

| Stretch | OpenStreetMap, km | Natural Earth 1:10m, km |
|---|---:|---:|
| Border to the fork (Natural Earth: to Cairo) | 1,299.2 | 1,254.0 (922.0 river + 332.0 lake centre line) |
| Rosetta branch | 238.0 | 234.6 |
| Damietta branch | 248.9 | 225.9 |

No published length of the Nile inside Egypt was checked: these are the measured lengths. The Aswan High Dam is at
kilometre 334.8 and the Aswan Low Dam at kilometre 344.6. The architecture note orders places "from the First
Cataract". `nile.json` has no mark for the cataract. The Low Dam is commonly said to stand at the First
Cataract (not checked against a source here); if that is accepted, the order is `km − 344.6`.

**Governorates and districts.** 365 polygons, 365 divisions: 364 matched by position and by the same name, 1 by
position with a name that differs only in an accent (`EG1810`), 0 by a manual rule, 0 not matched.

**Assertions of the script** (it stops with an error when one fails): every file is at or below its size limit;
every coordinate has at most 4 decimals; the outline is one valid polygon of 300 to 500 points; the 27
governorate ids are exactly those of the divisions file and each has two names; the 365 district ids are exactly
those of the divisions file, and each names the governorate that the divisions file gives it; the Nile runs
south to north from kilometre 0, its distances never fall, the branches start at the fork with the kilometre of
the fork, and the two dams are in order; `water.json` holds the 11 lakes and the canal as
one line from north to south; `cultivated.json` is one multipolygon.

## 3. The place functions

`tools/ingest/lib/geo.ts` needs no package. Positions are given as latitude, then longitude. The ids are the
division ids that `schema/reaches.json` uses: a test checks that each of the 27 governorates is in exactly one
reach.

| Function | Result |
|---|---|
| `loadDivisions(folder?, districtsFile?)` | Reads `governorates.json` and `districts.json` once. Checks that every district names a known governorate |
| `locate(lat, lon, divisions?)` | `{ governorate, district, snapped, offsetKm }` with division ids, or `null` |
| `loadRiver(folder?)` | Reads `nile.json` once |
| `riverKm(lat, lon, river?)` | `{ branch, km, offsetKm }`: the nearest point of the three lines |
| `parseDivisions`, `parseRiver`, `inPolygon`, `inRing`, `inBox`, `nearestOnLine`, `boxOf` | The pure parts, for tests and other uses |

`locate` tests the box of each district first, then counts ray crossings (holes are respected). A place outside
every district but within 5 km of one gets the nearest district, `snapped: true` and the distance. A place
farther away gives `null`. Distances are measured on a flat plane that touches the Earth at the place: exact
enough for 5 km and for an order along the river.

**Error of the simplified districts.** `tools/maps/locate_error.ts` ran `locate` on the 15,014 places of the
gazetteer that have coordinates, once with `districts.json` and once with the districts at full detail
(180,348 points, `/Volumes/egypt-build/out/maps-work/geo/districts-full.json`, 3,611,956 bytes).

| Result | Places |
|---|---:|
| Places with coordinates | 15,014 |
| In Egypt by the full districts (inside a polygon 14,701; snapped 289) | 14,990 |
| The same district from both files | 14,975 |
| Another district of the same governorate | 10 |
| Another governorate | 5 |
| Outside Egypt by both files | 24 |

The simplified file gives another district for 15 of 14,990 places: **0.10%** (another governorate: 0.03%).
That is below the limit of 1%, so `districts-full.json` is not in git and `locate` uses `districts.json`.
`build_geo.py --full-districts` writes the full file to the output folder if it is ever needed.

289 places are outside every polygon of the full districts but within 5 km of one. The source polygons leave
most of the water of the Nile out: 485 of the 658 points of the centre line of `nile.json` are outside every
polygon. 130 of the 289 places are within 1 km of that centre line (river banks and islands), and 157 are
within 5 km. The other 132 were not examined.

## 4. Credit lines

**For the atlas (the corner of the map).** The archives carry this line in their metadata:

> Relief: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018
> provided under COPERNICUS by the European Union and ESA; all rights reserved. Land cover: © ESA WorldCover
> project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, CC BY 4.0.
> Rivers, canals and border: © OpenStreetMap contributors, ODbL 1.0. Seas and land outside the data: made with
> Natural Earth.

On a narrow screen the line is long. A proposal for a short form with a link to the licences page:
"Map: © OpenStreetMap contributors, ESA WorldCover, Copernicus DEM · Licences". Whether a short form meets each
licence was not checked: the founder decides.

**For the licences page.**

| Material | Licence | Notice |
|---|---|---|
| Copernicus DEM GLO-30 | Copernicus DEM licence (free of charge) | produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The licence (COP-DEM-GLO-30-F, Article 6(c)) asks for a second sentence in a legal notice: "The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30." It stands on the licences page since 26 December 2026; the ground-work session found that it was missing |
| ESA WorldCover 2021 v200 | CC BY 4.0 | © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium |
| OpenStreetMap | ODbL 1.0 | © OpenStreetMap contributors. `schema/geo/nile.json` and the canal line of `schema/geo/water.json` are derived databases and stay under the ODbL |
| Natural Earth | Public domain | Made with Natural Earth. (A credit is not required) |
| geoBoundaries EGY ADM2 | CC BY 3.0 IGO | geoBoundaries; source of the boundaries: OCHA ROMENA/HDX and the Central Agency for Public Mobilization and Statistics (CAPMAS) |
| Open Admin Data, Egypt administrative divisions | CC BY 4.0 | Open Admin Data |
| Leaflet 1.9.4 | BSD 2-Clause | Leaflet |
| PMTiles 4.5.0 | BSD 3-Clause | Protomaps |

The wording of the first two notices is the wording that the licence holders ask for. It was read on
`https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM`
and on `https://esa-worldcover.org/en/data-access` on 23 December 2026.

## 5. How to build it again

```sh
RAW=/Volumes/LaCie/egypt-museum-raw
WORK=/Volumes/egypt-build/out/maps-work
OUT=/Volumes/egypt-build/out/tiles

uv run tools/maps/fetch_margin.py --raw $RAW --work $WORK                  # once
uv run tools/maps/build_basemap.py --raw $RAW --work $WORK --out $OUT      # about 29 minutes
uv run tools/maps/build_geo.py --raw $RAW --work $WORK --out schema/geo    # about 1 minute
node tools/maps/locate_error.ts --places $RAW/index/gazetteer/egypt-places.jsonl --full $WORK/geo

python3 tools/maps/serve.py --tiles $OUT --port 8787 &
PLAYWRIGHT_BROWSERS_PATH=/Volumes/egypt-build/pw-browsers \
  node tools/maps/screenshots.ts --out $WORK/screens --browsers chromium,webkit
```

`tools/maps/README.md` has the options: one stage alone, a trial of some zooms or boxes, a lower top zoom. The
packages and their versions are named at the top of each Python script (Python 3.11 or later, numpy 2.5.3,
scipy 1.18.1, rasterio 1.5.2, Pillow 12.3.0, pmtiles 3.8.2, shapely 2.2.0, pyproj 3.8.0, osmium 4.4.0,
pyshp 3.1.6), and `uv run` installs them.

Disk use of the work folder after a build: the margin tiles are 1.6 GB; the intermediate rasters, the tile
stores and the screenshots are about 1.9 GB.

### From the build to the visitor

The archives are 30 and 55 MB, so they are not in git. They travel as the packs of the media do:

1. **A new name for a changed archive.** Browsers and the edge keep `/tiles/*` for a year, and the map reads an archive
   in ranges. Other bytes under the same name would mix two files in one map. Name the new file with a number
   (`black-land-2.pmtiles`) and write the name in `site/templates/atlas.ts`. The publisher refuses changed bytes under a
   live name (D281).
2. Write the list: `node tools/maps/tile-list.mjs --from /Volumes/egypt-build/out/tiles` writes
   `derived/tiles/tiles.json`. It refuses a file that is not a PMTiles archive of version 3.
3. Upload the files to the release: `gh release upload media-packs --repo amado2k5/egypt-museum <file> …`.
4. Start the workflow "Media" for UAT and for production (`06-hosting-and-deploy.md`, section 10). It brings the archives
   to `egypt/tiles/` and checks each SHA-256 on the way.

Both archives of 24 December 2026 are in the release; GitHub reports the sizes and the SHA-256 of the list. The deploy
stops when an archive of the list is not in the bucket, and its smoke test reads a range at the start and at the end of
each.

## 6. Decisions

| Decision | Reason | Option set aside |
|---|---|---|
| The basemap is PMTiles with Leaflet (confirms D24) | Measured: 30.4 MB and 55.2 MB, zero tile errors in three engines, a median of 0.24 to 0.30 s to draw a view from a local server | The fallback that D24 names: not needed |
| WebP at quality 80 | Every tile is small already (4 to 14 KB). The archives use 12% and 22% of the budget | AVIF: about 25% smaller at the same error, but about 3 times slower to encode, and not tested in a browser here; the size does not need it. Quality 90: 1.9 times the bytes for 2 dB |
| Tiles of 512 pixels | A quarter of the requests of 256 pixel tiles; sharp on dense screens when shown on 256 CSS pixels | 256 pixel tiles: four times the requests for the same picture |
| Zoom 12 is kept | The budget allowed it with a wide margin | Stop at zoom 11: saves 13.7 MB and 25.6 MB |
| Zooms 11 and 12 only where at least 0.4% of a zoom 12 tile is cultivated or built, and the tile touches Egypt | The brief asks for it, and the open desert has no more detail to show | Every tile: 4 and 16 times the zoom 10 count. Other shares, counted for zoom 12: 0.2% gives 2,556 tiles, 1% gives 1,713, 5% gives 1,273 |
| The layer fills a missing zoom 11 or 12 tile from the tile below | No holes at the edge of the valley, and no flat tiles stored | Store enlarged copies: more bytes for no detail |
| The element under the tiles has the page background `--bg`, as the brief gives it | The fade ends in exactly the colour of the page (a WebP tile differs from it by at most 4 levels in one channel, measured) | `--bg-sunken`, which the design system names for the map frame: the fade would end in a visible step |
| The map fades to the background outside the extent | A map that ends in a hard edge, or in tiles that stop, looks broken when the screen is wider than Egypt | Flat land and sea to the edge of the tile grid: the grid ends at another place at each zoom |
| Elevation and land cover of the margin are downloaded to the work folder | Without them the relief stops on a degree line, and the Hala'ib coast has no relief | Use only the harvest: a visible edge inside the map |
| Water bodies come from the land cover, lines from OpenStreetMap | One source for land and water, so the shore and the fields fit; the lines keep the river visible where it is narrower than a pixel | Natural Earth water: too coarse above zoom 7. OpenStreetMap polygons: a second parser and a second idea of the shore |
| Dry rivers are not drawn | A wadi is not water. The extract has 517 river ways that are not the main stream of the Nile, and they would cover the desert with blue lines | Draw them as faint lines |
| The border is the land border of the OpenStreetMap relation of Egypt | It is the same line as Natural Earth and geoBoundaries draw: latitude 22 north to the Red Sea | Draw the administrative line of the Hala'ib Triangle too. See the note below |
| Own hill shading with three lights and `tanh` | Soft, readable relief in a dark style; one light leaves north-west slopes without form | The standard single-light formula |
| Intermediate rasters are compressed files written once, never memory-mapped | On the build image a memory map of a sparse file stalled for minutes, and reading it back ran at 5 MB a second | numpy memory maps |
| The Nile line comes from OpenStreetMap | One connected tree with the real fork and the real channel length; the dams have Wikidata ids | Natural Earth: 3.5% shorter from the border to the fork, ends at Cairo, in separate river and lake pieces. It is public domain, which would have been simpler |
| The Suez Canal line comes from OpenStreetMap | One line from Port Said to Suez | Natural Earth: six pieces, and the line ends 9 km north of the south end of the canal |
| Lakes are the open water of 2021 | The same data as the basemap, so a locator map and the atlas agree | Legal lake limits: no open source was in the harvest |
| A lagoon is split from the sea when its mouths are narrower than about 1 km | Lake Bardawil and Lake Manzala are lakes on a map of Egypt | A smaller limit left Lake Bardawil in the sea (24 km² found in place of 563 km²) |
| Districts are simplified as one coverage to about 120 m | Neighbours keep a common border, and the file stays below 900 KB | Simplify each polygon alone: gaps and overlaps |
| `districts-full.json` is not in git | The measured error of the simplified file is 0.10% | Ship 3.6 MB for 15 places |
| `locate` returns ids, a `snapped` flag and the distance | The caller can refuse or mark a snapped place | Return names, or snap without saying so |
| The geometry files carry `source`, `licence` and `credit` | A copied file still says where it came from | Only the README |
| Python through `uv run` with versions at the top of each script | No environment to keep; the same versions on every run | A requirements file |

**The border.** All three sources draw the south border of Egypt along latitude 22 north to the Red Sea. That
puts the Hala'ib Triangle inside Egypt and leaves Bir Tawil outside. The Hala'ib Triangle is commonly described
as disputed between Egypt and Sudan (general knowledge; no source was checked for this note). The map follows its
sources and makes no statement of its own. If the founder wants another drawing (for example the
administrative line as a dashed line), the border class in `geodata.py` and the outline in `build_geo.py` are the
places to change.

## 7. Limits, and what was not checked

- The land cover is of 2021. Lake Nasser, the Toshka Lakes and new farmland in the desert change from year to
  year.
- The browsers were the Playwright builds of Chromium, WebKit and Firefox on the Mac. No phone and no real Safari
  was used then; on 25 December 2026 the live atlas was looked at in the Safari of iOS 26 (simulator). The time to draw over a real network, from R2 through the Worker, is not measured.
- The basemap has no roads, no railways and no names. That is the design: street detail is a link to
  OpenStreetMap.
- `basemap-layer.js` is in `tools/maps/`. The build copies it to `/assets/basemap-layer.js` (section 8): there is
  one copy only.
- The short credit line of section 4 is a proposal.

## 8. The atlas page

The atlas is the page `/places/atlas/`. It shows the basemap of the theme and the points of the place and monument
records. Code: `site/lib/atlas.ts` (the point files), `site/templates/atlas.ts` (the page), `site/scripts/atlas.js`
(the map), `site/styles/atlas.css`.

### 8.1 What the visitor gets

- The map of Egypt with the best-known places at the first view, and the names of the seats of the governorates. When
  the visitor comes closer, the towns come, and then every village.
- Four groups with a switch each: towns and villages; ancient places; monuments and sites; natural places.
- A point opens a small card with the name, the Arabic name and a link to the record.
- **The list "In view"** after the map names the same places as links (40 at most). It is the way in for a
  keyboard and for a screen reader: the points of the map are drawn on a canvas and cannot take the focus.
- The address keeps the view (`#zoom/latitude/longitude`), so a view can be sent to another person. A place page and
  a monument page link to the atlas at their own point ("See it on the atlas"); the atlas marks that point with a
  ring.
- **Without JavaScript** the page shows the governorates by reach with their districts, the same lists as the
  Places hall. Every place is in those lists.
- When the basemap does not load, the points are still drawn and the page says so.

### 8.2 The point files

A point is `[latitude, longitude, address, label, group, importance, rank, Arabic name]`, with four decimals (about
11 m). The rank puts the names in order (section 8.5).
An area (governorate, district, region, desert) is not a point: its record is reached through the lists. A record
outside the frame of the basemap is not a point.

| File | Holds | Loaded |
|---|---|---|
| `/atlas/index.json` | the frame, the reach files with their boxes, the names of the cells | at the start |
| `/atlas/top.json` | the seats of the 27 governorates and the points of importance 1 | at the start |
| `/atlas/<reach>.json` | the points of importance 2 of one reach | from map zoom 8, when the box of the reach is in view |
| `/atlas/c/<cell>.json` | the points of importance 3 of one cell of 0.25 degrees | from map zoom 11, for the cells in view |

The build prints the number of points and files and the size of the largest file. The page draws 1,200 points at
most, the best-known first, and it says so when more are in view.

### 8.3 The software

Leaflet 1.9.4 and PMTiles 4.5.0 are served from the museum's own address (`/assets/vendor/`), as their packages give
them. Nothing is loaded from another site: the content security policy of the pages allows only the museum's own
origin. Only the atlas page loads them. Both licences ask that the notice stays with the code; it is in the files,
and the licences page names both.

### 8.4 Not built

- Names as a part of the basemap itself, borders of governorates and districts as lines, and layers by period (the nomes, the
  provinces of each age). The data for the borders is in `schema/geo/`.
- A search box on the map. The search page finds a place by name, and its page links to the atlas.

### 8.5 The names on the map

A rule from the data chooses the names; there is no list of towns by hand.

**The rank** (`rankOf` in `site/lib/atlas.ts`) is a number from 0 to 99:

| Part | Points |
|---|---|
| The seat of a governorate | 75 |
| Importance 1 | 50 |
| Importance 2 | 25 |
| How well known: `3 × log10(1 + people + 200 × records that point to it)`, 24 at most | 0 to 24 |

"People" is the population that the record states. A record with no number has only the second part.

**The seats** are in `derived/geo/seats.json`, made by `tools/maps/build_seats.ts` from GeoNames (feature codes PPLC and
PPLA). The tool finds the record of each seat by its GeoNames number, and stops when a governorate has not exactly
one seat.

**The script** (`nameSides` in `site/scripts/atlas.js`) takes the points in view by rank:

- Below zoom 7 only the seats get a name. From zoom 7 every point can have one.
- It measures the text and tries four sides of the point: right, left, above, below. A name never covers another name
  or the edge of the map. It keeps clear of the points of the seats; if no side is free of them, it may cover the point
  of a seat of lower rank. Without this exception a phone showed the name of Damanhur and not the name of Alexandria.
- The number of names follows the area of the map: one for 12,000 square pixels, 10 at least and 60 at most.

Measured on 24 December 2026 in Chromium at the first view:

| Width | Names |
|---|---|
| 1440 | 22: Cairo, Alexandria, Giza, Port Said, Suez, Aswan, Asyut, Damanhur, Damietta, Faiyum, Luxor, Tanta, Zagazig, Arish, Beni Suef, Hurghada, Minya, Qena, Sohag, Marsa Matrouh, El Kharga, El Tor |
| 390 | 15: Cairo, Alexandria, Giza, Port Said, Suez, Aswan, Asyut, Luxor, Arish, Beni Suef, Hurghada, Qena, Marsa Matrouh, El Kharga, El Tor |

## 9. The locator map of a record

Every page whose record has a position, or a findspot with a position, has a small map at the top of "At a glance":
Egypt, its lakes, the Nile, the governorate and the point. It is a picture with no script. Under it stand the same
facts in words, the link to the atlas, the link to OpenStreetMap, and the credit.

Code: `site/lib/where.ts` (in Egypt or not, and in which governorate), `site/lib/placemap.ts` (which mark),
`site/templates/placemap.ts` (the words and the markup), `site/styles/placemap.css`. The drawing:
`tools/maps/build_placemap.py`. Tests: `tests/placemap.test.ts`.

### 9.1 One drawing for all pages

The drawing is one file, `/map-egypt.svg` (23,351 bytes; 8.8 KB as gzip sends it). A page holds only this:

```html
<svg viewBox="0 0 590 540" role="img" aria-label="Map of Egypt. In Giza Governorate (Memphis and Cairo).">
  <use href="/map-egypt.svg#egypt"/><use class="pm-gov" href="/map-egypt.svg#EG21"/><circle class="pm-dot" …/>
</svg>
```

- The file has the group `egypt` and the 27 governorates (`EG01` to `EG35`), each drawn only where a page asks for it.
- The colours are not in the file. It uses the properties `--pm-land`, `--pm-egypt`, `--pm-line`, `--pm-water` and
  `--pm-nile`, which the page sets from the theme. Each is registered with `@property`; the lesson
  `lessons/svg-use-and-the-theme.md` says why this is needed.
- The frame is 24.2 to 37.4 E and 21.2 to 32.0 N. It holds Egypt and the forts of the Second Cataract. One degree is 44.7
  units wide and 50 units high. The frame and the scale stand in the tool and in the code, and a test compares the two.
- On paper the map is black, white and grey. In a forced-colours mode it takes the colours of the system.

Sources: Natural Earth (the land, the lakes, the outline of Egypt, and the Nile south of the border; public domain),
OpenStreetMap (the Nile in Egypt; ODbL 1.0) and geoBoundaries (the governorates; CC BY 3.0 IGO). The border follows the museum's rule:
22 degrees north to the Red Sea, with Halayeb inside Egypt (D53).

```sh
uv run tools/maps/build_placemap.py --raw $RAW --work $WORK
```

### 9.2 Which mark

| Mark | When | The words |
|---|---|---|
| A dot | A point that the museum does not doubt | "In Giza Governorate (Memphis and Cairo)." |
| A ring | A rough position; a desert, a lake or another wide thing; the centre of a district; one point for a state or a subject | "About here, …", and the reason |
| No dot, the governorate only | The museum doubts the position (`doubtful-position`) | "The museum doubts the position in the source, so the map has no dot." |
| No dot, the governorate only | The record is a governorate | Its name |

- An **object** shows where it was found, and never the museum that keeps it. All of its findspots that have a point are drawn. Where the
  source is not sure, the mark is a ring and the words of the source stand beside the name.
- **The governorate** is the one that the record states. If it states none, the governorate that holds the point is taken. A line or
  a land (a river, a canal, a desert, a region) gets none, because one point does not say where it lies.
- **Outside Egypt.** In the frame the point is drawn, no governorate is filled, and the words are "Outside the borders of
  Egypt today." (Buhen, Jerusalem). Outside the frame there is no map: the row "Position" and its links stay.

### 9.3 Measured

On 24 December 2026, from all records: 72,770 pages have the map. They are 53,695 of the 54,854 objects that have a point or
a findspot, 16,766 of 16,782 places with a point, 1,865 of 1,871 monuments, 159 groups, 158 holders, 105 events and 22 others.

In a sample of 214 pages the map adds 564 bytes to a page on average, and 965 at most. The pages had 19,321 bytes on
average before. The stylesheet grew by 1,778 bytes.

### 9.4 Limits

- About 1,000 objects have "Nubia" as their findspot. The point of that record is south of the frame, so they have no map.
- The shapes of the governorates are simplified to about one unit of the drawing. A point close to a line can appear on the other side
  of it. The words come from the records and from the full division lines, not from the drawing.
- The dot covers about 50 kilometres on the ground. The map says in which part of Egypt a place is; the atlas shows the place.
