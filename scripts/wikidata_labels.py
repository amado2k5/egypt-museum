"""Labels of the Wikidata entities that the harvested Egypt entities point to but that are not in the dump:
types (instance of), occupations, positions, materials, countries and the like.

Reads two id lists made by tools/ingest/wikidata-compact.ts in the work folder (types.json, refs.json) and writes
wikidata/labels/part-NNNNN.jsonl.gz under ROOT: one compact line per entity
  {"q": "Q5", "en": "human", "ar": "إنسان", "den": "...", "P279": ["Q154954"], "P31": [...]}
Idempotent: ids already written are skipped. Licence of Wikidata data: CC0.

  EGYPT_RAW=/Volumes/LaCie/egypt-museum-raw EGYPT_WORK=/Volumes/egypt-build/out uv run python scripts/wikidata_labels.py
"""
import glob, gzip, json, os, sys, urllib.parse
from common import ROOT, RateLimiter, fetch, record, write_file

API = "https://www.wikidata.org/w/api.php"
LICENSE = "CC0 1.0 (Wikidata)"
WORK = os.environ.get("EGYPT_WORK", "/Volumes/egypt-build/out")
OUT = "wikidata/labels"
BATCH, PART = 50, 2000


def ids_of(obj):
    out = []
    for item in obj:
        v = item["v"] if isinstance(item, dict) and "v" in item else item
        if isinstance(v, str) and v.startswith("Q"): out.append(v)
    return out


def main():
    want = []
    for name in ("types.json", "refs.json"):
        want += list(json.load(open(os.path.join(WORK, "wd", name), encoding="utf8")).keys())
    have = set()
    parts = sorted(glob.glob(os.path.join(ROOT, OUT, "part-*.jsonl.gz")))
    for p in parts:
        with gzip.open(p, "rt", encoding="utf8") as f:
            for line in f: have.add(json.loads(line)["q"])
    todo = [q for q in dict.fromkeys(want) if q not in have]
    print(f"wanted {len(want)}, already have {len(have)}, to fetch {len(todo)}", flush=True)
    limiter = RateLimiter(1.5)
    n_part = len(parts)
    for start in range(0, len(todo), PART):
        chunk, lines = todo[start:start + PART], []
        for i in range(0, len(chunk), BATCH):
            batch = chunk[i:i + BATCH]
            q = urllib.parse.urlencode({"action": "wbgetentities", "ids": "|".join(batch), "format": "json",
                                        "props": "labels|descriptions|claims", "languages": "en|ar", "maxlag": "5"})
            body, _, _ = fetch(f"{API}?{q}", limiter)
            ents = json.loads(body).get("entities", {})
            for qid in batch:
                e = ents.get(qid) or {}
                if "missing" in e or not e: 
                    lines.append({"q": qid, "missing": True}); continue
                c = e.get("claims", {})
                def targets(p):
                    out = []
                    for cl in c.get(p, []):
                        dv = cl.get("mainsnak", {}).get("datavalue", {})
                        if dv.get("type") == "wikibase-entityid" and cl.get("rank") != "deprecated":
                            out.append(dv["value"]["id"])
                    return out
                line = {"q": e.get("id", qid), "en": e.get("labels", {}).get("en", {}).get("value"),
                        "ar": e.get("labels", {}).get("ar", {}).get("value"),
                        "den": e.get("descriptions", {}).get("en", {}).get("value"),
                        "P31": targets("P31"), "P279": targets("P279")}
                if e.get("id", qid) != qid: line["redirect_from"] = qid
                lines.append({k: v for k, v in line.items() if v not in (None, [], "")})
        rel = f"{OUT}/part-{n_part:05d}.jsonl.gz"
        write_file(rel, gzip.compress("".join(json.dumps(l, ensure_ascii=False) + "\n" for l in lines).encode("utf8")))
        record("wikidata", f"labels-part-{n_part:05d}", rel, f"{API}?action=wbgetentities", LICENSE,
               {"kind": "labels", "count": len(lines)})
        n_part += 1
        print(f"part {n_part}: {start + len(chunk)}/{len(todo)}", flush=True)


if __name__ == "__main__":
    sys.exit(main())
