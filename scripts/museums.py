"""More open museum collections, filtered to the country (CC0 records and images only).

  python3 scripts/museums.py egypt aic       # Art Institute of Chicago: place_of_origin = country, is_public_domain
  python3 scripts/museums.py egypt walters   # The Walters Art Museum open data (CC0): culture/period/dynasty words

museums/<museum>/metadata/<id>.json and museums/<museum>/images/<id>[-n].jpg. Resumable through the manifest.
"""
import csv, json, os, sys, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
from common import ROOT, RateLimiter, fetch, load_manifest, already_have, write_file, record

country, museum = sys.argv[1], sys.argv[2]
cfg = json.load(open(os.path.join(os.path.dirname(__file__), "countries", f"{country}.json")))
done = load_manifest()
limiter = RateLimiter(3)
n_meta = n_img = n_err = 0


def save_meta(src, oid, rel, url, lic, obj):
    global n_meta
    if already_have(done, rel): return
    write_file(rel, json.dumps(obj, ensure_ascii=False, indent=1).encode())
    record(src, oid, rel, url, lic, {"kind": "metadata"}); n_meta += 1


def save_img(src, oid, rel, urls, lic):
    global n_img, n_err
    if already_have(done, rel): return
    for u in urls:
        try:
            data, _, _ = fetch(u, limiter, timeout=180)
            write_file(rel, data); record(src, oid, rel, u, lic, {"kind": "image"}); n_img += 1; return
        except Exception as e:
            err = str(e)[:120]
    n_err += 1; print("ERROR image", oid, err, flush=True)


if museum == "aic":
    LIC = "CC0 1.0 (Art Institute of Chicago, is_public_domain=true)"
    place = cfg["wikidata"].get("place_name", country.capitalize())
    fields = "id,title,is_public_domain,image_id,alt_image_ids,place_of_origin,date_display,department_title,artist_display,medium_display,credit_line,api_link"
    page = 1
    while True:
        q = {"query": {"bool": {"must": [{"term": {"place_of_origin.keyword": place}}, {"term": {"is_public_domain": True}}]}},
             "limit": 100, "page": page, "fields": "*"}
        data, _, _ = fetch("https://api.artic.edu/api/v1/artworks/search", limiter, data=json.dumps(q).encode(),
                           accept="application/json", content_type="application/json")
        d = json.loads(data)
        if page == 1: print("AIC public-domain records from", place, d["pagination"]["total"], flush=True)
        for o in d["data"]:
            oid = o["id"]
            save_meta("aic", oid, f"museums/aic/metadata/{oid}.json", o["api_link"], LIC, o)
            for k, img in enumerate([o.get("image_id")] + (o.get("alt_image_ids") or [])):
                if not img or os.environ.get("AIC_IMAGES") != "1": continue   # artic.edu IIIF answers 403 to scripts
                base = f"https://www.artic.edu/iiif/2/{img}/full"
                save_img("aic", oid, f"museums/aic/images/{oid}-{k}.jpg",
                         [f"{base}/1686,/0/default.jpg", f"{base}/843,/0/default.jpg"], LIC)
        if page >= d["pagination"]["total_pages"] or page * 100 >= 10000: break
        page += 1

elif museum == "walters":
    LIC = "CC0 1.0 (The Walters Art Museum open data)"
    base = "https://raw.githubusercontent.com/WaltersArtMuseum/api-thewalters-org/main/"
    for f in ("art.csv", "media.csv"):
        rel = f"museums/walters/{f}"
        if not already_have(done, rel):
            data, _, _ = fetch(base + f, limiter, timeout=300); write_file(rel, data)
            record("walters", f, rel, base + f, LIC, {"kind": "dump"})
    words = cfg["museum_filters"]["culture_words"]
    art = list(csv.DictReader(open(os.path.join(ROOT, "museums/walters/art.csv"), encoding="utf8")))
    pick = [a for a in art if any(w in " ".join([a.get("Culture") or "", a.get("Period") or "", a.get("Dynasty") or "",
                                                  a.get("Keywords") or ""]).lower() for w in words)]
    print("Walters records", len(art), "selected", len(pick), flush=True)
    media = {}
    for m in csv.DictReader(open(os.path.join(ROOT, "museums/walters/media.csv"), encoding="utf8")):
        media.setdefault(m["ObjectID"], []).append(m)
    for a in pick:
        oid = a["ObjectID"]
        save_meta("walters", oid, f"museums/walters/metadata/{oid}.json", a.get("ResourceURL") or base, LIC,
                  {"object": a, "media": media.get(oid, [])})
        for k, m in enumerate(sorted(media.get(oid, []), key=lambda m: int(m.get("Rank") or 99))):
            if m.get("MediaType") == "Image" and m.get("ImageURL") and os.environ.get("WALTERS_IMAGES") == "1":   # 403 after ~20 files
                save_img("walters", oid, f"museums/walters/images/{oid}-{k}.jpg", [m["ImageURL"]], LIC)

print(json.dumps({"museum": museum, "metadata_saved": n_meta, "images_saved": n_img, "image_errors": n_err}), flush=True)
