"""Film and sound for the exhibit "Film, sound and shapes": single items of the Internet Archive and of Wikimedia
Commons, each named by hand in scripts/countries/egypt-film-sound.json after its page was read.

  EGYPT_RAW=/Volumes/LaCie/egypt-museum-raw python3 scripts/film_sound.py            everything on the list
  EGYPT_RAW=/Volumes/LaCie/egypt-museum-raw python3 scripts/film_sound.py commons    one archive, one kind (film, sound) or one item

Each entry is ["ia", item, file, kind] or ["commons", page id, "", kind], and kind is film or sound. The file goes to
<kind>/opus-1/<item or page id>.<ext>, and the page's own metadata goes beside it as .json, so that the claim of the
source about rights can be read again. The licence in the manifest is what the source states, not a judgement of ours:
the judgement is in schema/film-sound-shapes.json.
"""
import json, os, re, sys, time, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(__file__))
from common import ROOT, UA, RateLimiter, already_have, fetch, load_manifest, record, write_file

L = RateLimiter(0.7)
HERE = os.path.dirname(os.path.abspath(__file__))
plain = lambda s: re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", " ".join(s) if isinstance(s, list) else str(s or ""))).strip()


def stream(url, rel):
    path = os.path.join(ROOT, rel); os.makedirs(os.path.dirname(path), exist_ok=True)
    for t in range(5):
        try:
            L.wait()
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=300) as r, open(path + ".part", "wb") as out:
                while b := r.read(8 << 20): out.write(b)
            os.replace(path + ".part", path); return
        except Exception as e:
            print("retry", rel, str(e)[:90], flush=True); time.sleep(20 * (t + 1))
    raise RuntimeError("gave up " + url)


def archive(item, name):
    """(address of the file, metadata, licence as the item states it) of one item of the Internet Archive."""
    d = json.loads(fetch(f"https://archive.org/metadata/{item}", L)[0]); m = d["metadata"]
    if not any(f["name"] == name for f in d["files"]): raise ValueError(f"the item has no file {name}")
    lic = plain(m.get("licenseurl")) or plain(m.get("rights")) or "no licence stated on the item"
    return f"https://archive.org/download/{item}/{urllib.parse.quote(name)}", {"metadata": m, "file": name}, lic


def commons(page, _):
    q = urllib.parse.urlencode({"action": "query", "format": "json", "formatversion": 2, "maxlag": 5, "pageids": page,
                                "prop": "imageinfo|revisions", "iiprop": "url|size|sha1|extmetadata", "rvprop": "content|ids|timestamp", "rvslots": "main"})
    p = json.loads(fetch("https://commons.wikimedia.org/w/api.php?" + q, L)[0])["query"]["pages"][0]
    ii = p["imageinfo"][0]; x = ii["extmetadata"]
    lic = " ".join(plain(x.get(k, {}).get("value")) for k in ("LicenseShortName", "LicenseUrl")).strip()
    return ii["url"].split("?")[0], p, lic


if __name__ == "__main__":
    done = load_manifest()
    for src, item, name, kind in json.load(open(os.path.join(HERE, "countries", "egypt-film-sound.json"))):
        if sys.argv[1:] and not {src, kind, item} & set(sys.argv[1:]): continue
        ext = os.path.splitext(name)[1] if name else ""
        have = [k for k in done if k.startswith(f"{kind}/opus-1/{item}.") and not k.endswith(".json") and already_have(done, k)]
        if have: print("kept", have[0]); continue
        try:
            url, meta, lic = (archive if src == "ia" else commons)(item, name)
            ext = ext or os.path.splitext(urllib.parse.urlparse(url).path)[1]
            side, rel = f"{kind}/opus-1/{item}.json", f"{kind}/opus-1/{item}{ext}"
            source = "internet-archive" if src == "ia" else "wikimedia-commons"
            write_file(side, json.dumps(meta, ensure_ascii=False, indent=1).encode())
            record(source, item, side, url if src == "ia" else meta["imageinfo"][0]["descriptionurl"], lic, {"kind": "metadata", "set": "opus-1"})
            stream(url, rel)
            e = record(source, item, rel, url, lic, {"kind": kind, "set": "opus-1"})
            print("saved", rel, e["file_size_bytes"], lic, flush=True)
        except Exception as e:
            print("ERROR", item, str(e)[:200], flush=True)
