#!/usr/bin/env python3
"""Fetch the hieroglyphic font sources into site/fonts/src/ (a folder that git ignores).

Each file is pinned to one commit of its repository and to one SHA-256. A file that is present with the right
hash is not fetched again. A file with a wrong hash is deleted and the run fails.

Run:    uv run python tools/fonts/fetch-hiero.py
Repin:  uv run python tools/fonts/fetch-hiero.py --print-hashes   (prints the hashes of what the addresses serve;
        change COMMITS first, then copy the printed hashes into FILES)

Sources and licences:
- NewGardiner, by Mark-Jan Nederhof: https://github.com/nederhof/newgardiner (SIL Open Font License 1.1,
  `fonts/OFL.txt`). The plain font is the site's hieroglyphic font. The Omni variants are used only by the
  comparison test.
- Egyptian Text, by Microsoft: https://github.com/microsoft/font-tools, folder `EgyptianOpenType` (the font is
  under the SIL Open Font License 1.1, `EgyptianOpenType/font/LICENSE.txt`; the tools are under the MIT licence,
  `LICENSE`). The font is used only by the comparison test. `insertions.py` is read by `tools/hiero/metrics.py`
  as a list of the signs that take an insertion and at which corner.
"""
from __future__ import annotations

import hashlib
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEST = ROOT / "site" / "fonts" / "src"
USER_AGENT = "islam.museum research (https://islam.museum)"

COMMITS = {
    "nederhof/newgardiner": "ada0a764a520923ed05bc4a3198b043a0010661c",
    "microsoft/font-tools": "d06068439ff23fff99bfd058a5ab44a43183ecd9",
}

# (local name, repository, path in the repository, SHA-256)
FILES: list[tuple[str, str, str, str]] = [
    ("NewGardiner.ttf", "nederhof/newgardiner", "fonts/NewGardiner.ttf",
     "e2186003443ce85e05c985d476e3fea8c4d805b2367d1b6b1ab89a7c18d64c39"),
    ("NewGardinerOmni2d3.ttf", "nederhof/newgardiner", "fonts/NewGardinerOmni2d3.ttf",
     "f48081b5726ff24f15542dce9afbed70a833b01f171b0fa28b8b60e61fc9806f"),
    ("NewGardinerOmni2d4.ttf", "nederhof/newgardiner", "fonts/NewGardinerOmni2d4.ttf",
     "360528e3c216b9d75d73b531e5423370c5c28bf1c847eeb79f54ed0bb015dbf7"),
    ("NewGardinerOmni3.ttf", "nederhof/newgardiner", "fonts/NewGardinerOmni3.ttf",
     "629cb485f002cdfa38a8925d077aa470ea208ea3898624b9f8d9458b74ceef7a"),
    ("NewGardinerOmni4.ttf", "nederhof/newgardiner", "fonts/NewGardinerOmni4.ttf",
     "6ab8963eaa6219a3898005b721cffd72593009d46b713503e403449691fa72f7"),
    ("OFL-NewGardiner.txt", "nederhof/newgardiner", "fonts/OFL.txt",
     "6d247806a1267268b915dedf9e0e1513b6c82dae722093e87def5f324a06e0ac"),
    ("README-NewGardiner.md", "nederhof/newgardiner", "README.md",
     "e406cec92d1f345946a33837296392ce36cef9006677b2f21b3edaaa52c88e56"),
    ("EgyptianText.ttf", "microsoft/font-tools", "EgyptianOpenType/font/eot.ttf",
     "33aa615f2a44bea78392bd6cf2c1d94f61dae7ca54fc37287c564908191999e9"),
    ("OFL-EgyptianText.txt", "microsoft/font-tools", "EgyptianOpenType/font/LICENSE.txt",
     "77b7c2506d4efb22e09c8ccf10159f4956eab3ef7c007fef95de136bcf45300c"),
    ("MIT-font-tools.txt", "microsoft/font-tools", "LICENSE",
     "9906940f61b1f0b533fa7d99baf55178b2808fbe113ea51dfbfad8572ccd5f2b"),
    ("egyptian-text-insertions.py", "microsoft/font-tools", "EgyptianOpenType/insertions.py",
     "380883bd5acdc36817049cc22122f14262cc811ba47a6fceb2ba9227eca94c3a"),
]


def address(repository: str, path: str) -> str:
    return f"https://raw.githubusercontent.com/{repository}/{COMMITS[repository]}/{path}"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def fetch(url: str, target: Path) -> None:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    part = target.with_suffix(target.suffix + ".part")
    with urllib.request.urlopen(request, timeout=120) as response, part.open("wb") as out:
        while True:
            block = response.read(1 << 20)
            if not block:
                break
            out.write(block)
    part.replace(target)


def main() -> int:
    print_hashes = "--print-hashes" in sys.argv[1:]
    DEST.mkdir(parents=True, exist_ok=True)
    failed = 0
    for name, repository, path, want in FILES:
        target = DEST / name
        if target.exists() and want and sha256(target) == want:
            print(f"ok       {name}")
            continue
        url = address(repository, path)
        fetch(url, target)
        time.sleep(0.5)
        got = sha256(target)
        if print_hashes:
            print(f'    ("{name}", "{repository}", "{path}",\n     "{got}"),')
            continue
        if got != want:
            target.unlink()
            print(f"FAIL     {name}: SHA-256 is {got}, expected {want}; the file was deleted", file=sys.stderr)
            failed += 1
            continue
        print(f"fetched  {name} ({target.stat().st_size} bytes) from {url}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
