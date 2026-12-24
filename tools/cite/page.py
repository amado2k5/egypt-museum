#!/usr/bin/env python3
"""Shows the text of one page of a book of the library index, as the index holds it.

A writer reads the page before a sentence cites it: the citation checker compares words, and only a reader
knows what the page says.

    uv run python tools/cite/page.py <source-slug> p.<page>
    uv run python tools/cite/page.py <source-slug> v.<volume> p.<page>
    uv run python tools/cite/page.py <source-slug> p.<page> --around 1     also the page before and the page after
    uv run python tools/cite/page.py <source-slug>                         the volumes of the source and their sizes

The page number is the number of the index: the scan leaf, counted from 1 (docs/engineering/10-library-and-
citations.md, section 1). Python standard library only.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import citelib  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser(description='Show one page of a book of the library index.')
    ap.add_argument('slug', help='the slug of the source record, for example butler-the-arab-conquest-of-egypt-1902')
    ap.add_argument('locator', nargs='*', help='v.<volume> and p.<page>, as in a citation marker')
    ap.add_argument('--around', type=int, default=0, help='also show this number of pages before and after')
    ap.add_argument('--index', type=Path, help='the library index (default: $EGYPT_INDEX, then the LaCie)')
    args = ap.parse_args()

    sources = citelib.load_sources()
    source = sources.get(f'source/{args.slug}')
    if source is None:
        print(f'There is no record source/{args.slug} in data/source/.', file=sys.stderr)
        return 2
    vols = source['vols']
    db = citelib.open_index(args.index)

    def size(vol: dict) -> int | None:
        if not vol.get('f'):
            return None
        row = db.execute('select pages from volumes where folder = ?', (vol['f'],)).fetchone()
        return row[0] if row else None

    volume = page = None
    for part in args.locator:
        m = re.fullmatch(r'v\.(.+)', part)
        if m:
            volume = m.group(1)
            continue
        m = re.fullmatch(r'p\.(\d+)', part)
        if m:
            page = int(m.group(1))
            continue
        print(f'"{part}" is not v.<volume> or p.<page>.', file=sys.stderr)
        return 2

    if page is None:
        print(source['label'])
        if not vols:
            print('  The record names no volume.')
        for vol in vols:
            n = size(vol)
            print(f'  v.{vol["v"]}: ' + (f'{n} pages in the index' if n is not None else 'not in the index'))
        return 0

    if volume is not None:
        vol = next((v for v in vols if v['v'] == volume), None)
    else:
        vol = vols[0] if len(vols) == 1 else None
    if vol is None:
        labels = ', '.join(v['v'] for v in vols)
        print(f'Name the volume: v.<volume>. The volumes of this source are: {labels}', file=sys.stderr)
        return 2
    if not vol.get('f'):
        print('The text of this volume is not in the index.', file=sys.stderr)
        return 1
    row = db.execute('select vol_id, pages from volumes where folder = ?', (vol['f'],)).fetchone()
    if row is None:
        print(f'The index does not hold {vol["f"]}.', file=sys.stderr)
        return 1
    vol_id, count = row
    if page < 1 or page > count:
        print(f'The volume has {count} pages in the index; there is no page {page}.', file=sys.stderr)
        return 1
    first, last = max(1, page - args.around), min(count, page + args.around)
    texts = dict(db.execute('select page, text from pages where vol_id = ? and page between ? and ?',
                            (vol_id, first, last)))
    many = len(vols) > 1
    for n in range(first, last + 1):
        where = (f'v.{vol["v"]} ' if many else '') + f'p.{n}'
        print(f'── {source["label"]}, {where}  {citelib.leaf_address(source, vol, n) or ""}')
        print((texts.get(n) or '(no text on this page in the index)').strip())
        print()
    return 0


if __name__ == '__main__':
    sys.exit(main())
