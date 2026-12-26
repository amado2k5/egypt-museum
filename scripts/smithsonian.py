"""Smithsonian Open Access (AWS open-data bucket, no key): records that mention the country, from chosen units.

  python3 scripts/smithsonian.py egypt               # metadata: museums/smithsonian/<unit>/records.jsonl
  python3 scripts/smithsonian.py egypt --images      # then CC0 images of those records (max 3000 px)

Only records whose metadata_usage.access is CC0 are kept. Units: fsg/nmaa (National Museum of Asian Art: Freer and
Sackler), nmnhanthro (anthropology), chndm (Cooper Hewitt), nmah (American History), sil (Libraries), eepa (Eliot
Elisofon photographic archives), naa (National Anthropological Archives), sia (Smithsonian Archives).
"""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(__file__))
from common import ROOT, RateLimiter, fetch, load_manifest, already_have, write_file, record

B = "https://smithsonian-open-access.s3-us-west-2.amazonaws.com/metadata/edan"
UNITS = ["fsg", "nmaa", "nmnhanthro", "chndm", "nmah", "sil", "eepa", "naa", "sia"]
LIC = "CC0 1.0 (Smithsonian Open Access, metadata_usage.access=CC0)"
L = RateLimiter(5)
country = sys.argv[1]
cfg = json.load(open(os.path.join(os.path.dirname(__file__), "countries", f"{country}.json")))
WORDS = re.compile(r"\b(" + "|".join(["egypt\\w*", "cairo", "alexandria", "coptic", "fatimid", "mamluk", "ayyubid",
                                       "tulunid", "ptolemaic", "pharaoh\\w*", "nubia\\w*", "giza", "luxor", "thebes",
                                       "aswan", "fayum", "memphis, egypt", "misr"]) + r")\b", re.I)
done = load_manifest()


def cc0(rec):
    return ((rec.get("content") or {}).get("descriptiveNonRepeating") or {}).get("metadata_usage", {}).get("access") == "CC0"


def interesting(rec):
    c = rec.get("content") or {}
    text = json.dumps([c.get("indexedStructured"), (c.get("descriptiveNonRepeating") or {}).get("title"),
                       c.get("freetext", {}).get("place"), c.get("freetext", {}).get("geoLocation"),
                       c.get("freetext", {}).get("culture") if isinstance(c.get("freetext"), dict) else None],
                      ensure_ascii=False)
    return bool(WORDS.search(text))


if "--images" not in sys.argv:
    for unit in UNITS:
        rel = f"museums/smithsonian/{unit}/records.jsonl"
        if already_have(done, rel): print("kept", rel); continue
        try:
            idx, _, _ = fetch(f"{B}/{unit}/index.txt", L)
        except Exception as e:
            print("no unit", unit, str(e)[:80]); continue
        keep, seen, bad = [], 0, 0
        for url in idx.decode().split():
            data, _, _ = fetch(url, L, timeout=600)
            for line in data.decode("utf8", "replace").splitlines():
                if not line.strip(): continue
                seen += 1
                try: r = json.loads(line)
                except ValueError: bad += 1; continue
                if not isinstance(r, dict): bad += 1; continue
                try: ok = cc0(r) and interesting(r)
                except (AttributeError, TypeError): bad += 1; continue
                if ok: keep.append(line)
        write_file(rel, ("\n".join(keep) + "\n").encode())
        record("smithsonian", unit, rel, f"{B}/{unit}/index.txt", LIC, {"kind": "metadata", "records": len(keep), "scanned": seen, "unreadable_lines": bad})
        print(f"{unit}: scanned {seen:,}, kept {len(keep):,}, unreadable {bad}", flush=True)
else:
    n = err = 0
    for unit in UNITS:
        p = os.path.join(ROOT, f"museums/smithsonian/{unit}/records.jsonl")
        if not os.path.exists(p): continue
        for line in open(p, encoding="utf8"):
            if not line.strip(): continue
            r = json.loads(line); rid = r.get("id")
            media = (((r.get("content") or {}).get("descriptiveNonRepeating") or {}).get("online_media") or {}).get("media") or []
            for k, m in enumerate(media):
                if m.get("type") != "Images" or (m.get("usage") or {}).get("access") != "CC0": continue
                url = m.get("content") or ""
                # The pictures stand at ids.si.edu, which is closed to robots: `fetch` refuses it (schema/closed-sites.json, D366).
                rel = f"museums/smithsonian/{unit}/images/{re.sub(r'[^A-Za-z0-9._-]', '_', rid)}-{k}.jpg"
                if already_have(done, rel): continue
                try:
                    img, _, _ = fetch(url, L, timeout=300)
                    write_file(rel, img); record("smithsonian", rid, rel, url, LIC, {"kind": "image"}); n += 1
                except Exception as e:
                    err += 1; print("ERROR", rid, str(e)[:100], flush=True)
    print(json.dumps({"images_saved": n, "errors": err}), flush=True)
