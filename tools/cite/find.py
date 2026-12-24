#!/usr/bin/env python3
"""Find the page to cite: a search in the full text of the library.

    uv run python tools/cite/find.py "<words>" [--book <slug>] [--category egyptology] [--limit 20]

Prints, for each page found, the title of the book, the slug of its source record, the volume and the page as
the index counts it, a line of the text around the words, the marker to put in the prose, and the address of
the page in the reader of the Internet Archive. All words must be on the page; --phrase wants them side by side.
Only volumes that a source record names are shown, because only those can be cited; --all shows the others too.
Python standard library only. See docs/engineering/10-library-and-citations.md.
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import citelib  # noqa: E402

# The categories of the index that hold the library of this museum: the books, and the documents on modern Egypt.
CATEGORIES = ('egyptology', 'tareekh', 'geography', 'travel', 'extra-architecture', 'egypt-modern')


def fts_tokens(text: str) -> list[str]:
    """The words of a query as the index sees them (letters and digits; diacritics do not count)."""
    out, word = [], []
    for ch in text:
        if ch.isalnum():
            word.append(ch)
        elif word:
            out.append(''.join(word))
            word = []
    if word:
        out.append(''.join(word))
    return out


_ALIFS = '\u0627\u0623\u0625\u0622\u0671'   # alif: plain, with a hamza above, with a hamza below, with a madda, wasla
_LAST_YA = {'\u064a': '\u0649', '\u0649': '\u064a'}   # ya with its dots, and without them


def arabic_forms(token: str, most: int = 12) -> list[str]:
    """
    The spellings of one Arabic word that the index keeps as different words: an alif with or without its hamza
    (one place at a time), and a last ya with or without its dots. A word in other letters has one form.
    """
    if not any('\u0621' <= ch <= '\u064a' for ch in token):
        return [token]
    plain = ''.join('\u0627' if ch in _ALIFS else ch for ch in token)
    forms = [token, plain]
    for i, ch in enumerate(plain):
        if ch == '\u0627':
            forms += [plain[:i] + hamza + plain[i + 1:] for hamza in '\u0623\u0625']
    out: list[str] = []
    for form in forms:
        for one in (form, form[:-1] + _LAST_YA.get(form[-1], form[-1])):
            if one not in out:
                out.append(one)
    return out[:most]


def fts_query(text: str, phrase: bool, most: int = 30) -> str:
    """
    The query for the index. Without `phrase` every word must be on the page; with it the words must stand side
    by side. An Arabic word is also looked for in its other spellings (see arabic_forms).
    """
    tokens = fts_tokens(text)
    if not tokens:
        raise SystemExit('The query has no word.')
    forms = [arabic_forms(t) for t in tokens]
    if not phrase:
        groups = ['"' + f[0] + '"' if len(f) == 1 else '(' + ' OR '.join(f'"{x}"' for x in f) + ')' for f in forms]
        return (' AND ' if any(len(f) > 1 for f in forms) else ' ').join(groups)
    # A phrase cannot hold a choice. So: the phrase as it was typed, the phrase with plain letters, and each
    # phrase that has one word in another spelling.
    plain = [f[1] if len(f) > 1 else f[0] for f in forms]
    phrases = [' '.join(tokens), ' '.join(plain)]
    for i, f in enumerate(forms):
        phrases += [' '.join(plain[:i] + [x] + plain[i + 1:]) for x in f]
    unique = list(dict.fromkeys(phrases))[:most]
    return ' OR '.join(f'"{p}"' for p in unique)


def merge(spans: list[tuple[int, int]]) -> list[tuple[int, int]]:
    """Ranges of rows that touch become one range, so that few searches cover many volumes."""
    out: list[list[int]] = []
    for lo, hi in sorted(s for s in spans if s[1] >= s[0]):
        if out and lo <= out[-1][1] + 1:
            out[-1][1] = max(out[-1][1], hi)
        else:
            out.append([lo, hi])
    return [(lo, hi) for lo, hi in out]


def search(db, query: str, spans: list[tuple[int, int]] | None, limit: int) -> list[tuple[float, int]]:
    """The best pages for a query: (rank, row), best first. `spans` limits the search to ranges of rows."""
    sql = 'select rank, rowid from pages_fts where pages_fts match ?'
    if spans is None:
        return db.execute(sql + ' order by rank limit ?', (query, limit)).fetchall()
    found: list[tuple[float, int]] = []
    for lo, hi in spans:
        found += db.execute(sql + ' and rowid between ? and ? order by rank limit ?', (query, lo, hi, limit))
    return sorted(found)[:limit]


def main() -> int:
    ap = argparse.ArgumentParser(description='Find the page to cite.')
    ap.add_argument('words', help='the words to look for, in quotation marks')
    ap.add_argument('--book', metavar='SLUG', help='only this book: the slug of its source record')
    ap.add_argument('--category', help='only this category of the index, for example egyptology')
    ap.add_argument('--limit', type=int, default=20, help='the number of pages to show (default 20)')
    ap.add_argument('--phrase', action='store_true', help='the words must stand side by side, in this order')
    ap.add_argument('--all', action='store_true', help='also show volumes that no source record names')
    ap.add_argument('--index', type=Path, help='the library index (default: $EGYPT_INDEX, then the LaCie)')
    args = ap.parse_args()

    t0 = time.time()
    try:
        db = citelib.open_index(args.index)
    except FileNotFoundError as err:
        print(err, file=sys.stderr)
        return 2
    sources = citelib.load_sources()
    by_folder = {}
    for sid, source in sources.items():
        for vol in source['vols']:
            if vol.get('f'):
                by_folder[vol['f']] = (sid, source, vol)
    query = fts_query(args.words, args.phrase)

    volumes = {}  # volume id -> folder, of the volumes in scope
    if args.book:
        source = sources.get('source/' + args.book)
        if source is None:
            print(f'There is no record source/{args.book}.', file=sys.stderr)
            return 1
        folders = [v['f'] for v in source['vols'] if v.get('f')]
        if not folders:
            print(f'The full text of source/{args.book} is not in the index.', file=sys.stderr)
            return 1
        marks = ','.join('?' * len(folders))
        volumes = dict(db.execute(f'select vol_id, folder from volumes where folder in ({marks})', folders))
    elif args.category or not args.all:
        cats = [args.category] if args.category else list(CATEGORIES)
        marks = ','.join('?' * len(cats))
        volumes = dict(db.execute('select v.vol_id, v.folder from volumes v join books b on b.book_id = v.book_id '
                                  f'where b.category in ({marks})', cats))
        if not volumes:
            known = ', '.join(r[0] for r in db.execute('select distinct category from books order by 1'))
            print(f'The index has no category "{args.category}". It has: {known}', file=sys.stderr)
            return 1
    spans = None
    if volumes:
        by_volume = citelib.volume_spans(db, sorted(volumes), args.index)
        spans = merge(list(by_volume.values()))
    # More rows than the limit are read, because rows of volumes that cannot be cited are dropped afterwards.
    rows = search(db, query, spans, args.limit if args.all else args.limit * 3 + 10)
    shown = 0
    for rank, rowid in rows:
        vol_id, page = db.execute('select vol_id, page from pages where rowid = ?', (rowid,)).fetchone()
        folder, book_id = db.execute('select folder, book_id from volumes where vol_id = ?', (vol_id,)).fetchone()
        known = by_folder.get(folder)
        if known is None and not args.all:
            continue
        shown += 1
        snippet = db.execute("select snippet(pages_fts, 0, '[', ']', '…', 24) from pages_fts "
                             'where pages_fts match ? and rowid = ?', (query, rowid)).fetchone()[0]
        snippet = ' '.join(snippet.split())
        if known:
            sid, source, vol = known
            slug = sid.split('/', 1)[1]
            many = len(source['vols']) > 1
            paged = not vol.get('pg')
            place = ' '.join(([f'v.{vol["v"]}'] if many else []) + ([f'p.{page}'] if paged else []))
            marker = '{cite:' + slug + (' ' + place if place else '') + '}'
            print(f'{shown}. {source["label"]}')
            print(f'   {slug}  {place or "(a text without pages)"}')
            print(f'   {snippet}')
            leaf = citelib.leaf_address(source, vol, page if paged else None)
            print(f'   {marker}' + (f'  {leaf}' if leaf else ''))
        else:
            title = db.execute('select title from books where book_id = ?', (book_id,)).fetchone()[0]
            print(f'{shown}. {title or book_id}')
            print(f'   (no source record names this volume: {folder})  p.{page}')
            print(f'   {snippet}')
        if shown >= args.limit:
            break
    print(f'{shown} pages shown for {query} in {time.time() - t0:.1f} s')
    return 0 if shown else 1


if __name__ == '__main__':
    sys.exit(main())
