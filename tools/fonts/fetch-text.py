#!/usr/bin/env python3
"""Fetch the text typefaces into site/fonts/src/ (a folder that git ignores).

Each file is pinned to one commit of the Google Fonts repository and to one SHA-256. A file that is present with
the right hash is not fetched again. A file with a wrong hash is deleted and the run fails.

Run:    uv run python tools/fonts/fetch-text.py
Repin:  uv run python tools/fonts/fetch-text.py --print-hashes   (change COMMIT first, then copy the hashes)

All four families are under the SIL Open Font License 1.1 (the OFL.txt of each is fetched with it):
- Gentium Book Plus, by SIL International: reading text and headings.
- Noto Sans, by Google: interface, labels and data.
- Amiri, by Khaled Hosny: Arabic names. A revival of the typeface of the Bulaq Press in Cairo.
- Noto Sans Coptic, by Google: Coptic.
"""
from __future__ import annotations

import hashlib
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEST = ROOT / "site" / "fonts" / "src"
USER_AGENT = "islam.museum research (https://islam.museum)"
REPO = "google/fonts"
COMMIT = "ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9"

# (local name, path in the repository, SHA-256)
FILES: list[tuple[str, str, str]] = [
    ("GentiumBookPlus-Regular.ttf", "ofl/gentiumbookplus/GentiumBookPlus-Regular.ttf", "fe7b64eeacc430fcf46836a6f0dfe00d2c5a15483ed36692a2a185cb23ec2a5c"),
    ("GentiumBookPlus-Italic.ttf", "ofl/gentiumbookplus/GentiumBookPlus-Italic.ttf", "7a0ab4bd78701fa46d325e362654c41a47e2a0a5cb4a3eebc94dce89c2ee7df1"),
    ("GentiumBookPlus-Bold.ttf", "ofl/gentiumbookplus/GentiumBookPlus-Bold.ttf", "b39c3fb12e2e15e2336f2ec6d051c778618ec25f7360bc4765bfe755b408c011"),
    ("OFL-GentiumBookPlus.txt", "ofl/gentiumbookplus/OFL.txt", "c309a440be606e283ccacc746662d714b9c5b5a7a0a10dd2514b90206b55ddfe"),
    ("NotoSans-VF.ttf", "ofl/notosans/NotoSans[wdth,wght].ttf", "bfb7bb691513f12e734dc346c03a03f784912432d7e3fa8e56efcf906fe86b3d"),
    ("OFL-NotoSans.txt", "ofl/notosans/OFL.txt", "cee9892f9f0cc8fe882c9e9537ee6a89621d86ee7ceaf70b02e2b2b1c25c061a"),
    ("Amiri-Regular.ttf", "ofl/amiri/Amiri-Regular.ttf", "ab391c4147d054c48976e98322ad0eefe1427aa0e0502a12a4c75d80a70cfcd7"),
    ("OFL-Amiri.txt", "ofl/amiri/OFL.txt", "72de68e5954f4fdd24702292ef5a32f003ca960ec9330dc86e5eefb5dffb9b22"),
    ("NotoSansCoptic-Regular.ttf", "ofl/notosanscoptic/NotoSansCoptic-Regular.ttf", "51990af1bb0df7be8bfe98fda97769cecfa36eee15381e5504df400276abd735"),
    ("OFL-NotoSansCoptic.txt", "ofl/notosanscoptic/OFL.txt", "322570ceef6e9935b2422470682e42481903eb444fc416455c32c2c3c888c78c"),
]


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    print_hashes = "--print-hashes" in sys.argv
    DEST.mkdir(parents=True, exist_ok=True)
    failed = False
    for name, path, want in FILES:
        dest = DEST / name
        if dest.exists() and not print_hashes and sha256(dest) == want:
            continue
        url = f"https://raw.githubusercontent.com/{REPO}/{COMMIT}/{urllib.parse.quote(path)}"
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=120) as res:
            data = res.read()
        got = hashlib.sha256(data).hexdigest()
        if print_hashes:
            print(f'{name}\t{got}')
        elif got != want:
            print(f"WRONG HASH {name}: expected {want}, got {got}", file=sys.stderr)
            failed = True
            continue
        dest.write_bytes(data)
        time.sleep(0.5)
    if failed:
        return 1
    if not print_hashes:
        print(f"{len(FILES)} files in {DEST.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
