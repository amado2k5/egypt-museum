"""Readers for the vector sources that the map tools share: OpenStreetMap and Natural Earth.

Both tools (build_basemap.py and build_geo.py) import this module. It writes nothing to the harvest folder.
"""
from __future__ import annotations

import json
import zipfile
from collections import defaultdict
from pathlib import Path

OSM_PBF = "datasets/openstreetmap/geofabrik-egypt-2026-12-23.osm.pbf"
NATURAL_EARTH = "datasets/natural-earth"
DISTRICT_POLYGONS = "datasets/boundaries/geoboundaries-egy-adm2.geojson"
DIVISIONS = "index/gazetteer/egypt-divisions.json"

# Wikidata ids of the three waterway relations that make the Nile inside Egypt.
NILE_RELATIONS = {"Q3392": "main", "Q12230579": "rosetta", "Q12230577": "damietta"}


def read_osm(raw: Path) -> dict:
    """Read the waterways and the national border of Egypt from the OpenStreetMap extract.

    Returns a dictionary with:
      ways: id -> {"kind": "river" or "canal", "name": str, "nodes": [node ids], "coords": [(lon, lat)]}
      relations: [{"id", "tags", "members": [(way id, role)]}] for waterway relations
      border: [[(lon, lat), ...]] the land border of Egypt (members of the national boundary relation
              that are not sea limits)
      dams: {wikidata id: [(lon, lat), ...]} the dams that carry a Wikidata id
    """
    import osmium

    pbf = str(raw / OSM_PBF)
    ways: dict[int, dict] = {}
    relations: list[dict] = []
    dams: dict[str, list] = {}
    for obj in osmium.FileProcessor(pbf).with_locations().with_filter(osmium.filter.KeyFilter("waterway")):
        if obj.is_way():
            kind = obj.tags.get("waterway")
            if kind == "dam" and obj.tags.get("wikidata"):
                try:
                    dams[obj.tags.get("wikidata")] = [(n.lon, n.lat) for n in obj.nodes]
                except osmium.InvalidLocationError:
                    pass
            if kind not in ("river", "canal"):
                continue
            try:
                coords = [(n.lon, n.lat) for n in obj.nodes]
            except osmium.InvalidLocationError:
                continue
            if len(coords) < 2:
                continue
            ways[obj.id] = {
                "kind": kind,
                "name": obj.tags.get("name:en") or obj.tags.get("name") or "",
                "nodes": [n.ref for n in obj.nodes],
                "coords": coords,
            }
        elif obj.is_relation() and obj.tags.get("type") == "waterway":
            relations.append({
                "id": obj.id,
                "tags": dict(obj.tags),
                "members": [(m.ref, m.role) for m in obj.members if m.type == "w"],
            })

    boundary_ways: dict[int, tuple[dict, list]] = {}
    egypt_members: list[int] = []
    for obj in osmium.FileProcessor(pbf).with_locations().with_filter(osmium.filter.KeyFilter("boundary")):
        if obj.is_way():
            try:
                boundary_ways[obj.id] = (dict(obj.tags), [(n.lon, n.lat) for n in obj.nodes])
            except osmium.InvalidLocationError:
                continue
        elif obj.is_relation() and obj.tags.get("ISO3166-1") == "EG" and obj.tags.get("admin_level") == "2":
            egypt_members = [m.ref for m in obj.members if m.type == "w"]
    border = []
    for ref in egypt_members:
        if ref not in boundary_ways:
            continue
        tags, coords = boundary_ways[ref]
        if tags.get("maritime") == "yes" or len(coords) < 2:
            continue
        border.append(coords)
    return {"ways": ways, "relations": relations, "border": border, "dams": dams}


def water_line_classes(osm: dict) -> list[dict]:
    """Sort the OpenStreetMap waterways into the classes that the basemap draws.

    nile: the main stream of the Nile and of its two branches. canal_main: canals that have a waterway
    relation, or a name and at least 15 km of length. canal: every other canal. Dry rivers (wadis) are left out.
    """
    from pyproj import Geod

    geod = Geod(ellps="WGS84")
    ways = osm["ways"]

    def km(coords) -> float:
        return geod.line_length([c[0] for c in coords], [c[1] for c in coords]) / 1000

    nile: set[int] = set()
    main_canal: set[int] = set()
    for rel in osm["relations"]:
        tags = rel["tags"]
        members = [(ref, role) for ref, role in rel["members"] if ref in ways]
        if tags.get("wikidata") in NILE_RELATIONS:
            nile.update(ref for ref, role in members if role == "main_stream")
        elif tags.get("waterway") == "canal":
            main_canal.update(ref for ref, role in members if role != "side_stream")
    by_name: dict[str, float] = defaultdict(float)
    for ref, way in ways.items():
        if way["kind"] == "canal" and way["name"]:
            by_name[way["name"]] += km(way["coords"])
    features = []
    for ref, way in sorted(ways.items()):
        if ref in nile:
            cls = "nile"
        elif way["kind"] != "canal":
            continue  # a river that is not the Nile is a wadi: dry, so it is not water on this map
        elif ref in main_canal or by_name.get(way["name"], 0) >= 15:
            cls = "canal_main"
        else:
            cls = "canal"
        features.append({"class": cls, "coords": way["coords"]})
    features.extend({"class": "border", "coords": coords} for coords in osm["border"])
    return features


def unpack_natural_earth(raw: Path, work: Path) -> Path:
    """Unpack the Natural Earth archives into the work folder (once). Returns the folder."""
    target = work / "sources" / "natural-earth"
    target.mkdir(parents=True, exist_ok=True)
    for archive in sorted((raw / NATURAL_EARTH).glob("ne_10m_*.zip")):
        if archive.name.startswith("._"):
            continue
        if (target / (archive.stem + ".shp")).exists():
            continue
        with zipfile.ZipFile(archive) as z:
            z.extractall(target)
    return target


def read_shapes(folder: Path, layer: str) -> list[tuple[dict, object]]:
    """Read one Natural Earth layer. Returns (attributes, shapely geometry) pairs."""
    import shapefile
    from shapely.geometry import shape

    reader = shapefile.Reader(str(folder / f"{layer}.shp"), encoding="utf-8")
    fields = [f[0] for f in reader.fields[1:]]
    out = []
    for item in reader.iterShapeRecords():
        if item.shape.shapeType == 0:
            continue
        out.append((dict(zip(fields, item.record)), shape(item.shape.__geo_interface__)))
    return out


def read_json(path: Path):
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)
