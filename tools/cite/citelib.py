"""Shared parts of the citation tools: markers, sentences, hashes, terms, and the books of the library.

The marker reader, the sentence finder and the hash do the same as tools/cite/markers.ts. Both are tested against
tests/cite/vectors.json. Python standard library only, so that plain `python3` can run the unit tests.
See docs/engineering/10-library-and-citations.md.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sqlite3
import unicodedata
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / 'data'
CONTENT = ROOT / 'content'
RAW = Path(os.environ.get('EGYPT_RAW', '/Volumes/LaCie/egypt-museum-raw'))


def index_path() -> Path:
    return Path(os.environ.get('EGYPT_INDEX', RAW / 'index' / 'books.sqlite'))


# ---------------------------------------------------------------------------------------------------------------
# Markers and sentences (the same rules as tools/cite/markers.ts)

MARKER = re.compile(r'\{cite:([^{}\n]*)\}')
SLUG = re.compile(r'^[a-z0-9]+(?:-[a-z0-9]+)*$')
VOLUME = re.compile(r'^v\.([0-9A-Za-z][0-9A-Za-z-]{0,23})$')
PAGE = re.compile(r'^p\.([1-9][0-9]{0,4})$')
LINE_START = re.compile(r'^ *(?:[-*+] +|[0-9]{1,3}[.)] +|#{1,6} +|> ?|\|)')
ABBREVIATIONS = {'ca', 'cf', 'st', 'dr', 'mr', 'mrs', 'ms', 'prof', 'vol', 'vols', 'no', 'nos', 'pp', 'fig', 'figs',
                 'pl', 'pls', 'ed', 'eds', 'ibid', 'approx', 'mt', 'ft', 'col', 'capt', 'gen', 'viz', 'vs'}
CLOSERS = '"\'\u201d\u2019)]\u00bb'
OPENERS = '"\'\u201c\u2018([\u00ab'
SPACES = re.compile('[\t\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]')
QUOTED = re.compile('^(.*?) *["\u201c]([^"\u201c\u201d]*)["\u201d]$')
NOT_NEWLINE = re.compile(r'[^\n]')


def sentence_hash(sentence: str) -> str:
    """The hash that ties a stored result to the sentence it was made for."""
    return hashlib.sha256(unicodedata.normalize('NFC', sentence).encode('utf-8')).hexdigest()[:16]


def _is_letter(ch: str) -> bool:
    return ch.lower() != ch.upper()


def _is_lower(ch: str) -> bool:
    return ch != ch.upper() and ch == ch.lower()


def _has_word(text: str) -> bool:
    return any(c.isalpha() or c.isnumeric() for c in text)


def parse_marker(body: str) -> dict:
    """Reads the inside of a marker (the text between `{cite:` and `}`)."""
    rest = body.strip(' ')
    hint = None
    quoted = QUOTED.match(rest)
    if quoted:
        rest = quoted.group(1).strip(' ')
        hint = [w.strip(' ') for w in quoted.group(2).split('|') if w.strip(' ')]
        if not hint:
            return {'slug': '', 'loc': '', 'error': 'the hint is empty'}
    elif re.search('["\u201c\u201d]', rest):
        return {'slug': '', 'loc': '', 'error': 'a quotation mark is not closed'}
    parts = [p for p in rest.split(' ') if p]
    slug = parts[0] if parts else ''
    if not SLUG.match(slug):
        return {'slug': slug, 'loc': '', 'error': f'"{slug}" is not the slug of a source'}
    more = parts[1:]
    out: dict = {'slug': slug, 'loc': ''}
    if hint:
        out['hint'] = hint
    if not more:
        return out
    if re.match(r'^[vp]\.', more[0]):
        v = VOLUME.match(more[0])
        p = PAGE.match(more[1 if v else 0]) if len(more) > (1 if v else 0) else None
        if len(more) != (1 if v else 0) + (1 if p else 0):
            out['error'] = f'"{" ".join(more)}" is not a volume and a page: write v.2 p.121, p.121 or v.2'
            return out
        if v:
            out['volume'] = v.group(1)
        if p:
            out['page'] = int(p.group(1))
        out['loc'] = ' '.join(more)
        return out
    out['locator'] = ' '.join(more)
    out['loc'] = out['locator']
    return out


def _blank(text: str, start: int, end: int) -> str:
    return text[:start] + NOT_NEWLINE.sub(' ', text[start:end]) + text[end:]


def prose_only(source: str) -> str:
    """The text with the front matter, fenced code, inline code and HTML comments made blank."""
    text = unicodedata.normalize('NFC', source).replace('\r\n', '\n').replace('\r', '\n')
    text = SPACES.sub(' ', text)
    lines = text.split('\n')
    offset = 0
    fence = ''
    front = lines[0] == '---'
    for i, line in enumerate(lines):
        end = offset + len(line)
        mark = re.match(r'^ {0,3}(```|~~~)', line)
        if front:
            text = _blank(text, offset, end)
            if i > 0 and line == '---':
                front = False
        elif fence:
            text = _blank(text, offset, end)
            if mark and mark.group(1) == fence:
                fence = ''
        elif mark:
            fence = mark.group(1)
            text = _blank(text, offset, end)
        offset = end + 1
    for pattern in (re.compile(r'<!--.*?-->', re.S), re.compile(r'`[^`\n]*`')):
        text = pattern.sub(lambda m: NOT_NEWLINE.sub(' ', m.group(0)), text)
    return text


def sentence_before(before: str) -> str:
    """The sentence that ends where a marker stands. `before` is the text of the block up to the marker."""
    lines = before.split('\n')
    first = 0
    for i in range(len(lines) - 1, -1, -1):
        if LINE_START.match(lines[i]):
            first = i
            break
    lines[first] = LINE_START.sub('', lines[first], count=1)
    text = MARKER.sub(' ', ' '.join(lines[first:]))
    text = re.sub(r' ([.,;:!?])', r'\1', re.sub(' +', ' ', text)).strip(' ')
    start = 0
    for i, ch in enumerate(text):
        if ch not in '.!?\u2026':
            continue
        j = i + 1
        while j < len(text) and text[j] in CLOSERS:
            j += 1
        if j >= len(text) or text[j] != ' ':
            continue
        k = j + 1
        while k < len(text) and text[k] in OPENERS:
            k += 1
        if k >= len(text) or _is_lower(text[k]):
            continue
        if ch == '.':
            w = i
            while w > 0 and _is_letter(text[w - 1]):
                w -= 1
            word = text[w:i]
            if len(word) == 1 or word.lower() in ABBREVIATIONS:
                continue
        if not _has_word(text[j + 1:]):
            continue
        start = j + 1
    return text[start:].strip(' ')


def find_markers(source: str) -> list[dict]:
    """Every citation marker of a prose file, in the order of the file."""
    text = prose_only(source)
    out = []
    blocks = []
    offset = 0
    block_start = -1
    for line in text.split('\n'):
        if line.strip(' ') == '':
            if block_start >= 0:
                blocks.append((block_start, offset))
            block_start = -1
        elif block_start < 0:
            block_start = offset
        offset += len(line) + 1
    if block_start >= 0:
        blocks.append((block_start, len(text)))
    for start, end in blocks:
        block = text[start:end]
        for m in MARKER.finditer(block):
            marker = {'raw': m.group(0), 'line': text.count('\n', 0, start + m.start()) + 1}
            marker.update(parse_marker(m.group(1)))
            marker['sentence'] = sentence_before(block[:m.start()])
            marker['hash'] = sentence_hash(marker['sentence'])
            if 'error' not in marker and not _has_word(marker['sentence']):
                marker['error'] = 'the marker follows no sentence'
            out.append(marker)
    return out


# ---------------------------------------------------------------------------------------------------------------
# Terms: the words of a sentence that a page must show

# Words that say nothing about which page it is: grammar words, and words that are on most pages of this library.
STOP = set('''
a an and are as at be been but by for from had has have he her his in is it its not of on or she that the their
there these they this those to was were which who whom whose with after before during when while although
because since until under over between among against through into onto upon about above below near within without
according also both each either every first second third fourth fifth last later early earlier late many most
more much some such only other another same several few all any here then than thus however therefore perhaps
one two three four five six seven eight nine ten eleven twelve hundred thousand
i ii iii iv v vi vii viii ix x xi xii xiii xiv xv xvi xvii xviii xix xx
january february march april may june july august september october november december
bc bce ad ce ah century centuries year years reign reigned dynasty dynasties kingdom period
egypt egyptian egyptians ancient old middle new upper lower great king kings queen pharaoh pharaohs god gods
goddess temple tomb pyramid north south east west northern southern eastern western
eighteenth nineteenth twentieth thirteenth fourteenth fifteenth sixteenth seventeenth eleventh twelfth
ibn bin abu abi umm bint al el ad ar as at az ed en er es et de du des la le les von van der den
today now still yet once again often usually probably possibly modern local inside outside nearby together
despite like unlike following based built made found known called named located dated dating written born died
building work works construction excavation excavations scholars archaeologists visitors nothing little what how
why where our we you if so no its them him
'''.split())

# Forms that books use for one name. An aid to matching only: each line is one name. Every form was found in
# the index of the library on the day the list was made (see the engineering document).
VARIANTS_FILE = Path(__file__).with_name('variants.json')

_ARABIC_FOLD = str.maketrans({
    'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ئ': 'ي', 'ؤ': 'و', 'ة': 'ه', 'ک': 'ك', 'ی': 'ي',
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
    '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
    'ـ': None,
})
_QUOTE_MARKS = str.maketrans({c: None for c in '\u02bb\u02bc\u02bd\u02be\u02bf\u02c0\u02c1\u2018\u2019`\u00b4'})


def fold(text: str) -> str:
    """
    One form for comparing: lower case, no diacritics, no marks for ayn and hamza, one form of each Arabic
    letter that scribes and scanners write in two ways, Western digits.
    """
    text = unicodedata.normalize('NFKD', text.translate(_QUOTE_MARKS))
    text = ''.join(c for c in text if not unicodedata.combining(c))
    return text.casefold().translate(_ARABIC_FOLD)


def words(text: str) -> list[str]:
    """The folded words of a text: runs of letters and digits. A number keeps no separators (1,200 gives 1200)."""
    text = re.sub(r'(?<=\d)[,.\u066c](?=\d{3}(?!\d))', '', fold(text))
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


def loose(word: str) -> str:
    """
    A key that is the same for the usual ways to write one Arabic or Egyptian name in Latin letters:
    Maqrizi and Makrizi, Muhammad and Mohammed, Qaytbay and Kaitbey, Tulun and Touloun.
    """
    w = word
    for a, b in (('ou', 'u'), ('oo', 'u'), ('ee', 'i'), ('ph', 'f'), ('dj', 'j'), ('q', 'k'), ('c', 'k'),
                 ('y', 'i'), ('e', 'a'), ('o', 'u'), ('w', 'u')):
        w = w.replace(a, b)
    w = re.sub(r'(.)\1+', r'\1', w)
    if len(w) > 4 and w.endswith('h'):
        w = w[:-1]
    return w


def strip_markup(sentence: str) -> str:
    """A sentence without the Markdown that is not text: link targets, emphasis marks, the heading of a table."""
    text = re.sub(r'!?\[([^\]]*)\]\([^)]*\)', r'\1', sentence)
    text = re.sub(r'<[^>]+>', ' ', text)
    return re.sub(r'[*_~|]+', ' ', text)


def extract_terms(sentence: str, exclude: frozenset[str] | set[str] = frozenset()) -> list[str]:
    """
    The distinctive terms of a sentence, in the order of the sentence: proper names (words that start with a
    capital letter and are not stop words) and numbers of two digits or more. `exclude` holds folded words that
    must not count, for example the name of the author of the cited book.
    """
    text = strip_markup(sentence)
    out: list[str] = []
    seen: set[str] = set()
    for m in re.finditer(r"[^\W\d_]+(?:[-'\u2019\u02bf\u02be][^\W\d_]+)*|\d+(?:[.,]\d{3})*(?:\.\d+)?", text):
        token = m.group(0)
        if token[0].isdigit():
            key = re.sub(r'[.,](?=\d{3}(?!\d))', '', token)
            if len(key) < 2 or key in seen:
                continue
            seen.add(key)
            out.append(token)
            continue
        # The parts of a name with hyphens count one by one: al-Maqrizi gives Maqrizi, Deir el-Bahari gives both.
        for part in re.split(r"[-'\u2019\u02bf\u02be]", token):
            if not part or not part[0].isupper():
                continue
            key = fold(part)
            if len(key) < 3 or key in STOP or key in exclude or key in seen:
                continue
            seen.add(key)
            out.append(part)
    return out


_ARABIC_PREFIX = re.compile('^[\u0648\u0641]?(?:\u0644\u0644|[\u0628\u0644\u0643]?(?:\u0627\u0644)?)')


def stem(word: str) -> str:
    """
    An Arabic word without the particles that are written as one word with it (wa-, fa-, bi-, li-, ka-, al-),
    when three letters or more remain. Any other word comes back as it is. The same rule is used for the page
    and for the term, so a word that only looks as if it had a particle still matches itself.
    """
    if not word or not ('\u0600' <= word[0] <= '\u06ff'):
        return word
    rest = _ARABIC_PREFIX.sub('', word, count=1)
    return rest if len(rest) >= 3 else word


class Page:
    """The text of one page, ready for looking up terms."""

    def __init__(self, text: str):
        # A word that the printer cut at the end of a line is one word again.
        joined = re.sub(r'(?<=[^\W\d_])[-\u00ad\u2010]\n(?=[^\W\d_])', '', text)
        self.words = [stem(w) for w in words(joined)]
        self.set = set(self.words)
        self.loose = {loose(w) for w in self.words if len(w) >= 4 and w.isascii()}
        self.text = ' ' + ' '.join(self.words) + ' '

    def has(self, term: str, variants: dict[str, list[str]] | None = None) -> bool:
        """True when the page shows the term: the same words, a usual other spelling, or a listed other form."""
        plain = words(term)
        ws = [stem(w) for w in plain]
        if not ws:
            return False
        if len(ws) == 1:
            w = ws[0]
            if w in self.set:
                return True
            if w.isdigit():
                return False
            if len(w) >= 4 and w.isascii() and loose(w) in self.loose:
                return True
        elif ' ' + ' '.join(ws) + ' ' in self.text:
            return True
        for other in (variants or {}).get(' '.join(plain), []):
            if ' ' + other + ' ' in self.text:
                return True
        return False


def load_variants(path: Path = VARIANTS_FILE) -> dict[str, list[str]]:
    """Folded form of a name -> the folded other forms of the same name."""
    if not path.exists():
        return {}
    out: dict[str, list[str]] = {}
    for group in json.loads(path.read_text(encoding='utf-8'))['names']:
        forms = [' '.join(words(f)) for f in group]
        for f in forms:
            out.setdefault(f, [])
            out[f] += [g for g in forms if g != f and g not in out[f]]
    return out


def quran_ref(loc: str) -> dict:
    """A citation of the Qur'an, `12:21` or `12:21-29`, tested against the table of the suras (schema/quran-suras.json)."""
    table = json.loads((ROOT / 'schema' / 'quran-suras.json').read_text(encoding='utf-8'))
    m = re.match(r'^(\d{1,3}):(\d{1,3})(?:-(\d{1,3}))?$', loc.strip())
    if not m:
        return {'error': f'a citation of the Qur\'an is "quran <sura>:<verse>" or "quran <sura>:<verse>-<verse>", not "{loc}"'}
    n, first = int(m.group(1)), int(m.group(2))
    last = int(m.group(3)) if m.group(3) else first
    if n < 1 or n > len(table['suras']):
        return {'error': f'the Qur\'an has no sura {n}'}
    sura = table['suras'][n - 1]
    if first < 1 or last < first or last > sura['verses']:
        return {'error': f'sura {n} of the Qur\'an has {sura["verses"]} verses'}
    return {'sura': n, 'first': first, 'last': last, 'url': table['reader'].replace('{sura}', str(n)).replace('{verse}', str(first))}


def needed(count: int) -> int:
    """How many of `count` terms a page must show: half of them, and at least two when there are two."""
    return 0 if count == 0 else max(min(2, count), (count + 1) // 2)


# ---------------------------------------------------------------------------------------------------------------
# The books: source records and the index

def load_sources(data: Path = DATA, derived: Path | None = None) -> dict[str, dict]:
    """
    Source id -> {'label', 'authors' (folded words), 'vols', 'indexed'}. The volumes of a book of islam.museum
    that this museum uses again are in derived/library/im-sources.jsonl, because that record is not ours to edit.
    """
    out: dict[str, dict] = {}
    folder = data / 'source'
    for file in sorted(folder.glob('*.jsonl')) if folder.exists() else []:
        with file.open(encoding='utf-8') as fh:
            for line in fh:
                if not line.strip():
                    continue
                rec = json.loads(line)
                x = rec.get('x') or {}
                authors: set[str] = set()
                for fact in rec.get('facts', []):
                    if fact.get('k') == 'author':
                        authors.update(w for w in words(str(fact.get('v', ''))) if len(w) >= 3)
                out[rec['id']] = {'label': rec.get('label', ''), 'authors': authors, 'vols': x.get('vols', []),
                                  'indexed': bool(x.get('indexed')), 'page': rec.get('page')}
    reused = (derived or data.parent / 'derived') / 'library' / 'im-sources.jsonl'
    if reused.exists():
        for line in reused.read_text(encoding='utf-8').splitlines():
            if line.strip():
                entry = json.loads(line)
                if entry['id'] in out:
                    out[entry['id']]['vols'] = entry['x'].get('vols', [])
                    out[entry['id']]['indexed'] = bool(entry['x'].get('indexed'))
    return out


def open_index(path: Path | None = None) -> sqlite3.Connection:
    path = path or index_path()
    if not Path(path).exists():
        raise FileNotFoundError(f'The index is not at {path}. Set EGYPT_INDEX or EGYPT_RAW.')
    return sqlite3.connect(f'file:{path}?mode=ro', uri=True)


def leaf_address(source: dict, vol: dict, page: int | None) -> str | None:
    """
    The address of a page in the reader of the Internet Archive. The index counts pages from 1 and the reader
    counts leaves from 0, so page 121 is leaf n120. For one of several files of an item the address names the file
    (`file` of the volume: the name of the PDF without its ending); where the record does not know that name, the
    address of the item is the best there is. `site/lib/scan.ts` makes the same address.
    """
    if vol.get('pg'):
        return f'https://www.gutenberg.org/ebooks/{vol["pg"]}'
    ia = vol.get('ia')
    if not ia:
        return source.get('page')
    alone = sum(1 for v in source.get('vols', []) if v.get('ia') == ia) == 1
    file = '/' + quote(vol['file'], safe="!'()*") if vol.get('file') else ''
    if page is None or not (alone or file):
        return f'https://archive.org/details/{ia}'
    return f'https://archive.org/details/{ia}{file}/page/n{page - 1}'


def volume_spans(db: sqlite3.Connection, vol_ids: list[int], index: Path | None = None) -> dict[int, tuple[int, int]]:
    """
    Volume id -> (first row, last row) of its pages in the index. The rows of one volume follow one another, so a
    search can be limited to a book with a range of rows. The answer is kept in a small file beside the other
    work files, because the first reading of a cold disk is slow; a changed index makes the file void. Each
    index file has its own file of spans, so that a test index does not throw away the spans of the library.
    """
    index = Path(index or index_path())
    name = 'index-spans-' + hashlib.sha256(str(index.resolve()).encode('utf-8')).hexdigest()[:8] + '.json'
    work = Path(os.environ.get('EGYPT_WORK', '/Volumes/egypt-build/out')) / 'library' / name
    stat = index.stat()
    stamp = f'{index}:{stat.st_size}:{int(stat.st_mtime)}'
    known: dict[str, list[int]] = {}
    try:
        kept = json.loads(work.read_text(encoding='utf-8'))
        if kept.get('stamp') == stamp:
            known = kept['spans']
    except (OSError, ValueError):
        pass
    new = False
    for vol_id in vol_ids:
        if str(vol_id) not in known:
            lo, hi = db.execute('select min(rowid), max(rowid) from pages where vol_id = ?', (vol_id,)).fetchone()
            known[str(vol_id)] = [lo or 0, hi or -1]
            new = True
    if new:
        try:
            work.parent.mkdir(parents=True, exist_ok=True)
            work.write_text(json.dumps({'stamp': stamp, 'spans': known}), encoding='utf-8')
        except OSError:
            pass  # the file only saves time
    return {v: (known[str(v)][0], known[str(v)][1]) for v in vol_ids}
