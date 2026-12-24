#!/usr/bin/env python3
"""In the library: the pages of the open books that name a record.

For each record in scope the tool looks for the exact name in the full-text index of the library and writes the
best pages to derived/library/<class>-<nn>.jsonl, one line per record that has a match:

    {"id":"person/hatshepsut","hits":[{"s":"source/<slug>","v":1,"p":123,"n":3}]}

`s` is the source record of the book, `v` the volume label of the source record (a number when the label is a
number), `p` the page as the index counts it (the scan leaf, counted from 1) and `n` the number of pages of that
book that name the record. A text without pages (Project Gutenberg) has no `v` and no `p`. A record has at most
8 hits: one per book, the best page of the book, the books with the best pages first; of two scans or editions
of one work only one is kept. No text of a book is stored. The site generator reads these files; it does not
need the index.

Run (Python standard library only):

    uv run python tools/ingest/library-matches.py                  every record in scope
    uv run python tools/ingest/library-matches.py --explain deity/amun
    uv run python tools/ingest/library-matches.py --classes monument,state,deity,event,place

Two things keep a book out of a list. A book cannot name what is younger than itself: a record that begins after
the text was written gets no hit from it (a person counts from the age of 15). And schema/library-books.json names
the books that are not offered as reading on a subject, with the reason for each.

A name says which record is meant only when one record carries it. Fourteen places are called al-Rawda, so a page
that says "al-Rawda" is no page about any one of them: a name that several records of one class carry is not used
(`Carriers`). A record of a place is an exception when the page also names its district or its governorate close to the
name, and when no other place of the name lies there. A town and the district (markaz) around it are one place: the
name is the town's. And where one of the carriers alone has `imp` 1, a book means that one: the queen Nefertari of the
great temple, the city Mansoura. And a place is not looked for by a common word (al-Qasr, "the palace"), by the name of a person or
a god, by a first name, or by a date; and a village with a name of one word, or a name such as Abu Talib, needs its district or governorate too. An Arabic name of one word is used for the best-known places only.

Scope: every record with `imp` 1 or 2, and every record of the classes in --classes. Class `source` is left out.
The run can be stopped and started again: every search is kept in $EGYPT_WORK/library/search-cache.jsonl, and
the file is thrown away only when the index or the set of open books changed. A change of the rules below needs no
new search.
"""
from __future__ import annotations

import argparse
import bisect
import hashlib
import json
import math
import os
import re
import sqlite3
import sys
import time
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / 'data'
OUT = ROOT / 'derived' / 'library'
RAW = Path(os.environ.get('EGYPT_RAW', '/Volumes/LaCie/egypt-museum-raw'))
INDEX = Path(os.environ.get('EGYPT_INDEX', RAW / 'index' / 'books.sqlite'))
WORK = Path(os.environ.get('EGYPT_WORK', '/Volumes/egypt-build/out')) / 'library'

# The rules. A change here makes every record run again.
RULES = {
    'v': 1,
    # A name of one word needs at least this number of letters.
    'min_letters_one_word': 5,
    # A name that is on more pages than this is too common to say anything.
    'max_pages': 3000,
    # Hits kept for one record: the best page of each of the best books.
    'max_hits': 8,
    # Only books that anyone may read in full.
    'licences': ['egypt-pd', 'pd'],
    # A person can be named in a book from this age on.
    'age_named': 15,
    # Two places of one name that lie nearer to each other than this are one place with two records.
    'same_place_km': 4,
    # Where several places carry the name, the page must name the district or the governorate within this number of words.
    'near_words': 40,
    # A word with which the names of at least this number of people begin is a first name.
    'first_name_of': 2,
}
BOOKS = ROOT / 'schema' / 'library-books.json'
MAX_FILE = 6 * 1024 * 1024
# Searches with more matching pages than this keep only the count: such a name is never used.
KEEP_ROWS = 20000
DEFAULT_CLASSES = 'monument,state,deity,event'
SKIP_CLASSES = {'source'}
# The titles of films and songs are common words (Destiny, The Land, The Square), and the library has no books on them.
SKIP_KINDS = {'film', 'short-film', 'television-series', 'television-film', 'music', 'song', 'album', 'play'}


def fold(text: str) -> str:
    """Lower case without diacritics: the form in which the index compares Latin words."""
    decomposed = unicodedata.normalize('NFKD', text)
    return ''.join(c for c in decomposed if not unicodedata.combining(c)).casefold()


def tokens(name: str) -> list[str]:
    """The words of a name as the index sees them: letters and digits, everything else separates."""
    out, word = [], []
    for ch in fold(name):
        if ch.isalnum():
            word.append(ch)
        elif word:
            out.append(''.join(word))
            word = []
    if word:
        out.append(''.join(word))
    return out


def script_ok(name: str) -> bool:
    """True when every letter of the name is Latin or Arabic: the scripts of the books."""
    letters = [c for c in name if c.isalpha()]
    return bool(letters) and all(unicodedata.name(c, '').startswith(('LATIN', 'ARABIC')) for c in letters)


def too_short(words: list[str], rules: dict = RULES) -> bool:
    """A name of one short word (Min, Nut, Set, Ali) matches too many other things."""
    return len(words) == 1 and sum(c.isalpha() for c in words[0]) < rules['min_letters_one_word']


def names_of(rec: dict) -> list[str]:
    """The names to look for: the English label, the variants, and the Arabic name. One entry per spelling."""
    raw = [rec.get('label', '')]
    for n in rec.get('names', []):
        kind, lang = n.get('type'), n.get('lang', '')
        if kind == 'variant' or (kind is None and lang in ('ar', 'arz', 'en')):
            raw.append(n.get('t', ''))
    seen, out = set(), []
    for name in raw:
        if not name or not script_ok(name):
            continue
        key = ' '.join(tokens(name))
        if key and key not in seen:
            seen.add(key)
            out.append(key)
    return out


# Words that say what kind of place a record is, and are no part of its name.
KIND_WORDS = {'markaz', 'qism', 'governorate', 'district', 'city', 'province', 'مركز', 'قسم', 'محافظة', 'مدينة', 'مدينه'}
MONTHS = {'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november',
          'december', 'ramadan', 'يناير', 'فبراير', 'مارس', 'ابريل', 'مايو', 'يونيو', 'يوليو', 'اغسطس', 'سبتمبر',
          'اكتوبر', 'نوفمبر', 'ديسمبر', 'رمضان'}
# The Arabic name of Beheira is "the lake": near a name on a page it proves nothing.
LAKE = {'بحيرة', 'بحيره'}
# The kinds of places of which few books speak: such a name alone is no proof.
SMALL = {'village', 'hamlet', 'settlement', 'former-settlement', 'quarter', 'district'}
# The first words of the names of people, families and tribes.
KIN = {'abu', 'abou', 'aboo', 'bani', 'beni', 'banu', 'umm', 'om', 'ibn', 'awlad', 'aulad', 'sidi', 'sheikh',
       'ابو', 'بنى', 'بني', 'ام', 'اولاد', 'سيدى', 'سيدي', 'الشيخ'}
# Half of the pashas and beys share their first name: "Tusun Pasha" is a son of Muhammad Ali and a son of Said.
TITLES = {'باشا', 'بك', 'بيك', 'افندى', 'افندي', 'هانم'}
# What makes a ruler's name of two words his own: "al-Mustansir bi-llah", "Mustafa the Third".
RULER = {'بالله', 'لله', 'الله', 'الاول', 'الثانى', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'}
NUMBERED = re.compile(r'(grab|grave|tomb|tombe|temple|pyramid|chapel|house) (no )?\d+')
ARTICLES = {'al', 'el', 'the', 'at', 'as', 'ash', 'ad', 'ar', 'az', 'an'}


def bare(key: str) -> str:
    """A name without its article: "al qasr" and "القصر" are "qasr" and "قصر"."""
    words = key.split(' ')
    if len(words) > 1 and words[0] in ARTICLES:
        words = words[1:]
    if len(words) == 1 and words[0].startswith('ال') and len(words[0]) > 4:
        words = [words[0][2:]]
    return ' '.join(words)


def arabic(key: str) -> bool:
    return '\u0600' <= key[0] <= '\u06ff'


def a_word(cls: str, rec: dict, key: str) -> bool:
    """
    True for an Arabic name that says something else on most pages. Nearly each Arabic name of one word is a word of the
    language too: al-Hadd is "the border", al-Dakhla "the one inside", al-Qurm (the Crimea) a man in a list of names. Only the best-known records keep
    such a name, and only one without the article. A person's name of two words belongs to many people (Muhammad
    Fawzi) unless it is a son's, a ruler's, or that of one of the best-known people without a title.
    """
    if not arabic(key):
        return False
    words = [w for w in key.split(' ') if w not in ('قرية', 'قريه')]
    if len(words) <= 1:
        spellings = set(names_of(rec))
        return (rec.get('imp') != 1 or rec.get('kind') == 'governorate' or not words or words[0].startswith('ال')
                or 'ال' + words[0] in spellings)
    if cls == 'monument' and len(words) == 2 and words[0] in ('جامع', 'مسجد'):      # each town has a Mosque of the River
        return rec.get('imp') != 1
    if cls == 'person' and len(words) == 2 and words[0] != 'ابن' and words[1] not in RULER:
        return rec.get('imp') != 1 or words[1] in TITLES
    return False


def carrier_key(cls: str, key: str) -> str:
    """The form in which two records of a class are compared: a mosque is called masjid or jami, with one meaning."""
    return 'جامع ' + key.removeprefix('مسجد ') if cls == 'monument' and key.startswith('مسجد ') else key


class Carriers:
    """
    Which records carry a name. `keys(cls, rec)` gives the names of a record that point to it alone, and
    the names that it shares with other places, each with the words that a page must have near the name.
    """

    def __init__(self, records, common: set[str] = frozenset(), rules: dict = RULES):
        self.rules, self.common = rules, common
        self.of: dict[str, dict[str, set[str]]] = {}
        self.known: set[str] = set()
        self.label: dict[str, str] = {}
        self.places: dict[str, dict] = {}
        firsts: dict[str, set[str]] = {}
        for cls, rec in records:
            table = self.of.setdefault(cls, {})
            for key in names_of(rec):
                table.setdefault(carrier_key(cls, key), set()).add(rec['id'])
            if rec.get('imp') == 1:
                self.known.add(rec['id'])
                self.label[rec['id']] = ' '.join(tokens(rec.get('label', '')))
            if cls == 'place':
                self.places[rec['id']] = rec
            if cls == 'person':
                firsts.setdefault((tokens(rec.get('label', '')) or [''])[0], set()).add(rec['id'])
                for n in rec.get('names', []):
                    if n.get('lang') == 'ar':
                        firsts.setdefault((tokens(n.get('t', '')) or [''])[0], set()).add(rec['id'])
        self.first_names = {w for w, ids in firsts.items() if len(ids) >= rules['first_name_of']}

    def holders(self, pid: str) -> list[str]:
        """The places that hold a place, the nearest first."""
        out, queue = [], [pid]
        while queue:
            for r in self.places.get(queue.pop(0), {}).get('rel', []):
                if r[0] == 'located_in' and r[1] in self.places and r[1] not in out and r[1] != pid:
                    out.append(r[1])
                    queue.append(r[1])
        return out

    def one_place(self, a: str, b: str) -> bool:
        """True for a town and its district or governorate, and for two records that lie at the same point."""
        up, vp = self.holders(a), self.holders(b)
        if a in vp or b in up:
            return True
        wide = [self.places[x].get('kind') in ('district', 'governorate') for x in (a, b)]
        if wide[0] != wide[1] and any(self.places[h].get('kind') == 'governorate' for h in set(up) & set(vp)):
            return True
        p, q = self.places[a].get('geo'), self.places[b].get('geo')
        if not p or not q:
            return False
        km = 111.2 * math.hypot(p[0] - q[0], (p[1] - q[1]) * math.cos(math.radians(p[0])))
        return km < self.rules['same_place_km']

    def rank(self, pid: str):
        """Of the records of one place the name is the town's before the district's."""
        rec = self.places[pid]
        return (rec.get('kind') in ('district', 'governorate', 'nome', 'region', 'former-settlement'), rec.get('imp') or 9, pid)

    def no_name(self, key: str) -> bool:
        """A word that names no place on a page of a book: a common word, a person, a god, a first name, a date."""
        words = key.split(' ')
        return (bare(key) in self.common or key in self.common or words[0][0].isdigit() or bool(MONTHS & set(words))
                or (len(bare(key).split(' ')) == 1 and (bare(key) in self.first_names or key in self.first_names))
                or any(key in self.of.get(c, {}) for c in ('person', 'deity')))

    def not_it(self, cls: str, rec: dict, key: str) -> bool:
        """A second name of a building, an event or a person that says something else on a page of a book."""
        if cls == 'monument' and (bare(key) in self.common or key in self.common):
            return True
        if key == ' '.join(tokens(rec.get('label', ''))):
            return False
        if cls == 'monument':             # "Grab 1" for a tomb, and "Hurghada" for its airport
            return (bool(NUMBERED.fullmatch(key)) or key in self.of.get('place', {})
                    or (rec.get('kind') == 'airport' and not {'airport', 'مطار'} & set(key.split(' '))))
        if cls == 'event':                # "Kafr el-Dawwar" for the battle there
            return key in self.of.get('place', {})
        return cls == 'person' and key.startswith('ابو ') and len(key.split(' ')) == 2

    def near(self, pid: str, key: str, others: list[str]) -> list[str]:
        """The names of the districts and the governorate of a place where no other place of the name lies."""
        out = []
        taken = {h for o in others for h in self.holders(o)} | set(others)
        for h in self.holders(pid):
            if h in taken or self.places[h].get('kind') not in ('district', 'governorate', 'city', 'town'):
                continue
            for name in names_of(self.places[h]):
                name = ' '.join(w for w in name.split(' ') if w not in KIND_WORDS)
                if not name or name in out or bare(name) in LAKE or bare(name) in self.common or bare(name) == bare(key) or bare(key) in name or bare(name) in key:
                    continue
                if len(bare(name).replace(' ', '')) >= 4:
                    out.append(name)
        return out

    def keys(self, cls: str, rec: dict) -> tuple[list[str], dict[str, list[str]], list[str]]:
        """The names of its own, the shared names with the words that must stand near them, and those left out."""
        own, shared, out = [], {}, []
        for key in names_of(rec):
            if (self.no_name(key) if cls == 'place' else self.not_it(cls, rec, key)):
                out.append(key)
                continue
            others = sorted(self.of.get(cls, {}).get(carrier_key(cls, key), set()) - {rec['id']})
            if cls == 'place':
                same = [o for o in others if self.one_place(rec['id'], o)]
                if any(self.rank(o) < self.rank(rec['id']) for o in same):
                    out.append(key)
                    continue
                others = [o for o in others if o not in same]
            known = [i for i in (rec['id'], *others) if i in self.known]
            if len(known) > 1:            # Menes, and Narmer, whom some call Menes
                known = [i for i in known if self.label.get(i) == key]
            if known == [rec['id']]:
                others = []
            elif known:
                out.append(key)
                continue
            if a_word(cls, rec, key):
                out.append(key)
                continue
            # A village of one short name: "Tatay", "Shaba", "Daher" are words of other languages, people and other
            # countries ("Na'im" is two words for the index). "Abu Talib", "Bani Mahdi" and "Salah el-Din" are
            # first of all a man, a tribe and a sultan.
            parts = key.split(' ')
            word = cls == 'place' and rec.get('imp') != 1 and rec.get('kind') in SMALL and (
                len(bare(key).split(' ')) == 1 or len(bare(key).replace(' ', '')) < 8
                or (parts[0] in KIN and len([w for w in parts if w not in ARTICLES]) == 2) or parts[-1] in ('din', 'الدين')
                # Zawiyat Salim is a village of Beheira and a chapel in Cairo; Geziret el-Sheikh begins the name of an island.
                or (arabic(key) and len(parts) == 2))
            if not others and not word:
                own.append(key)
                continue
            near = self.near(rec['id'], key, others) if cls == 'place' else []
            if near:
                shared[key] = near
            else:
                out.append(key)
        return own, shared, out


def volume_label(label: str) -> int | str:
    return int(label) if re.fullmatch(r'[1-9][0-9]{0,5}', label) else label


def work_key(label: str, author: str = '') -> str:
    """
    One key for the scans and editions of one work: the family name of the first author and the first four words
    of the title. Without an author the whole title is the key.
    """
    first = author.split(';')[0]
    family = first.split(',')[0] if ',' in first else (first.split() or [''])[-1]
    title = [w for w in tokens(label) if w != 'microform']
    while title and title[0] in ('the', 'a', 'an'):
        title = title[1:]
    family = ' '.join(tokens(family))
    return f'{family}|{" ".join(title[:4] if family else title)}'


def pick(pages: dict[int, float], where, works: dict[str, str] | None = None, rules: dict = RULES) -> list[dict]:
    """
    From the matching pages (row id -> score; a higher score is better) to the hits of a record: one hit per
    book, the best page of the book, the books with the best pages first. `where(rowid)` gives (source id,
    volume order). `works` gives the work of a book: of two scans or editions of one work only the better counts.
    """
    books: dict[str, list] = {}
    for rowid, score in pages.items():
        sid, order = where(rowid)
        best = (-score, order, rowid)
        entry = books.setdefault(sid, [0, best])
        entry[0] += 1
        if best < entry[1]:
            entry[1] = best
    hits: list[dict] = []
    taken: set[str] = set()
    for sid, (n, best) in sorted(books.items(), key=lambda kv: (kv[1][1][0], kv[0])):
        work = (works or {}).get(sid, sid)
        if work in taken:
            continue
        taken.add(work)
        hits.append({'s': sid, 'row': best[2], 'n': n})
        if len(hits) == rules['max_hits']:
            break
    return hits


def written_by(author: str, year) -> int | None:
    """
    The last year that the text of a book can know of: the year of the print, or the year in which the last of its
    authors died when that is earlier. A year of print before an author was 15 is an error of the catalogue. None
    when neither is known.
    """
    lives = [(int(a), int(b)) for a, b in re.findall(r'\b(\d{4})\??\s*-\s*(\d{4})\b', author)]
    print_year = int(year) if str(year or '').isdigit() else None
    if print_year is not None and any(print_year < born + 15 for born, _ in lives):
        print_year = None
    # An author whose years are not given may have lived longer than the others: then only the print counts.
    names = [a for a in author.split(';') if a.strip()]
    died = max(d for _, d in lives) if lives and len(lives) >= len(names) else None
    known = [y for y in (print_year, died) if y is not None]
    return min(known) if known else None


def load_written() -> dict[str, int]:
    """Source id -> the last year that its text can know of, for every source record that lets us say it."""
    out: dict[str, int] = {}
    for file in sorted((DATA / 'source').glob('*.jsonl')):
        for line in file.read_text(encoding='utf-8').splitlines():
            if line.strip():
                rec = json.loads(line)
                facts = {f.get('k'): f.get('v') for f in rec.get('facts', [])}
                year = written_by(str(facts.get('author') or ''), facts.get('year'))
                if year is not None:
                    out[rec['id']] = year
    for sid, year, _ in json.loads(BOOKS.read_text(encoding='utf-8'))['written']:
        out[sid] = year
    return out


def named_from(cls: str, rec: dict, rules: dict = RULES) -> int | None:
    """The first year in which a book could name the record; None when the record has no beginning."""
    year = (rec.get('start') or {}).get('y')
    if not isinstance(year, int):
        return None
    return year + rules['age_named'] if cls == 'person' and year > 0 else year


def of_words(key: str) -> int:
    """The number of words of a name without its article: one for "al-Mustansir"."""
    return len(bare(key).split(' '))


def sure(carriers: Carriers, cls: str, rec: dict, own: list[str], shared: dict[str, list[str]]):
    """
    The names from which a new list may come (--add): of a place or a person, and of two words or more. An Arabic name of a
    village or a town counts only near its district or governorate, and not when it begins like a man's ("al-Shaykh Abd Allah" is
    also a street). An Arabic name of a person has three words, or begins with "ibn".
    """
    if cls not in ('place', 'person'):
        return [], {}
    keep, near = [], {}
    for key in [*own, *shared]:
        words = key.split(' ')
        if of_words(key) < 2:
            continue
        if not arabic(key) or (cls == 'place' and rec.get('kind') in ('district', 'governorate')):
            if key in shared:
                near[key] = shared[key]
            else:
                keep.append(key)
        elif cls == 'person':
            if len(words) > 2 or words[0] == 'ابن':
                keep.append(key)
        elif words[0] not in KIN and words[-1] != 'الدين':
            by = shared.get(key) or carriers.near(rec['id'], key, [])
            if by:
                near[key] = by
    return keep, near


def lists_there() -> dict[str, str]:
    """Record id -> the line that an earlier run wrote for it."""
    out: dict[str, str] = {}
    for file in sorted(OUT.glob('*-[0-9][0-9].jsonl')):
        for line in file.read_text(encoding='utf-8').splitlines():
            if line.strip():
                out[json.loads(line)['id']] = line
    return out


def linked_books(cls: str, rec: dict) -> set[str]:
    """The books from which the history of a village comes: its page links the entry on the village itself."""
    return {s['id'] for s in rec.get('src', []) if s.get('loc')} if cls == 'place' else set()


def load_books(rules: dict = RULES) -> dict[str, tuple[str, int, str, bool]]:
    """Index folder -> (source id, order of the volume, volume label, True when the text has no pages)."""
    out: dict[str, tuple[str, int, str, bool]] = {}
    left_out = {row[0] for row in json.loads(BOOKS.read_text(encoding='utf-8'))['leave_out']}

    def take(sid: str, lic: str, x: dict) -> None:
        if lic not in rules['licences'] or not x.get('indexed') or sid in left_out:
            return
        for order, vol in enumerate(x.get('vols', [])):
            if vol.get('f'):
                out[vol['f']] = (sid, order, vol['v'], 'pg' in vol)

    for file in sorted((DATA / 'source').glob('*.jsonl')):
        for line in file.read_text(encoding='utf-8').splitlines():
            if '"vols"' in line:
                rec = json.loads(line)
                take(rec['id'], rec.get('lic', ''), rec.get('x', {}))
    reused = OUT / 'im-sources.jsonl'
    if reused.exists():
        for line in reused.read_text(encoding='utf-8').splitlines():
            if line.strip():
                entry = json.loads(line)
                take(entry['id'], entry.get('lic', ''), entry.get('x', {}))
    return out


def load_works() -> dict[str, str]:
    """Source id -> the key of its work, for every source record that names an author or a title."""
    out: dict[str, str] = {}
    for file in sorted((DATA / 'source').glob('*.jsonl')):
        for line in file.read_text(encoding='utf-8').splitlines():
            if line.strip():
                rec = json.loads(line)
                author = next((str(f.get('v', '')) for f in rec.get('facts', []) if f.get('k') == 'author'), '')
                out[rec['id']] = work_key(rec.get('label', ''), author)
    return out


def load_all():
    """Every record of every class but `source`, for the question who carries a name."""
    for folder in sorted(p for p in DATA.iterdir() if p.is_dir() and p.name not in SKIP_CLASSES | {'media', 'sign'}):
        for file in sorted(folder.glob('*.jsonl')):
            with file.open(encoding='utf-8') as fh:
                for line in fh:
                    if line.strip():
                        yield folder.name, json.loads(line)


def load_carriers() -> Carriers:
    words = json.loads(BOOKS.read_text(encoding='utf-8'))['common_words']
    return Carriers(load_all(), {' '.join(tokens(w)) for w in words})


def load_records(classes: set[str]):
    not_searched = {row[0] for row in json.loads(BOOKS.read_text(encoding='utf-8'))['not_searched']}
    for folder in sorted(p for p in DATA.iterdir() if p.is_dir()):
        cls = folder.name
        if cls in SKIP_CLASSES:
            continue
        for file in sorted(folder.glob('*.jsonl')):
            with file.open(encoding='utf-8') as fh:
                for line in fh:
                    if not line.strip():
                        continue
                    rec = json.loads(line)
                    if rec.get('kind') in SKIP_KINDS or rec['id'] in not_searched:
                        continue
                    # "Funerary Cone" and "String of beads" are kinds of things and not names: an object is searched
                    # when it is known by a name of its own, which an article in an encyclopedia shows.
                    if cls == 'object' and not {'enwiki', 'arwiki'} & set(rec.get('ext', {})):
                        continue
                    if cls in classes or rec.get('imp') in (1, 2):
                        yield cls, rec


class Library:
    """The index, opened read-only, limited to the volumes of the open books. Searches are kept in a file."""

    def __init__(self, index: Path, books: dict[str, tuple[str, int, str, bool]], cache_file: Path | None = None,
                 fresh: bool = False):
        self.db = sqlite3.connect(f'file:{index}?mode=ro', uri=True)
        self.stamp = [self.db.execute(q).fetchone()[0] for q in (
            'select count(*) from books', 'select count(*) from volumes', 'select max(rowid) from pages')]
        self.rows = self.db.execute('select count(*) from pages_fts_docsize').fetchone()[0]
        spans = []
        for folder, info in books.items():
            row = self.db.execute('select vol_id from volumes where folder = ?', (folder,)).fetchone()
            if not row:
                continue
            lo, hi = self.db.execute('select min(rowid), max(rowid) from pages where vol_id = ?', row).fetchone()
            if lo is not None:
                spans.append((lo, hi, info))
        spans.sort()
        for a, b in zip(spans, spans[1:]):
            if a[1] >= b[0]:
                raise SystemExit(f'the pages of two volumes overlap in the index: {a[2]} and {b[2]}')
        self.starts = [s[0] for s in spans]
        self.spans = spans
        self.queries = 0
        # A search depends on the index and on the set of open books, and on nothing else.
        self.setup = hashlib.sha256(dump([self.stamp, self.rows, spans]).encode()).hexdigest()[:16]
        self.cache: dict[str, dict] = {}
        self.cache_out = None
        if cache_file is not None:
            cache_file.parent.mkdir(parents=True, exist_ok=True)
            keep = False
            if cache_file.exists() and not fresh:
                with cache_file.open(encoding='utf-8') as fh:
                    for i, line in enumerate(fh):
                        try:
                            entry = json.loads(line)
                        except ValueError:
                            continue  # a line cut short when an earlier run stopped
                        if i == 0:
                            keep = entry.get('setup') == self.setup
                            if not keep:
                                break
                        elif 'q' in entry:
                            self.cache[entry['q']] = entry
            self.cache_out = cache_file.open('a' if keep else 'w', encoding='utf-8')
            if not keep:
                self.cache_out.write(dump({'setup': self.setup}) + '\n')

    def where(self, rowid: int):
        i = bisect.bisect_right(self.starts, rowid) - 1
        if i < 0 or rowid > self.spans[i][1]:
            return None
        return self.spans[i][2]

    def search(self, key: str) -> dict:
        """
        Pages of the open books that hold the exact phrase: {'n': pages, 'rows': [[row id, score], ...]}.
        The score is the rank of the index (BM25) without its weight for rare words, so that the scores of two
        spellings of one name can be compared: it says how often the name is on the page for the length of the
        page. A higher score is better. `rows` is left out when the name is on more than KEEP_ROWS pages.
        """
        if key in self.cache:
            return self.cache[key]
        self.queries += 1
        found, total = [], 0
        for rowid, rank in self.db.execute('select rowid, rank from pages_fts where pages_fts match ?',
                                           (f'"{key}"',)):
            total += 1
            if self.where(rowid) is not None:
                found.append((rowid, rank))
        idf = math.log((self.rows - total + 0.5) / (total + 0.5)) if total else 1.0
        if idf <= 0:
            idf = 1e-6  # the index does the same for a phrase that is on more than half of the pages
        entry: dict = {'q': key, 'n': len(found)}
        if len(found) <= KEEP_ROWS:
            entry['rows'] = [[rowid, round(-rank / idf, 4)] for rowid, rank in found]
        self.cache[key] = entry
        if self.cache_out is not None:
            self.cache_out.write(dump(entry) + '\n')
            if self.queries % 50 == 0:
                self.cache_out.flush()
        return entry

    def pages_near(self, key: str, near: list[str], words: int) -> set[int]:
        """The pages on which the name stands with one of the other names not more than `words` words away."""
        query = ' OR '.join(f'NEAR("{key}" "{n}", {words})' for n in sorted(near))
        if query not in self.cache:
            self.queries += 1
            rows = [r for r, in self.db.execute('select rowid from pages_fts where pages_fts match ?', (query,)) if self.where(r)]
            self.cache[query] = {'q': query, 'n': len(rows), 'at': rows}
            if self.cache_out is not None:
                self.cache_out.write(dump(self.cache[query]) + '\n')
        return set(self.cache[query]['at'])

    def page(self, rowid: int) -> int:
        return self.db.execute('select page from pages where rowid = ?', (rowid,)).fetchone()[0]

    def close(self) -> None:
        if self.cache_out is not None:
            self.cache_out.close()


def match_record(lib: Library, keys: list[str], works: dict[str, str] | None = None, rules: dict = RULES,
                 since: int | None = None, written: dict[str, int] | None = None,
                 shared: dict[str, list[str]] | None = None, linked: set[str] = frozenset()) -> dict:
    """
    The hits of one record and what happened to each of its names. `shared` has the names that other places carry too,
    each with the names of its districts: only a page that has one of these near the name counts. With `since`, the first year in which a book
    could name the record, a book whose text is older gives no hit; a book of unknown age gives its hit.
    `linked` has the books to whose page on this very subject the record leads already: they give no second link.
    """
    pages: dict[int, float] = {}
    used, short, common = [], [], []
    for key in [*keys, *(shared or {})]:
        if too_short(key.split(' '), rules):
            short.append(key)
            continue
        found = lib.search(key)
        if found['n'] > rules['max_pages']:
            common.append(key)
            continue
        rows = found['rows']
        if key in (shared or {}):
            at = lib.pages_near(key, shared[key], rules['near_words']) if rows else set()
            rows = [r for r in rows if r[0] in at]
        if rows:
            used.append(key)
        for rowid, score in rows:
            if lib.where(rowid)[0] in linked:
                continue
            if since is not None and (written or {}).get(lib.where(rowid)[0], since) < since:
                continue
            if rowid not in pages or score > pages[rowid]:
                pages[rowid] = score
    hits = []
    for h in pick(pages, lambda rowid: lib.where(rowid)[:2], works, rules):
        sid, _, label, pageless = lib.where(h['row'])
        hit: dict = {'s': sid}
        if not pageless:
            hit['v'] = volume_label(label)
            hit['p'] = lib.page(h['row'])
        hit['n'] = h['n']
        hits.append(hit)
    return {'hits': hits, 'used': used, 'short': short, 'common': common}


def write_shards(cls: str, lines: list[str]) -> list[str]:
    """Writes derived/library/<class>-<nn>.jsonl, at most 6 MB a file, and removes older files of the class."""
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob(f'{cls}-[0-9][0-9].jsonl'):
        old.unlink()
    written, part, size, n = [], [], 0, 0
    for line in lines + [None]:  # type: ignore[list-item]
        length = 0 if line is None else len(line.encode('utf-8')) + 1
        if part and (line is None or size + length > MAX_FILE):
            name = f'{cls}-{n:02d}.jsonl'
            (OUT / name).write_text('\n'.join(part) + '\n', encoding='utf-8')
            written.append(name)
            part, size, n = [], 0, n + 1
        if line is not None:
            part.append(line)
            size += length
    return written


def dump(value) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--classes', default=DEFAULT_CLASSES, help='classes of which every record is in scope')
    ap.add_argument('--explain', metavar='ID', help='show the names and the hits of one record; write nothing')
    ap.add_argument('--limit', type=int, default=0, help='stop after this number of new records (a test run)')
    ap.add_argument('--add', action='store_true', help='keep every list that is there; add lists for places and people '
                    'that have none, from names of two words or more')
    ap.add_argument('--fresh', action='store_true', help='do not use the results of earlier runs')
    args = ap.parse_args()
    classes = {c for c in args.classes.split(',') if c}

    books = load_books()
    works = load_works()
    written = load_written()
    carriers = load_carriers()
    if not INDEX.exists():
        print(f'The index is not at {INDEX}. Set EGYPT_INDEX or EGYPT_RAW.', file=sys.stderr)
        return 2
    t0 = time.time()
    lib = Library(INDEX, books, WORK / 'search-cache.jsonl', args.fresh)
    sources = sorted({s[2][0] for s in lib.spans})
    print(f'index: {lib.stamp[0]} books, {lib.stamp[1]} volumes, {lib.rows} pages with text; open books in the '
          f'index: {len(sources)} ({len(lib.spans)} volumes); searches kept from earlier runs: {len(lib.cache)} '
          f'[{time.time() - t0:.1f} s]', flush=True)

    if args.explain:
        for cls, rec in load_records(classes | {args.explain.split('/')[0]}):
            if rec['id'] == args.explain:
                own, shared, out = carriers.keys(cls, rec)
                print(dump({'id': rec['id'], 'shared': shared, 'left_out': out,
                            **match_record(lib, own, works, since=named_from(cls, rec), written=written, shared=shared,
                                           linked=linked_books(cls, rec))}))
                lib.close()
                return 0
        print(f'no record {args.explain} in scope', file=sys.stderr)
        return 1

    out_lines: dict[str, list[tuple[str, str]]] = {}
    stats: dict[str, dict[str, int]] = {}
    records = 0
    t1 = time.time()
    there = lists_there() if args.add else {}
    for cls, rec in load_records(classes):
        if args.limit and records >= args.limit:
            break
        own, shared, out = carriers.keys(cls, rec)
        if args.add:
            own, shared = sure(carriers, cls, rec, own, shared)
        if rec['id'] in there:
            result = {'hits': json.loads(there[rec['id']])['hits'], 'short': [], 'common': []}
        else:
            result = match_record(lib, own, works, since=named_from(cls, rec), written=written, shared=shared,
                                  linked=linked_books(cls, rec))
        records += 1
        if records % 250 == 0:
            seconds = time.time() - t1
            print(f'  {records} records, {lib.queries} new searches, {seconds:.0f} s, '
                  f'{records / seconds:.1f} records a second', flush=True)
        s = stats.setdefault(cls, {'records': 0, 'with_hits': 0, 'hits': 0, 'no_usable_name': 0, 'name_not_its_own': 0})
        s['records'] += 1
        if result['hits']:
            s['with_hits'] += 1
            s['hits'] += len(result['hits'])
            out_lines.setdefault(cls, []).append((rec['id'], dump({'id': rec['id'], 'hits': result['hits']})))
        elif args.add:                    # the names were cut down to the sure ones: nothing to count
            pass
        elif out and not own and not shared:
            s['name_not_its_own'] += 1
        elif len(result['short']) + len(result['common']) == len(own) + len(shared):
            s['no_usable_name'] += 1
    lib.close()
    seconds = time.time() - t1
    rate = f'{records / seconds:.1f} records a second' if seconds > 0 else ''
    if args.limit:
        print(f'test run: {records} records, {lib.queries} new searches in {seconds:.1f} s ({rate}); '
              f'nothing written to {OUT}')
        return 0
    files = []
    for cls in sorted(stats):
        lines = [line for _, line in sorted(out_lines.get(cls, []))]
        files += write_shards(cls, lines)
    report = {
        'by': 'ingest/library-matches',
        'rules': RULES,
        'mode': 'add: the lists that were there, and new ones from sure names' if args.add else 'every list new',
        'index': {'books': lib.stamp[0], 'volumes': lib.stamp[1], 'pages': lib.rows},
        'open_books_in_index': len(sources),
        'classes': {cls: stats[cls] for cls in sorted(stats)},
        'files': files,
    }
    (OUT / 'matches-report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n',
                                             encoding='utf-8')
    total = sum(s['records'] for s in stats.values())
    with_hits = sum(s['with_hits'] for s in stats.values())
    print(f'{total} records in scope, {with_hits} with a match; {lib.queries} new searches; {seconds:.1f} s; {rate}')
    for cls in sorted(stats):
        s = stats[cls]
        print(f'  {cls:<9} {s["with_hits"]:>5} of {s["records"]:>5} records have a match '
              f'({s["no_usable_name"]} have no usable name)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
