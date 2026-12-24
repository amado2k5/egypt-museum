"""Step 1 of the places ingest. Reads the two place lists on the drive that are not plain JSON (the GeoNames
country file, a zip, and the Pleiades tables, CSV) and writes them as JSON Lines in the work folder. Nothing is
changed on the drive. The other inputs (the administrative divisions, the Wikidata lists, the joined gazetteer)
are JSON already and are read by `places.ts` itself.

  python3 -I tools/ingest/places_export.py <raw folder> <work folder>/places

Output:
  geonames.jsonl   every populated place (class P) and administrative unit (class A) of the country file
  pleiades.jsonl   every Pleiades place in the box around Egypt, with its ancient names
"""
import csv, gzip, io, json, os, re, sys, zipfile

csv.field_size_limit(1 << 30)
ARABIC = re.compile(r"[\u0600-\u06ff]")


def geonames(raw, out):
    n = 0
    rows = []
    with zipfile.ZipFile(os.path.join(raw, "places", "geonames", "EG.zip")) as z:
        for line in io.TextIOWrapper(z.open("EG.txt"), encoding="utf-8", newline="\n"):
            f = line.rstrip("\n").split("\t")
            if f[6] not in ("P", "A"):
                continue
            alt = [a for a in f[3].split(",") if a] if f[3] else []
            row = {"id": f[0], "name": f[1], "ascii": f[2], "ar": [a for a in alt if ARABIC.search(a)],
                   "alt": [a for a in alt if not ARABIC.search(a) and re.match(r"^[\u0000-\u024f\u1e00-\u1eff\u02b0-\u02ff]+$", a)],
                   "lat": float(f[4]), "lon": float(f[5]), "fc": f[6] + "." + f[7], "adm1": f[10], "adm2": f[11],
                   "pop": int(f[14] or 0), "mod": f[18]}
            if f[15]:
                row["elev"] = int(f[15])
            rows.append(row)
    rows.sort(key=lambda r: int(r["id"]))
    with open(out, "w", encoding="utf-8") as o:
        for r in rows:
            o.write(json.dumps(r, ensure_ascii=False, separators=(",", ":")) + "\n")
            n += 1
    return n


def pleiades(raw, out):
    folder = os.path.join(raw, "places", "pleiades")
    with open(os.path.join(folder, "egypt-bbox-places.csv"), encoding="utf-8", newline="") as f:
        places = {r["id"]: r for r in csv.DictReader(f)}
    names = {}
    with gzip.open(os.path.join(folder, "pleiades-names-latest.csv.gz"), "rt", encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            pid = r["pid"].rsplit("/", 1)[-1]
            if pid in places:
                names.setdefault(pid, []).append(r)

    def num(v):
        try:
            return int(float(v))
        except (TypeError, ValueError):
            return None

    n = 0
    with open(out, "w", encoding="utf-8") as o:
        for pid in sorted(places, key=int):
            p = places[pid]
            if not p["reprLat"] or not p["reprLong"]:
                continue
            row = {"id": pid, "title": p["title"].strip(), "desc": p["description"].strip(),
                   "types": [t.strip() for t in p["featureTypes"].split(",") if t.strip()],
                   "lat": float(p["reprLat"]), "lon": float(p["reprLong"]), "prec": p["locationPrecision"],
                   "min": num(p["minDate"]), "max": num(p["maxDate"]),
                   "periods": [k for k in p["timePeriodsKeys"].split(",") if k], "names": []}
            seen = set()
            for nm in sorted(names.get(pid, []), key=lambda x: (x["id"], x["uid"])):
                item = {"t": nm["nameAttested"].strip(), "tr": nm["nameTransliterated"].strip(),
                        "lang": nm["nameLanguage"].strip(), "min": num(nm["minDate"]), "max": num(nm["maxDate"])}
                key = (item["t"], item["tr"], item["lang"])
                if key in seen or not (item["t"] or item["tr"]):
                    continue
                seen.add(key)
                row["names"].append(item)
            o.write(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n")
            n += 1
    return n


def main():
    raw, out = sys.argv[1:3]
    os.makedirs(out, exist_ok=True)
    print("geonames rows", geonames(raw, os.path.join(out, "geonames.jsonl")))
    print("pleiades rows", pleiades(raw, os.path.join(out, "pleiades.jsonl")))


if __name__ == "__main__":
    main()
