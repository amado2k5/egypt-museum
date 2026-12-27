"""Gazetteer: every settlement and administrative unit of a country, joined from the open place lists on the drive.

Usage: EGYPT_RAW=<root> uv run --with osmium==4.4.0 --with shapely==2.2.0 python scripts/gazetteer.py egypt

Inputs (country settings in scripts/countries/<country>.json, key "gazetteer"):
  - Wikidata: every item in the country whose type is a subclass of human settlement (Q486972), with its English and
    Arabic labels, coordinates, GeoNames id, parent unit, type and population (CC0). Saved raw first.
  - GeoNames: the country dump (CC BY 4.0), feature class P (populated places) and A (administrative units).
  - OpenStreetMap: place=* nodes from an extract of the planet file (ODbL 1.0; share-alike on the database, so the
    joined file keeps OSM's ids and is credited). The extract is a rectangle: only the places inside the border that
    OpenStreetMap itself draws for the country are read.
  - The administrative divisions list of openadmindata.org (CC BY 4.0): governorates, districts and shiyakhas.

Output: index/gazetteer/<country>-places.jsonl, one line per place, with every source id that matched; and
index/gazetteer/<country>-summary.json. Matching: by GeoNames id where Wikidata has one; otherwise by normalised name
within 3 km. Unmatched records are kept, each with its own source.
"""
import json, math, os, re, sys, tarfile, time, unicodedata, urllib.parse, urllib.request, zipfile

ROOT = os.environ.get("EGYPT_RAW", ".")
UA = "islam-museum-egypt-groundwork/1.0 (https://islam.museum; open-access research archive) python-urllib"
DEFAULT = {"egypt": {"wikidata_country": "Q79", "geonames": "places/geonames/EG.zip", "geonames_member": "EG.txt",
                     "osm": "datasets/openstreetmap/egypt-planet-261221.osm.pbf", "osm_country": "EG",
                     "divisions": "places/admin-divisions/egypt-administrative-divisions-master.tar.gz"}}


def norm(s):
    s = unicodedata.normalize("NFKD", s or "").lower()
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = re.sub(r"[\u064b-\u0652\u0640]", "", s)  # Arabic diacritics and tatweel
    s = s.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا").replace("ة", "ه").replace("ى", "ي")
    s = re.sub(r"^(al|el|el-|al-|ال)\s*", "", s)
    return re.sub(r"[^a-z0-9\u0621-\u064a]+", "", s)


def km(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


def _sparql(q):
    u = "https://query.wikidata.org/sparql"
    body = urllib.parse.urlencode({"query": q, "format": "json"}).encode()
    for attempt in range(5):
        try:
            req = urllib.request.Request(u, data=body, headers={"User-Agent": UA,
                                         "Content-Type": "application/x-www-form-urlencoded"})
            return json.loads(urllib.request.urlopen(req, timeout=300).read().decode("utf-8"), strict=False)["results"]["bindings"]
        except Exception as e:  # noqa: BLE001
            print("wikidata retry", attempt, e, flush=True)
            time.sleep(20 * (attempt + 1))
    raise SystemExit("Wikidata query failed")


def wikidata(country, out):
    """Two steps, because one query with every optional field times out: the ids first, then details in batches."""
    if os.path.exists(out):
        return json.load(open(out))
    q1 = f"SELECT DISTINCT ?i ?type WHERE {{ ?i wdt:P17 wd:{country}; wdt:P31 ?type. ?type wdt:P279* wd:Q486972. }}"
    items = {}
    for b in _sparql(q1):
        qid = b["i"]["value"].rsplit("/", 1)[1]
        it = items.setdefault(qid, {"wikidata": qid, "types": set(), "parents": set(), "geonames": set()})
        it["types"].add(b["type"]["value"].rsplit("/", 1)[1])
    print("wikidata ids", len(items), flush=True)
    ids = sorted(items)
    q2 = """SELECT ?i ?en ?ar ?coord ?gn ?parent ?pop WHERE { VALUES ?i { %s }
      OPTIONAL { ?i rdfs:label ?en FILTER(lang(?en)="en") } OPTIONAL { ?i rdfs:label ?ar FILTER(lang(?ar)="ar") }
      OPTIONAL { ?i wdt:P625 ?coord } OPTIONAL { ?i wdt:P1566 ?gn } OPTIONAL { ?i wdt:P131 ?parent }
      OPTIONAL { ?i wdt:P1082 ?pop } }"""
    for k in range(0, len(ids), 400):
        for b in _sparql(q2 % " ".join("wd:" + x for x in ids[k:k + 400])):
            g = lambda f: b.get(f, {}).get("value")  # noqa: E731
            it = items[g("i").rsplit("/", 1)[1]]
            if g("en") and not it.get("en"):
                it["en"] = g("en")
            if g("ar") and not it.get("ar"):
                it["ar"] = g("ar")
            if g("coord") and "coord" not in it:
                m = re.match(r"Point\(([-\d.eE]+) ([-\d.eE]+)\)", g("coord"))
                if m:
                    it["coord"] = [float(m.group(2)), float(m.group(1))]
            if g("parent"):
                it["parents"].add(g("parent").rsplit("/", 1)[1])
            if g("gn"):
                it["geonames"].add(g("gn"))
            if g("pop"):
                it["population"] = max(it.get("population", 0), int(float(g("pop"))))
        time.sleep(1)
    rows = [{**v, "types": sorted(v["types"]), "parents": sorted(v["parents"]), "geonames": sorted(v["geonames"])}
            for v in items.values()]
    json.dump({"sparql": [q1, q2], "fetched": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "licence": "CC0",
               "items": rows}, open(out, "w"), ensure_ascii=False)
    return json.load(open(out))


def geonames(path, member):
    out = []
    with zipfile.ZipFile(path) as z:
        for line in z.open(member):
            f = line.decode("utf-8").rstrip("\n").split("\t")
            if f[6] not in ("P", "A"):
                continue
            alt = f[3].split(",") if f[3] else []
            ar = next((a for a in alt if re.search(r"[\u0600-\u06ff]", a)), None)
            out.append({"geonames": f[0], "name": f[1], "ar": ar, "coord": [float(f[4]), float(f[5])],
                        "feature": f[6] + "." + f[7], "admin1": f[10], "admin2": f[11],
                        "population": int(f[14] or 0), "alt": alt[:20]})
    return out


def osm(path, country):
    import osmium
    import shapely
    from shapely import wkb

    tag = osmium.filter.TagFilter(("ISO3166-1", country))
    areas = [wkb.loads(osmium.geom.WKBFactory().create_multipolygon(o), hex=True)
             for o in osmium.FileProcessor(path).with_areas(tag).with_filter(tag)
             if o.is_area() and o.tags.get("admin_level") == "2"]
    if len(areas) != 1:
        raise SystemExit(f"{path} has {len(areas)} areas of {country}; one is expected")
    shapely.prepare(areas[0])
    rows = []

    class H(osmium.SimpleHandler):
        def node(self, n):
            p = n.tags.get("place")
            if p in ("city", "town", "village", "hamlet", "suburb", "quarter", "neighbourhood", "isolated_dwelling",
                     "locality", "island") and n.location.valid() \
                    and shapely.contains_xy(areas[0], n.location.lon, n.location.lat):
                rows.append({"osm": f"node/{n.id}", "place": p, "name": n.tags.get("name"),
                             "en": n.tags.get("name:en"), "ar": n.tags.get("name:ar"),
                             "wikidata": n.tags.get("wikidata"), "coord": [n.location.lat, n.location.lon],
                             "population": n.tags.get("population")})

    H().apply_file(path)
    return rows


def divisions(path):
    with tarfile.open(path) as t:
        out = {}
        for want in ("all-governorate.json", "all-district.json", "all-shiyakha.json"):
            m = next(x for x in t.getmembers() if x.name.endswith("data/" + want))
            d = json.load(t.extractfile(m))
            out[want[4:-5]] = d.get("data", d) if isinstance(d, dict) else d
        return out


def main():
    country = sys.argv[1]
    cfg = DEFAULT.get(country, {})
    cpath = os.path.join(ROOT, "scripts", "countries", f"{country}.json")
    if os.path.exists(cpath):
        cfg = {**cfg, **json.load(open(cpath)).get("gazetteer", {})}
    od = os.path.join(ROOT, "index", "gazetteer"); os.makedirs(od, exist_ok=True)
    wd = wikidata(cfg["wikidata_country"], os.path.join(ROOT, "wikidata", "queries", f"{country}-settlements.json"))
    print("wikidata settlements", len(wd["items"]), flush=True)
    gn = geonames(os.path.join(ROOT, cfg["geonames"]), cfg["geonames_member"]); print("geonames P/A", len(gn), flush=True)
    om = osm(os.path.join(ROOT, cfg["osm"]), cfg["osm_country"]) if cfg.get("osm") else []; print("osm places", len(om), flush=True)
    dv = divisions(os.path.join(ROOT, cfg["divisions"])) if cfg.get("divisions") else []
    print("divisions", {k: len(v) for k, v in dv.items()}, flush=True)

    places = {}
    by_gn, by_wd = {}, {}
    for it in wd["items"]:
        pid = "wd:" + it["wikidata"]
        places[pid] = {"id": pid, "en": it.get("en"), "ar": it.get("ar"), "coord": it.get("coord"),
                       "population": it.get("population"), "sources": {"wikidata": it["wikidata"]},
                       "wikidata_types": it["types"], "wikidata_parents": it["parents"]}
        by_wd[it["wikidata"]] = pid
        for g in it["geonames"]:
            by_gn[g] = pid
    # name+distance index on a 0.1-degree grid
    grid = {}

    def add_grid(pid):
        p = places[pid]
        if p.get("coord"):
            k = (round(p["coord"][0], 1), round(p["coord"][1], 1))
            grid.setdefault(k, []).append(pid)

    def near(name_keys, coord, limit=3.0):
        if not coord:
            return None
        k0 = (round(coord[0], 1), round(coord[1], 1))
        best = None
        for dx in (-0.1, 0, 0.1):
            for dy in (-0.1, 0, 0.1):
                for pid in grid.get((round(k0[0] + dx, 1), round(k0[1] + dy, 1)), []):
                    p = places[pid]
                    keys = {norm(p.get("en")), norm(p.get("ar"))} - {""}
                    if keys & name_keys:
                        d = km(coord, p["coord"])
                        if d <= limit and (best is None or d < best[0]):
                            best = (d, pid)
        return best[1] if best else None

    for pid in list(places):
        add_grid(pid)
    for g in gn:
        pid = by_gn.get(g["geonames"]) or near({norm(g["name"]), norm(g["ar"])} - {""}, g["coord"])
        if not pid:
            pid = "gn:" + g["geonames"]
            places[pid] = {"id": pid, "en": g["name"], "ar": g["ar"], "coord": g["coord"],
                           "population": g["population"] or None, "sources": {}}
            add_grid(pid)
        p = places[pid]
        p["sources"]["geonames"] = g["geonames"]; p.setdefault("geonames_feature", g["feature"])
        p.setdefault("alt_names", g["alt"])
        if not p.get("ar") and g["ar"]:
            p["ar"] = g["ar"]
    for o in om:
        pid = (by_wd.get(o["wikidata"]) if o.get("wikidata") else None) or \
              near({norm(o["name"]), norm(o["en"]), norm(o["ar"])} - {""}, o["coord"])
        if not pid:
            pid = "osm:" + o["osm"]
            places[pid] = {"id": pid, "en": o["en"] or (o["name"] if not re.search(r"[\u0600-\u06ff]", o["name"] or "")
                                                          else None),
                           "ar": o["ar"] or (o["name"] if re.search(r"[\u0600-\u06ff]", o["name"] or "") else None),
                           "coord": o["coord"], "sources": {}}
            add_grid(pid)
        p = places[pid]
        p["sources"]["osm"] = o["osm"]; p.setdefault("osm_place", o["place"])
        if not p.get("ar") and o["ar"]:
            p["ar"] = o["ar"]
    with open(os.path.join(od, f"{country}-places.jsonl"), "w") as f:
        for p in places.values():
            f.write(json.dumps(p, ensure_ascii=False) + "\n")
    json.dump(dv, open(os.path.join(od, f"{country}-divisions.json"), "w"), ensure_ascii=False)
    summary = {"places": len(places), "divisions": {k: len(v) for k, v in dv.items()},
               "with_wikidata": sum("wikidata" in p["sources"] for p in places.values()),
               "with_geonames": sum("geonames" in p["sources"] for p in places.values()),
               "with_osm": sum("osm" in p["sources"] for p in places.values()),
               "with_arabic_name": sum(bool(p.get("ar")) for p in places.values()),
               "with_coordinates": sum(bool(p.get("coord")) for p in places.values()),
               "osm_place_kinds": {}, "built": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
               "licences": {"wikidata": "CC0", "geonames": "CC BY 4.0", "osm": "ODbL 1.0 (credit OpenStreetMap "
                            "contributors; share-alike on derived databases)", "divisions": "CC BY 4.0 (openadmindata.org)"}}
    for p in places.values():
        if p.get("osm_place"):
            summary["osm_place_kinds"][p["osm_place"]] = summary["osm_place_kinds"].get(p["osm_place"], 0) + 1
    json.dump(summary, open(os.path.join(od, f"{country}-summary.json"), "w"), indent=1)
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
