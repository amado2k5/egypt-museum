# schema/geo

Small geometry files of Egypt for the site: the locator maps, the place functions of the ingest
(`tools/ingest/lib/geo.ts`) and the layers of the atlas. `tools/maps/build_geo.py` writes every file in this
folder. Do not edit a file by hand: change the script and run it again.

```sh
uv run tools/maps/build_geo.py --raw /Volumes/LaCie/egypt-museum-raw \
    --work /Volumes/egypt-build/out/maps-work --out schema/geo
```

All files are GeoJSON feature collections. A coordinate is `[longitude, latitude]` in degrees (WGS 84), rounded
to 4 decimals (about 11 m). Each file has one feature a line, and carries its own `about`, `source`, `licence`
and `credit` members, so a copy of the file still says where it came from.

[docs/engineering/07-maps.md](../../docs/engineering/07-maps.md) explains the method and the decisions.

## The files

| File | Bytes | What it holds |
|---|---:|---|
| `egypt-outline.json` | 8,370 | One polygon of 450 points: the mainland of Egypt |
| `nile.json` | 16,804 | Three lines: the main stem, the Rosetta branch, the Damietta branch |
| `governorates.json` | 145,394 | The 27 governorates |
| `districts.json` | 885,223 | The 365 districts (markaz or qism) |
| `water.json` | 36,315 | 11 lakes and the line of the Suez Canal |
| `cultivated.json` | 190,337 | One multipolygon of 150 parts: the cultivated land in 2021 |

### egypt-outline.json

- Properties: `id` (`EG`), `name`.
- The largest ring of the Egypt polygon of Natural Earth 1:10m, simplified from 1,801 to 450 points (tolerance
  0.0102 degrees). 7 islands and 2 small holes are left out.
- The ring of Natural Earth has a cut of zero width near 35.6 E, 23.1 N. The script removes it.
- The outline follows latitude 22 north to the Red Sea. See "The border" in the engineering note.

### nile.json

- One feature for each `branch`: `main` (the border with Sudan to the fork north of Cairo, through Lake Nasser),
  `rosetta` and `damietta` (the fork to the sea). Each line runs from south to north.
- `km` has one value for each point of the line: the distance along the river in kilometres, from the point where
  the river crosses latitude 22 north. On a branch the values continue from the value at the fork. `from_km` and
  `to_km` are the first and the last value.
- `marks` (on the main stem): the river kilometre of the Aswan High Dam (334.8) and of the Aswan Low Dam (344.6).
- The distances were measured on the full line of OpenStreetMap (WGS 84 ellipsoid) before the line was
  simplified (tolerance 0.002 degrees, about 200 m), so they are the lengths of the real channel.
- Measured lengths: main stem 1,299.2 km, Rosetta branch 238.0 km, Damietta branch 248.9 km.

### governorates.json and districts.json

- Governorate properties: `id` (the division id, `EG01` to `EG35`), `name` (English), `name_ar` (Arabic).
- District properties: `id` (the division id, for example `EG0108`), `gov` (the id of its governorate), `name`
  (English).
- The polygons are the 365 units of geoBoundaries (gbOpen, EGY, ADM2, year 2020). The ids and names are those of
  the Open Admin Data divisions. Each polygon was matched to the division whose point lies inside it, and the
  names were compared: 364 pairs have the same name, 1 pair differs only in an accent (`EG1810`, "Shubra Khit"
  and "Shubra Khît"). No manual rule was needed. No district and no polygon is left without a partner.
- A governorate is the union of its districts.
- Both files were simplified as one coverage, so two neighbours still share their border exactly: districts to
  47,056 points (tolerance 0.0011 degrees, about 120 m) from 180,348; governorates to 7,923 points (tolerance
  0.0043 degrees).
- The source polygons leave the water of the Nile out in some places. A place on an island or on the bank can lie
  outside every polygon. `locate` gives such a place the nearest district and says so.

### water.json

- Properties: `kind` (`lake` or `canal`), `name`, `source` (`worldcover` or `openstreetmap`).
- Lakes: Lake Nasser (the part north of latitude 21.95), the Toshka Lakes, Lake Qarun, the Wadi El Rayan Lakes,
  Lake Mariout, Lake Idku, Lake Burullus, Lake Manzala, Lake Bardawil, Lake Timsah, the Bitter Lakes.
- A lake is the open water of the 2021 land cover at about 130 m a pixel, simplified to about 500 m. Reed beds
  are wetland in that data and not water, so a northern lake is only its open water here. The level of Lake
  Nasser and of the Toshka Lakes changes from year to year; the file shows 2021.
- The canal is one line from Port Said to Suez (20 points, 160.8 km measured on the full line).

### cultivated.json

- One feature with `kind` `cultivated`.
- The cropland and tree cover classes of the 2021 land cover, at about 270 m a pixel, smoothed over about 0.5 km,
  cut to Egypt. Parts below 4 km² and holes below 12 km² are left out. The area of the result is 41,822 km².

## Sources and licences

| File | Source | Licence | Credit |
|---|---|---|---|
| `egypt-outline.json` | Natural Earth 1:10m, Admin 0 – Countries | Public domain | Not needed. "Made with Natural Earth." |
| `nile.json` | OpenStreetMap, planet file of 2026-12-21, cut to Egypt | ODbL 1.0 | © OpenStreetMap contributors |
| `governorates.json`, `districts.json` (polygons) | geoBoundaries, gbOpen EGY ADM2. geoBoundaries names its source as "OCHA ROMENA/HDX, Central Agency for Public Mobilization and Statistics (CAPMAS)" | CC BY 3.0 IGO | geoBoundaries; OCHA ROMENA/HDX and CAPMAS |
| `governorates.json`, `districts.json` (ids and names) | Open Admin Data, Egypt administrative divisions | CC BY 4.0 | Open Admin Data |
| `water.json` (lakes), `cultivated.json` | ESA WorldCover 2021 v200 | CC BY 4.0 | © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium |
| `water.json` (canal line) | OpenStreetMap, planet file of 2026-12-21, cut to Egypt | ODbL 1.0 | © OpenStreetMap contributors |

Source addresses, as the harvest manifest records them:

- Natural Earth: `https://naciscdn.org/naturalearth/10m/cultural/ne_10m_admin_0_countries.zip`
- OpenStreetMap: `https://osm-planet-eu-central-1.s3.amazonaws.com/planet/pbf/2026/planet-261221.osm.pbf`; a rectangle around Egypt was cut from it with osmium, and the scripts cut that to the border
- geoBoundaries:
  `https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/EGY/ADM2/geoBoundaries-EGY-ADM2.geojson`
- Open Admin Data: `https://codeload.github.com/open-admin-data/egypt-administrative-divisions/tar.gz/refs/heads/master`
- ESA WorldCover: `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/` (20 tiles of 3 degrees)

`nile.json` and the canal line of `water.json` are databases derived from OpenStreetMap. The ODbL asks that
such a database stays under the ODbL when it is passed on. The other files ask for the credit only.
