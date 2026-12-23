"""Zenodo records (no key): download every file of each listed record whose licence is open.

  python3 scripts/zenodo.py egypt        # records in scripts/countries/<country>-zenodo.txt ("<record id> <folder name>")

datasets/zenodo/<folder>/<file> plus _record.json (the record's metadata: title, creators, DOI, licence).
Licences accepted: CC0, CC BY, CC BY-SA (any version). Anything else is reported and skipped.
"""
import json, os, re, sys, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
from common import ROOT, UA, RateLimiter, fetch, load_manifest, already_have, write_file, record
import time, urllib.request


def stream(url, rel, tries=5):
    """Write a large file to disk in 8 MB pieces, never holding it in memory."""
    path = os.path.join(ROOT, rel); os.makedirs(os.path.dirname(path), exist_ok=True)
    for t in range(tries):
        try:
            L.wait()
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=600) as r, open(path + ".part", "wb") as out:
                while True:
                    b = r.read(8 << 20)
                    if not b: break
                    out.write(b)
            os.replace(path + ".part", path); return
        except Exception as e:
            print("retry", rel, str(e)[:80], flush=True); time.sleep(30 * (t + 1))
    raise RuntimeError("gave up " + url)

L = RateLimiter(0.8)   # Zenodo guest API: 60 requests a minute
OK = re.compile(r"^(cc0-1\.0|cc-by-[0-9.]+|cc-by-sa-[0-9.]+)$")
done = load_manifest()
lst = os.path.join(os.path.dirname(__file__), "countries", f"{sys.argv[1]}-zenodo.txt")
for line in open(lst):
    if not line.strip() or line.startswith("#"): continue
    rid, name = line.split()[:2]
    try:
        rec = json.loads(fetch(f"https://zenodo.org/api/records/{rid}", L)[0])
    except Exception as e:
        print("ERROR record", rid, str(e)[:100], flush=True); continue
    m = rec["metadata"]; lic = (m.get("license") or {}).get("id", "")
    if not OK.match(lic):
        print("SKIP licence", rid, name, lic, flush=True); continue
    base = f"datasets/zenodo/{name}"
    meta = {"record": rid, "doi": rec.get("doi"), "title": m.get("title"), "creators": [c.get("name") for c in m.get("creators", [])],
            "publication_date": m.get("publication_date"), "license": lic, "url": rec.get("links", {}).get("self_html"),
            "files": [{"key": f["key"], "size": f.get("size"), "checksum": f.get("checksum")} for f in rec.get("files", [])]}
    write_file(base + "/_record.json", json.dumps(meta, ensure_ascii=False, indent=1).encode())
    n = 0
    for f in rec.get("files", []):
        key = f["key"]; rel = f"{base}/{key.replace('/', '_')}"
        if already_have(done, rel): continue
        url = f["links"]["self"]
        try:
            if (f.get("size") or 0) > 300 * 1024 * 1024:
                stream(url, rel)
            else:
                data, _, _ = fetch(url, L, timeout=3600); write_file(rel, data)
        except Exception as e:
            print("ERROR file", rid, key, str(e)[:100], flush=True); continue
        record("zenodo", f"{rid}/{key}", rel, url, f"{lic} (Zenodo record {rid}, DOI {rec.get('doi')})",
               {"kind": "dataset-file", "title": m.get("title", "")[:200]})
        n += 1
    print(f"{name}: {n} files saved ({lic})", flush=True)
