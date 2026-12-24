#!/usr/bin/env python3
"""Fetch the readings of the royal names: the text fields of the pharaoh infoboxes, at the revisions in use.

tools/hiero/fetch-royal-names.py keeps the <hiero> strings of each infobox. The text beside them gives the name in
English letters, in the transliteration of the scholars, and in translation. This tool reads the same revisions
again and writes, for each parameter that holds a name, the wikitext before its first hieroglyphs to
tests/fixtures/hiero/wikipedia-royal-readings.jsonl, one per line:

    {"article": "Thutmose III", "revision": 1390958119, "parameter": "prenomen", "text": "…"}

The text of Wikipedia is under the Creative Commons Attribution-ShareAlike 4.0 licence; each line names its article
and revision. tools/ingest/lib/royal-readings.ts reads the lines.

Run:  uv run python tools/hiero/fetch-royal-readings.py
"""
from __future__ import annotations

import importlib.util
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("royal_names", HERE / "fetch-royal-names.py")
assert spec and spec.loader
names = importlib.util.module_from_spec(spec)
spec.loader.exec_module(names)

OUT = names.OUT.with_name("wikipedia-royal-readings.jsonl")
WANTED = ("horus", "nebty", "golden", "prenomen", "nomen")
FIRST_SIGNS = re.compile(r"<hiero|\{\{\s*[Ii]nfobox pharaoh/")


def main() -> int:
    revisions = sorted({json.loads(line)["revision"] for line in names.OUT.open(encoding="utf-8")})
    rows: list[dict] = []
    for offset in range(0, len(revisions), 50):
        batch = revisions[offset:offset + 50]
        data = names.api({
            "action": "query", "prop": "revisions", "rvprop": "ids|content", "rvslots": "main",
            "revids": "|".join(map(str, batch)),
        })
        for page in data["query"]["pages"]:
            for revision in page.get("revisions", []):
                box = names.infobox(revision["slots"]["main"]["content"])
                for name, value in names.parameters(box or "{{}}"):
                    text = " ".join(FIRST_SIGNS.split(value, maxsplit=1)[0].split())
                    if name in WANTED and text:
                        rows.append({"article": page["title"], "revision": revision["revid"], "parameter": name, "text": text})
        print(f"read {min(offset + 50, len(revisions))} of {len(revisions)}", file=sys.stderr)
    rows.sort(key=lambda row: (row["article"], WANTED.index(row["parameter"])))
    with OUT.open("w", encoding="utf-8") as out:
        for row in rows:
            out.write(json.dumps(row, ensure_ascii=False) + "\n")
    print(f"wrote {len(rows)} text fields of {len({r['article'] for r in rows})} articles to {OUT.relative_to(names.ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
