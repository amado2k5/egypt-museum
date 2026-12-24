#!/usr/bin/env python3
"""Subset the hieroglyphic font into small WOFF2 files and write the stylesheet for hieroglyphic text.

Reads   site/fonts/src/NewGardiner.ttf      (fetched by tools/fonts/fetch-hiero.py)
        tools/fonts/hiero-common.json       (made by tools/hiero/sign-frequency.ts)
Writes  site/fonts/hiero/hiero-<block>.<hash>.woff2   one file for each block of signs (committed)
        site/fonts/hiero/OFL-NewGardiner.txt          the licence of the font, beside the subsets
        site/fonts/hiero/SOURCE.md                    where the files come from and what was changed
        site/styles/hiero.css                         the @font-face rules and the layout classes

Blocks:
- "common": the signs that the royal names of the corpus use most. A typical name needs only this file.
- the other signs of the basic list (U+13000 to U+1342F) and the signs of Extended-A (U+13460 to U+143FF),
  cut in code point order into blocks of about the same compressed size.
Each block has a `unicode-range`, so a browser downloads only the blocks whose signs a page shows.

Changes to the font (all allowed by the SIL Open Font License 1.1):
- Only the glyphs of one block are kept; the layout tables and the hinting are dropped.
- Every sign gets a second glyph, its mirror image, and the feature `ss01` puts it in place of the sign. The
  layout uses it for a sign that faces the other way (`font-feature-settings: "ss01"`). The mirror image is a
  composite glyph, a few bytes long. A sign turned over by a CSS transform is drawn about one pixel from its
  place in WebKit; a glyph of the font is not.
- The ascent is set to one em and the descent and the line gap to zero in the hhea and OS/2 tables, so every
  browser puts the baseline at the same place: one em below the top of the line. The build-time layout
  (site/lib/hiero) depends on this.
- The family name is "Museum Hieroglyphs", because "NewGardiner" is a Reserved Font Name and a changed font
  must not carry it.

The `@font-face` rules have `font-display: block`, not `swap`: the place of each sign is computed for the glyphs
of this font. A fallback font shown while the subset loads would put its own glyphs at those places, which
draws groups that overlap, and it has no mirror glyphs for a line from right to left.

Run:  uv run --with fonttools --with brotli python tools/fonts/subset-hiero.py
"""
from __future__ import annotations

import hashlib
import io
import json
import subprocess
import sys
from pathlib import Path

from fontTools import subset
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphComponent

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "site" / "fonts" / "src" / "NewGardiner.ttf"
LICENCE = ROOT / "site" / "fonts" / "src" / "OFL-NewGardiner.txt"
COMMON = ROOT / "tools" / "fonts" / "hiero-common.json"
FONT_DIR = ROOT / "site" / "fonts" / "hiero"
CSS = ROOT / "site" / "styles" / "hiero.css"

FAMILY = "Museum Hieroglyphs"
# The stack: the subsets, then fonts that a system may have. The layout is measured for the first one.
STACK = f'"{FAMILY}","NewGardiner","Noto Sans Egyptian Hieroglyphs","Segoe UI Historic",serif'
COMMON_SIGNS = 200  # the number of most frequent signs in the "common" block
BASIC_TARGET = 24_000  # the aimed compressed size of a block of the basic list, in bytes
EXTENDED_TARGET = 34_000  # and of a block of Extended-A
COMPRESSION = 0.44  # WOFF2 size over glyf size, measured on this font; only used to cut the blocks
BASIC = range(0x13000, 0x13430)
EXTENDED = range(0x13460, 0x14400)


def unicode_range(code_points: list[int]) -> str:
    parts: list[str] = []
    start = previous = code_points[0]
    for cp in code_points[1:] + [None]:  # type: ignore[list-item]
        if cp is not None and cp == previous + 1:
            previous = cp
            continue
        parts.append(f"U+{start:X}" if start == previous else f"U+{start:X}-{previous:X}")
        if cp is not None:
            start = previous = cp
    return ",".join(parts)


def cut(code_points: list[int], weight: dict[int, int], target: int) -> list[list[int]]:
    blocks: list[list[int]] = []
    current: list[int] = []
    size = 0.0
    for cp in code_points:
        if current and size + weight[cp] * COMPRESSION > target:
            blocks.append(current)
            current, size = [], 0.0
        current.append(cp)
        size += weight[cp] * COMPRESSION
    if current:
        blocks.append(current)
    return blocks


def add_mirror_glyphs(font: TTFont) -> int:
    """Add the mirror image of every sign as a composite glyph, and the feature `ss01` that selects it."""
    glyf, hmtx = font["glyf"], font["hmtx"]
    pairs: list[tuple[str, str]] = []
    for code_point, name in sorted(font.getBestCmap().items()):
        if code_point not in BASIC and code_point not in EXTENDED:
            continue
        glyph = glyf[name]
        if glyph.numberOfContours == 0:
            continue
        part = GlyphComponent()
        part.glyphName = name
        part.flags = 0
        # x' = xMin + xMax - x: the ink box stays where it is.
        part.x, part.y = glyph.xMin + glyph.xMax, 0
        part.transform = [[-1.0, 0.0], [0.0, 1.0]]
        mirror = Glyph()
        mirror.numberOfContours = -1
        mirror.components = [part]
        glyf[f"{name}.m"] = mirror
        hmtx[f"{name}.m"] = hmtx[name]
        pairs.append((name, f"{name}.m"))
    # The glyph table added each new name to its own order as the glyph was set.
    font.setGlyphOrder(list(glyf.glyphOrder))
    rules = "".join(f"  sub {name} by {mirror_name};\n" for name, mirror_name in pairs)
    addOpenTypeFeaturesFromString(
        font,
        "languagesystem DFLT dflt;\nlanguagesystem egyp dflt;\n" f"feature ss01 {{\n{rules}}} ss01;\n",
    )
    return len(pairs)


def make_subset(code_points: list[int], version: str) -> bytes:
    options = subset.Options()
    options.layout_features = []
    options.hinting = False
    options.glyph_names = False
    options.notdef_outline = True
    options.name_IDs = [0, 13, 14]
    options.name_languages = [0x409]
    options.drop_tables += ["FFTM", "GSUB", "GPOS", "GDEF", "gasp", "cvt ", "fpgm", "prep"]
    font = TTFont(SOURCE, recalcTimestamp=False)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=code_points)
    subsetter.subset(font)
    add_mirror_glyphs(font)

    upm = font["head"].unitsPerEm
    hhea, os2 = font["hhea"], font["OS/2"]
    hhea.ascent, hhea.descent, hhea.lineGap = upm, 0, 0
    os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap = upm, 0, 0
    os2.usWinAscent, os2.usWinDescent = upm, 0
    os2.fsSelection |= 1 << 7  # USE_TYPO_METRICS

    name = font["name"]
    for name_id, text in (
        (1, FAMILY),
        (2, "Regular"),
        (3, f"{FAMILY}: a subset of NewGardiner {version}"),
        (4, f"{FAMILY} Regular"),
        (5, f"{version}; subset for egypt.islam.museum"),
        (6, FAMILY.replace(" ", "") + "-Regular"),
        (10, "A subset of the NewGardiner font by Mark-Jan Nederhof (https://github.com/nederhof/newgardiner), "
             "with the ascent set to one em and the descent to zero."),
    ):
        name.setName(text, name_id, 3, 1, 0x409)

    font.flavor = "woff2"
    buffer = io.BytesIO()
    font.save(buffer)
    return buffer.getvalue()


def main() -> int:
    source = TTFont(SOURCE)
    version = source["name"].getDebugName(5)
    cmap = source.getBestCmap()
    glyf = source["glyf"]
    weight = {cp: len(glyf[name].compile(glyf)) + 12 for cp, name in cmap.items() if cp in BASIC or cp in EXTENDED}

    ranked = [int(cp, 16) for cp, _ in json.loads(COMMON.read_text(encoding="utf-8"))["signs"]]
    common = sorted(cp for cp in ranked[:COMMON_SIGNS] if cp in weight)
    in_common = set(common)
    blocks: list[tuple[str, list[int]]] = [("common", common)]
    for label, block_range, target in (("basic", BASIC, BASIC_TARGET), ("extended", EXTENDED, EXTENDED_TARGET)):
        rest = [cp for cp in block_range if cp in weight and cp not in in_common]
        for part in cut(rest, weight, target):
            blocks.append((f"{part[0]:x}", part))
        print(f"{label}: {len(rest)} signs outside the common block")

    if FONT_DIR.exists():
        for old in FONT_DIR.glob("hiero-*.woff2"):
            old.unlink()
    FONT_DIR.mkdir(parents=True, exist_ok=True)
    faces: list[str] = []
    total = 0
    sizes: list[int] = []
    for label, code_points in blocks:
        data = make_subset(code_points, version)
        digest = hashlib.sha256(data).hexdigest()[:10]
        file_name = f"hiero-{label}.{digest}.woff2"
        (FONT_DIR / file_name).write_bytes(data)
        total += len(data)
        sizes.append(len(data))
        faces.append(
            f'@font-face{{font-family:"{FAMILY}";src:url(../fonts/hiero/{file_name}) format("woff2");'
            f"font-display:block;unicode-range:{unicode_range(code_points)}}}"
        )
        print(f"{file_name:44} {len(code_points):4} signs {len(data):7} bytes")

    # The licence of the font, word for word. Its line ends become Unix line ends, which `npm run check` asks for.
    licence = LICENCE.read_bytes().replace(b"\r\n", b"\n")
    (FONT_DIR / "OFL-NewGardiner.txt").write_bytes(licence)
    (FONT_DIR / "SOURCE.md").write_text(
        "# The hieroglyphic font files\n\n"
        f"The `hiero-*.woff2` files are subsets of **NewGardiner** ({version}) by Mark-Jan Nederhof,\n"
        "from <https://github.com/nederhof/newgardiner>, under the SIL Open Font License 1.1\n"
        "(`OFL-NewGardiner.txt` in this folder).\n\n"
        "`tools/fonts/subset-hiero.py` makes them. It changes four things, as the licence allows:\n\n"
        "- each file holds the glyphs of one block of signs only, without the layout tables and the hinting\n"
        "  of the original;\n"
        "- each sign has a second glyph, its mirror image, which the feature `ss01` selects;\n"
        "- the ascent is one em and the descent and the line gap are zero;\n"
        f'- the family name is "{FAMILY}", because "NewGardiner" is a Reserved Font Name.\n\n'
        "`OFL-NewGardiner.txt` is the licence file of the font, word for word, with Unix line ends.\n\n"
        "Do not edit the files by hand. Run `tools/fonts/fetch-hiero.py`, then the subset tool.\n",
        encoding="utf-8",
    )

    layout = subprocess.run(
        ["node", str(ROOT / "tools" / "hiero" / "layout-css.ts"), STACK],
        check=True, capture_output=True, text=True, cwd=ROOT,
    ).stdout
    header = (
        "/* Hieroglyphic text. Made by tools/fonts/subset-hiero.py; do not edit by hand.\n"
        f"   The font files are subsets of NewGardiner {version.replace('Version ', '')} by Mark-Jan Nederhof,"
        " SIL Open Font License 1.1\n"
        "   (site/fonts/hiero/OFL-NewGardiner.txt). */\n"
    )
    CSS.parent.mkdir(parents=True, exist_ok=True)
    CSS.write_text(header + "\n".join(faces) + "\n" + layout, encoding="utf-8")

    print(f"{len(blocks)} files, {total} bytes in all; largest {max(sizes)}, smallest {min(sizes)}")
    print(f"wrote {CSS.relative_to(ROOT)} ({CSS.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
