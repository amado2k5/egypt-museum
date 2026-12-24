#!/usr/bin/env python3
"""The citation checker: does the cited page say what the sentence says?

Prose carries markers at the end of a sentence:

    {cite:<source-slug> p.<page>}                 a page of a book of one volume
    {cite:<source-slug> v.<volume> p.<page>}      a page of one volume
    {cite:<source-slug>}                          the source as a whole
    {cite:<source-slug> <locator>}                a source that is not a book: an object number, a Wikidata id
    {cite:<source-slug> p.<page> "word|word"}     a hint: words that the page must show

For a book whose full text is in the library index the tool reads the page and the page before and after it,
and looks for the distinctive terms of the sentence (proper names and numbers). The page number is the number
that the index uses: the scan leaf, counted from 1. The result goes to <file>.cites.json beside the prose file.

Run (Python standard library only):

    uv run python tools/cite/verify.py                     every prose file under content/
    uv run python tools/cite/verify.py content/en/person/hatshepsut.md
    uv run python tools/cite/verify.py --verbose FILE      also show the markers that pass
    uv run python tools/cite/verify.py --check             write nothing; fail when a stored result is out of date

Exit code 0: every marker is verified or cannot be checked in the index. 1: a marker failed. 2: a marker is
malformed or the index is not there. See docs/engineering/10-library-and-citations.md.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import citelib  # noqa: E402

BAD = ('page-missing', 'terms-missing', 'source-missing')
STATUSES = ('verified', 'unverifiable-by-index') + BAD
# The page of the marker is read first, then the page after it, then the page before it.
OFFSETS = (0, 1, -1)


def judge(terms: list[str], hint: list[str], page: citelib.Page, variants: dict) -> dict:
    """What one page shows of the terms. With a hint, the hint decides: the page must show every word of it."""
    found = [t for t in terms if page.has(t, variants)]
    hint_found = [h for h in hint if page.has(h, variants)]
    if hint:
        ok = len(hint_found) == len(hint)
    else:
        ok = bool(terms) and len(found) >= citelib.needed(len(terms))
    return {'ok': ok, 'found': found, 'hint_found': hint_found, 'score': (len(hint_found), len(found))}


class Books:
    """Reads pages of the library index."""

    def __init__(self, index: Path | None):
        self.path = index or citelib.index_path()
        self.db = None

    def _open(self):
        if self.db is None:
            self.db = citelib.open_index(self.path)
        return self.db

    def volume(self, folder: str):
        """(volume id, number of pages of the scan) or None when the index does not hold the folder."""
        return self._open().execute('select vol_id, pages from volumes where folder = ?', (folder,)).fetchone()

    def pages(self, vol_id: int, first: int | None = None, last: int | None = None) -> dict[int, str]:
        if first is None:
            rows = self._open().execute('select page, text from pages where vol_id = ?', (vol_id,))
        else:
            rows = self._open().execute('select page, text from pages where vol_id = ? and page between ? and ?',
                                        (vol_id, first, last))
        return {page: text for page, text in rows}


def best_page(books: Books, vols: list[dict], terms: list[str], hint: list[str], variants: dict):
    """The page of the given volumes that shows most of the terms: (volume, page, judgement) or None."""
    best = None
    for vol in vols:
        row = books.volume(vol['f'])
        if not row:
            continue
        for number, text in sorted(books.pages(row[0]).items()):
            j = judge(terms, hint, citelib.Page(text), variants)
            if best is None or (j['ok'], j['score']) > (best[2]['ok'], best[2]['score']):
                best = (vol, number, j)
    return best


def where(vol: dict, page: int | None, many: bool) -> str:
    parts = ([f'v.{vol["v"]}'] if many else []) + ([f'p.{page}'] if page is not None and not vol.get('pg') else [])
    return ' '.join(parts) or 'the text'


def verify_marker(marker: dict, sources: dict, books: Books, variants: dict) -> tuple[dict, str]:
    """The stored result of one marker and a line that says what happened."""
    sid = 'source/' + marker['slug']
    entry: dict = {'s': sid, 'loc': marker['loc'], 'hash': marker['hash']}

    def done(status: str, say: str, **more) -> tuple[dict, str]:
        entry['status'] = status
        entry.update({k: v for k, v in more.items() if v not in (None, [], '')})
        return entry, say

    if marker['slug'] == 'quran':
        # A verse is cited by its numbers. The museum prints no text of the Qur'an, so there is no text to compare:
        # the numbers must be those of a verse that exists, and the page links to the reader of islam.museum.
        ref = citelib.quran_ref(marker['loc'])
        if 'error' in ref:
            return done('page-missing', ref['error'])
        return done('unverifiable-by-index', 'a verse is cited by its numbers: read it in the reader before you cite it, ' + ref['url'], leaf=ref['url'])
    source = sources.get(sid)
    if source is None:
        return done('source-missing', f'there is no record {sid} in data/source/')
    vols = source['vols']
    indexed = [v for v in vols if v.get('f')]
    page = marker.get('page')
    vol = None
    if 'volume' in marker:
        vol = next((v for v in vols if v['v'] == marker['volume']), None)
        if vol is None and vols:
            labels = ', '.join(v['v'] for v in vols)
            return done('page-missing', f'the book has no volume "{marker["volume"]}"; its volumes are: {labels}')
    elif len(vols) == 1:
        vol = vols[0]
    if not source['indexed'] or not indexed or (vol is not None and not vol.get('f')):
        leaf = citelib.leaf_address(source, vol, page) if vol else None
        return done('unverifiable-by-index', 'the full text of this source is not in the index', leaf=leaf)
    terms = citelib.extract_terms(marker['sentence'], source['authors'])
    hint = marker.get('hint', [])
    many = len(vols) > 1
    if not terms and not hint:
        return done('terms-missing', 'the sentence has no name and no number to look for: add a hint, '
                    'for example {cite:' + marker['slug'] + (' ' + marker['loc'] if marker['loc'] else '')
                    + ' "word|word"}')
    if page is not None:
        if vol is None:
            labels = ', '.join(v['v'] for v in vols)
            return done('page-missing', f'the book has {len(vols)} volumes ({labels}): name the volume, v.<volume>')
        if vol.get('pg'):
            return done('page-missing', 'a Project Gutenberg text has no pages: cite it without a page')
        row = books.volume(vol['f'])
        if row is None:
            raise SystemExit(f'The index does not hold {vol["f"]}. Is this the index that the source records '
                             f'were made from? Run tools/ingest/library_export.py and library.ts again.')
        vol_id, count = row
        if count is not None and page > count:  # a few books came without a page count
            name = f'volume {vol["v"]}' if many else 'the book'
            return done('page-missing', f'{name} has {count} pages in the index; there is no page {page}')
        texts = books.pages(vol_id, page - 1, page + 1)
        tried = []
        for offset in OFFSETS:
            if page + offset in texts:
                tried.append((offset, judge(terms, hint, citelib.Page(texts[page + offset]), variants)))
        passed = next(((o, j) for o, j in tried if j['ok']), None)
        offset, j = passed or max(tried, key=lambda t: t[1]['score'], default=(0, None))
        if j is None:
            return done('terms-missing', f'page {page} and the pages beside it have no text in the index',
                        missing=terms, hint_missing=hint, leaf=citelib.leaf_address(source, vol, page))
        more = {
            'terms': j['found'], 'missing': [t for t in terms if t not in j['found']],
            'hint': j['hint_found'], 'hint_missing': [h for h in hint if h not in j['hint_found']],
            'offset': offset, 'leaf': citelib.leaf_address(source, vol, page + offset),
        }
        if passed:
            count = f'{len(j["found"])} of {len(terms)} terms'
            if hint:
                return done('verified', f'the hint is on page {page + offset}'
                            + (f'; {count} of the sentence' if terms else ''), **more)
            return done('verified', f'{count} on page {page + offset}', **more)
        say = (f'page {page + offset} shows {len(j["found"])} of {len(terms)} terms'
               + (f' and {len(j["hint_found"])} of {len(hint)} words of the hint' if hint else '')
               + f'; {citelib.needed(len(terms))} are needed' * (not hint))
        better = best_page(books, [vol], terms, hint, variants)
        if better and better[2]['ok']:
            say += f'. The terms are on {where(better[0], better[1], many)}: is that the page?'
        return done('terms-missing', say, **more)
    # No page: the whole volume, or the whole book.
    pool = [vol] if vol is not None else indexed
    best = best_page(books, pool, terms, hint, variants)
    if best is None:
        return done('terms-missing', 'the book has no text in the index', missing=terms, hint_missing=hint)
    found_vol, number, j = best
    paged = not found_vol.get('pg')
    more = {
        'terms': j['found'], 'missing': [t for t in terms if t not in j['found']],
        'hint': j['hint_found'], 'hint_missing': [h for h in hint if h not in j['hint_found']],
        'found': where(found_vol, number, many) if paged else None,
        'leaf': citelib.leaf_address(source, found_vol, number if paged else None),
    }
    if j['ok']:
        return done('verified', f'{len(j["found"])} of {len(terms)} terms on {where(found_vol, number, many)}'
                    + ('; put this page in the marker' if paged else ''), **more)
    return done('terms-missing', f'no page of the book shows enough of the terms; the best page shows '
                f'{len(j["found"])} of {len(terms)}', **more)


ORDER = ('s', 'loc', 'hash', 'status', 'terms', 'missing', 'hint', 'hint_missing', 'offset', 'found', 'leaf')


def render(entries: list[dict]) -> str:
    """The file <slug>.cites.json: one result per line, sorted, the same bytes for the same results."""
    unique = {(e['s'], e['loc'], e['hash']): e for e in entries}
    lines = []
    for key in sorted(unique):
        e = unique[key]
        lines.append(json.dumps({k: e[k] for k in ORDER if k in e}, ensure_ascii=False, separators=(',', ':')))
    return '{"v":1,"cites":[\n' + ',\n'.join(lines) + '\n]}\n'


def cites_file(prose: Path) -> Path:
    return prose.with_name(prose.stem + '.cites.json')


def prose_files(args: list[str]) -> list[Path]:
    if args:
        return sorted(Path(a).resolve() for a in args)
    return sorted(p for p in citelib.CONTENT.rglob('*.md'))


def main() -> int:
    ap = argparse.ArgumentParser(description='The citation checker.')
    ap.add_argument('files', nargs='*', help='prose files; default: every .md file under content/')
    ap.add_argument('--check', action='store_true', help='write nothing; fail when a stored result would change')
    ap.add_argument('--verbose', action='store_true', help='also show the markers that pass')
    ap.add_argument('--index', type=Path, help='the library index (default: $EGYPT_INDEX, then the LaCie)')
    args = ap.parse_args()

    sources = citelib.load_sources()
    variants = citelib.load_variants()
    books = Books(args.index)
    counts = dict.fromkeys(STATUSES, 0)
    malformed = stale = 0
    for file in prose_files(args.files):
        try:
            shown = file.relative_to(citelib.ROOT)
        except ValueError:
            shown = file
        markers = citelib.find_markers(file.read_text(encoding='utf-8'))
        target = cites_file(file)
        entries = []
        for marker in markers:
            if 'error' in marker:
                malformed += 1
                print(f'{shown}:{marker["line"]}  malformed  {marker["raw"]}  {marker["error"]}')
                continue
            try:
                entry, say = verify_marker(marker, sources, books, variants)
            except FileNotFoundError as err:
                print(err, file=sys.stderr)
                return 2
            entries.append(entry)
            counts[entry['status']] += 1
            if args.verbose or entry['status'] in BAD:
                print(f'{shown}:{marker["line"]}  {entry["status"]}  {marker["raw"]}  {say}')
                if args.verbose:
                    for key in ('terms', 'missing', 'hint', 'hint_missing', 'leaf'):
                        if key in entry:
                            value = entry[key] if isinstance(entry[key], str) else ', '.join(entry[key])
                            print(f'    {key}: {value}')
        text = render(entries) if entries else None
        old = target.read_text(encoding='utf-8') if target.exists() else None
        if text != old:
            if args.check:
                stale += 1
                print(f'{shown}: the stored results are out of date; run tools/cite/verify.py')
            elif text is None:
                target.unlink()
            else:
                target.write_text(text, encoding='utf-8')
    total = sum(counts.values())
    print(f'{total} markers: ' + ', '.join(f'{counts[s]} {s}' for s in STATUSES if counts[s] or s == 'verified')
          + (f'; {malformed} malformed' if malformed else '') + (f'; {stale} files out of date' if stale else ''))
    if malformed:
        return 2
    return 1 if any(counts[s] for s in BAD) or stale else 0


if __name__ == '__main__':
    sys.exit(main())
