#!/usr/bin/env python3
"""Fetch the hieroglyphic royal names of the English Wikipedia's pharaoh infoboxes.

Reads, through the MediaWiki API, the wikitext of every article that uses Template:Infobox pharaoh, and writes
each <hiero> tag found inside the infobox to tests/fixtures/hiero/wikipedia-royal-names.jsonl, one per line:

    {"article": "Thutmose III", "revision": 1390958119, "timestamp": "2026-12-11T17:24:27Z",
     "parameter": "prenomen_hiero", "mdc": "ra-mn-xpr"}

The text of Wikipedia is under the Creative Commons Attribution-ShareAlike 4.0 licence. Each line names its
article and revision, which is the citation. The file is the corpus for the cost measurements of the
hieroglyph engine, for the choice of the "common signs" font subset, and for the name plates of the rulers
(tools/ingest/royal-names.ts). fetch-royal-readings.py takes the text beside the signs at the same revisions.

Run:  uv run python tools/hiero/fetch-royal-names.py
"""
from __future__ import annotations

import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "tests" / "fixtures" / "hiero" / "wikipedia-royal-names.jsonl"
API = "https://en.wikipedia.org/w/api.php"
USER_AGENT = "islam.museum research (https://islam.museum)"
TEMPLATE = "Template:Infobox pharaoh"
PAUSE = 1.0  # seconds between requests


def api(params: dict[str, str]) -> dict:
    query = urllib.parse.urlencode({**params, "format": "json", "formatversion": "2", "maxlag": "5"})
    request = urllib.request.Request(f"{API}?{query}", headers={"User-Agent": USER_AGENT})
    for attempt in range(5):
        with urllib.request.urlopen(request, timeout=60) as response:
            data = json.load(response)
        if "error" in data and data["error"].get("code") == "maxlag":
            time.sleep(5 * (attempt + 1))
            continue
        time.sleep(PAUSE)
        return data
    raise RuntimeError("the API stayed busy")


def pages_with_template() -> list[int]:
    ids: list[int] = []
    params = {"action": "query", "list": "embeddedin", "eititle": TEMPLATE, "einamespace": "0", "eilimit": "500"}
    while True:
        data = api(params)
        ids.extend(page["pageid"] for page in data["query"]["embeddedin"])
        if "continue" not in data:
            return ids
        params = {**params, **data["continue"]}


def infobox(wikitext: str) -> str | None:
    """The text of the first {{Infobox pharaoh …}} call, braces matched."""
    start = re.search(r"\{\{\s*[Ii]nfobox[ _]pharaoh", wikitext)
    if not start:
        return None
    depth = 0
    index = start.start()
    while index < len(wikitext) - 1:
        pair = wikitext[index:index + 2]
        if pair == "{{":
            depth += 1
            index += 2
        elif pair == "}}":
            depth -= 1
            index += 2
            if depth == 0:
                return wikitext[start.start():index]
        else:
            index += 1
    return None


def parameters(box: str) -> list[tuple[str, str]]:
    """The parameters of a template call, split at the bars that are not inside a link, a call or a tag."""
    body = box[2:-2]
    parts: list[str] = []
    depth = 0
    current: list[str] = []
    index = 0
    while index < len(body):
        pair = body[index:index + 2]
        if pair in ("{{", "[["):
            depth += 1
            current.append(pair)
            index += 2
        elif pair in ("}}", "]]"):
            depth -= 1
            current.append(pair)
            index += 2
        elif body.startswith("<hiero>", index):
            close = body.find("</hiero>", index)
            close = len(body) if close < 0 else close + len("</hiero>")
            current.append(body[index:close])
            index = close
        elif body[index] == "|" and depth == 0:
            parts.append("".join(current))
            current = []
            index += 1
        else:
            current.append(body[index])
            index += 1
    parts.append("".join(current))
    out: list[tuple[str, str]] = []
    for part in parts[1:]:
        name, _, value = part.partition("=")
        out.append((name.strip(), value))
    return out


def main() -> int:
    ids = pages_with_template()
    print(f"{len(ids)} articles use {TEMPLATE}", file=sys.stderr)
    rows: list[dict] = []
    for offset in range(0, len(ids), 50):
        batch = ids[offset:offset + 50]
        data = api({
            "action": "query", "prop": "revisions", "rvprop": "ids|timestamp|content", "rvslots": "main",
            "pageids": "|".join(str(i) for i in batch),
        })
        for page in data["query"]["pages"]:
            if "revisions" not in page:
                continue
            revision = page["revisions"][0]
            box = infobox(revision["slots"]["main"]["content"])
            if not box:
                continue
            for name, value in parameters(box):
                for mdc in re.findall(r"<hiero>(.*?)</hiero>", value, flags=re.S):
                    rows.append({
                        "article": page["title"], "revision": revision["revid"], "timestamp": revision["timestamp"],
                        "parameter": name, "mdc": " ".join(mdc.split()),
                    })
        print(f"read {min(offset + 50, len(ids))} of {len(ids)}", file=sys.stderr)
    rows.sort(key=lambda row: (row["article"], row["parameter"], row["mdc"]))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8") as out:
        for row in rows:
            out.write(json.dumps(row, ensure_ascii=False) + "\n")
    articles = len({row["article"] for row in rows})
    print(f"wrote {len(rows)} names from {articles} articles to {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
