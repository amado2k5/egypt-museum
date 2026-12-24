"""Step 1 of the islam.museum ingest. Reads islam.museum's YAML records (exported from its main branch into the
reference folder) and writes the records about Egypt as JSON Lines in the work folder. Only English and Arabic
strings are kept. Nothing is changed in islam.museum. The records of schema/im-more.json are added to the list,
with the sources that they cite: the first list holds only records whose words name Egypt. A source that stands
only in the text of a record ({cite:...}) is added too: the page of the record names it.

  uv run --with pyyaml python tools/ingest/im_export.py <im-data folder> <egypt-records.jsonl> <out.jsonl>
"""
import json, os, re, sys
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


def load(im_data, rid):
    cls, slug = rid.split("/", 1)
    p = os.path.join(im_data, "data", cls, slug + ".yaml")
    return yaml.load(open(p, encoding="utf8"), Loader=Loader) if os.path.exists(p) else None


def cited(v):
    """The ids of the sources that a record cites, wherever they stand."""
    if isinstance(v, list):
        return [s for x in v for s in cited(x)]
    if not isinstance(v, dict):
        return []
    own = [s for s in v.get("sources") or [] if isinstance(s, str) and s.startswith("source/")]
    return own + [s for k, x in v.items() if k != "sources" for s in cited(x)]


def in_text(rec):
    """The sources that the English text of a record names in its own words: {cite:shadharat-dhahab p. 122}."""
    text = json.dumps([rec.get(k, {}).get("en", "") for k in ("summary", "description") if isinstance(rec.get(k), dict)])
    return ["source/" + s for s in re.findall(r"\{cite:([a-z0-9-]+)", text)]


def main():
    im_data, listing, out = sys.argv[1:4]
    wanted = {}
    for line in open(listing, encoding="utf8"):
        if line.strip():
            e = json.loads(line)
            wanted[e["id"]] = e
    more = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "schema", "im-more.json")
    for rid, label, _why in json.load(open(more, encoding="utf8"))["records"]:
        # The first list can hold it as a record that only another record names. This list makes it a record of its own.
        if wanted.get(rid, {}).get("strong"):
            continue
        rec = load(im_data, rid)
        if rec is None or rec.get("label", {}).get("en") != label or rec.get("status", {}).get("review") != "published":
            sys.exit(f"schema/im-more.json: {rid} is not a published record of islam.museum with the label {label!r}")
        wanted[rid] = {"id": rid, "strong": True}
        for s in cited(rec):
            wanted.setdefault(s, {"id": s, "strong": False})
    recs = {rid: load(im_data, rid) for rid in wanted}
    for rec in [r for r in recs.values() if r]:
        for s in in_text(rec):
            if s not in wanted:
                wanted[s] = {"id": s, "strong": False}
                recs[s] = load(im_data, s)
    n = missing = 0
    with open(out, "w", encoding="utf8") as f:
        for rid in sorted(wanted):
            rec = recs[rid]
            if rec is None:
                print("not found:", rid)
                missing += 1
                continue
            rec = slim(rec)
            rec["_strong"] = bool(wanted[rid].get("strong"))
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            n += 1
    print(f"written {n}; listed but not found {missing}")


if __name__ == "__main__":
    main()
