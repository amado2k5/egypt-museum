"""Wikimedia Commons categories (open licences only): files under each category, walked to a set depth.

  python3 scripts/commons.py egypt                # every set in scripts/countries/<country>-commons.json
  python3 scripts/commons.py egypt <set-name>
  python3 scripts/commons.py --titles <list.json> [--set <set-name>] [--offset N] [--limit N] [--pause SECONDS]
                                                  # the files of a list of titles, into the set "wikidata-leads"
                                                  # or, with --set, into another set ("hand-picked")

Keeps files whose LicenseShortName is CC0, public domain, CC BY or CC BY-SA (any version); skips NC, ND and others.
images/commons/<set>/<pageid>.<ext> (the original if 30 MB or less, else a 3000 px rendition) and <pageid>.json
(title, URL, licence, author, credit, description). Resumable through the manifest.

The list of --titles is a JSON list of file titles, or of objects with a "title" (tools/ingest/lead-titles.ts writes
it: the image statements of Wikidata for records that have no picture), or schema/pictures-waiting.json. This mode asks the API only, one request
a second, and it never retries: an error of the API, a refusal or a failed download other than "404 not found"
stops the run, and the next run goes on where this one stopped. The sidecar also keeps the titles that were asked
for ("asked"), because Commons answers for a renamed file under its new title. After a refusal (HTTP 429) wait an hour
and go on with --pause 5: one request in five seconds.
"""
import json, os, re, sys, urllib.error, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
from common import RateLimiter, fetch, load_manifest, already_have, write_file, record

API = "https://commons.wikimedia.org/w/api.php"
L = RateLimiter(1)
# Founder approved naming the museum to Wikimedia (23 Dec 2026); used for Wikimedia requests only.
WM_UA = "islam.museum research (https://islam.museum)"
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


def save_page(name, pid, p, done, asked=None, strict=False):
    """Keeps one file page of an API answer: the picture, its sidecar and its manifest line.
    Returns "saved", "kept" (it is there already), "skipped" (the licence does not allow it), "type" (not a
    picture; only asked for with strict) or "error". With strict nothing is tried twice and an error other than
    404 is raised to the caller."""
    ii = (p.get("imageinfo") or [{}])[0]
    em = ii.get("extmetadata", {})
    lic = strip(em.get("LicenseShortName", {}).get("value"))
    if not ii.get("url") or not lic or BAD.search(lic) or not OK.search(lic):
        return "skipped"
    if strict and not (ii.get("mime") or "").startswith(("image/jpeg", "image/png", "image/gif", "image/tiff", "image/webp")):
        return "type"
    ext = os.path.splitext(ii["url"])[1].lower() or ".jpg"
    big = ii.get("size", 0) > 30 * 1024 * 1024 or ext in (".tif", ".tiff", ".pdf", ".djvu")
    src = ii.get("thumburl") if big and ii.get("thumburl") else ii["url"]
    ext = os.path.splitext(urllib.parse.urlparse(src).path)[1].lower() or ext
    base = f"images/commons/{name}/{pid}"
    if already_have(done, base + ext): return "kept"
    meta = {"title": p["title"], "pageid": pid, "file_url": ii["url"], "downloaded_url": src,
            "description_url": ii.get("descriptionurl"), "license": lic,
            "license_url": strip(em.get("LicenseUrl", {}).get("value")),
            "artist": strip(em.get("Artist", {}).get("value")), "credit": strip(em.get("Credit", {}).get("value")),
            "date": strip(em.get("DateTimeOriginal", {}).get("value")),
            "description": strip(em.get("ImageDescription", {}).get("value"))[:4000],
            "categories": strip(em.get("Categories", {}).get("value")), "set": name}
    if asked: meta["asked"] = asked
    try:
        img, _, _ = fetch(src, L, timeout=300, ua=WM_UA, tries=1) if strict else fetch(src, L, timeout=300, ua=WM_UA)
    except Exception as e:
        if strict and not (isinstance(e, urllib.error.HTTPError) and e.code == 404): raise
        print("ERROR", p["title"], str(e)[:120], flush=True); return "error"
    write_file(base + ext, img)
    write_file(base + ".json", json.dumps(meta, ensure_ascii=False, indent=1).encode())
    record("wikimedia-commons", pid, base + ext, src, lic, {"kind": "image", "set": name, "title": p["title"],
           "artist": meta["artist"][:200]})
    return "saved"


LEADS = "wikidata-leads"


def run_titles(path, offset, limit, name=LEADS):
    """The files of a list of titles, into one set. Stops at the first error; see the head of the file."""
    asked_for = json.load(open(path, encoding="utf8"))
    if isinstance(asked_for, dict): asked_for = asked_for["chosen"]  # schema/pictures-waiting.json
    titles = [x["title"] if isinstance(x, dict) else x for x in asked_for]
    part = titles[offset:offset + limit] if limit else titles[offset:]
    done = load_manifest()
    n = {"set": name, "asked": len(part), "saved": 0, "kept": 0, "skipped_licence": 0, "not_a_picture": 0,
         "missing": 0, "not_found_404": 0}
    try:
        for i in range(0, len(part), 50):
            batch = part[i:i + 50]
            d, _, _ = fetch(API, L, data=urllib.parse.urlencode({
                "action": "query", "format": "json", "titles": "|".join(batch), "redirects": "1", "prop": "imageinfo",
                "iiprop": "url|size|mime|extmetadata", "iiurlwidth": "3000"}).encode(), timeout=120, ua=WM_UA, tries=1)
            r = json.loads(d)
            if "error" in r or "query" not in r:
                raise RuntimeError("the API answered with an error: " + json.dumps(r.get("error", r))[:300])
            # The API answers under the title in its own form, and under the new title of a renamed file.
            to = {}
            for step in ("normalized", "redirects"):
                for m in r["query"].get(step, []): to[m["from"]] = m["to"]
            asked = {}
            for t in batch:
                end = to.get(to.get(t, t), to.get(t, t))
                asked.setdefault(end, []).append(t)
            for pid, p in r["query"]["pages"].items():
                if int(pid) < 0 or "missing" in p or not p.get("imageinfo"):
                    n["missing"] += 1; print("MISSING", p.get("title"), flush=True); continue
                got = save_page(name, pid, p, done, asked=asked.get(p["title"], []), strict=True)
                key = {"saved": "saved", "kept": "kept", "skipped": "skipped_licence", "type": "not_a_picture",
                       "error": "not_found_404"}[got]
                n[key] += 1
            print(json.dumps({"done": offset + i + len(batch), **n}), flush=True)
    except Exception as e:
        print("STOPPED", type(e).__name__, str(e)[:300], flush=True)
        print(json.dumps({**n, "stopped": True}), flush=True)
        sys.exit(1)
    print(json.dumps(n), flush=True)


def run(name, cat, depth, cap, done):
    files, ncat = members(cat, depth, cap)
    print(f"{name}: {len(files)} files in {ncat} categories", flush=True)
    ids = list(files)
    kept = skipped = saved = 0
    for i in range(0, len(ids), 50):
        r = api(action="query", pageids="|".join(map(str, ids[i:i + 50])), prop="imageinfo",
                iiprop="url|size|mime|extmetadata", iiurlwidth="3000")
        for pid, p in r["query"]["pages"].items():
            got = save_page(name, pid, p, done)
            if got == "saved": saved += 1
            elif got == "kept": kept += 1
            elif got == "skipped": skipped += 1
    print(json.dumps({"set": name, "saved": saved, "kept": kept, "skipped_licence": skipped}), flush=True)


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--titles":
        # Without EGYPT_RAW common.py writes to its default drive, which is not the harvest that the museum reads.
        if not os.environ.get("EGYPT_RAW"):
            sys.exit("--titles: set EGYPT_RAW to the folder of the harvest first")
        opt = lambda k: int(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else 0
        name = sys.argv[sys.argv.index("--set") + 1] if "--set" in sys.argv else LEADS
        if not re.fullmatch(r"[a-z0-9-]+", name): sys.exit("--set: a name of small letters, digits and hyphens")
        if opt("--pause"): L.interval = float(opt("--pause"))
        run_titles(sys.argv[2], opt("--offset"), opt("--limit"), name)
        sys.exit(0)
    sets = json.load(open(os.path.join(os.path.dirname(__file__), "countries", f"{sys.argv[1]}-commons.json")))
    done = load_manifest()
    for name, cat, depth, cap in sets:
        if len(sys.argv) > 2 and name != sys.argv[2]: continue
        try: run(name, cat, depth, cap, done)
        except Exception as e: print("ERROR set", name, str(e)[:200], flush=True)
