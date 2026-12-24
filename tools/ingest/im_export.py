"""Step 1 of the islam.museum ingest. Reads islam.museum's YAML records (exported from its main branch into the
reference folder) and writes the records about Egypt as JSON Lines in the work folder. Only English and Arabic
strings are kept. Nothing is changed in islam.museum.

  uv run --with pyyaml python tools/ingest/im_export.py <im-data folder> <egypt-records.jsonl> <out.jsonl>
"""
import json, os, sys
import yaml

try:
    from yaml import CSafeLoader as Loader
except ImportError:  # pragma: no cover
    from yaml import SafeLoader as Loader

LANGS = ("en", "ar")


def slim(v):
    """Language maps keep only English and Arabic."""
    if isinstance(v, dict):
        keys = set(v.keys())
        if keys and keys <= {"ar", "en", "fr", "es", "ur", "tr", "id"} and ("en" in keys or "ar" in keys):
            return {k: v[k] for k in LANGS if k in v}
        return {k: slim(x) for k, x in v.items()}
    if isinstance(v, list):
        return [slim(x) for x in v]
    if hasattr(v, "isoformat"):
        return v.isoformat()
    return v


def main():
    im_data, listing, out = sys.argv[1:4]
    wanted = {}
    for line in open(listing, encoding="utf8"):
        if line.strip():
            e = json.loads(line)
            wanted[e["id"]] = e
    n = missing = 0
    with open(out, "w", encoding="utf8") as f:
        for rid in sorted(wanted):
            cls, slug = rid.split("/", 1)
            p = os.path.join(im_data, "data", cls, slug + ".yaml")
            if not os.path.exists(p):
                missing += 1
                continue
            rec = yaml.load(open(p, encoding="utf8"), Loader=Loader)
            rec = slim(rec)
            rec["_strong"] = bool(wanted[rid].get("strong"))
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            n += 1
    print(f"written {n}; listed but not found {missing}")


if __name__ == "__main__":
    main()
