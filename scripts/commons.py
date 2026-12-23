"""Wikimedia Commons categories (open licences only): files under each category, walked to a set depth.

  python3 scripts/commons.py egypt                # every set in scripts/countries/<country>-commons.json
  python3 scripts/commons.py egypt <set-name>

Keeps files whose LicenseShortName is CC0, public domain, CC BY or CC BY-SA (any version); skips NC, ND and others.
images/commons/<set>/<pageid>.<ext> (the original if 30 MB or less, else a 3000 px rendition) and <pageid>.json
(title, URL, licence, author, credit, description). Resumable through the manifest.
"""
import json, os, re, sys, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
from common import RateLimiter, fetch, load_manifest, already_have, write_file, record

API = "https://commons.wikimedia.org/w/api.php"
L = RateLimiter(1)
# Founder approved naming the museum to Wikimedia (23 Dec 2026); used for Wikimedia requests only.
WM_UA = "islam-museum-egypt-groundwork/1.0 (https://islam.museum; open-access research archive) python-urllib"
OK = re.compile(r"^(cc0|cc-?zero|public domain|pd\b|pd-|no restrictions|cc by(-sa)? ?[0-9.]*( [a-z]+)?$|cc-by(-sa)?-[0-9.]+)", re.I)
BAD = re.compile(r"\b(nc|nd|non-?commercial|no ?derivs?|fair use)\b", re.I)


def api(**p):
    p["format"] = "json"
    d, _, _ = fetch(API, L, data=urllib.parse.urlencode(p).encode(), timeout=120, ua=WM_UA)
    return json.loads(d)


def members(cat, depth, cap):
    files, seen, todo = {}, set(), [(cat, 0)]
    while todo and len(files) < cap:
        c, d = todo.pop(0)
        if c in seen: continue
        seen.add(c); cont = {}
        while True:
            r = api(action="query", list="categorymembers", cmtitle=c, cmlimit="500", cmtype="file|subcat", **cont)
            for m in r["query"]["categorymembers"]:
                if m["ns"] == 6: files[m["pageid"]] = m["title"]
                elif m["ns"] == 14 and d < depth: todo.append((m["title"], d + 1))
            if "continue" not in r: break
            cont = r["continue"]
    return dict(list(files.items())[:cap]), len(seen)


def strip(html):
    return re.sub(r"<[^>]+>", "", html or "").strip()


def run(name, cat, depth, cap, done):
    files, ncat = members(cat, depth, cap)
    print(f"{name}: {len(files)} files in {ncat} categories", flush=True)
    ids = list(files)
    kept = skipped = saved = 0
    for i in range(0, len(ids), 50):
        r = api(action="query", pageids="|".join(map(str, ids[i:i + 50])), prop="imageinfo",
                iiprop="url|size|mime|extmetadata", iiurlwidth="3000")
        for pid, p in r["query"]["pages"].items():
            ii = (p.get("imageinfo") or [{}])[0]
            em = ii.get("extmetadata", {})
            lic = strip(em.get("LicenseShortName", {}).get("value"))
            if not ii.get("url") or not lic or BAD.search(lic) or not OK.search(lic):
                skipped += 1; continue
            ext = os.path.splitext(ii["url"])[1].lower() or ".jpg"
            big = ii.get("size", 0) > 30 * 1024 * 1024 or ext in (".tif", ".tiff", ".pdf", ".djvu")
            src = ii.get("thumburl") if big and ii.get("thumburl") else ii["url"]
            ext = os.path.splitext(urllib.parse.urlparse(src).path)[1].lower() or ext
            base = f"images/commons/{name}/{pid}"
            if already_have(done, base + ext): kept += 1; continue
            meta = {"title": p["title"], "pageid": pid, "file_url": ii["url"], "downloaded_url": src,
                    "description_url": ii.get("descriptionurl"), "license": lic,
                    "license_url": strip(em.get("LicenseUrl", {}).get("value")),
                    "artist": strip(em.get("Artist", {}).get("value")), "credit": strip(em.get("Credit", {}).get("value")),
                    "date": strip(em.get("DateTimeOriginal", {}).get("value")),
                    "description": strip(em.get("ImageDescription", {}).get("value"))[:4000],
                    "categories": strip(em.get("Categories", {}).get("value")), "set": name}
            try:
                img, _, _ = fetch(src, L, timeout=300, ua=WM_UA)
            except Exception as e:
                print("ERROR", p["title"], str(e)[:120], flush=True); continue
            write_file(base + ext, img)
            write_file(base + ".json", json.dumps(meta, ensure_ascii=False, indent=1).encode())
            record("wikimedia-commons", pid, base + ext, src, lic, {"kind": "image", "set": name, "title": p["title"],
                   "artist": meta["artist"][:200]})
            saved += 1
    print(json.dumps({"set": name, "saved": saved, "kept": kept, "skipped_licence": skipped}), flush=True)


if __name__ == "__main__":
    sets = json.load(open(os.path.join(os.path.dirname(__file__), "countries", f"{sys.argv[1]}-commons.json")))
    done = load_manifest()
    for name, cat, depth, cap in sets:
        if len(sys.argv) > 2 and name != sys.argv[2]: continue
        try: run(name, cat, depth, cap, done)
        except Exception as e: print("ERROR set", name, str(e)[:200], flush=True)
