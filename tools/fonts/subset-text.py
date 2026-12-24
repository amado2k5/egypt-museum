#!/usr/bin/env python3
"""Subset the text typefaces into site/fonts/text/ and write site/styles/fonts.css.

Run (after fetch-text.py):
    uv run --with 'fonttools[woff]' --with brotli python tools/fonts/subset-text.py

What it does:
1. Checks the coverage that docs/engineering/03-design-system.md promises: every letter of the test strings must
   be in the family that carries it. A missing letter stops the run.
2. Cuts each family into files by script (`unicode-range`), so a page downloads only the scripts it shows.
3. Names each file by the hash of its content, so it can be cached for a year.
4. Writes the @font-face rules, and for the two main families a fallback face with adjusted metrics, so the swap
   from the device's typeface to the museum's does not move the lines.

The output is committed. CI does not run this tool; it uses the committed files.
"""
from __future__ import annotations

import hashlib
import io
import json
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "site" / "fonts" / "src"
OUT = ROOT / "site" / "fonts" / "text"
CSS = ROOT / "site" / "styles" / "fonts.css"


def rng(*parts: str) -> list[int]:
    out: list[int] = []
    for p in parts:
        if "-" in p:
            a, b = p.split("-")
            out.extend(range(int(a, 16), int(b, 16) + 1))
        else:
            out.append(int(p, 16))
    return out


# The scripts. The ranges are also the `unicode-range` of each file.
RANGES: dict[str, list[str]] = {
    "latin": ["0020-007E", "00A0-00FF", "0131", "0152-0153", "02C6", "02DA", "02DC", "2010-2015", "2018-201A",
              "201C-201E", "2020-2022", "2026", "2030", "2032-2033", "2039-203A", "2044", "20AC", "2122", "2190-2193",
              "2212", "2215"],
    # Transliteration of Egyptian and Arabic, and the languages of Europe: Latin Extended-A, modifier letters
    # (the Arabic hamza and ayin signs), combining marks, Latin Extended Additional, and Latin Extended-D (the
    # Egyptological alef and ayin).
    "latin-ext": ["0100-017F", "02B0-02FF", "0300-036F", "1E00-1EFF", "A720-A7FF"],
    # Rarer letters: Latin Extended-B, IPA, Latin Extended-C.
    "latin-more": ["0180-024F", "0250-02AF", "2C60-2C7F"],
    "greek": ["0370-03FF", "1F00-1FFF"],
    "arabic": ["0600-06FF", "0750-077F", "08A0-08FF", "200C-200F", "FB50-FDFF", "FE70-FEFF"],
    "coptic": ["03E2-03EF", "2C80-2CFF", "102E0-102FF"],
}

# (family in CSS, source file, weight in CSS, style, subsets, axis limits for a variable font)
FACES = [
    ("Gentium Book Plus", "GentiumBookPlus-Regular.ttf", "400", "normal", ["latin", "latin-ext", "latin-more", "greek"], None),
    ("Gentium Book Plus", "GentiumBookPlus-Italic.ttf", "400", "italic", ["latin", "latin-ext", "greek"], None),
    ("Gentium Book Plus", "GentiumBookPlus-Bold.ttf", "700", "normal", ["latin", "latin-ext"], None),
    ("Noto Sans", "NotoSans-VF.ttf", "400 700", "normal", ["latin", "latin-ext", "latin-more"], {"wdth": 100, "wght": (400, 700)}),
    ("Amiri", "Amiri-Regular.ttf", "400", "normal", ["arabic"], None),
    ("Noto Sans Coptic", "NotoSansCoptic-Regular.ttf", "400", "normal", ["coptic"], None),
]

# Letters that each family must carry (docs/engineering/03-design-system.md, section 3).
TRANSLIT = "ḥḫẖšṯḏꜣꜥḳṣṭāīūḤḪH̱ŠṮḎꜢꜤʾʿ"
COVERAGE = {
    # The arrows of the compass are set in this family: Noto Sans has none.
    "GentiumBookPlus-Regular.ttf": TRANSLIT + "ἀάὰᾶἈῥῶΑΩαω" + "éèêëçñöüßøåŒœ–—‘’“”…←→↑↓›",
    "GentiumBookPlus-Italic.ttf": TRANSLIT + "ἀάὰᾶ",
    "GentiumBookPlus-Bold.ttf": TRANSLIT,
    "NotoSans-VF.ttf": TRANSLIT + "éèêëçñöüßøå–—‘’“”…›·×",
    "Amiri-Regular.ttf": "ابتثجحخدذرزسشصضطظعغفقكلمنهويءآأإؤئةى٠١٢٣٤٥٦٧٨٩،؛؟ًٌٍَُِّْ",
    "NotoSansCoptic-Regular.ttf": "ⲁⲃⲅⲇⲉⲍⲏⲑⲓⲕⲗⲙⲛⲝⲟⲡⲣⲥⲧⲩⲫⲭⲯⲱϣϥϧϩϫϭϯ",
}

# The device typefaces that stand in until a museum typeface has loaded, with the file used to measure them here.
FALLBACKS = {
    "Gentium Book Plus": ("Georgia", "/System/Library/Fonts/Supplemental/Georgia.ttf"),
    "Noto Sans": ("Arial", "/System/Library/Fonts/Supplemental/Arial.ttf"),
}
# Letter frequencies of English text, for the average width of a line of text.
FREQ = {" ": 18.0, "e": 10.2, "t": 7.5, "a": 6.5, "o": 6.2, "i": 5.7, "n": 5.7, "s": 5.3, "r": 5.0, "h": 5.0,
        "l": 3.3, "d": 3.3, "u": 2.3, "c": 2.2, "m": 2.0, "f": 2.0, "w": 1.7, "g": 1.6, "p": 1.5, "y": 1.4,
        "b": 1.3, "v": 0.8, "k": 0.6}


def avg_width(font: TTFont) -> float:
    cmap = font.getBestCmap()
    hmtx = font["hmtx"]
    upm = font["head"].unitsPerEm
    total = sum(FREQ.values())
    return sum(hmtx[cmap[ord(ch)]][0] * w for ch, w in FREQ.items()) / total / upm


def check_coverage() -> None:
    missing: list[str] = []
    for name, text in COVERAGE.items():
        cmap = TTFont(SRC / name).getBestCmap()
        gone = sorted({ch for ch in text if ord(ch) not in cmap and ch not in "\u0331"})
        # H̱ is H with a combining macron below (U+0331).
        if "\u0331" in text and 0x0331 not in cmap:
            gone.append("U+0331")
        if gone:
            missing.append(f"{name}: {' '.join(gone)}")
    if missing:
        print("COVERAGE FAILED\n" + "\n".join(missing), file=sys.stderr)
        sys.exit(1)


def cut(path: Path, codepoints: list[int], limits: dict | None, keep_all: bool = False) -> tuple[bytes, list[int]]:
    # recalcTimestamp=False: the same input gives the same bytes, so a file name changes only with its content.
    font = TTFont(path, recalcTimestamp=False)
    if limits:
        # Save and read the narrowed font again: the subsetter needs the variation data in its final form.
        narrowed = io.BytesIO()
        instancer.instantiateVariableFont(font, limits).save(narrowed)
        narrowed.seek(0)
        font = TTFont(narrowed, recalcTimestamp=False)
    have = sorted(set(codepoints) & set(font.getBestCmap()))
    options = subset.Options()
    options.flavor = "woff2"
    # Latin, Greek and Coptic keep the features that text needs; the stylistic sets and character variants of
    # Gentium are not used by the museum and are most of its size. Arabic keeps every feature: it needs them to join.
    options.layout_features = ["*"] if keep_all else ["ccmp", "locl", "mark", "mkmk", "kern", "liga", "clig", "calt", "rlig", "smcp", "c2sc", "frac", "sups"]
    options.name_IDs = [1, 2, 3, 4, 5, 6, 13, 14]
    options.notdef_outline = True
    options.desubroutinize = True
    options.drop_tables += ["DSIG", "FFTM"]
    sub = subset.Subsetter(options)
    sub.populate(unicodes=have)
    sub.subset(font)
    buf = io.BytesIO()
    font.flavor = "woff2"
    font.save(buf)
    return buf.getvalue(), have


def css_range(have: list[int]) -> str:
    """The code points that the file really holds, as CSS ranges."""
    out: list[str] = []
    start = prev = have[0]
    for cp in have[1:] + [None]:  # type: ignore[list-item]
        if cp is not None and cp == prev + 1:
            prev = cp
            continue
        out.append(f"U+{start:04X}" if start == prev else f"U+{start:04X}-{prev:04X}")
        if cp is not None:
            start = prev = cp
    return ", ".join(out)


def main() -> int:
    check_coverage()
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.woff2"):
        old.unlink()
    rules: list[str] = []
    report: list[dict] = []
    for family, source, weight, style, subsets, limits in FACES:
        for name in subsets:
            data, have = cut(SRC / source, rng(*RANGES[name]), limits, keep_all=(name == "arabic"))
            if not have:
                continue
            digest = hashlib.sha256(data).hexdigest()[:10]
            slug = family.lower().replace(" ", "-")
            tag = {"400": "regular", "700": "bold", "400 700": "var"}[weight]
            if style == "italic":
                tag = "italic" if tag == "regular" else f"{tag}-italic"
            file = f"{slug}-{tag}-{name}-{digest}.woff2"
            (OUT / file).write_bytes(data)
            report.append({"family": family, "weight": weight, "style": style, "subset": name, "file": file,
                           "bytes": len(data), "glyphs_for": len(have)})
            rules.append(
                f'@font-face {{ font-family: "{family}"; font-style: {style}; font-weight: {weight}; font-display: swap; '
                f'src: url("/assets/fonts/text/{file}") format("woff2"); unicode-range: {css_range(have)}; }}')
    # Fallback faces: the device typeface, scaled so that a line of text is as wide and as tall as in the museum's.
    for family, (local, path) in FALLBACKS.items():
        source = next(f[1] for f in FACES if f[0] == family)
        limits = next(f[5] for f in FACES if f[0] == family)
        ours = TTFont(SRC / source)
        if limits:
            ours = instancer.instantiateVariableFont(ours, {"wdth": 100, "wght": 400})
        if not Path(path).exists():
            print(f"The device typeface {local} is not on this machine; run this tool on a Mac.", file=sys.stderr)
            return 1
        theirs = TTFont(path)
        adjust = avg_width(ours) / avg_width(theirs)
        upm = ours["head"].unitsPerEm
        hhea = ours["hhea"]
        rules.append(
            f'@font-face {{ font-family: "{family} Fallback"; src: local("{local}"); '
            f'size-adjust: {adjust * 100:.2f}%; ascent-override: {hhea.ascent / upm / adjust * 100:.2f}%; '
            f'descent-override: {-hhea.descent / upm / adjust * 100:.2f}%; line-gap-override: {hhea.lineGap / upm / adjust * 100:.2f}%; }}')
    CSS.write_text(
        "/* Made by tools/fonts/subset-text.py. Do not edit by hand. All families: SIL Open Font License 1.1. */\n"
        + "\n".join(rules) + "\n", encoding="utf-8")
    (OUT / "fonts.json").write_text(json.dumps(report, indent=1) + "\n", encoding="utf-8")
    for name in ["OFL-GentiumBookPlus.txt", "OFL-NotoSans.txt", "OFL-Amiri.txt", "OFL-NotoSansCoptic.txt"]:
        # Unix line ends: one of the licence files comes with Windows line ends.
        (OUT / name).write_bytes((SRC / name).read_bytes().replace(b"\r\n", b"\n"))
    total = sum(r["bytes"] for r in report)
    for r in report:
        print(f'{r["bytes"]:>8}  {r["file"]}')
    print(f"{total:>8}  total, {len(report)} files")
    return 0


if __name__ == "__main__":
    sys.exit(main())
