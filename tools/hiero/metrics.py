#!/usr/bin/env python3
"""Measure the hieroglyphic font for the build-time layout.

Reads site/fonts/src/NewGardiner.ttf (fetched by tools/fonts/fetch-hiero.py) and writes
site/lib/hiero/metrics.json:

- "glyphs": for every hieroglyph of the font, the advance width and the ink box, in font units
  (`[advance, xMin, yMin, xMax, yMax]`, y grows upward from the baseline);
- "zones": for every hieroglyph that has free space inside its ink box, the empty rectangles where another
  sign can be inserted. The layout uses them for the insertion controls U+13432 to U+13435 and U+13439 to
  U+1343B. Keys: "ts" top start, "bs" bottom start, "te" top end, "be" bottom end, "t" top, "b" bottom,
  "m" middle. Each value is a list of one or two rectangles `[x0, y0, x1, y1]` in font units: the rectangle
  with the largest area, and the rectangle with the largest short side when that is another one.

The zones are found by drawing each glyph on a grid of 100 cells to the em and searching the empty cells:
- a corner zone is an empty rectangle that touches one corner of the ink box;
- "t" and "b" are an empty rectangle that touches the top or the bottom edge and neither side edge, or, where
  there is none, an empty rectangle in a pocket of the sign that opens upward or downward;
- "m" is an empty rectangle that the ink closes in on all sides.
Nothing is taken from another font or tool, so the zones fit the outlines of this font.

Run:  uv run --with fonttools --with pillow python tools/hiero/metrics.py
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
FONT = ROOT / "site" / "fonts" / "src" / "NewGardiner.ttf"
OUT = ROOT / "site" / "lib" / "hiero" / "metrics.json"

RANGES = (range(0x13000, 0x13430), range(0x13460, 0x14400))
CELLS = 100  # grid cells to the em
INK = 40  # a cell with coverage above this value (of 255) holds ink
MIN_SIDE = 16  # a zone is kept when its short side is at least this many cells (0.16 em)
MIN_AREA = 450  # and its area at least this many cells (0.045 square em)

Grid = list[list[bool]]
Rect = tuple[int, int, int, int]  # column0, row0, column1, row1 (rows count from the top; ends are exclusive)


def draw_glyph(font: ImageFont.FreeTypeFont, char: str, bounds: tuple[float, float, float, float], upm: int) -> Grid:
    """The cells of the ink box that hold ink. Row 0 is the top row."""
    scale = CELLS / upm
    x0, y0, x1, y1 = bounds
    columns = max(1, round((x1 - x0) * scale))
    rows = max(1, round((y1 - y0) * scale))
    image = Image.new("L", (columns + 8, rows + 8), 0)
    # Anchor "ls": the point is the left end of the baseline.
    ImageDraw.Draw(image).text((4 - x0 * scale, 4 + y1 * scale), char, font=font, fill=255, anchor="ls")
    pixels = image.load()
    return [[pixels[4 + c, 4 + r] > INK for c in range(columns)] for r in range(rows)]


def best(candidates: list[Rect]) -> list[Rect]:
    """The largest by area, then the largest by short side when it differs. Small rectangles are dropped."""
    def area(r: Rect) -> int:
        return (r[2] - r[0]) * (r[3] - r[1])

    def short(r: Rect) -> int:
        return min(r[2] - r[0], r[3] - r[1])

    good = [r for r in candidates if short(r) >= MIN_SIDE and area(r) >= MIN_AREA]
    if not good:
        return []
    by_area = max(good, key=lambda r: (area(r), short(r)))
    by_side = max(good, key=lambda r: (short(r), area(r)))
    return [by_area] if by_side == by_area else [by_area, by_side]


def corner_rectangles(grid: Grid, top: bool, start: bool) -> list[Rect]:
    """Every maximal empty rectangle that touches one corner of the ink box."""
    rows, columns = len(grid), len(grid[0])
    out: list[Rect] = []
    width = columns
    for depth in range(1, rows + 1):
        row = grid[depth - 1] if top else grid[rows - depth]
        cells = row if start else row[::-1]
        free = next((i for i, ink in enumerate(cells) if ink), columns)
        width = min(width, free)
        if width == 0:
            break
        c0, c1 = (0, width) if start else (columns - width, columns)
        r0, r1 = (0, depth) if top else (rows - depth, rows)
        out.append((c0, r0, c1, r1))
    return out


def edge_rectangles(grid: Grid, top: bool) -> list[Rect]:
    """Every maximal empty rectangle that touches the top (or bottom) edge and neither side edge."""
    rows, columns = len(grid), len(grid[0])
    ordered = grid if top else grid[::-1]
    out: list[Rect] = []
    for c0, r0, c1, r1 in largest_rectangles(ordered):
        if r0 != 0 or c0 == 0 or c1 == columns:
            continue
        out.append((c0, r0, c1, r1) if top else (c0, rows - r1, c1, rows - r0))
    return out


def pocket_rectangles(grid: Grid, top: bool) -> list[Rect]:
    """Maximal empty rectangles in a pocket that opens upward (or downward).

    A cell is in the pocket when it is empty and has ink to its left and to its right in its row, and ink
    below it (for a pocket that opens upward) or above it (downward) in its column. The embracing arms (D32)
    have such a pocket: the gap between the hands is too narrow for a rectangle that touches the edge.
    """
    rows, columns = len(grid), len(grid[0])
    blocked = [[True] * columns for _ in range(rows)]
    order = range(rows - 1, -1, -1) if top else range(rows)
    seen_ink = [False] * columns  # ink met so far in this column, from the closed side
    for r in order:
        first = next((c for c in range(columns) if grid[r][c]), None)
        last = next((c for c in range(columns - 1, -1, -1) if grid[r][c]), None)
        for c in range(columns):
            if grid[r][c]:
                seen_ink[c] = True
            elif first is not None and last is not None and first < c < last and seen_ink[c]:
                blocked[r][c] = False
    return largest_rectangles(blocked)


def outside(grid: Grid) -> Grid:
    """The empty cells that connect to the border of the ink box (4-neighbour flood)."""
    rows, columns = len(grid), len(grid[0])
    seen = [[False] * columns for _ in range(rows)]
    stack = [(r, c) for r in range(rows) for c in (0, columns - 1)] + [(r, c) for c in range(columns) for r in (0, rows - 1)]
    while stack:
        r, c = stack.pop()
        if r < 0 or c < 0 or r >= rows or c >= columns or seen[r][c] or grid[r][c]:
            continue
        seen[r][c] = True
        stack.extend(((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)))
    return seen


def largest_rectangles(blocked: Grid) -> list[Rect]:
    """The maximal rectangles of cells that are not blocked (histogram method, one candidate per column run)."""
    rows, columns = len(blocked), len(blocked[0])
    heights = [0] * columns
    out: list[Rect] = []
    for r in range(rows):
        for c in range(columns):
            heights[c] = 0 if blocked[r][c] else heights[c] + 1
        stack: list[int] = []
        for c in range(columns + 1):
            current = heights[c] if c < columns else 0
            while stack and heights[stack[-1]] >= current:
                height = heights[stack.pop()]
                left = stack[-1] + 1 if stack else 0
                if height:
                    out.append((left, r + 1 - height, c, r + 1))
            stack.append(c)
    return out


def zones_of(grid: Grid) -> dict[str, list[Rect]]:
    zones: dict[str, list[Rect]] = {}
    for key, top, start in (("ts", True, True), ("bs", False, True), ("te", True, False), ("be", False, False)):
        found = best(corner_rectangles(grid, top, start))
        if found:
            zones[key] = found
    for key, top in (("t", True), ("b", False)):
        found = best(edge_rectangles(grid, top)) or best(pocket_rectangles(grid, top))
        if found:
            zones[key] = found
    reach = outside(grid)
    enclosed = [[grid[r][c] or reach[r][c] for c in range(len(grid[0]))] for r in range(len(grid))]
    found = best(largest_rectangles(enclosed))
    if found:
        zones["m"] = found
    return zones


def main() -> int:
    data = FONT.read_bytes()
    font = TTFont(FONT)
    upm = font["head"].unitsPerEm
    cmap = font.getBestCmap()
    glyph_set = font.getGlyphSet()
    advance = font["hmtx"]
    drawer = ImageFont.truetype(str(FONT), size=CELLS)

    glyphs: dict[str, list[int]] = {}
    zones: dict[str, dict[str, list[list[int]]]] = {}
    for code_point in (cp for block in RANGES for cp in block):
        name = cmap.get(code_point)
        if name is None:
            continue
        pen = BoundsPen(glyph_set)
        glyph_set[name].draw(pen)
        if pen.bounds is None:
            continue
        x0, y0, x1, y1 = (round(v) for v in pen.bounds)
        key = f"{code_point:X}"
        glyphs[key] = [advance[name][0], x0, y0, x1, y1]
        grid = draw_glyph(drawer, chr(code_point), (x0, y0, x1, y1), upm)
        unit = upm / CELLS
        found = zones_of(grid)
        if found:
            # Cells to font units; rows count from the top of the ink box, font units from the baseline.
            zones[key] = {
                position: [[round(x0 + c0 * unit), round(y1 - r1 * unit), round(x0 + c1 * unit), round(y1 - r0 * unit)]
                           for c0, r0, c1, r1 in rects]
                for position, rects in found.items()
            }

    out = {
        "about": "Made by tools/hiero/metrics.py from NewGardiner. Do not edit by hand.",
        "font": {
            "family": font["name"].getDebugName(1),
            "version": font["name"].getDebugName(5),
            "sha256": hashlib.sha256(data).hexdigest(),
            "licence": "SIL Open Font License 1.1",
            "address": "https://github.com/nederhof/newgardiner",
            "unitsPerEm": upm,
        },
        "glyphs": glyphs,
        "zones": zones,
    }
    text = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    text = text.replace('],"', '],\n"').replace('},"', '},\n"').replace('{"1', '{\n"1', 2)
    OUT.write_text(text + "\n", encoding="utf-8")
    with_zone = {position: sum(1 for z in zones.values() if position in z) for position in ("ts", "bs", "te", "be", "t", "b", "m")}
    print(f"glyphs measured: {len(glyphs)}; glyphs with a zone: {len(zones)}; by position: {with_zone}")
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
