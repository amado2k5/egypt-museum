"""Wellcome Collection (no key): openly licensed images (PDM, CC0, CC BY, CC BY-SA) found by country words.

  python3 scripts/wellcome.py egypt

museums/wellcome/images/<id>.jpg (IIIF, 2000 px wide) and museums/wellcome/metadata/<id>.json. Licence per item.
"""
import json, os, sys, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
from common import RateLimiter, fetch, load_manifest, already_have, write_file, record

API = "https://api.wellcomecollection.org/catalogue/v2/images"
L = RateLimiter(3)
QUERIES = {"egypt": ["egypt", "egyptian", "cairo", "alexandria", "nile", "coptic", "mamluk", "fatimid", "pharaoh",
                     "pyramid", "luxor", "thebes", "giza", "aswan", "suez"]}[sys.argv[1]]
done = load_manifest()
seen, n, err = {}, 0, 0
for q in QUERIES:
    url = API + "?" + urllib.parse.urlencode({"query": q, "locations.license": "pdm,cc-0,cc-by,cc-by-sa",
                                              "pageSize": 100, "include": "source.contributors,source.subjects,source.genres"})
    while url:
        d = json.loads(fetch(url, L)[0])
        for im in d["results"]:
            seen.setdefault(im["id"], im)
        url = d.get("nextPage")
print("open images found", len(seen), flush=True)
for iid, im in seen.items():
    loc = next((l for l in im["locations"] if l.get("locationType", {}).get("id") == "iiif-image"), None)
    if not loc: continue
    lic = loc["license"]["id"]
    if lic not in ("pdm", "cc-0", "cc-by", "cc-by-sa"): continue
    rel = f"museums/wellcome/images/{iid}.jpg"
    if already_have(done, rel): continue
    meta_rel = f"museums/wellcome/metadata/{iid}.json"
    write_file(meta_rel, json.dumps(im, ensure_ascii=False, indent=1).encode())
    record("wellcome", iid, meta_rel, f"{API}/{iid}", "CC0 1.0 (Wellcome catalogue data)", {"kind": "metadata"})
    src = loc["url"].replace("/info.json", "/full/2000,/0/default.jpg")
    try:
        img, _, _ = fetch(src, L, timeout=300)
    except Exception:
        try:
            src = loc["url"].replace("/info.json", "/full/max/0/default.jpg"); img, _, _ = fetch(src, L, timeout=300)
        except Exception as e:
            err += 1; print("ERROR", iid, str(e)[:100], flush=True); continue
    write_file(rel, img)
    record("wellcome", iid, rel, src, loc["license"]["label"], {"kind": "image", "credit": loc.get("credit"),
           "title": (im.get("source") or {}).get("title")})
    n += 1
print(json.dumps({"images_saved": n, "errors": err}), flush=True)
