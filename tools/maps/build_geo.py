# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "numpy==2.5.3",
#   "scipy==1.18.1",
#   "rasterio==1.5.2",
#   "shapely==2.2.0",
#   "pyproj==3.8.0",
#   "osmium==4.4.0",
#   "pyshp==3.1.6",
# ]
# ///
"""Make the small geometry files of the site (schema/geo/) from the sources.

    uv run tools/maps/build_geo.py --raw /Volumes/LaCie/egypt-museum-raw \
        --work /Volumes/egypt-build/out/maps-work --out schema/geo

Files written (GeoJSON, coordinates as [longitude, latitude] rounded to 4 decimals):

  egypt-outline.json  the country outline (Natural Earth)
  nile.json           the centre line of the Nile with river kilometres (OpenStreetMap)
  governorates.json   the 27 governorates (geoBoundaries polygons, ids and names of Open Admin Data)
  districts.json      the 365 districts (the same sources)
  water.json          the large lakes (ESA WorldCover) and the Suez Canal line (OpenStreetMap)
  cultivated.json     the cultivated land, generalised to about 1 km (ESA WorldCover)

The lakes and the cultivated land are read from the land cover rasters that build_basemap.py leaves in the
work folder (stage "landcover"). Run that stage first. The script also writes the districts at full detail
to <work>/geo/districts-full.json; pass --full-districts to copy that file to the output folder.

The script ends with assertions about the files it wrote. It fails if one does not hold.
"""
from __future__ import annotations

import argparse
import heapq
import json
import math
import re
import shutil
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import geodata  # noqa: E402

DECIMALS = 4
FULL_DECIMALS = 5  # districts-full.json keeps about 1 m
LIMITS = {  # bytes
    "egypt-outline.json": 20_000,
    "nile.json": 120_000,
    "governorates.json": 150_000,
    "districts.json": 900_000,
    "water.json": 40_000,
    "cultivated.json": 200_000,
}
OUTLINE_POINTS = (300, 500)
NILE_TOLERANCE_DEG = 0.002      # about 200 m: the centre line stays inside the river bed
BORDER_LATITUDE = 22.0          # the main stem starts where the river crosses the border with Sudan
ASWAN_HIGH_DAM, ASWAN_LOW_DAM = "Q38891", "Q921582"
SUEZ_CANAL = "Q899"             # the Wikidata id on the OpenStreetMap relation of the canal
SEA_EROSION = 4                 # pixels of zoom 9 (about 130 m each): a lagoon whose mouths are narrower
                                # than about 1 km is a lake and not a part of the sea
LAKE_TOLERANCE_DEG = 0.005      # about 500 m: enough for a small map
# The source, the licence and the credit line that each file carries. schema/geo/README.md has the addresses.
WORLDCOVER_CREDIT = ("© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed "
                     "by ESA WorldCover consortium")
CREDIT = {
    "natural-earth": {"source": "Natural Earth 1:10m Admin 0 - Countries", "licence": "public domain",
                      "credit": "Made with Natural Earth."},
    "openstreetmap": {"source": "OpenStreetMap, Geofabrik extract of Egypt of 2026-12-23", "licence": "ODbL 1.0",
                      "credit": "© OpenStreetMap contributors"},
    "divisions": {"source": "geoBoundaries gbOpen EGY ADM2 (polygons); Open Admin Data, Egypt administrative "
                            "divisions (ids and names)",
                  "licence": "CC BY 3.0 IGO (polygons); CC BY 4.0 (ids and names)",
                  "credit": "Boundaries: geoBoundaries, from OCHA ROMENA/HDX and CAPMAS. Names and codes: Open Admin "
                            "Data."},
    "water": {"source": "ESA WorldCover 2021 v200 (lakes); OpenStreetMap, Geofabrik extract of Egypt of 2026-12-23 "
                        "(canal line)",
              "licence": "CC BY 4.0 (lakes); ODbL 1.0 (canal line)",
              "credit": WORLDCOVER_CREDIT + ". Canal line: © OpenStreetMap contributors"},
    "worldcover": {"source": "ESA WorldCover 2021 v200", "licence": "CC BY 4.0", "credit": WORLDCOVER_CREDIT},
}

# The lakes of water.json: name, search box (west, south, east, north), smallest part kept in km2.
# A body of water belongs to the first lake of this list whose box holds more than half of it.
LAKES = [
    ("Lake Nasser", (30.6, 21.95, 33.3, 23.98), 5.0),
    ("Toshka Lakes", (30.0, 22.9, 31.5, 23.9), 5.0),
    ("Lake Qarun", (30.35, 29.38, 30.9, 29.56), 3.0),
    ("Wadi El Rayan Lakes", (30.25, 29.05, 30.55, 29.33), 3.0),
    ("Lake Mariout", (29.75, 30.95, 30.05, 31.2), 2.0),
    ("Lake Idku", (30.1, 31.18, 30.4, 31.32), 2.0),
    ("Lake Burullus", (30.45, 31.35, 31.15, 31.62), 3.0),
    ("Lake Manzala", (31.7, 31.05, 32.35, 31.55), 3.0),
    ("Lake Bardawil", (32.65, 30.98, 33.6, 31.25), 3.0),
    ("Lake Timsah", (32.25, 30.53, 32.36, 30.62), 1.0),
    ("Bitter Lakes", (32.25, 30.14, 32.62, 30.45), 3.0),
]


# ----------------------------------------------------------------------------------------------------------
# Helpers
# ----------------------------------------------------------------------------------------------------------

def rounded(coords, decimals: int = DECIMALS) -> list:
    """Round a ring or a line (to 4 decimals unless told otherwise) and drop repeated points."""
    out = []
    for x, y in coords:
        p = [round(float(x), decimals), round(float(y), decimals)]
        if not out or out[-1] != p:
            out.append(p)
    return out


def polygon_coords(polygon, decimals: int = DECIMALS) -> list | None:
    """GeoJSON rings of one polygon after rounding. Returns None when the outer ring collapses."""
    rings = []
    for i, ring in enumerate([polygon.exterior, *polygon.interiors]):
        r = rounded(ring.coords, decimals)
        if r[0] != r[-1]:
            r.append(r[0])
        if len(r) < 4:
            if i == 0:
                return None
            continue
        rings.append(r)
    return rings


def geometry_json(geom, decimals: int = DECIMALS) -> dict:
    """A shapely polygon or multipolygon as a GeoJSON geometry with rounded coordinates."""
    parts = [c for c in (polygon_coords(p, decimals) for p in getattr(geom, "geoms", [geom])) if c]
    if len(parts) == 1:
        return {"type": "Polygon", "coordinates": parts[0]}
    return {"type": "MultiPolygon", "coordinates": parts}


def write_collection(path: Path, features: list[dict], about: dict) -> int:
    """Write a GeoJSON feature collection, one feature per line. Returns the size in bytes."""
    lines = ['{"type":"FeatureCollection",']
    for key, value in about.items():
        lines.append(f"{json.dumps(key)}:{json.dumps(value, ensure_ascii=False)},")
    lines.append('"features":[')
    for i, feature in enumerate(features):
        text = json.dumps(feature, ensure_ascii=False, separators=(",", ":"))
        lines.append(text + ("," if i < len(features) - 1 else ""))
    lines.append("]}")
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path.stat().st_size


def count_points(geometry: dict) -> int:
    def walk(c):
        return 1 if isinstance(c[0], (int, float)) else sum(walk(x) for x in c)
    return walk(geometry["coordinates"])


def plain(name: str) -> str:
    """A name without accents, punctuation or letter case, to compare two spellings."""
    text = unicodedata.normalize("NFKD", name)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def clean_text(text: str) -> str:
    """NFC, no control characters, no bidirectional controls."""
    text = unicodedata.normalize("NFC", text)
    return "".join(ch for ch in text if unicodedata.category(ch) not in ("Cc", "Cf")).strip()


def douglas_peucker(points: np.ndarray, tolerance: float) -> list[int]:
    """Indexes of the points that a Douglas-Peucker simplification keeps."""
    keep = np.zeros(len(points), bool)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        if b <= a + 1:
            continue
        p, q = points[a], points[b]
        seg = q - p
        length = math.hypot(*seg)
        inner = points[a + 1:b] - p
        if length == 0:
            dist = np.hypot(inner[:, 0], inner[:, 1])
        else:
            t = np.clip((inner @ seg) / (length * length), 0, 1)
            dist = np.hypot(*(inner - np.outer(t, seg)).T)
        i = int(dist.argmax())
        if dist[i] > tolerance:
            keep[a + 1 + i] = True
            stack.append((a, a + 1 + i))
            stack.append((a + 1 + i, b))
    return [int(i) for i in np.nonzero(keep)[0]]


def fit_tolerance(make, limit: float, low: float, high: float, steps: int = 18):
    """The smallest tolerance in [low, high] whose result has a measure at or below `limit`.
    `make(tolerance)` returns (measure, result)."""
    best = None
    for _ in range(steps):
        mid = math.sqrt(low * high)
        measure, result = make(mid)
        if measure <= limit:
            best, high = (mid, measure, result), mid
        else:
            low = mid
    if best is None:
        measure, result = make(high)
        if measure > limit:
            raise SystemExit(f"cannot reach {limit} even at tolerance {high}")
        best = (high, measure, result)
    return best


# ----------------------------------------------------------------------------------------------------------
# 1. The outline
# ----------------------------------------------------------------------------------------------------------

def build_outline(ne_folder: Path) -> tuple[dict, dict]:
    egypt = [geom for attrs, geom in geodata.read_shapes(ne_folder, "ne_10m_admin_0_countries")
             if attrs.get("ADMIN") == "Egypt"]
    if len(egypt) != 1:
        raise SystemExit("Natural Earth does not have exactly one feature named Egypt")
    import shapely

    parts = sorted(getattr(egypt[0], "geoms", [egypt[0]]), key=lambda p: p.area, reverse=True)
    source_points = len(parts[0].exterior.coords)
    # The ring of Natural Earth has a cut of zero width from the Red Sea coast inland (near 35.6 E, 23.1 N).
    # A buffer of zero removes it.
    main = shapely.Polygon(parts[0].exterior).buffer(0)
    if main.geom_type != "Polygon":
        raise SystemExit("the mainland of Egypt is not one polygon after cleaning")

    def make(tolerance):
        ring = main.exterior.simplify(tolerance, preserve_topology=True)
        return len(ring.coords), ring

    tolerance, points, ring = fit_tolerance(make, OUTLINE_POINTS[1] - 50, 1e-5, 0.2)
    coords = rounded(ring.coords)
    if coords[0] != coords[-1]:
        coords.append(coords[0])
    feature = {"type": "Feature", "properties": {"id": "EG", "name": "Egypt"},
               "geometry": {"type": "Polygon", "coordinates": [coords]}}
    info = {"source_points": source_points, "points": len(coords), "tolerance_deg": round(tolerance, 5),
            "islands_left_out": len(parts) - 1, "holes_left_out": len(parts[0].interiors)}
    return feature, info


# ----------------------------------------------------------------------------------------------------------
# 2. The Nile
# ----------------------------------------------------------------------------------------------------------

def way_graph(ways: dict, refs) -> tuple[dict, dict]:
    """The graph of some OpenStreetMap ways: node -> {next node: metres}, and node -> (lon, lat)."""
    from pyproj import Geod

    geod = Geod(ellps="WGS84")
    adjacent: dict[int, dict[int, float]] = defaultdict(dict)
    position: dict[int, tuple[float, float]] = {}
    for ref in refs:
        way = ways[ref]
        for (n1, c1), (n2, c2) in zip(zip(way["nodes"], way["coords"]),
                                      zip(way["nodes"][1:], way["coords"][1:])):
            d = geod.inv(c1[0], c1[1], c2[0], c2[1])[2]
            adjacent[n1][n2] = adjacent[n2][n1] = d
            position[n1], position[n2] = c1, c2
    return adjacent, position


def shortest_path(adjacent: dict, a: int, b: int) -> list[int]:
    """The nodes of the shortest way through the graph from a to b."""
    best = {a: 0.0}
    before: dict[int, int] = {}
    queue = [(0.0, a)]
    while queue:
        d, n = heapq.heappop(queue)
        if n == b:
            break
        if d > best[n]:
            continue
        for m, w in adjacent[n].items():
            if d + w < best.get(m, math.inf):
                best[m] = d + w
                before[m] = n
                heapq.heappush(queue, (d + w, m))
    if b not in before and a != b:
        raise SystemExit("the waterway is in more than one piece")
    out = [b]
    while out[-1] != a:
        out.append(before[out[-1]])
    return out[::-1]


def nile_from_osm(osm: dict) -> tuple[list[dict], dict]:
    """The main stem from the border to the fork of the Delta, and the two branches, from the main-stream
    members of the three OpenStreetMap waterway relations."""
    from pyproj import Geod

    geod = Geod(ellps="WGS84")
    ways = osm["ways"]
    branch_ways: dict[str, set[int]] = {}
    for rel in osm["relations"]:
        branch = geodata.NILE_RELATIONS.get(rel["tags"].get("wikidata"))
        if branch:
            branch_ways[branch] = {ref for ref, role in rel["members"] if ref in ways and role == "main_stream"}
    if set(branch_ways) != {"main", "rosetta", "damietta"}:
        raise SystemExit("the extract lacks one of the three Nile relations")
    adjacent, position = way_graph(ways, set().union(*branch_ways.values()))
    ends = [n for n in adjacent if len(adjacent[n]) == 1]
    forks = [n for n in adjacent if len(adjacent[n]) >= 3]
    if len(ends) != 3 or len(forks) != 1:
        raise SystemExit(f"the Nile graph is not one stem with two branches: {len(ends)} ends, {len(forks)} forks")
    fork = forks[0]
    south = min(ends, key=lambda n: position[n][1])
    mouths = sorted((n for n in ends if n != south), key=lambda n: position[n][0])  # west first: Rosetta

    def path(a: int, b: int) -> list[int]:
        return shortest_path(adjacent, a, b)

    def measured(nodes: list[int], start_km: float):
        coords = np.array([position[n] for n in nodes])
        steps = geod.inv(coords[:-1, 0], coords[:-1, 1], coords[1:, 0], coords[1:, 1])[2]
        return coords, start_km + np.concatenate([[0.0], np.cumsum(steps)]) / 1000.0

    # Main stem: cut at the border, where the line first reaches the border latitude.
    coords, km = measured(path(south, fork), 0.0)
    i = int(np.argmax(coords[:, 1] >= BORDER_LATITUDE))
    if i == 0:
        raise SystemExit("the main stem does not start south of the border")
    t = (BORDER_LATITUDE - coords[i - 1, 1]) / (coords[i, 1] - coords[i - 1, 1])
    start = coords[i - 1] + t * (coords[i] - coords[i - 1])
    start_km = km[i - 1] + t * (km[i] - km[i - 1])
    coords = np.vstack([start, coords[i:]])
    km = np.concatenate([[0.0], km[i:] - start_km])
    lines = {"main": (coords, km)}
    for name, mouth in zip(("rosetta", "damietta"), mouths):
        lines[name] = measured(path(fork, mouth), float(km[-1]))

    features, info = [], {}
    for name, (coords, km) in lines.items():
        scaled = coords * np.array([math.cos(math.radians(27.0)), 1.0])
        kept = douglas_peucker(scaled, NILE_TOLERANCE_DEG)
        features.append({
            "type": "Feature",
            "properties": {"branch": name, "from_km": round(float(km[0]), 1), "to_km": round(float(km[-1]), 1),
                           "km": [round(float(km[i]), 1) for i in kept]},
            "geometry": {"type": "LineString",
                         "coordinates": [[round(float(coords[i, 0]), DECIMALS), round(float(coords[i, 1]), DECIMALS)]
                                         for i in kept]},
        })
        info[name] = {"source_points": len(coords), "points": len(kept),
                      "length_km": round(float(km[-1] - km[0]), 1)}
    # River kilometres of the two Aswan dams, where the dam line is nearest to the main stem.
    marks = {}
    main_coords, main_km = lines["main"]
    for key, wikidata in (("aswan_high_dam", ASWAN_HIGH_DAM), ("aswan_low_dam", ASWAN_LOW_DAM)):
        dam = osm["dams"].get(wikidata)
        if not dam:
            continue
        dam = np.array(dam)
        d = np.hypot((main_coords[:, None, 0] - dam[None, :, 0]) * math.cos(math.radians(24.0)),
                     main_coords[:, None, 1] - dam[None, :, 1]).min(axis=1)
        marks[key] = round(float(main_km[int(d.argmin())]), 1)
    features[0]["properties"]["marks"] = marks
    info["marks"] = marks
    info["fork"] = [round(position[fork][0], DECIMALS), round(position[fork][1], DECIMALS)]
    return features, info


def suez_canal_from_osm(osm: dict) -> tuple[dict, dict]:
    """The line of the Suez Canal from Port Said to Suez: the shortest way through the ways of the
    OpenStreetMap relation of the canal, from its north end to its south end."""
    from pyproj import Geod

    ways = osm["ways"]
    refs = [ref for rel in osm["relations"] if rel["tags"].get("wikidata") == SUEZ_CANAL
            for ref, _ in rel["members"] if ref in ways]
    if not refs:
        raise SystemExit("the extract lacks the relation of the Suez Canal")
    adjacent, position = way_graph(ways, refs)
    north = max(adjacent, key=lambda n: position[n][1])
    south = min(adjacent, key=lambda n: position[n][1])
    coords = np.array([position[n] for n in shortest_path(adjacent, north, south)])
    km = Geod(ellps="WGS84").line_length(coords[:, 0], coords[:, 1]) / 1000.0
    kept = douglas_peucker(coords * np.array([math.cos(math.radians(30.5)), 1.0]), NILE_TOLERANCE_DEG)
    line = [[round(float(coords[i, 0]), DECIMALS), round(float(coords[i, 1]), DECIMALS)] for i in kept]
    feature = {"type": "Feature", "properties": {"kind": "canal", "name": "Suez Canal", "source": "openstreetmap"},
               "geometry": {"type": "LineString", "coordinates": line}}
    return feature, {"source_points": len(coords), "points": len(line), "length_km": round(float(km), 1)}


def nile_natural_earth_length(ne_folder: Path) -> dict:
    """Length of the Natural Earth line for the same stretch, to compare (it is not written)."""
    from pyproj import Geod

    geod = Geod(ellps="WGS84")
    lengths = {}
    for attrs, geom in geodata.read_shapes(ne_folder, "ne_10m_rivers_lake_centerlines"):
        name = attrs.get("name")
        if name not in ("Nile", "Rosetta Branch", "Damietta Branch"):
            continue
        total, points = 0.0, 0
        for part in getattr(geom, "geoms", [geom]):
            c = np.array(part.coords)[:, :2]
            inside = c[c[:, 1] >= BORDER_LATITUDE]
            if len(inside) >= 2:
                total += geod.line_length(inside[:, 0], inside[:, 1]) / 1000.0
                points += len(inside)
        key = f"{name} ({attrs.get('featurecla')})"
        lengths[key] = {"km_north_of_border": round(total, 1), "points": points}
    return lengths


# ----------------------------------------------------------------------------------------------------------
# 3. Governorates and districts
# ----------------------------------------------------------------------------------------------------------

def match_districts(raw: Path):
    """Give each geoBoundaries polygon the id of its district in the divisions file.

    A district matches a polygon when the point of the district lies inside the polygon. The names are then
    compared. Returns (polygons by district id, divisions, report)."""
    from shapely import STRtree
    from shapely.geometry import Point, shape

    boundaries = geodata.read_json(raw / geodata.DISTRICT_POLYGONS)
    divisions = geodata.read_json(raw / geodata.DIVISIONS)
    polygons = [shape(f["geometry"]) for f in boundaries["features"]]
    names = [f["properties"]["shapeName"] for f in boundaries["features"]]
    tree = STRtree(polygons)
    report = {"polygons": len(polygons), "districts": len(divisions["district"]),
              "matched_by_position_and_name": 0, "matched_by_position_name_differs_in_accents": [],
              "matched_by_manual_rule": [], "unmatched_districts": [], "unused_polygons": []}
    by_id: dict[str, object] = {}
    used: dict[int, str] = {}
    for district in divisions["district"]:
        point = Point(float(district["geo"]["lon"]), float(district["geo"]["lat"]))
        hits = [int(i) for i in tree.query(point) if polygons[int(i)].contains(point)]
        name = district["name"]["en"]
        if len(hits) != 1 or hits[0] in used:
            report["unmatched_districts"].append({"id": district["id"], "name": name, "polygons_at_point": len(hits)})
            continue
        i = hits[0]
        if names[i] == name:
            report["matched_by_position_and_name"] += 1
        elif plain(names[i]) == plain(name):
            report["matched_by_position_name_differs_in_accents"].append(
                {"id": district["id"], "divisions": name, "polygon": names[i]})
        else:
            report["unmatched_districts"].append(
                {"id": district["id"], "name": name, "polygon_at_point": names[i]})
            continue
        used[i] = district["id"]
        by_id[district["id"]] = polygons[i]
    report["unused_polygons"] = [names[i] for i in range(len(polygons)) if i not in used]
    return by_id, divisions, report


def build_divisions(raw: Path, work: Path) -> tuple[list[dict], list[dict], dict]:
    import shapely

    by_id, divisions, report = match_districts(raw)
    if report["unmatched_districts"] or report["unused_polygons"]:
        raise SystemExit("districts did not all match:\n" + json.dumps(report, ensure_ascii=False, indent=1))
    district_of = {d["id"]: d for d in divisions["district"]}
    governorate_of = {g["id"]: g for g in divisions["governorate"]}
    ids = sorted(by_id)
    full = [by_id[i] for i in ids]
    if not shapely.coverage_is_valid(full):
        raise SystemExit("the district polygons overlap or leave gaps: they are not a valid coverage")

    def district_features(geoms, decimals: int = DECIMALS) -> list[dict]:
        out = []
        for district_id, geom in zip(ids, geoms):
            d = district_of[district_id]
            out.append({"type": "Feature",
                        "properties": {"id": district_id, "gov": d["parent"]["id"],
                                       "name": clean_text(d["name"]["en"])},
                        "geometry": geometry_json(geom, decimals)})
        return out

    def size_of(features) -> int:
        return sum(len(json.dumps(f, ensure_ascii=False, separators=(",", ":"))) + 2 for f in features) + 200

    def make_districts(tolerance):
        features = district_features(shapely.coverage_simplify(full, tolerance))
        return size_of(features), features

    tolerance_d, bytes_d, districts = fit_tolerance(make_districts, LIMITS["districts.json"] - 15_000, 1e-5, 0.05)

    gov_ids = sorted(governorate_of)
    gov_full = [shapely.union_all([by_id[i] for i in ids if district_of[i]["parent"]["id"] == g]) for g in gov_ids]

    def governorate_features(geoms) -> list[dict]:
        out = []
        for gov_id, geom in zip(gov_ids, geoms):
            g = governorate_of[gov_id]
            out.append({"type": "Feature",
                        "properties": {"id": gov_id, "name": clean_text(g["name"]["en"]),
                                       "name_ar": clean_text(g["name"]["local"])},
                        "geometry": geometry_json(geom)})
        return out

    def make_governorates(tolerance):
        features = governorate_features(shapely.coverage_simplify(gov_full, tolerance))
        return size_of(features), features

    tolerance_g, bytes_g, governorates = fit_tolerance(make_governorates, LIMITS["governorates.json"] - 5_000,
                                                       1e-5, 0.05)

    # The districts at full detail, for the measurement of the error of the simplified file.
    (work / "geo").mkdir(parents=True, exist_ok=True)
    write_collection(work / "geo/districts-full.json", district_features(full, FULL_DECIMALS),
                     {"about": "The 365 districts of Egypt at the full detail of geoBoundaries, 5 decimals. "
                               "id is the division id, gov the governorate."})
    report.update({
        "district_points_full": int(sum(shapely.get_num_coordinates(g) for g in full)),
        "district_points": sum(count_points(f["geometry"]) for f in districts),
        "district_tolerance_deg": round(tolerance_d, 6),
        "governorate_points": sum(count_points(f["geometry"]) for f in governorates),
        "governorate_tolerance_deg": round(tolerance_g, 6),
        "districts_full_bytes": (work / "geo/districts-full.json").stat().st_size,
    })
    return governorates, districts, report


# ----------------------------------------------------------------------------------------------------------
# 4 and 5. Water and cultivated land, from the land cover rasters of the basemap
# ----------------------------------------------------------------------------------------------------------

def raster(work: Path, layer: str, z: int):
    """A land cover raster of the basemap with its grid, or an error that says which stage to run."""
    import build_basemap

    return build_basemap.load_layer(work, layer, z), build_basemap.Grid(z)


def polygons_of(mask: np.ndarray, transform) -> list:
    """The polygons of a boolean raster (with its Web Mercator transform), in degrees."""
    import build_basemap
    import shapely
    from rasterio.features import shapes
    from shapely.geometry import shape

    out = []
    for geom, value in shapes(mask.astype(np.uint8), mask=mask, transform=transform):
        if value != 1:
            continue
        polygon = shape(geom)
        out.append(shapely.transform(polygon, lambda c: np.column_stack(
            [build_basemap.longitude_of(c[:, 0]), build_basemap.latitude_of(c[:, 1])])))
    return out


def area_km2(geom) -> float:
    from pyproj import Geod
    return abs(Geod(ellps="WGS84").geometry_area_perimeter(geom)[0]) / 1e6


def build_water(work: Path, osm: dict) -> tuple[list[dict], dict]:
    import shapely
    from scipy import ndimage
    from shapely.geometry import box

    z = 9  # a pixel is about 130 m on the ground
    water, grid = raster(work, "water", z)
    mask = water >= 128
    structure = ndimage.generate_binary_structure(2, 2)
    # The two seas: the two largest bodies that are left when the water is made narrower by some pixels.
    # Then the seas grow back, so that the lagoons behind a narrow mouth stay apart.
    eroded = ndimage.binary_erosion(mask, structure, iterations=SEA_EROSION)
    labels, count = ndimage.label(eroded)
    sizes = ndimage.sum(eroded, labels, index=np.arange(1, count + 1))
    seas = np.isin(labels, np.argsort(sizes)[-2:] + 1)
    seas = ndimage.binary_dilation(seas, structure, iterations=SEA_EROSION + 1) & mask
    inland = mask & ~seas
    del eroded, labels, seas
    # Opening by two pixels cuts the canals and the river, so that a lake is a body of its own.
    opened = ndimage.binary_dilation(ndimage.binary_erosion(inland, structure, iterations=2), structure,
                                     iterations=2) & inland
    labels, count = ndimage.label(opened)
    sizes = ndimage.sum(opened, labels, index=np.arange(1, count + 1))
    taken: set[int] = set()
    features, info = [], {}
    for name, (west, south, east, north), min_km2 in LAKES:
        x0, x1 = int(grid.pixel_x(west)), int(grid.pixel_x(east)) + 1
        y0, y1 = int(grid.pixel_y(north)), int(grid.pixel_y(south)) + 1
        part = labels[y0:y1, x0:x1]
        inside = np.bincount(part.ravel(), minlength=count + 1)
        wanted = [i for i in np.flatnonzero(inside).tolist()
                  if i != 0 and i not in taken and inside[i] > 0.5 * sizes[i - 1]]
        if not wanted:
            raise SystemExit(f"no water found for {name}")
        taken.update(wanted)
        local = np.isin(part, wanted)
        polygons = [p for p in polygons_of(local, grid.transform(x0, y0)) if area_km2(p) >= min_km2]
        if not polygons:
            raise SystemExit(f"{name} has no part of at least {min_km2} km2")
        geom = shapely.union_all(polygons).intersection(box(west, south, east, north))
        geom = geom.simplify(LAKE_TOLERANCE_DEG, preserve_topology=True)
        holes_cut = [shapely.Polygon(p.exterior, [r for r in p.interiors
                                                  if area_km2(shapely.Polygon(r)) >= 4.0])
                     for p in getattr(geom, "geoms", [geom]) if p.geom_type == "Polygon"]
        geom = shapely.union_all(holes_cut)
        features.append({"type": "Feature", "properties": {"kind": "lake", "name": name, "source": "worldcover"},
                         "geometry": geometry_json(geom)})
        info[name] = {"km2": round(area_km2(geom)), "points": count_points(features[-1]["geometry"])}

    feature, info["Suez Canal"] = suez_canal_from_osm(osm)
    features.append(feature)
    return features, info


def build_cultivated(raw: Path, work: Path) -> tuple[dict, dict]:
    import shapely
    from scipy import ndimage
    from shapely.geometry import shape

    z = 8  # a pixel is about 270 m on the ground
    cult, grid = raster(work, "cult", z)
    smooth = ndimage.gaussian_filter(cult.astype(np.float32) / 255.0, 1.6)  # about 0.45 km
    mask = smooth >= 0.5
    districts = geodata.read_json(raw / geodata.DISTRICT_POLYGONS)
    egypt = shapely.union_all([shape(f["geometry"]) for f in districts["features"]]).buffer(0.005)
    polygons = [p for p in polygons_of(mask, grid.transform()) if p.intersects(egypt)]
    kept = []
    for p in polygons:
        if area_km2(p) < 4.0:
            continue
        holes = [r for r in p.interiors if area_km2(shapely.Polygon(r)) >= 12.0]
        kept.append(shapely.Polygon(p.exterior, holes))
    union = shapely.union_all(kept).intersection(egypt)

    def make(tolerance):
        geom = union.simplify(tolerance, preserve_topology=True)
        parts = [p for p in getattr(geom, "geoms", [geom]) if p.geom_type == "Polygon" and area_km2(p) >= 4.0]
        feature = {"type": "Feature", "properties": {"kind": "cultivated"},
                   "geometry": geometry_json(shapely.MultiPolygon(parts))}
        return len(json.dumps(feature, separators=(",", ":"))), feature

    tolerance, size, feature = fit_tolerance(make, LIMITS["cultivated.json"] - 10_000, 0.002, 0.05)
    geom = shape(feature["geometry"])
    info = {"polygons": len(feature["geometry"]["coordinates"]), "points": count_points(feature["geometry"]),
            "tolerance_deg": round(tolerance, 5), "km2": round(area_km2(geom))}
    return feature, info


# ----------------------------------------------------------------------------------------------------------
# Assertions
# ----------------------------------------------------------------------------------------------------------

def check(out: Path, raw: Path, full_districts: bool) -> list[str]:
    """Unit-style assertions about the written files. Returns the list of what was checked."""
    done = []
    files = {name: geodata.read_json(out / name) for name in LIMITS}
    divisions = geodata.read_json(raw / geodata.DIVISIONS)
    gov_ids = {g["id"] for g in divisions["governorate"]}
    district_parent = {d["id"]: d["parent"]["id"] for d in divisions["district"]}

    for name, limit in LIMITS.items():
        size = (out / name).stat().st_size
        assert size <= limit, f"{name} is {size} bytes, above its limit of {limit}"
    done.append("every file is at or below its size limit")

    def numbers(c):
        if isinstance(c, (int, float)):
            yield c
        else:
            for x in c:
                yield from numbers(x)

    for name, data in files.items():
        for feature in data["features"]:
            for v in numbers(feature["geometry"]["coordinates"]):
                assert round(v, DECIMALS) == v, f"{name} has a coordinate with more than {DECIMALS} decimals: {v}"
    done.append("every coordinate has at most 4 decimals")

    outline = files["egypt-outline.json"]["features"]
    points = count_points(outline[0]["geometry"])
    assert len(outline) == 1 and OUTLINE_POINTS[0] <= points <= OUTLINE_POINTS[1], f"outline has {points} points"
    from shapely.geometry import shape
    assert shape(outline[0]["geometry"]).is_valid, "the outline crosses itself"
    done.append(f"the outline is one valid polygon of {points} points")

    governorates = files["governorates.json"]["features"]
    assert len(governorates) == 27, f"{len(governorates)} governorates"
    for f in governorates:
        assert f["properties"]["id"] in gov_ids, f"governorate id {f['properties']['id']} is not in the divisions"
        assert f["properties"]["name"] and f["properties"]["name_ar"], "a governorate lacks a name"
    assert {f["properties"]["id"] for f in governorates} == gov_ids, "a governorate of the divisions file is missing"
    done.append("the 27 governorate ids are exactly those of the divisions file, each with two names")

    districts = files["districts.json"]["features"]
    assert len(districts) == 365, f"{len(districts)} districts"
    seen = set()
    for f in districts:
        p = f["properties"]
        assert p["id"] in district_parent, f"district id {p['id']} is not in the divisions file"
        assert p["gov"] == district_parent[p["id"]] and p["gov"] in gov_ids, f"district {p['id']} has a wrong governorate"
        assert p["id"].startswith(p["gov"]), f"district {p['id']} does not nest in {p['gov']}"
        assert p["id"] not in seen, f"district {p['id']} appears twice"
        seen.add(p["id"])
    assert seen == set(district_parent), "a district of the divisions file is missing"
    done.append("the 365 district ids are exactly those of the divisions file, each inside its governorate")

    nile = {f["properties"]["branch"]: f for f in files["nile.json"]["features"]}
    assert list(nile) == ["main", "rosetta", "damietta"], f"nile branches are {list(nile)}"
    for branch, f in nile.items():
        coords, km = f["geometry"]["coordinates"], f["properties"]["km"]
        assert len(coords) == len(km), f"{branch}: {len(coords)} points but {len(km)} distances"
        assert all(b >= a for a, b in zip(km, km[1:])), f"{branch}: the distances do not grow"
        assert coords[0][1] < coords[-1][1], f"{branch}: the line does not run from south to north"
    main = nile["main"]
    assert main["properties"]["km"][0] == 0 and abs(main["geometry"]["coordinates"][0][1] - BORDER_LATITUDE) < 1e-3
    for branch in ("rosetta", "damietta"):
        assert nile[branch]["geometry"]["coordinates"][0] == main["geometry"]["coordinates"][-1]
        assert nile[branch]["properties"]["km"][0] == main["properties"]["km"][-1]
    marks = main["properties"]["marks"]
    assert 0 < marks["aswan_high_dam"] < marks["aswan_low_dam"] < main["properties"]["km"][-1]
    done.append("the Nile runs south to north from kilometre 0 at the border; the branches start at the fork")

    names = [f["properties"]["name"] for f in files["water.json"]["features"]]
    assert names == [lake[0] for lake in LAKES] + ["Suez Canal"], f"water.json holds {names}"
    canal = files["water.json"]["features"][-1]["geometry"]
    assert canal["type"] == "LineString" and canal["coordinates"][0][1] > canal["coordinates"][-1][1]
    done.append(f"water.json holds {len(LAKES)} lakes and the Suez Canal as one line from north to south")

    cultivated = files["cultivated.json"]["features"]
    assert len(cultivated) == 1 and cultivated[0]["geometry"]["type"] == "MultiPolygon"
    done.append("cultivated.json is one multipolygon")

    if full_districts:
        size = (out / "districts-full.json").stat().st_size
        assert size <= 9 * 1024 * 1024, f"districts-full.json is {size} bytes, above the 9 MB limit of the repository"
        full = geodata.read_json(out / "districts-full.json")["features"]
        assert {f["properties"]["id"] for f in full} == set(district_parent)
        done.append("districts-full.json holds the 365 districts and is below 9 MB")
    return done


# ----------------------------------------------------------------------------------------------------------
# Main
# ----------------------------------------------------------------------------------------------------------

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--raw", type=Path, required=True, help="the harvest folder (read only)")
    parser.add_argument("--work", type=Path, required=True, help="the work folder of build_basemap.py")
    parser.add_argument("--out", type=Path, required=True, help="the output folder (schema/geo)")
    parser.add_argument("--full-districts", action="store_true",
                        help="also write districts-full.json to the output folder")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    ne_folder = geodata.unpack_natural_earth(args.raw, args.work)
    report: dict = {}

    feature, report["outline"] = build_outline(ne_folder)
    write_collection(args.out / "egypt-outline.json", [feature],
                     {"about": "The outline of Egypt: the mainland ring of Natural Earth 1:10m, simplified.",
                      **CREDIT["natural-earth"]})

    osm = geodata.read_osm(args.raw)
    features, report["nile"] = nile_from_osm(osm)
    report["nile"]["natural_earth_for_comparison"] = nile_natural_earth_length(ne_folder)
    write_collection(args.out / "nile.json", features, {
        "about": "The centre line of the Nile in Egypt, south to north. properties.km gives, for each point of "
                 "the line, the distance along the river in kilometres from the border with Sudan.",
        **CREDIT["openstreetmap"]})

    governorates, districts, report["divisions"] = build_divisions(args.raw, args.work)
    write_collection(args.out / "governorates.json", governorates,
                     {"about": "The 27 governorates of Egypt, simplified. id is the division id.",
                      **CREDIT["divisions"]})
    write_collection(args.out / "districts.json", districts,
                     {"about": "The 365 districts of Egypt, simplified. id is the division id, gov the governorate.",
                      **CREDIT["divisions"]})
    if args.full_districts:
        shutil.copyfile(args.work / "geo/districts-full.json", args.out / "districts-full.json")

    features, report["water"] = build_water(args.work, osm)
    write_collection(args.out / "water.json", features,
                     {"about": "The large lakes of Egypt (open water in 2021) and the line of the Suez Canal, "
                               "for small maps. properties.source names the source of each feature.",
                      **CREDIT["water"]})

    feature, report["cultivated"] = build_cultivated(args.raw, args.work)
    write_collection(args.out / "cultivated.json", [feature],
                     {"about": "The cultivated land of Egypt in 2021 (cropland and tree cover), generalised to "
                               "about 1 km.",
                      **CREDIT["worldcover"]})

    report["bytes"] = {name: (args.out / name).stat().st_size for name in LIMITS}
    if args.full_districts:
        report["bytes"]["districts-full.json"] = (args.out / "districts-full.json").stat().st_size
    report["assertions"] = check(args.out, args.raw, args.full_districts)
    (args.work / "geo").mkdir(parents=True, exist_ok=True)
    (args.work / "geo/report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
