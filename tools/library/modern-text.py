#!/usr/bin/env python3
"""
The text of the documents on modern Egypt, page by page, for the library index.

  uv run --with pymupdf --with ocrmac python -I tools/library/modern-text.py [--only KEY,KEY] [--no-vision] [--force]
  uv run --with pymupdf python -I tools/library/modern-text.py --status

The documents are listed in tools/library/modern-documents.json; their files are under $EGYPT_RAW/modern/. For each
document the tool writes pages.json, book.txt and meta.json into $EGYPT_WORK/library/ocr/books/egypt-modern/<key>/: the
same three files that the OCR script writes for a book, so that scripts/build_index.py reads them as a volume of the
category `egypt-modern`. Nothing under $EGYPT_RAW is changed.

What a page is, by the kind of file (`how` in the list):

  pdf      The page of the PDF, counted from 1. A page with a text layer of 40 characters or more is copied; another
           page is drawn at 200 dpi and read by Apple Vision. `"layer": false` in the list means that the text layer
           of the file is not usable, and every page is read by Vision at the resolution of its picture (at 200 dpi
           when the page has no picture).
  frus     A volume of the Foreign Relations of the United States as TEI XML. The page is the printed page: the
           XML marks every page break (<pb n="123">). Only documents that concern Egypt are taken (see frus_scope).
           A printed page that holds no taken document has no row in the index.
  hansard  A page of the Historic Hansard site. The page is the column of the printed volume, which the HTML marks.
  html     Another web page: it is one page, page 1.

Vision counts as an OCR process: do not run this tool without --no-vision while two OCR processes are at work.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import os
import re
import sys
import time
import unicodedata
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = Path(os.environ.get('EGYPT_RAW', '/Volumes/LaCie/egypt-museum-raw'))
WORK = Path(os.environ.get('EGYPT_WORK', '/Volumes/egypt-build/out'))
TABLE = Path(__file__).with_name('modern-documents.json')
MIN_LAYER = 40
# The stamp on every page of a released CIA paper carries the number of the document (CIA-RDP…). On a faint scan Vision
# reads its first letter as G or O: "GIA-RDP…".
CIA_STAMP = re.compile(r'\b[CGO][IL]A(?=[^\w\s]?RDP\d)')

TEI = '{http://www.tei-c.org/ns/1.0}'
XML_ID = '{http://www.w3.org/XML/1998/namespace}id'
# Elements of TEI that start a new line of text.
BLOCKS = {'p', 'head', 'dateline', 'opener', 'closer', 'signed', 'salute', 'item', 'row', 'note', 'l', 'lg', 'list',
          'table', 'postscript', 'quote', 'div', 'figure', 'trailer', 'byline'}
BREAK = '\x00'
# A heading that says that the documents below it concern Egypt: the country, its union with Syria, the places of
# its modern history, and the dispute to which Egypt was a party.
EGYPT_HEAD = re.compile(r'Egypt|United Arab Republic|Suez|Cairo|Aswan|Sinai|Arab-Israeli')
# A document names Egypt (for a volume in which no heading does).
EGYPT_TEXT = re.compile(r'\bEgypt(?:ian)?s?\b|United Arab Republic|\bU\.A\.R\.|\bUAR\b|\bCairo\b|\bSuez\b|\bKhedive\b')
TEXT_RULE_MIN = 2


def local(tag: str) -> str:
    return tag.rsplit('}', 1)[-1] if isinstance(tag, str) else ''


def page_number(n: str | None) -> int | None:
    """The printed page number of a page break: '123' and '[123]' are 123; 'III', 'A1' and '[]' are no number."""
    m = re.fullmatch(r'\[?([1-9][0-9]{0,4})\]?', (n or '').strip())
    return int(m.group(1)) if m else None


def own_head(div: ET.Element) -> str:
    """The heading of a division, without the text of its notes."""
    head = div.find(f'{TEI}head')
    if head is None:
        return ''
    parts: list[str] = []

    def walk(e: ET.Element) -> None:
        if local(e.tag) == 'note':
            return
        parts.append(e.text or '')
        for c in e:
            walk(c)
            parts.append(c.tail or '')

    walk(head)
    return ' '.join(''.join(parts).split())


def tidy_lines(raw: str) -> str:
    lines = (' '.join(piece.split()) for piece in raw.split(BREAK))
    return unicodedata.normalize('NFC', '\n'.join(line for line in lines if line))


def frus_scope(root: ET.Element) -> tuple[set[ET.Element], dict]:
    """
    The documents of a volume that concern Egypt, and how they were chosen.
    1. A document below a division (compilation, chapter, subchapter) whose heading matches EGYPT_HEAD is taken.
    2. When no heading of the volume matches, a document is taken when its text names Egypt TEXT_RULE_MIN times or
       more (EGYPT_TEXT).
    """
    body = root.find(f'.//{TEI}body')
    taken: set[ET.Element] = set()
    heads: list[str] = []
    total = 0

    def walk(div: ET.Element, inside: bool) -> None:
        nonlocal total
        for d in div.findall(f'{TEI}div'):
            if d.get('type') == 'document':
                total += 1
                if inside:
                    taken.add(d)
                continue
            head = own_head(d)
            hit = bool(EGYPT_HEAD.search(head))
            if hit and not inside:
                heads.append(f'{d.get(XML_ID) or d.get("type")}: {head[:120]}')
            walk(d, inside or hit)

    if body is not None:
        walk(body, False)
    rule = 'headings'
    if not heads and body is not None:
        rule = f'text (a document that names Egypt {TEXT_RULE_MIN} times or more)'
        for d in body.iter(f'{TEI}div'):
            if d.get('type') == 'document' and len(EGYPT_TEXT.findall(' '.join(d.itertext()))) >= TEXT_RULE_MIN:
                taken.add(d)
    return taken, {'rule': rule, 'headings': heads, 'documents': total, 'documents_taken': len(taken)}


def frus_pages(root: ET.Element, taken: set[ET.Element]) -> tuple[dict[int, str], dict]:
    """The text of the taken documents by printed page."""
    raw: dict[int, list[str]] = {}
    state = {'page': None, 'take': 0}
    info = {'page_breaks': 0, 'numbered': 0, 'first': None, 'last': None, 'repeated': 0, 'backward': 0}
    seen: set[int] = set()

    def emit(text: str) -> None:
        if state['take'] and state['page'] is not None and text:
            raw.setdefault(state['page'], []).append(text)

    def walk(e: ET.Element) -> None:
        tag = local(e.tag)
        if tag == 'pb':
            info['page_breaks'] += 1
            n = page_number(e.get('n'))
            if n is not None:
                info['numbered'] += 1
                if n in seen:
                    info['repeated'] += 1
                if info['last'] is not None and n < info['last']:
                    info['backward'] += 1
                seen.add(n)
                info['first'] = n if info['first'] is None else min(info['first'], n)
                info['last'] = n if info['last'] is None else max(info['last'], n)
                state['page'] = n
            # A page without a number (a plate, a blank) keeps the number before it.
            return
        mine = e in taken
        if mine:
            state['take'] += 1
        block = tag in BLOCKS
        if block:
            emit(BREAK)
        emit(e.text or '')
        for c in e:
            walk(c)
            emit(c.tail or '')
        if block:
            emit(BREAK)
        if mine:
            state['take'] -= 1

    text = root.find(f'{TEI}text')
    walk(text if text is not None else root)
    pages = {n: tidy_lines(''.join(parts)) for n, parts in raw.items()}
    return {n: t for n, t in pages.items() if t}, info


class _Text(HTMLParser):
    """The text of a web page without its scripts, menus and forms; `marks` are the Hansard columns."""
    SKIP = {'script', 'style', 'noscript', 'nav', 'header', 'footer', 'form', 'select', 'button', 'svg', 'iframe'}
    LINE = {'p', 'div', 'br', 'li', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'td', 'th', 'blockquote', 'section', 'article', 'table', 'ul', 'ol'}
    VOID = {'br', 'img', 'hr', 'input', 'meta', 'link', 'area', 'base', 'col', 'embed', 'source', 'track', 'wbr'}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.skip: list[str] = []
        self.title = ''
        self.in_title = False
        self.column: str | None = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'title':
            self.in_title = True
        if tag in self.SKIP and tag not in self.VOID:
            self.skip.append(tag)
        if tag == 'a' and 'column-permalink' in (a.get('class') or ''):
            m = re.fullmatch(r'column_([0-9]+)', a.get('id') or '')
            if m:
                self.parts.append(f'{BREAK}COLUMN {m.group(1)}{BREAK}')
                self.column = 'open'
        if tag in self.LINE:
            self.parts.append('\n')

    def handle_endtag(self, tag):
        if tag == 'title':
            self.in_title = False
        if self.skip and self.skip[-1] == tag:
            self.skip.pop()
        if tag == 'a' and self.column == 'open':
            self.column = None
        if tag in self.LINE:
            self.parts.append('\n')

    def handle_data(self, data):
        if self.in_title:
            self.title += data
        elif not self.skip and self.column != 'open':  # the number inside a column mark is not text
            self.parts.append(data)


def clean_text(text: str) -> str:
    lines = (' '.join(line.split()) for line in text.replace('\xa0', ' ').split('\n'))
    return unicodedata.normalize('NFC', '\n'.join(line for line in lines if line))


def html_pages(source: str, columns: bool) -> tuple[dict[int, str], str]:
    """The text of a web page: one page, or the columns of a Hansard page. Returns the pages and the title."""
    p = _Text()
    p.feed(source)
    p.close()
    whole = ''.join(p.parts)
    title = ' '.join(p.title.split())
    if not columns:
        return {1: clean_text(whole.replace(BREAK, '\n'))}, title
    pages: dict[int, str] = {}
    pieces = re.split(f'{BREAK}COLUMN ([0-9]+){BREAK}', whole)
    lead = clean_text(pieces[0])
    for i in range(1, len(pieces), 2):
        n = int(pieces[i])
        text = clean_text(pieces[i + 1])
        if lead:  # the heading of the debate stands before the first column mark
            text, lead = (lead + '\n' + text).strip(), ''
        pages[n] = (pages.get(n, '') + '\n' + text).strip()
    if not pages:
        pages = {1: lead}
    return {n: t for n, t in pages.items() if t}, title


def vision_module():
    spec = importlib.util.spec_from_file_location('ocr_vision', Path(__file__).with_name('ocr-vision.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def cia_stamp(text: str) -> str:
    """The release stamp of a CIA paper with its first word read right."""
    return CIA_STAMP.sub('CIA', text)


def pdf_pages(path: Path, lang: str, layer: bool, vision: bool, work: Path) -> tuple[list[dict], int] | None:
    """The pages of a PDF. None when a page needs Vision and Vision is not allowed."""
    import pymupdf
    doc = pymupdf.open(path)
    texts = [(page.get_text('text').strip() if layer else '') for page in doc]
    need = [i for i, t in enumerate(texts) if len(t) < MIN_LAYER]
    if need and not vision:
        return None
    pages: list[dict] = []
    if need:
        from ocrmac import ocrmac
        ov = vision_module()
        png = work / 'page.png'
    for i, t in enumerate(texts):
        if len(t) >= MIN_LAYER:
            pages.append({'page': i + 1, 'text': unicodedata.normalize('NFC', t), 'source': 'layer'})
            continue
        page = doc[i]
        dpi = 200 if layer else ov.dpi_of(page.rect.width, page.rect.height, [(im[2], im[3]) for im in page.get_images(full=True)], 'native', 0)
        page.get_pixmap(dpi=dpi).save(str(png))
        res = ocrmac.OCR(str(png), language_preference=lang.split(','), recognition_level='accurate').recognize()
        boxes = [(unicodedata.normalize('NFC', r[0]), r[1], tuple(r[2])) for r in res]
        pages.append({'page': i + 1, 'text': ov.reading_order(boxes, lang.startswith('ar')), 'source': 'ocr'})
    if need:
        png.unlink(missing_ok=True)
    return pages, doc.page_count


def write(out: Path, pages: list[dict], meta: dict) -> None:
    out.mkdir(parents=True, exist_ok=True)
    pages = sorted(pages, key=lambda p: p['page'])
    (out / 'pages.json').write_text(json.dumps(pages, ensure_ascii=False), encoding='utf8')
    (out / 'book.txt').write_text('\n'.join(f"\n\n===== [p{p['page']}] =====\n{p['text']}" for p in pages), encoding='utf8')
    meta = {**meta, 'chars': sum(len(p['text']) for p in pages), 'text_pages': sum(1 for p in pages if p['text'].strip()),
            'layer_pages': sum(1 for p in pages if p.get('source') == 'layer'), 'ocr_pages': sum(1 for p in pages if p.get('source') == 'ocr'),
            'script': 'tools/library/modern-text.py'}
    (out / 'meta.json').write_text(json.dumps(meta, ensure_ascii=False), encoding='utf8')


def load_table(path: Path = TABLE) -> list[dict]:
    docs = json.loads(path.read_text(encoding='utf8'))['documents']
    keys = [d['key'] for d in docs]
    twice = sorted({k for k in keys if keys.count(k) > 1})
    if twice:
        raise SystemExit(f'the list names a key twice: {", ".join(twice)}')
    for d in docs:
        if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', d['key']):
            raise SystemExit(f'the key "{d["key"]}" is not a slug')
        if not d['path'].startswith('modern/') or '..' in d['path']:
            raise SystemExit(f'{d["key"]}: the path must be under modern/')
    return docs


def process(d: dict, out: Path, vision: bool) -> str:
    """Writes the three files of one document. Returns a line that says what was done."""
    src = RAW / d['path']
    how = d['how']
    if how == 'pdf':
        out.mkdir(parents=True, exist_ok=True)
        got = pdf_pages(src, d.get('ocr_lang') or 'en-US', d.get('layer', True), vision, out)
        if got is None:
            return 'waits for Vision'
        pages, count = got
        if d['key'].startswith('cia-rdp'):
            pages = [{**p, 'text': cia_stamp(p['text'])} for p in pages]
        write(out, pages, {'pdf': src.name, 'pages': count, 'how': how, 'lang': d.get('ocr_lang') or 'en-US'})
        return f'{count} pages: {sum(1 for p in pages if p["source"] == "layer")} from the layer, {sum(1 for p in pages if p["source"] == "ocr")} by Vision'
    if how == 'frus':
        root = ET.parse(src).getroot()
        taken, scope = frus_scope(root)
        by_page, info = frus_pages(root, taken)
        pages = [{'page': n, 'text': t, 'source': 'xml'} for n, t in by_page.items()]
        write(out, pages, {'pdf': src.name, 'pages': info['last'] or 0, 'how': how, 'scope': scope, 'page_breaks': info})
        return (f'{scope["documents_taken"]} of {scope["documents"]} documents ({scope["rule"]}); {len(pages)} printed pages with text, '
                f'pages {min(by_page) if by_page else 0} to {max(by_page) if by_page else 0}; the volume ends at page {info["last"]}; '
                f'page numbers repeated {info["repeated"]}, backward {info["backward"]}')
    if how in ('html', 'hansard'):
        by_page, title = html_pages(src.read_text(encoding='utf8', errors='replace'), how == 'hansard')
        pages = [{'page': n, 'text': t, 'source': 'html'} for n, t in by_page.items()]
        write(out, pages, {'pdf': src.name, 'pages': max(by_page) if by_page else 0, 'how': how, 'title': title})
        return f'{len(pages)} pages ({"columns " + str(min(by_page)) + " to " + str(max(by_page)) if how == "hansard" else "the whole web page"}), {sum(len(t) for t in by_page.values())} characters'
    raise SystemExit(f'{d["key"]}: unknown way "{how}"')


def main() -> int:
    ap = argparse.ArgumentParser(description='The text of the documents on modern Egypt, page by page.')
    ap.add_argument('--only', default='', help='keys, separated by commas')
    ap.add_argument('--no-vision', action='store_true', help='leave a document that has a page without a text layer')
    ap.add_argument('--force', action='store_true', help='read a document again that is already done')
    ap.add_argument('--status', action='store_true')
    ap.add_argument('--out', type=Path, default=WORK / 'library' / 'ocr' / 'books' / 'egypt-modern')
    a = ap.parse_args()
    docs = load_table()
    only = {k for k in a.only.split(',') if k}
    unknown = only - {d['key'] for d in docs}
    if unknown:
        raise SystemExit(f'not in the list: {", ".join(sorted(unknown))}')
    done = waits = 0
    for d in docs:
        if only and d['key'] not in only:
            continue
        out = a.out / d['key']
        src = RAW / d['path']
        if not src.exists():
            print(f'{d["key"]}: THE FILE IS NOT THERE: {src}', flush=True)
            continue
        complete = (out / 'pages.json').exists() and (out / 'meta.json').exists()
        if a.status:
            meta = json.loads((out / 'meta.json').read_text(encoding='utf8')) if complete else {}
            print(f'{d["key"]}: ' + (f'done, {meta.get("text_pages")} pages with text of {meta.get("pages")}; layer {meta.get("layer_pages")}, Vision {meta.get("ocr_pages")}' if complete else 'not done'))
            done += complete
            continue
        if complete and not a.force:
            done += 1
            continue
        t0 = time.time()
        say = process(d, out, not a.no_vision)
        if say == 'waits for Vision':
            waits += 1
        else:
            done += 1
        print(f'{d["key"]}: {say} ({time.time() - t0:.0f} s)', flush=True)
    print(f'{done} documents done' + (f', {waits} wait for Vision' if waits else '') + f' of {len(only) or len(docs)}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
