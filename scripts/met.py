"""Phase 1: The Met, Egyptian Art (departmentId 10), public-domain objects only (isPublicDomain == true, CC0).

  python3 scripts/met.py --limit 50     # pilot: the first 50 public-domain objects, in object-id order
  python3 scripts/met.py                # the whole department (ask first)

Saves met-open-access/metadata/{objectID}.json and met-open-access/images/{objectID}.jpg. The image is primaryImage,
or primaryImageSmall when the original is over 15 MB; which one was used goes into the manifest ("image_variant").
Objects that are not public domain are skipped and listed in met-open-access/not-public-domain.txt (no file saved).
Resumable: anything already in the manifest with the same size on disk is skipped.
"""
import argparse, json, os, sys, urllib.error
from concurrent.futures import ThreadPoolExecutor, as_completed
sys.path.insert(0, os.path.dirname(__file__))
from common import ROOT, RateLimiter, fetch, safe_url, load_manifest, already_have, write_file, record

API = "https://collectionapi.metmuseum.org/public/collection/v1"
LICENSE = "CC0 1.0 (The Met Open Access, isPublicDomain=true)"
MAX_ORIGINAL = 15 * 1024 * 1024
limiter = RateLimiter(15)


def head_size(url):
    import urllib.request
    limiter.wait()
    try:
        req = urllib.request.Request(safe_url(url), method="HEAD", headers={"User-Agent": "egypt-museum-raw-harvest/1.0"})
        with urllib.request.urlopen(req, timeout=30) as r:
            return int(r.headers.get("Content-Length") or 0)
    except Exception:
        return 0


def one(oid, done):
    meta_rel = f"met-open-access/metadata/{oid}.json"
    if already_have(done, meta_rel) and already_have(done, f"met-open-access/images/{oid}.jpg"):
        return "ok", oid, {"meta": "kept", "image": "kept"}   # finished earlier: no request at all
    data, url, _ = fetch(f"{API}/objects/{oid}", limiter)
    obj = json.loads(data)
    if not obj.get("isPublicDomain"):
        return "not_pd", oid, None
    out = {"meta": "kept"}
    if not already_have(done, meta_rel):
        write_file(meta_rel, json.dumps(obj, ensure_ascii=False, indent=1).encode())
        record("met", oid, meta_rel, f"{API}/objects/{oid}", LICENSE, {"kind": "metadata"})
        out["meta"] = "saved"
    big, small = obj.get("primaryImage") or "", obj.get("primaryImageSmall") or ""
    if not (big or small):
        out["image"] = "none"; return "ok", oid, out
    img_rel = f"met-open-access/images/{oid}.jpg"
    if already_have(done, img_rel):
        out["image"] = "kept"; return "ok", oid, out
    variant, src = "primaryImage", big
    if not big or head_size(big) > MAX_ORIGINAL:
        variant, src = "primaryImageSmall", small or big
    try:
        img, _, _ = fetch(src, limiter, timeout=180)
    except urllib.error.HTTPError as e:
        if variant == "primaryImage" and small:
            variant, src = "primaryImageSmall", small
            img, _, _ = fetch(src, limiter, timeout=180)
        else:
            out["image"] = f"error {e.code}"; return "ok", oid, out
    if variant == "primaryImage" and len(img) > MAX_ORIGINAL and small:
        variant, src = "primaryImageSmall", small
        img, _, _ = fetch(src, limiter, timeout=180)
    write_file(img_rel, img)
    record("met", oid, img_rel, src, LICENSE, {"kind": "image", "image_variant": variant})
    out["image"] = variant
    return "ok", oid, out


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--threads", type=int, default=4); a = ap.parse_args()
    ids_rel = "met-open-access/department-10-objectIDs.json"
    ids_path = os.path.join(ROOT, ids_rel)
    if not os.path.exists(ids_path):
        data, _, _ = fetch(f"{API}/objects?departmentIds=10", limiter)
        write_file(ids_rel, data)
    ids = json.load(open(ids_path))["objectIDs"]
    print(f"department 10 lists {len(ids)} objects")
    done = load_manifest()
    notpd_path = os.path.join(ROOT, "met-open-access/not-public-domain.txt")
    notpd = set(open(notpd_path).read().split()) if os.path.exists(notpd_path) else set()
    counts = {"public_domain": 0, "not_pd": 0, "errors": 0, "image": {}}
    errors = []
    todo = iter(i for i in ids if str(i) not in notpd)
    with ThreadPoolExecutor(a.threads) as pool:
        running = set()
        def submit():
            nxt = next(todo, None)
            if nxt is not None: running.add(pool.submit(one, nxt, done))
            return nxt is not None
        for _ in range(a.threads): submit()
        while running:
            f = next(as_completed(running)); running.discard(f)
            try:
                kind, oid, out = f.result()
                if kind == "not_pd":
                    counts["not_pd"] += 1
                    with open(notpd_path, "a") as fh: fh.write(f"{oid}\n")
                else:
                    counts["public_domain"] += 1
                    counts["image"][out["image"]] = counts["image"].get(out["image"], 0) + 1
            except Exception as e:
                counts["errors"] += 1; errors.append(str(e)[:200])
            if a.limit and counts["public_domain"] + len(running) >= a.limit:
                continue
            submit()
    print(json.dumps(counts, indent=1))
    for e in errors[:20]: print("ERROR", e)


if __name__ == "__main__":
    main()
