# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "numpy==2.5.3",
#   "shapely==2.2.0",
#   "pyshp==3.1.6",
# ]
# ///
"""Make the one drawing of the small locator maps: site/static/map-egypt.svg.

    uv run tools/maps/build_placemap.py --raw /Volumes/LaCie/egypt-museum-raw \
        --work /Volumes/egypt-build/out/maps-work --out site/static/map-egypt.svg

A page of the museum does not hold the drawing. It names it: <use href="/map-egypt.svg#egypt"/>, and it draws only
its own dot. So the outline is once on the site, and a page grows by a few hundred bytes.

What is in the file:

  #egypt          the land of the frame, Egypt, the lakes and the Nile (one group)
  #EG01 … #EG35   the 27 governorates, one shape each, by the id of the division

The colours are custom properties (--pm-land, --pm-egypt, …), which come from the page that uses the drawing, so the
map follows the theme. The value after the comma is the colour of the file when it is opened alone.

Sources: Natural Earth 1:10m (land, lakes, the Nile south of the border; public domain), schema/geo/nile.json
(OpenStreetMap, ODbL 1.0), schema/geo/governorates.json (geoBoundaries, CC BY 3.0 IGO). The frame and the scale are
here and in site/lib/placemap.ts; the test tests/placemap.test.ts compares the two.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import shapely
from shapely.geometry import LineString, MultiPolygon, Polygon, box, shape
from shapely.ops import unary_union

sys.path.insert(0, str(Path(__file__).resolve().parent))
import geodata  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
# The frame in degrees. It reaches south of the border to the forts of the Second Cataract (Uronarti, 21.53 north).
WEST, EAST, SOUTH, NORTH = 24.2, 37.4, 21.2, 32.0
# Units of the drawing for one degree. The longitude is shorter by the cosine of the middle latitude (26.6 north).
KX, KY = 44.7, 50.0
W, H = round((EAST - WEST) * KX), round((NORTH - SOUTH) * KY)
LIMIT = 40_000  # bytes


def to_units(geom):
    return shapely.transform(geom, lambda xy: (xy - [WEST, NORTH]) * [KX, -KY])


def parts(geom, least: float = 0.0) -> list[Polygon]:
    polys = [geom] if isinstance(geom, Polygon) else [g for g in getattr(geom, "geoms", []) if isinstance(g, Polygon)]
    return [p for p in polys if p.area >= least]


def number(v: float) -> str:
    return f"{v:.1f}".rstrip("0").rstrip(".").replace("-0.", "-.") if abs(v) >= 0.05 else "0"


def ring_path(coords, close: bool) -> str:
    """A path in relative steps with one decimal; the rounding error does not add up."""
    out, at = [], None
    for x, y in (coords[:-1] if close else coords):
        x, y = round(x, 1), round(y, 1)
        if at is None:
            out.append(f"M{number(x)} {number(y)}l")
        else:
            dx, dy = round(x - at[0], 1), round(y - at[1], 1)
            if dx == 0 and dy == 0:
                continue
            step = number(dx) + ("" if dy < 0 else " ") + number(dy)
            out.append(step if out[-1].endswith("l") or step.startswith("-") else " " + step)
        at = (x, y)
    return "".join(out) + ("z" if close else "")


def polygon_path(polys: list[Polygon], holes_from: float = 6.0) -> str:
    rings = []
    for p in sorted(polys, key=lambda p: -p.area):
        rings.append(ring_path(list(p.exterior.coords), True))
        rings.extend(ring_path(list(i.coords), True) for i in p.interiors if Polygon(i).area >= holes_from)
    return "".join(rings)


def main() -> None:
    args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    args.add_argument("--raw", type=Path, required=True)
    args.add_argument("--work", type=Path, required=True)
    args.add_argument("--out", type=Path, default=ROOT / "site" / "static" / "map-egypt.svg")
    a = args.parse_args()
    frame = box(WEST, SOUTH, EAST, NORTH)
    canvas = box(0, 0, W, H)
    folder = geodata.unpack_natural_earth(a.raw, a.work)

    # The land of the frame without the lines between the neighbours: the museum draws the border of Egypt only.
    countries = [g for _, g in geodata.read_shapes(folder, "ne_10m_admin_0_countries") if g.intersects(frame)]
    land = to_units(unary_union([shapely.make_valid(g).intersection(frame.buffer(1)) for g in countries]))
    land = shapely.make_valid(land.simplify(0.9)).intersection(canvas.buffer(3))
    outline = geodata.read_json(ROOT / "schema/geo/egypt-outline.json")["features"][0]
    egypt = to_units(shape(outline["geometry"])).simplify(0.7)
    lakes = []  # the lakes of Egypt; Lake Nasser goes on over the border
    for _, g in geodata.read_shapes(folder, "ne_10m_lakes"):
        if g.intersects(shape(outline["geometry"])):
            lakes += parts(to_units(shapely.make_valid(g).intersection(frame.buffer(.2))).simplify(0.5), 6)
    # The Nile: the line of the museum north of the border, and Natural Earth south of it.
    nile = [to_units(shape(f["geometry"])).simplify(0.6) for f in geodata.read_json(ROOT / "schema/geo/nile.json")["features"]]
    south = []
    for at, g in geodata.read_shapes(folder, "ne_10m_rivers_lake_centerlines"):
        if (at.get("name") or "") in ("Nile", "Lake Nasser") or "Nile" in str(at.get("name_en") or ""):
            cut = g.intersection(box(WEST, SOUTH - .2, EAST, 22.0))
            south += [to_units(x).simplify(0.6) for x in getattr(cut, "geoms", [cut]) if isinstance(x, LineString) and len(x.coords) > 1]
    river = "".join(ring_path(list(line.coords), False) for line in nile + south)

    govs = geodata.read_json(ROOT / "schema/geo/governorates.json")["features"]
    shapes = [to_units(shape(f["geometry"])) for f in govs]
    simple = shapely.coverage_simplify(shapes, 1.1, simplify_boundary=True)
    symbols = []
    for f, g in sorted(zip(govs, simple), key=lambda x: x[0]["properties"]["id"]):
        polys = parts(g)
        keep = [p for p in polys if p.area >= 3] or [max(polys, key=lambda p: p.area)]
        symbols.append(f'<path id="{f["properties"]["id"]}" d="{polygon_path(keep)}"/>')

    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}">
<!-- The locator map of egypt.islam.museum, made by tools/maps/build_placemap.py. Land, lakes and the outline: Natural Earth. Nile: © OpenStreetMap contributors, ODbL 1.0. Governorates: geoBoundaries (OCHA ROMENA/HDX, CAPMAS), CC BY 3.0 IGO. -->
<g id="egypt" stroke-linejoin="round" stroke-linecap="round">
<path fill="var(--pm-land,#e4d8bd)" d="{polygon_path(parts(land, 3))}"/>
<path fill="var(--pm-egypt,#fffaf0)" stroke="var(--pm-line,#7d6b45)" stroke-width="2" d="{polygon_path(parts(egypt))}"/>
<path fill="var(--pm-water,#c3d3dc)" d="{polygon_path(lakes, 3)}"/>
<path fill="none" stroke="var(--pm-nile,#24449c)" stroke-width="3" d="{river}"/>
</g>
<defs>
{chr(10).join(symbols)}
</defs>
</svg>
"""
    a.out.write_text(svg, encoding="utf-8")
    size = len(svg.encode())
    assert size <= LIMIT, f"{size} bytes; the limit is {LIMIT}"
    assert len(symbols) == 27, f"{len(symbols)} governorates"
    assert isinstance(shapely.make_valid(egypt), (Polygon, MultiPolygon))
    print(f"{a.out}: {size} bytes, frame {W} by {H} units; Egypt {len(egypt.exterior.coords)} points, "
          f"Nile {len(river)} characters, {len(lakes)} lakes, governorates {sum(map(len, symbols))} characters")


if __name__ == "__main__":
    main()
