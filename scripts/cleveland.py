"""Phase 2: Cleveland Museum of Art, department "Egyptian and Ancient Near Eastern Art", CC0 records only (cc0=1).

  python3 scripts/cleveland.py --images 50    # all CC0 metadata, plus the web image of the first 50 records
  python3 scripts/cleveland.py --images all   # every CC0 web image (ask first)

Metadata: cleveland-open-access/metadata/{id}.json (one record each, as the API returns it).
Images: cleveland-open-access/images/{id}.jpg, the "web" rendition (about 900 px), never the print or full TIFF.
Each record's own share_license_status must read CC0, or it is skipped. Resumable through the manifest.
The department also holds Near Eastern objects; the summary counts how many name Egypt in their culture.
"""
import argparse, json, os, sys, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
from common import ROOT, RateLimiter, fetch, load_manifest, already_have, write_file, record

API = "https://openaccess-api.clevelandart.org/api/artworks/"
DEPT = "Egyptian and Ancient Near Eastern Art"
LICENSE = "CC0 1.0 (Cleveland Museum of Art Open Access)"
limiter = RateLimiter(5)


def query(skip, limit=100):
    q = urllib.parse.urlencode({"department": DEPT, "cc0": 1, "skip": skip, "limit": limit})
    data, _, _ = fetch(f"{API}?{q}", limiter)
    return json.loads(data)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--images", default="50"); a = ap.parse_args()
    max_images = None if a.images == "all" else int(a.images)
    done = load_manifest()
    first = query(0, 1); total = first["info"]["total"]
    print(f"{DEPT}, cc0=1: {total} records")
    records, skip = [], 0
    while skip < total:
        page = query(skip); records += page["data"]; skip += 100
        if not page["data"]: break
    counts = {"records": len(records), "cc0": 0, "not_cc0": 0, "egypt_culture": 0, "with_web_image": 0,
              "meta_saved": 0, "images_saved": 0, "images_kept": 0, "errors": 0}
    errors, img_n = [], 0
    for r in records:
        rid = r["id"]
        if (r.get("share_license_status") or "").upper() != "CC0":
            counts["not_cc0"] += 1; continue
        counts["cc0"] += 1
        if any("egypt" in (c or "").lower() for c in (r.get("culture") or [])): counts["egypt_culture"] += 1
        meta_rel = f"cleveland-open-access/metadata/{rid}.json"
        if not already_have(done, meta_rel):
            write_file(meta_rel, json.dumps(r, ensure_ascii=False, indent=1).encode())
            record("cleveland", rid, meta_rel, f"{API}{rid}", LICENSE,
                   {"kind": "metadata", "accession_number": r.get("accession_number")})
            counts["meta_saved"] += 1
        web = ((r.get("images") or {}).get("web") or {}).get("url")
        if not web: continue
        counts["with_web_image"] += 1
        if max_images is not None and img_n >= max_images: continue
        img_n += 1
        img_rel = f"cleveland-open-access/images/{rid}.jpg"
        if already_have(done, img_rel):
            counts["images_kept"] += 1; continue
        try:
            img, _, _ = fetch(web, limiter, timeout=120)
            write_file(img_rel, img)
            record("cleveland", rid, img_rel, web, LICENSE,
                   {"kind": "image", "image_variant": "web", "accession_number": r.get("accession_number")})
            counts["images_saved"] += 1
        except Exception as e:
            counts["errors"] += 1; errors.append(f"{rid}: {str(e)[:160]}")
    print(json.dumps(counts, indent=1))
    for e in errors[:20]: print("ERROR", e)


if __name__ == "__main__":
    main()
