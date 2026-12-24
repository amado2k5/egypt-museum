#!/usr/bin/env python3
"""Write the outlines that the SVG fallback draws: site/lib/hiero/outlines.json.

The file holds an SVG path for each sign that is named on the command line (code points in hexadecimal).
The paths are in font units with y upward, as in the font; site/lib/hiero/svg.ts turns them.
`node tools/hiero/fallback-signs.ts` prints the signs that the fallback needs:

    uv run --with fonttools --with brotli python tools/hiero/outlines.py $(node tools/hiero/fallback-signs.ts)

Source: NewGardiner by Mark-Jan Nederhof, SIL Open Font License 1.1 (site/fonts/src/NewGardiner.ttf).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[2]
FONT = ROOT / "site" / "fonts" / "src" / "NewGardiner.ttf"
OUT = ROOT / "site" / "lib" / "hiero" / "outlines.json"


def main() -> int:
    show = "--print" in sys.argv  # prints the outlines and leaves the file as it is (tools/hiero/mark.ts)
    wanted = sorted({int(arg, 16) for arg in sys.argv[1:] if arg != "--print"})
    # The full font is not in git. Its parts, which the site serves, are, and they hold the same outlines.
    files = [FONT] if FONT.exists() else sorted((ROOT / "site" / "fonts" / "hiero").glob("*.woff2"))
    fonts = [TTFont(file) for file in files]
    paths: dict[str, str] = {}
    missing: list[str] = []
    for code_point in wanted:
        font = next((f for f in fonts if code_point in f.getBestCmap()), None)
        if font is None:
            missing.append(f"U+{code_point:X}")
            continue
        name = font.getBestCmap()[code_point]
        glyph_set = font.getGlyphSet()
        pen = SVGPathPen(glyph_set, ntos=lambda value: str(round(value)))
        glyph_set[name].draw(pen)
        paths[f"{code_point:X}"] = pen.getCommands()
    out = {
        "about": "Made by tools/hiero/outlines.py from NewGardiner (SIL Open Font License 1.1). Do not edit by hand.",
        "unitsPerEm": fonts[0]["head"].unitsPerEm,
        "paths": paths,
    }
    if show:
        print(json.dumps(out, ensure_ascii=False))
        return 1 if missing else 0
    text = json.dumps(out, ensure_ascii=False, separators=(",", ":")).replace('","', '",\n"')
    OUT.write_text(text + "\n", encoding="utf-8")
    print(f"wrote {len(paths)} outlines to {OUT.relative_to(ROOT)} ({OUT.stat().st_size} bytes)")
    if missing:
        print(f"the font has no glyph for: {' '.join(missing)}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
