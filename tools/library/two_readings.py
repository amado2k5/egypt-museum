#!/usr/bin/env python3
"""Two readings of one English scan, the text layer of the PDF and Apple Vision, made into one.

    python3 -I tools/library/two_readings.py <layer pages.json> <vision pages.json>              # compare, write nothing
    python3 -I tools/library/two_readings.py <layer pages.json> <vision pages.json> --out DIR    # and write the joined reading

Vision writes better names than an old text layer ("Eameses" for "Rameses"), but here and there it leaves out a whole line.
The joined reading is the page of Vision with the lost lines put back from the layer, each in its place. A lost line is a run of
7 words or more that the layer has, that is English, and whose words are not on the page of Vision. Where the place cannot be
found, the whole page comes from the layer. --out writes pages.json, book.txt and meta.json (`put_back`: page → lines).

Which reading a book deserves is a decision for a person: docs/engineering/10-library-and-citations.md, section 8.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

WORD_LIST = Path('/usr/share/dict/words')
RUN = 7


def word_list(path: Path = WORD_LIST) -> set[str]:
    return {w.strip().lower() for w in path.read_text(encoding='utf8', errors='replace').splitlines()}


def fold(text: str) -> str:
    return ''.join(c for c in unicodedata.normalize('NFKD', text) if not unicodedata.combining(c)).lower()


def words(text: str) -> list[tuple[str, int, int]]:
    """The words of two letters or more: folded, with their place in the text."""
    return [(fold(m[0]), m.start(), m.end()) for m in re.finditer(r'[^\W\d_]{2,}', text)]


def known(word: str, english: set[str]) -> bool:
    return word in english or (word.endswith('s') and word[:-1] in english)


def lost_runs(have: str, other: str, english: set[str]) -> list[tuple[int, int]]:
    """The runs of words of one reading that the other does not have, as (first word, word after the last). A run of letters
    without sense is not one."""
    x, y = [w for w, _, _ in words(have)], [w for w, _, _ in words(other)]
    triples = set(zip(y, y[1:], y[2:]))
    there = set(y)
    shared = [any(tuple(x[k:k + 3]) in triples for k in range(max(0, i - 2), i + 1)) for i in range(len(x))]
    out = []
    first = 0
    for i in range(len(x) + 1):
        if i < len(x) and not shared[i]:
            continue
        run = x[first:i]
        long = [w for w in run if len(w) > 4]
        good = [w for w in long if known(w, english)]
        if len(run) >= RUN and len(good) >= max(3, 0.6 * len(long)) and sum(w in there for w in good) <= len(good) / 3:
            out.append((first, i))
        first = i + 1
    return out


def put_back(layer: str, vision: str, runs: list[tuple[int, int]]) -> str | None:
    """The page of Vision with the lost runs in their places: after the three words that stand before the run in both
    readings, or before the three words that follow it. None when a run has no such place."""
    x, y = words(layer), words(vision)
    at = {}
    for k in range(len(y) - 2):
        at.setdefault((y[k][0], y[k + 1][0], y[k + 2][0]), k)
    places = []
    for first, end in runs:
        text = layer[x[first][1]:x[end - 1][2]]
        before = at.get(tuple(w for w, _, _ in x[first - 3:first])) if first >= 3 else None
        after = at.get(tuple(w for w, _, _ in x[end:end + 3]))
        if before is not None:
            places.append((y[before + 2][2], text))
        elif after is not None:
            places.append((y[after][1], text))
        else:
            return None
    for place, text in sorted(places, reverse=True):
        vision = f'{vision[:place]}\n{text}\n{vision[place:].lstrip()}'
    return vision


def measure(pages: dict[int, str], english: set[str]) -> dict:
    n = checked = hits = broken = 0
    names: Counter = Counter()
    for text in pages.values():
        for t in re.findall(r'[^\W\d_]+', text):
            n += 1
            if len(t) >= 3 and t.isascii():
                checked += 1
                hits += known(t.lower(), english)
            if len(t) >= 4 and t[0].isupper() and not t.isupper():
                names[fold(t)] += 1
        broken += len(re.findall(r'[A-Za-z][\^?/\\|<>*~_=+][A-Za-z]|[a-z][A-Z][a-z]', text))
    return {'words': n, 'known': 100 * hits / max(checked, 1), 'names once': sum(v == 1 for v in names.values()),
            'broken per 1000': 1000 * broken / max(n, 1)}


def join(layer: dict[int, str], vision: dict[int, str], english: set[str]) -> tuple[list[dict], dict[int, list[str]]]:
    """The pages of the joined reading, and the lines that came back from the layer."""
    pages, back = [], {}
    for n in sorted(layer.keys() | vision.keys()):
        a, b = layer.get(n, ''), vision.get(n, '')
        runs = lost_runs(a, b, english)
        text, source = b, 'ocr'
        if runs:
            x = words(a)
            back[n] = [a[x[i][1]:x[j - 1][2]] for i, j in runs]
            joined = put_back(a, b, runs)
            text, source = (a, 'layer') if joined is None else (joined, 'ocr')
        pages.append({'page': n, 'text': text, 'source': source})
    return pages, back


def read(path: str) -> dict[int, str]:
    return {int(p['page']): p.get('text') or '' for p in json.loads(Path(path).read_text(encoding='utf8'))}


def main() -> int:
    ap = argparse.ArgumentParser(description='Compare two readings of one English scan, and join them.')
    ap.add_argument('layer')
    ap.add_argument('vision')
    ap.add_argument('--out', type=Path)
    ap.add_argument('--show', type=int, default=0, help='print this many of the runs that Vision lost')
    a = ap.parse_args()
    english = word_list()
    layer, vision = read(a.layer), read(a.vision)
    pages, back = join(layer, vision, english)
    other = sum(bool(lost_runs(vision[n], layer.get(n, ''), english)) for n in vision)
    for name, book in (('layer', layer), ('vision', vision), ('joined', {p['page']: p['text'] for p in pages})):
        print(f'{name:7}', '  '.join(f'{k} {v:.1f}' if isinstance(v, float) else f'{k} {v}' for k, v in measure(book, english).items()))
    whole = [p['page'] for p in pages if p['source'] == 'layer']
    print(f'pages {len(pages)}; Vision lost a line on {len(back)}: {len(back) - len(whole)} with the line put back, {len(whole)} whole pages from '
          f'the layer {whole}; the layer lost a line on {other}')
    for n, run in [(n, r) for n, runs in back.items() for r in runs][:a.show]:
        print(f'  p.{n}  {" ".join(run.split())[:150]}')
    if a.out:
        a.out.mkdir(parents=True, exist_ok=True)
        meta = json.loads(Path(a.vision).with_name('meta.json').read_text(encoding='utf8'))
        meta |= {'chars': sum(len(p['text']) for p in pages), 'ocr_pages': sum(p['source'] == 'ocr' for p in pages),
                 'joined': 'tools/library/two_readings.py', 'layer_pages': whole,
                 'put_back': {n: len(r) for n, r in back.items()}}
        (a.out / 'pages.json').write_text(json.dumps(pages, ensure_ascii=False), encoding='utf8')
        (a.out / 'book.txt').write_text('\n'.join(f"\n\n===== [p{p['page']}] =====\n{p['text']}" for p in pages), encoding='utf8')
        (a.out / 'meta.json').write_text(json.dumps(meta, ensure_ascii=False), encoding='utf8')
    return 0


if __name__ == '__main__':
    sys.exit(main())
