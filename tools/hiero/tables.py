#!/usr/bin/env python3
"""Build the sign tables of the hieroglyph engine.

Writes:
- site/lib/hiero/signs.json     sign codes to code points, and the signs that take an insertion
- site/lib/hiero/phonemes.json  the phonetic codes of Manuel de Codage as Wikipedia's WikiHiero accepts them

Run on the Mac (it reads the harvested material):
    uv run python tools/hiero/tables.py

Sources and licences:
- UnicodeData.txt and Unikemet.txt (Unicode Character Database, Unicode License V3). The Gardiner code of a
  sign of the basic list is its Unicode name without the padding zeros ("EGYPTIAN HIEROGLYPH A001" is A1,
  "AA001" is Aa1). The code of a sign of Extended-A is its Unikemet catalogue value `kEH_UniK` written the same
  way. `kEH_JSesh` gives the code that the JSesh editor uses for the same sign.
- The phonetic codes come from the page "Extension:WikiHiero/phonemes" of mediawiki.org at a pinned revision
  (Creative Commons Attribution-ShareAlike 4.0, the contributors of mediawiki.org). They are checked against the
  keyboard transliterations in the JSesh sign descriptions (CC BY 4.0, Serge Rosmorduc); the check only reports.
- The codes that WikiHiero reads in its own way are listed in WIKIHIERO_NAMES below, with their source.
- The list of signs that take an insertion, and at which positions, comes from `EgyptianOpenType/insertions.py`
  of github.com/microsoft/font-tools (MIT licence), fetched by tools/fonts/fetch-hiero.py. Only the sign names and
  the position names are used; the sizes in that file belong to another font.
"""
from __future__ import annotations

import ast
import hashlib
import json
import os
import re
import sys
import urllib.request
import xml.etree.ElementTree as ElementTree
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = Path(os.environ.get("EGYPT_RAW", "/Volumes/LaCie/egypt-museum-raw"))
UCD = RAW / "hieroglyphs" / "unicode-tables"
JSESH_XML = RAW / "hieroglyphs" / "jsesh" / "signs_description.xml"
INSERTIONS_PY = ROOT / "site" / "fonts" / "src" / "egyptian-text-insertions.py"
CACHE = ROOT / ".cache" / "hiero"
OUT = ROOT / "site" / "lib" / "hiero"
USER_AGENT = "islam.museum research (https://islam.museum)"

PHONEMES_TITLE = "Extension:WikiHiero/phonemes"
PHONEMES_REVISION = 8796692
PHONEMES_SHA256 = "02e5039b58960848fb00cf921a48c58b2632a9cfc7a12132083df5cea0fac673"

# Codes that Wikipedia's WikiHiero reads in its own way. Each line is what the renderer of en.wikipedia.org
# drew for the code on 23 December 2026 (MediaWiki API, action=parse, a <hiero> tag with the code alone);
# `node tools/hiero/compare-wikihiero.ts` asks again and compares. The text of Wikipedia is CC BY-SA 4.0.
# - Four signs have a code of their own. The syntax page of the extension names the usual code in a comment
#   ("O29V<!--O29A-->"; mediawiki.org, Extension:WikiHiero/Syntax, revision 8796665).
# - Two codes mean another sign than the Unicode name says (F51B, V11A).
# - A code that ends in "s" is the small form of a sign. Unicode has one character for both forms.
WIKIHIERO_REVISION = 8796665
WIKIHIERO_NAMES = {
    "G7AA": 0x13148, "O29V": 0x1327C, "V10A": 0x13379, "Y1V": 0x133DC,
    "F51B": 0x1313C, "V11A": 0x1337A,
    "A1s": 0x13000, "A2s": 0x13001, "A40s": 0x1302D, "B1s": 0x13050, "D58s": 0x130C0, "F31s": 0x1311F,
    "G1s": 0x1313F, "G5s": 0x13143, "G17s": 0x13153, "G43s": 0x13171, "I1S": 0x13188, "M12s": 0x131BC,
    "M17s": 0x131CB, "M23s": 0x131D3, "S29s": 0x132F4, "U35s": 0x1335A, "Aa40": 0x131AE,
}
# The two codes above that the Unicode names give to another sign. WikiHiero's reading wins, because the
# strings of the site come from Wikipedia.
WIKIHIERO_OVERRIDES = {"F51B", "V11A"}

BASIC = range(0x13000, 0x13430)
EXTENDED = range(0x13460, 0x14400)
# The position names of the Microsoft table, and the Unicode control each one stands for.
POSITIONS = {"ts": "ts", "bs": "bs", "te": "te", "be": "be", "mi": "m", "ti": "t", "bi": "b"}


def short_code(catalogue: str) -> str:
    """A001 -> A1, AA001 -> Aa1, NL005A -> NL5A."""
    match = re.fullmatch(r"([A-Z]{1,2})(\d{3})([A-Z]*)", catalogue)
    if not match:
        raise ValueError(f"unexpected catalogue value {catalogue!r}")
    category = "Aa" if match.group(1) == "AA" else match.group(1)
    return f"{category}{int(match.group(2))}{match.group(3)}"


def read_basic_names() -> dict[str, int]:
    codes: dict[str, int] = {}
    for line in (UCD / "UnicodeData.txt").read_text(encoding="utf-8").splitlines():
        fields = line.split(";")
        code_point = int(fields[0], 16)
        if code_point not in BASIC:
            continue
        match = re.fullmatch(r"EGYPTIAN HIEROGLYPH ([A-Z]{1,2}\d{3}[A-Z]*)", fields[1])
        if not match:
            raise ValueError(f"unexpected name {fields[1]!r}")
        code = short_code(match.group(1))
        if code in codes:
            raise ValueError(f"two signs share the code {code}")
        codes[code] = code_point
    return codes


def read_unikemet() -> dict[int, dict[str, str]]:
    props: dict[int, dict[str, str]] = {}
    for line in (UCD / "Unikemet.txt").read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        code_point, key, value = line.split("\t")
        props.setdefault(int(code_point[2:], 16), {})[key] = value
    return props


def fetch_phonemes_wikitext() -> str:
    CACHE.mkdir(parents=True, exist_ok=True)
    cached = CACHE / f"wikihiero-phonemes-{PHONEMES_REVISION}.wikitext"
    if not cached.exists():
        url = (
            "https://www.mediawiki.org/w/api.php?action=query&prop=revisions&rvprop=ids%7Ccontent&rvslots=main"
            f"&revids={PHONEMES_REVISION}&format=json&formatversion=2"
        )
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(request, timeout=60) as response:
            data = json.load(response)
        page = data["query"]["pages"][0]
        revision = page["revisions"][0]
        if page["title"] != PHONEMES_TITLE or revision["revid"] != PHONEMES_REVISION:
            raise ValueError("the API did not return the pinned revision")
        cached.write_text(revision["slots"]["main"]["content"], encoding="utf-8")
    text = cached.read_text(encoding="utf-8")
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
    if digest != PHONEMES_SHA256:
        raise ValueError(f"the phoneme page has SHA-256 {digest}, expected {PHONEMES_SHA256}")
    return text


def parse_phonemes(wikitext: str) -> dict[str, str]:
    """The page is a set of tables: a cell with a Gardiner code, then one header cell for each phonetic code."""
    phonemes: dict[str, str] = {}
    current: str | None = None
    for raw in wikitext.split("\n"):
        line = raw.strip()
        cell = re.fullmatch(r'\|(?:rowspan="\d+"\s*\|)?\s*([A-Z][a-z]?\d+[A-Za-z]*)', line)
        if cell:
            current = cell.group(1)
            continue
        if line.startswith("!"):
            code = line[1:].strip()
            if code in ("Gardiner", "Phoneme", "Glyph"):
                continue
            if current is None:
                raise ValueError(f"a phonetic code with no sign before it: {line!r}")
            if phonemes.get(code, current) != current:
                raise ValueError(f"the phonetic code {code} names two signs")
            phonemes[code] = current
    return phonemes


def jsesh_keyboard_codes() -> dict[str, set[str]]:
    """Transliteration -> the signs that JSesh offers for it on the keyboard."""
    found: dict[str, set[str]] = {}
    for element in ElementTree.parse(JSESH_XML).getroot().iter("hasTransliteration"):
        if element.get("use") == "keyboard":
            found.setdefault(element.get("transliteration", ""), set()).add(element.get("sign", ""))
    return found


def read_insertions(gardiner: dict[str, int]) -> tuple[dict[str, str], list[str]]:
    source = INSERTIONS_PY.read_text(encoding="utf-8")
    start = source.index("insertions = {") + len("insertions = ")
    depth = 0
    end = start
    for index in range(start, len(source)):
        if source[index] == "{":
            depth += 1
        elif source[index] == "}":
            depth -= 1
            if depth == 0:
                end = index + 1
                break
    table = ast.literal_eval(source[start:end])  # a literal only: the file is never run
    out: dict[str, str] = {}
    skipped: list[str] = []
    for name, positions in table.items():
        match = re.fullmatch(r"([A-Z])(\d+)([a-z]?)", name)
        if not match:
            skipped.append(name)
            continue
        category = "Aa" if match.group(1) == "J" else match.group(1)  # the Microsoft names write Aa as J
        code = f"{category}{match.group(2)}{match.group(3).upper()}"
        if code not in gardiner or (match.group(3) and match.group(3) not in "abcdefghijklm"):
            skipped.append(name)
            continue
        out[code] = " ".join(POSITIONS[p] for p in ("ts", "bs", "te", "be", "mi", "ti", "bi") if p in positions)
    return out, skipped


def main() -> int:
    basic = read_basic_names()
    unikemet = read_unikemet()

    # 1. Every sign has one code: the Unicode name for the basic list, the Unikemet value for Extended-A.
    codes: dict[str, int] = dict(basic)
    for code_point, props in sorted(unikemet.items()):
        code = short_code(props["kEH_UniK"])
        if code_point in BASIC:
            if basic.get(code) != code_point:
                raise ValueError(f"Unikemet and UnicodeData disagree on U+{code_point:X}")
            continue
        if code in codes:
            raise ValueError(f"two signs share the code {code}")
        codes[code] = code_point

    # 2. JSesh codes are second names. A JSesh code that is spelled like the code of another sign loses.
    jsesh: dict[str, int] = {}
    conflicts: list[str] = []
    for code_point, props in sorted(unikemet.items()):
        for alias in props.get("kEH_JSesh", "").split():
            if not re.fullmatch(r"[A-Za-z0-9]+", alias):
                raise ValueError(f"unexpected JSesh code {alias!r}")
            if codes.get(alias) == code_point:
                continue
            if alias in codes:
                conflicts.append(f"{alias}: JSesh means U+{code_point:X}, the catalogue means U+{codes[alias]:X}")
                continue
            if alias in jsesh:
                raise ValueError(f"two signs share the JSesh code {alias}")
            jsesh[alias] = code_point

    wikihiero: dict[str, int] = {}
    for alias, code_point in WIKIHIERO_NAMES.items():
        if code_point not in codes.values():
            raise ValueError(f"the WikiHiero code {alias} points to U+{code_point:X}, which is not a sign")
        if (alias in codes or alias in jsesh) != (alias in WIKIHIERO_OVERRIDES):
            raise ValueError(f"the WikiHiero code {alias} is, or is not, the code of another sign; check the lists")
        wikihiero[alias] = code_point

    # 3. Phonetic codes.
    phonemes = parse_phonemes(fetch_phonemes_wikitext())
    unknown = sorted(code for code in phonemes.values() if code not in codes)
    if unknown:
        raise ValueError(f"phonetic codes point to unknown signs: {unknown}")
    keyboard = jsesh_keyboard_codes()
    agree = sum(1 for code, sign in phonemes.items() if sign in keyboard.get(code, ()))
    differ = sorted(
        f"{code}: WikiHiero {sign}, JSesh {'/'.join(sorted(keyboard[code]))}"
        for code, sign in phonemes.items()
        if code in keyboard and sign not in keyboard[code]
    )
    absent = sorted(code for code in phonemes if code not in keyboard)

    # 4. Numerals: check the fixed rule of site/lib/hiero/mdc.ts against the functions that Unikemet states.
    for base, first in (("V20", 20), ("V1", 200), ("M12", 2000), ("D50", 20000)):
        for index, letter in enumerate("ABCDEFGH"):
            stated = unikemet[codes[base + letter]].get("kEH_Func", "").lstrip("\\")
            if stated != str(first + index * (first // 2)):
                raise ValueError(f"{base}{letter} is not the numeral that the rule expects: {stated!r}")
    words = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]
    for index, letter in enumerate(["", *"ABCDEFGH"]):
        if f"({words[index]}" not in unikemet[codes["Z15" + letter]].get("kEH_Func", ""):
            raise ValueError(f"Z15{letter} is not the numeral {index + 1}")

    # 5. Signs that take an insertion.
    insertions, skipped = read_insertions(basic)

    no_mirror = sorted(short_code(p["kEH_UniK"]) for p in unikemet.values() if "kEH_NoMirror" in p)

    signs = {
        "about": "Made by tools/hiero/tables.py. Do not edit by hand.",
        "sources": [
            {"what": "codes of the basic list", "from": "UnicodeData.txt and Unikemet.txt 18.0.0",
             "licence": "Unicode License V3", "address": "https://www.unicode.org/Public/UCD/latest/ucd/"},
            {"what": "codes of Extended-A and the JSesh codes", "from": "Unikemet.txt 18.0.0, kEH_UniK and kEH_JSesh",
             "licence": "Unicode License V3", "address": "https://www.unicode.org/Public/UCD/latest/ucd/Unikemet.txt"},
            {"what": "the codes that WikiHiero reads in its own way",
             "from": "the renderer of en.wikipedia.org on 23 December 2026 (MediaWiki API, action=parse), and "
                     f"mediawiki.org, Extension:WikiHiero/Syntax, revision {WIKIHIERO_REVISION}",
             "licence": "CC BY-SA 4.0",
             "address": f"https://www.mediawiki.org/w/index.php?title=Extension:WikiHiero/Syntax&oldid={WIKIHIERO_REVISION}"},
            {"what": "the signs that take an insertion", "from": "microsoft/font-tools, EgyptianOpenType/insertions.py",
             "licence": "MIT", "address": "https://github.com/microsoft/font-tools"},
        ],
        "codes": {code: f"{cp:X}" for code, cp in sorted(codes.items(), key=lambda item: item[1])},
        "jsesh": {code: f"{cp:X}" for code, cp in sorted(jsesh.items(), key=lambda item: (item[1], item[0]))},
        "wikihiero": {code: f"{cp:X}" for code, cp in sorted(wikihiero.items())},
        "insertions": dict(sorted(insertions.items())),
        "noMirror": no_mirror,
    }
    phoneme_file = {
        "about": "Made by tools/hiero/tables.py. Do not edit by hand.",
        "source": {
            "page": PHONEMES_TITLE, "revision": PHONEMES_REVISION,
            "address": f"https://www.mediawiki.org/w/index.php?title={PHONEMES_TITLE}&oldid={PHONEMES_REVISION}",
            "licence": "CC BY-SA 4.0", "credit": "The contributors of mediawiki.org",
        },
        "phonemes": dict(sorted(phonemes.items())),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    for name, data in (("signs.json", signs), ("phonemes.json", phoneme_file)):
        text = json.dumps(data, ensure_ascii=False, indent=None, separators=(",", ":"))
        # One key per line keeps a later change readable in a diff.
        text = text.replace('","', '",\n"').replace('},"', '},\n"').replace('],"', '],\n"')
        (OUT / name).write_text(text + "\n", encoding="utf-8")

    print(f"codes: {len(codes)} ({len(basic)} basic, {len(codes) - len(basic)} Extended-A)")
    print(f"WikiHiero codes: {len(wikihiero)}")
    print(f"JSesh second names: {len(jsesh)}; JSesh codes that lose to a catalogue code: {len(conflicts)}")
    print(f"phonetic codes: {len(phonemes)}; JSesh offers the same sign for {agree}, another sign for"
          f" {len(differ)}, and does not have {len(absent)}")
    for line in differ:
        print(f"  differs  {line}")
    print(f"  not in JSesh: {' '.join(absent)}")
    print(f"signs that take an insertion: {len(insertions)}; names not used: {' '.join(skipped)}")
    print(f"signs that must not be mirrored: {' '.join(no_mirror)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
