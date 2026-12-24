#!/usr/bin/env python3
"""Reads every page of a scanned PDF with Apple Vision (a Mac only) and writes the text of each page in the form
that the index builder takes. It is for the scans that the usual OCR script cannot read well:

  - a scan whose pages are small in the PDF (a page of 288 points with a picture of 1200 points across): the usual
    script draws every page at 200 dots to the inch and so throws away a third of the picture; this script draws
    the page at the resolution of its own picture (`--dpi native`, the default);
  - a page in two scripts (a census table in English and Arabic): `--lang2` reads the page a second time with
    other languages, and each line is taken from the reading that suits its script;
  - a table: `--rows` writes the cells of one row of the table on one line, so that the name of a village stands
    beside its numbers.

    uv run --quiet --with pymupdf --with ocrmac python -I tools/library/ocr-vision.py <pdf> --out DIR --lang ar-SA
        [--lang2 en-US] [--dpi native|200|300] [--min-width 1600] [--rows | --order reading] [--boxes]
        [--pages 5,120-124] [--keep-png DIR]

The runner calls it for a list of books: `tools/library/ocr-queue.py --script tools/library/ocr-vision.py
--script-args "--rows --lang2 en-US" --lang ar-SA --force-ocr <slug> ...`.

Output, the same as the usual script: `pages.json` (a list of {page, text, source: "ocr"}), `book.txt`, `meta.json`,
and `pages.partial.json` every 25 pages while it works, so a stopped run goes on where it stopped. The page number
is the page of the PDF counted from 1. The text layer of the PDF is never used. `--force-ocr` and `--no-png` are
taken and change nothing: the runner gives them to every OCR script.

`--order reading` writes the lines in the order in which a reader takes them (`reading_order`); without it the order is
the one of the usual script. `--boxes` keeps the place and the size of every line: a full run writes `boxes.jsonl`, one
page a line, which a parser needs to tell a heading from a paragraph (`tools/library/ramzi.py`).

With `--pages` only these pages are read and the output is a test, not a volume: no `meta.json` is written, so the
runner and the index builder do not take it for a finished book.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import unicodedata
from pathlib import Path

ARABIC = re.compile(r'[\u0621-\u064a\u0671-\u06d3]')
# Arabic letters, or the digits that Arabic books use (٠ to ٩): what only the Arabic reading can give.
ARABIC_OR_DIGITS = re.compile(r'[\u0621-\u064a\u0660-\u0669\u0671-\u06d3]')

# A box is (text, confidence, (x, y, w, h)) with numbers from 0 to 1 and the origin at the bottom left.


def page_list(spec: str, n: int) -> list[int]:
    """'5,120-124' -> [5, 120, 121, 122, 123, 124], inside 1..n."""
    out: list[int] = []
    for part in spec.split(','):
        part = part.strip()
        if not part:
            continue
        a, _, b = part.partition('-')
        lo, hi = int(a), int(b or a)
        out += [p for p in range(lo, hi + 1) if 1 <= p <= n]
    return sorted(set(out))


def native_dpi(page_w: float, page_h: float, images: list[tuple[int, int]]) -> float:
    """The resolution of the largest picture of a page. The page size is in points (72 to the inch), a picture is
    (points across, points down). 200 when the page has no picture."""
    width_in, height_in = page_w / 72, page_h / 72
    if not images or width_in <= 0 or height_in <= 0:
        return 200.0
    w, h = max(images, key=lambda i: i[0] * i[1])
    # The picture can lie on its side in the file. Of the two ways to lay it on the page, the right one gives
    # nearly the same resolution across and down.
    upright = (w / width_in, h / height_in)
    turned = (h / width_in, w / height_in)
    pair = min((upright, turned), key=lambda p: max(p) / max(min(p), 1e-9))
    return max(pair)


def dpi_of(page_w: float, page_h: float, images: list[tuple[int, int]], want: str, min_width: int) -> int:
    """The resolution to draw a page at: the resolution of its own picture ('native') or a number; raised until
    the drawn page is `min_width` points wide, but never to more than twice; lowered until the longer side of the
    drawn page is 6000 points, because Vision gains nothing from more."""
    width_in, height_in = page_w / 72, page_h / 72
    dpi = native_dpi(page_w, page_h, images) if want == 'native' else float(want)
    if min_width and width_in > 0 and dpi * width_in < min_width:
        dpi = min(min_width / width_in, 2 * dpi)
    longest = max(width_in, height_in, 1e-9)
    return max(1, int(round(min(dpi, 6000 / longest))))


def overlap(a: tuple, b: tuple) -> float:
    """The shared area of two boxes as a share of the smaller box."""
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    w = min(ax + aw, bx + bw) - max(ax, bx)
    h = min(ay + ah, by + bh) - max(ay, by)
    if w <= 0 or h <= 0:
        return 0.0
    return (w * h) / max(min(aw * ah, bw * bh), 1e-9)


def merge(first: list, second: list) -> list:
    """
    One list of boxes from two readings of a page. `first` is the reading in Arabic, `second` the reading in a
    language in Latin letters. A box of the first reading with Arabic letters or Arabic digits is kept. A box of
    the second reading that lies on such a box is left out: it is Latin letters guessed from Arabic shapes. Every
    other box of the second reading is kept, and a box of the first reading without Arabic letters or digits is
    kept only where the second reading has nothing.
    """
    arabic = [b for b in first if ARABIC_OR_DIGITS.search(b[0])]
    other = [b for b in first if b[0].strip() and not ARABIC_OR_DIGITS.search(b[0])]
    taken = [b for b in second if b[0].strip() and not any(overlap(b[2], a[2]) > 0.5 for a in arabic)]
    return arabic + taken + [b for b in other if not any(overlap(b[2], t[2]) > 0.5 for t in taken)]


def columns_order(boxes: list) -> str:
    """The order of the usual script: wide lines first, then the right column, then the left column, when a page
    has two columns; else from the top down."""
    def cx(b):
        return b[0] + b[2] / 2
    narrow = [r for r in boxes if r[2][2] <= 0.55]
    left = [r for r in narrow if cx(r[2]) < 0.5]
    right = [r for r in narrow if cx(r[2]) >= 0.5]
    if len(left) >= 8 and len(right) >= 8:
        wide = sorted([r for r in boxes if r[2][2] > 0.55], key=lambda r: -r[2][1])
        order = wide + sorted(right, key=lambda r: -r[2][1]) + sorted(left, key=lambda r: -r[2][1])
    else:
        order = sorted(boxes, key=lambda r: (-r[2][1], -r[2][0]))
    return '\n'.join(r[0] for r in order)


def in_rows(boxes: list, rtl: bool) -> list:
    """The boxes from the top down; boxes that stand side by side follow in the direction of the script."""
    def cy(r):
        return r[2][1] + r[2][3] / 2
    rows: list[list] = []
    for r in sorted(boxes, key=lambda r: -cy(r)):
        if rows and abs(cy(rows[-1][0]) - cy(r)) < 0.5 * min(rows[-1][0][2][3], r[2][3]):
            rows[-1].append(r)
        else:
            rows.append([r])
    return [r for row in rows for r in sorted(row, key=lambda r: -r[2][0] if rtl else r[2][0])]


def reading_order(boxes: list, rtl: bool) -> str:
    """
    The lines of a page in the order in which a reader takes them. `columns_order` calls a page two columns when it
    has eight narrow lines on each side, so the short last lines of the paragraphs of a one-column page become a
    column. Here two columns are lines that stand side by side at a common gutter. A line that crosses the gutter
    divides the page into bands, and each band is read by itself: three pairs of lines or more are two columns
    (the right one first in Arabic, the left one first in English and French), anything else is read from the top down.
    """
    def beside(a, b):   # two boxes on one line of the page
        top, low = min(a[2][1] + a[2][3], b[2][1] + b[2][3]), max(a[2][1], b[2][1])
        return top - low >= 0.5 * min(a[2][3], b[2][3])

    def split(group, g):
        left = [r for r in group if r[2][0] + r[2][2] <= g + 0.01]
        right = [r for r in group if r[2][0] >= g - 0.01 and r not in left]
        return left, right, [r for r in group if r not in left and r not in right]

    def pairs(left, right):
        return sum(1 for a in left if any(beside(a, b) for b in right))

    best, gutter = None, 0.5
    for g in sorted((i / 100 for i in range(30, 71)), key=lambda g: abs(g - 0.5)):
        left, right, cross = split(boxes, g)
        score = min(pairs(left, right), pairs(right, left)) - len(cross)
        if best is None or score > best:
            best, gutter = score, g
    left, right, cross = split(boxes, gutter)
    out: list = []

    def band(group):
        a, b, _ = split(group, gutter)
        if min(pairs(a, b), pairs(b, a)) >= 3:
            for column in ((b, a) if rtl else (a, b)):
                out.extend(in_rows(column, rtl))
        else:
            out.extend(in_rows(group, rtl))

    group: list = []
    crossing = {id(r) for r in cross}
    for r in in_rows(boxes, rtl):
        if id(r) in crossing:
            band(group)
            group = []
            out.append(r)
        else:
            group.append(r)
    band(group)
    return '\n'.join(r[0] for r in out)


def rows_order(boxes: list) -> str:
    """The cells of a table row on one line. Boxes whose middles are at one height are one row. A row with Arabic
    letters is written from right to left, another row from left to right; the cells are divided by ' | '."""
    todo = sorted((b for b in boxes if b[0].strip()), key=lambda b: -(b[2][1] + b[2][3] / 2))
    rows: list[list] = []
    for b in todo:
        mid = b[2][1] + b[2][3] / 2
        if rows:
            last = rows[-1]
            ref = sum(x[2][1] + x[2][3] / 2 for x in last) / len(last)
            height = min(min(x[2][3] for x in last), b[2][3])
            if abs(mid - ref) <= 0.5 * height:
                last.append(b)
                continue
        rows.append([b])
    lines = []
    for row in rows:
        rtl = any(ARABIC.search(b[0]) for b in row)
        row.sort(key=lambda b: -(b[2][0] + b[2][2]) if rtl else b[2][0])
        lines.append(' | '.join(b[0].strip() for b in row))
    return '\n'.join(lines)


def main() -> int:
    ap = argparse.ArgumentParser(description='Read a scanned PDF with Apple Vision.')
    ap.add_argument('pdf')
    ap.add_argument('--out', required=True)
    ap.add_argument('--lang', default='ar-SA', help='the languages of Vision, the most likely first')
    ap.add_argument('--lang2', default='', help='languages of a second reading (Latin letters), for a page in two scripts')
    ap.add_argument('--dpi', default='native', help="'native' or a number")
    ap.add_argument('--min-width', type=int, default=0, help='draw a page at least this many points wide (never more than twice its resolution)')
    ap.add_argument('--rows', action='store_true', help='write the cells of a table row on one line')
    ap.add_argument('--pages', default='', help='a test: read only these pages (5,120-124)')
    ap.add_argument('--keep-png', default='', help='a folder that keeps the drawn pages')
    ap.add_argument('--order', default='columns', choices=('columns', 'reading'), help='the order of the lines on a page that is not a table')
    ap.add_argument('--boxes', action='store_true', help='also write the boxes of each reading (boxes.jsonl; with --pages: boxes.json)')
    ap.add_argument('--force-ocr', action='store_true', help='taken and without effect: every page is read by Vision')
    ap.add_argument('--no-png', action='store_true', help='taken and without effect')
    a = ap.parse_args()

    import pymupdf
    from ocrmac import ocrmac

    pdf = Path(a.pdf).resolve()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    doc = pymupdf.open(pdf)
    test = bool(a.pages)
    todo = page_list(a.pages, doc.page_count) if test else list(range(1, doc.page_count + 1))
    state = out / 'pages.partial.json'
    pages = json.loads(state.read_text(encoding='utf8')) if state.exists() and not test else []
    done = {p['page'] for p in pages}
    # The boxes of a full run: one page a line, written as the page is read. A page read twice after a stop is there
    # twice, and the last line counts.
    boxes_file = (out / 'boxes.jsonl').open('a' if done else 'w', encoding='utf8') if a.boxes and not test else None
    keep = Path(a.keep_png) if a.keep_png else None
    if keep:
        keep.mkdir(parents=True, exist_ok=True)
    work = out / 'page.png'
    boxes_out = []
    t0 = time.time()

    def read(png: Path, lang: str) -> list:
        res = ocrmac.OCR(str(png), language_preference=lang.split(','), recognition_level='accurate').recognize()
        return [(unicodedata.normalize('NFC', r[0]), r[1], tuple(r[2])) for r in res]

    for pno in todo:
        if pno in done:
            continue
        page = doc[pno - 1]
        dpi = dpi_of(page.rect.width, page.rect.height, [(i[2], i[3]) for i in page.get_images(full=True)], a.dpi, a.min_width)
        png = keep / f'p{pno:04d}.png' if keep else work
        page.get_pixmap(dpi=dpi).save(str(png))
        first = read(png, a.lang)
        second = read(png, a.lang2) if a.lang2 else []
        boxes = merge(first, second) if a.lang2 else first
        rtl = a.lang.startswith('ar')
        text = rows_order(boxes) if a.rows else reading_order(boxes, rtl) if a.order == 'reading' else columns_order(boxes)
        pages.append({'page': pno, 'text': text, 'source': 'ocr'})
        if boxes_file:
            boxes_file.write(json.dumps({'page': pno, 'dpi': dpi, 'first': first, 'second': second}, ensure_ascii=False) + '\n')
        elif a.boxes:
            boxes_out.append({'page': pno, 'dpi': dpi, 'first': first, 'second': second})
        if not test and pno % 25 == 0:
            if boxes_file:
                boxes_file.flush()
            state.write_text(json.dumps(pages, ensure_ascii=False), encoding='utf8')
            print(f'{pno}/{doc.page_count} {time.time() - t0:.0f}s', flush=True)
    work.unlink(missing_ok=True)

    if test:
        (out / 'pages.test.json').write_text(json.dumps(pages, ensure_ascii=False), encoding='utf8')
        if a.boxes:
            (out / 'boxes.json').write_text(json.dumps(boxes_out, ensure_ascii=False), encoding='utf8')
        print(f'test: {len(pages)} pages in {time.time() - t0:.0f} s, {sum(len(p["text"]) for p in pages)} characters -> {out / "pages.test.json"}')
        return 0
    if boxes_file:
        boxes_file.close()
    (out / 'pages.json').write_text(json.dumps(pages, ensure_ascii=False), encoding='utf8')
    (out / 'book.txt').write_text('\n'.join(f"\n\n===== [p{p['page']}] =====\n{p['text']}" for p in pages), encoding='utf8')
    (out / 'meta.json').write_text(json.dumps({
        'pdf': str(pdf), 'pages': len(pages), 'ocr_pages': len(pages), 'chars': sum(len(p['text']) for p in pages),
        'script': 'tools/library/ocr-vision.py', 'lang': a.lang, 'lang2': a.lang2, 'dpi': a.dpi, 'min_width': a.min_width, 'rows': a.rows, 'order': a.order,
    }, ensure_ascii=False), encoding='utf8')
    state.unlink(missing_ok=True)
    print('done', out, len(pages), 'pages')
    return 0


if __name__ == '__main__':
    sys.exit(main())
