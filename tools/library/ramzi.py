#!/usr/bin/env python3
"""Muhammad Ramzi's dictionary of the villages of Egypt (al-Qamus al-jughrafi, second section, four parts): from the
line boxes of the scan to one entry a village, with what the entry says in fixed words.

    uv run --quiet --with rapidfuzz python -I tools/library/ramzi.py entries --ocr DIR --out entries.jsonl
    uv run --quiet --with rapidfuzz python -I tools/library/ramzi.py show entries.jsonl <text of a name>

DIR holds the folders `2-native`, `2-400`, ... `5-400`: the parts 2 to 5 of the reprint of 1994, each read twice by
`ocr-vision.py --boxes` (at the resolution of the picture, and at 400 dots to the inch).

How an entry is found. The book names every village twice: in the list of contents of its part, by province, markaz
and "old villages" or "new villages", and as the heading of its entry. Both run in the same order. So the tool puts
the headings beside the list, in order, and takes a line as a heading when the list has its name at that place, or
when the line stands as a heading does (short, at the indent of a paragraph, with a new paragraph below it).

What is taken from an entry. Ramzi writes in fixed words: "mentioned in the Qawanin of Ibn Mammati and in the Tuhfa in
the province of al-Sharqiyya, and in the survey of the year 1228 under its present name". The tool reads these words
only: the older book or survey (the witness), the name there when the text gives one, and the province. A sentence
that denies ("is not in ..."), and a paragraph about another place, give nothing. The rest of the entry is not used.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path

try:
    from rapidfuzz.distance.Indel import normalized_similarity as ratio
except ImportError:                      # the same number, slower: the tests need no package
    def ratio(a: str, b: str) -> float:
        """The likeness of two words, 0 to 1: twice the letters that they have in common in order, over all letters."""
        row = [0] * (len(b) + 1)
        for x in a:
            last = 0
            for j, y in enumerate(b, 1):
                last, row[j] = row[j], last + 1 if x == y else max(row[j], row[j - 1])
        return 2 * row[-1] / (len(a) + len(b)) if a or b else 1.0

# ---------------------------------------------------------------------------------------------------- letters

DIGITS = {ord(a): b for a, b in zip('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789')}
MARKS = re.compile('[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640\u200c-\u200f\u202a-\u202e\u2066-\u2069]')
ARABIC = re.compile('[\u0621-\u064a]')


def plain(s: str) -> str:
    """The text without vowel signs and tatweel, with Western digits and single spaces. The letters stay."""
    return re.sub(r'\s+', ' ', MARKS.sub('', unicodedata.normalize('NFC', s)).translate(DIGITS)).strip()


FOLD = str.maketrans({'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ة': 'ه', 'ؤ': 'و', 'ئ': 'ي', 'ء': None, 'ﻻ': 'لا'})


def key(s: str) -> str:
    """The form in which two spellings of a name are compared: one shape for each group of like letters, no spaces."""
    return re.sub(r'[^\u0621-\u064a0-9]', '', plain(s).translate(FOLD))


# ------------------------------------------------------------------------------------------------------ lines

def rows_of(boxes: list) -> list[dict]:
    """The boxes of a page as lines from the top down. Boxes at one height are one line, read from the right."""
    todo = sorted((b for b in boxes if b[0].strip()), key=lambda b: -(b[2][1] + b[2][3] / 2))
    rows: list[list] = []
    for b in todo:
        mid = b[2][1] + b[2][3] / 2
        if rows:
            last = rows[-1]
            ref = sum(x[2][1] + x[2][3] / 2 for x in last) / len(last)
            free = all(b[2][0] + b[2][2] <= x[2][0] + 0.02 or x[2][0] + x[2][2] <= b[2][0] + 0.02 for x in last)
            if free and abs(mid - ref) <= 0.4 * min(min(x[2][3] for x in last), b[2][3]):
                last.append(b)
                continue
        rows.append([b])
    out = []
    for row in rows:
        row.sort(key=lambda b: -(b[2][0] + b[2][2]))
        left, right = min(b[2][0] for b in row), max(b[2][0] + b[2][2] for b in row)
        out.append({'t': ' '.join(b[0].strip() for b in row), 'l': left, 'r': right,
                    'y': sum(b[2][1] + b[2][3] / 2 for b in row) / len(row), 'h': max(b[2][3] for b in row)})
    return out


def median(v: list[float]) -> float:
    s = sorted(v)
    return s[len(s) // 2] if s else 0.0


def margins(lines: list[dict]) -> tuple[float, float] | None:
    """(slope, right margin) of a page: the pages lie at a slant in the scan, so an edge moves with the height. The
    slope is read from the left edges of the full lines, and the margin is where the full lines end on the right."""
    full = [l for l in lines if l['r'] - l['l'] > 0.55]
    if len(full) < 4:
        return None
    slopes = [(a['l'] - b['l']) / (a['y'] - b['y']) for i, a in enumerate(full) for b in full[i + 1:]
              if abs(a['y'] - b['y']) > 0.15 and abs(a['l'] - b['l']) < 0.12]
    slope = median(slopes) if slopes else 0.0
    rights = sorted(l['r'] - slope * (l['y'] - 0.5) for l in full)
    # The full lines end at the margin, or one indent before it (the first line of a paragraph).
    top = rights[-1 - len(rights) // 10]
    return slope, top


HEADER = re.compile(r'^\W*(?:\d+\W*)?(?:مركز|مامورية|مأمورية|محافظة|قسم|مديرية)\b')


def page_lines(rec: dict) -> list[dict]:
    """The lines of a page without the running head (the page number and the name of the markaz). A line has `ind`: how
    far its right edge is from the margin (0 for a full line, about 0.035 for the first line of a paragraph)."""
    lines = rows_of(rec['first'])
    m = margins(lines)
    for l in lines:
        l['p'] = plain(l['t'])
        l['page'] = rec['page']
        l['ind'] = round((m[1] + m[0] * (l['y'] - 0.5)) - l['r'], 4) if m else None
    # A page of one-line entries has no line from margin to margin: what looks like the margin is the paragraph indent.
    if m and not any(0.018 < l['ind'] < 0.06 for l in lines) and sum(1 for l in lines if l['r'] - l['l'] < 0.25 and abs(l['ind']) < 0.012) >= 3:
        for l in lines:
            l['ind'] = round(l['ind'] + 0.035, 4)
    body = []
    for i, l in enumerate(lines):
        w = l['r'] - l['l']
        head = l['y'] > 0.84 and w < 0.32 and i < 4 and (
            not ARABIC.search(l['p']) or HEADER.match(l['p']) or (l['r'] < 0.62 and l['y'] > 0.87))
        # The running head is the top line, 0.4 wide, between the margins: "- 193 - مركز السنبلاوين".
        head = head or (i == 0 and l['y'] > 0.84 and w < 0.46 and l['r'] < 0.86 and bool(re.search(r'\d|[-=_*]', l['p']) or HEADER.match(l['p'])))
        foot = l['y'] < 0.12 and w < 0.2 and not re.search('[\u0621-\u064a]{3}', l['p'])
        if head or foot or not re.search(r'[\w]', l['p']):
            continue
        body.append(l)
    return body


# -------------------------------------------------------------------------------------------------- the lists

PROVINCE = re.compile(r'^\W*(مديرية|محافظة|مصلحة) (.+?)[\W\d]*$')
MARKAZ = re.compile(r'^\W*(?:[\(\d][\(\)\d\s\u0621\u0627]*)?\W*((?:مركز|مأمورية|مامورية|قسم) .+?)[\W\d]*$')
OLD = re.compile(r'^\W*(?:\(?\s*[1\u0621أاا]?\s*\)?)\W*البلاد\s+القد')
NEW = re.compile(r'^\W*(?:\(?\s*[بن2]?\s*\)?)\W*البلاد\s+(?:ال|ا)?[محخج]*[حخج]دي')


def contents(pages: dict[int, list[dict]], first: int, last: int) -> list[dict]:
    """The names of the list of contents: [{name, markaz, province, old}], in the order of the list."""
    out: list[dict] = []
    province = markaz = ''
    old: bool | None = None
    open_name = ''          # a name that goes on in the next line

    def close() -> None:
        nonlocal open_name
        if open_name:
            out.append({'name': open_name, 'markaz': markaz, 'province': province, 'old': old})
        open_name = ''

    for pno in range(first, last + 1):
        for l in pages.get(pno, []):
            t = l['p'].strip()
            if re.fullmatch(r'[\W\d]*(صفحة|صفعة|صفيعة|سفحة|مفحة|يفحة|صخية|مفيحة)?[\W\d]*', t) or not ARABIC.search(t):
                continue
            if OLD.match(t) or NEW.match(t):
                close()
                old = bool(OLD.match(t))
                continue
            names = [x for x in re.split(r'\s*[-—–_]+\s*', t) if x]
            m = MARKAZ.match(t)
            if m and len(names) <= 2 and len(t) < 70 and old is None or m and re.match(r'^\W*\(?\s*\d', t) and len(names) <= 2:
                close()
                markaz, old = re.sub(r'[\W\d]+$', '', re.split(r'\s*\.\s*\.|\s+\.', m.group(1))[0]), None
                continue
            m = PROVINCE.match(t)
            if m and len(names) == 1 and len(t) < 60:
                close()
                province, markaz, old = f'{m.group(1)} {m.group(2)}', '', None
                continue
            if old is None:
                if not markaz or len(names) < 3:
                    continue
                old = True              # the title "old villages" was not read
            parts = re.split(r'\s*[-—–_]+\s*', t)
            for i, x in enumerate(parts):
                x = re.sub(r'^[\W\d]+|[\W\d]+$', '', x)
                end = i < len(parts) - 1 or bool(re.search(r'[-—–_.]\s*$', t))
                if open_name and i == 0:
                    x = f'{open_name} {x}'.strip()
                    open_name = ''
                if not x:
                    continue
                open_name = x
                if end:
                    close()
            if re.search(r'\.\s*$', t):
                close()
    close()
    return out


# ------------------------------------------------------------------------------------------------ the entries

SECTION = re.compile(r'^\W*البلاد\s+(القد|ال?[محخج]*[حخج]دي)')
VERBS = re.compile(r'(?:^| )(?:وردت?|ووردت?|كانت?|تكونت?|فصلت?|هي|هى|هو|اصلها|أصلها|أصله|سنة|صدر|انظر|قرية|ناحية|تابعة|باسم|المذكور\w*|هذه|هذا)(?: |$)')


# The words that open an entry. A paragraph that begins with them begins an entry, also where the scan lost the heading.
OPEN = re.compile(r'^\W*(?:(?:هى|هو|هي|ها) من (?:ال\S+ )?(?:القر\S*|المدن|البلاد|النواحى|البلدان|الق\S+) ?(?:المصرية )?القد|(?:قرية|بلدة|ناحية|مدينة) قديمة (?:ورد|اسم|كانت|ذكر)|'
                  r'أصل(?:ها|ه) من (?:تو|كفور)|(?:هذه الناحية |هذا الكفر )?تكون(?:ت)? (?:من الوجه|هذه|فى سنة|بقرار)|(?:دلنى|دلى) البحث على أن هذه)')


def is_heading(line: dict, below: dict | None) -> float:
    """How much a line looks like the heading of an entry, 0 to 1, from its place on the page alone."""
    w = line['r'] - line['l']
    letters = re.sub(r'[^\u0621-\u064a ]+', ' ', line['p'])
    if w > 0.42 and 2 <= len(key(letters)) <= 16 and below is not None and OPEN.match(below['p']):
        return 0.9                      # a name with marks of the paper after it
    if line['ind'] is None or w > 0.42 or len(key(line['p'])) < 2:
        return 0.0
    if SECTION.match(line['p']):
        return 0.0
    score = 0.0
    if 0.012 <= line['ind'] <= 0.09:
        score += 0.45
    if below is not None and below['ind'] is not None and 0.012 <= below['ind'] <= 0.075 and below['r'] - below['l'] > 0.3:
        score += 0.35
    if w < 0.24:
        score += 0.1
    if not re.search(r'[.،,:]\s*$', line['p']):
        score += 0.1
    if VERBS.search(' ' + line['p'] + ' '):
        score -= 0.5
    if re.search(r'\d', line['p']):
        score -= 0.4
    return max(0.0, score)


def similar(a: str, b: str) -> float:
    ka, kb = key(a), key(b)
    if not ka or not kb:
        return 0.0
    return max(ratio(ka, kb), ratio(re.sub('^ال', '', ka), re.sub('^ال', '', kb)) - 0.03)


def align(names: list[str], lines: list[dict], looks: list[float]) -> list[int | None]:
    """For each name of the list the index of its heading among the lines, or None. The order is kept: the best total
    of likeness is found by dynamic programming."""
    cand = [j for j, s in enumerate(looks) if s >= 0.35 or len(key(lines[j]['p'])) <= 26 and lines[j]['r'] - lines[j]['l'] < 0.4]
    n, m = len(names), len(cand)
    score = [[0.0] * (m + 1) for _ in range(n + 1)]
    step = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        row, up = score[i], score[i - 1]
        for k in range(1, m + 1):
            best, how = up[k], 1
            if row[k - 1] > best:
                best, how = row[k - 1], 2
            j = cand[k - 1]
            sim = similar(names[i - 1], lines[j]['p'])
            if sim >= 0.55:
                s = up[k - 1] + sim * (0.4 + 0.6 * looks[j])
                if s > best:
                    best, how = s, 3
            row[k], step[i][k] = best, how
    out: list[int | None] = [None] * n
    i, k = n, m
    while i > 0 and k > 0:
        how = step[i][k]
        if how == 3:
            out[i - 1] = cand[k - 1]
            i, k = i - 1, k - 1
        elif how == 2:
            k -= 1
        else:
            i -= 1
    return out


def load(folder: Path) -> dict[int, list[dict]]:
    pages: dict[int, list[dict]] = {}
    if not (folder / 'boxes.jsonl').exists():        # the second reading is a help, not a need
        return pages
    with (folder / 'boxes.jsonl').open(encoding='utf8') as f:
        for line in f:
            rec = json.loads(line)
            pages[rec['page']] = page_lines(rec)
    return pages


# The pages of the lists of contents and the first page of the entries, read in the book (pages of the PDF).
PARTS = {2: (34, 45, 48), 3: (28, 44, 48), 4: (30, 41, 44), 5: (47, 64, 68)}


# The division of 1945 as the book has it: province, then (markaz, first page of its villages, old villages, new
# villages). The pages are those of the PDF. The numbers are the book's own tables (part 2 pp. 24, 28, 31-32; part 3
# pp. 15, 20, 25; part 4 pp. 11, 16, 23, 28; part 5 pp. 14, 22, 29, 35); each column gives the printed total of its province.
DIVISION: dict[int, list[tuple[str, list[tuple[str, int, int, int]]]]] = {
    2: [('القليوبية', [('ضواحى مصر', 56, 11, 7), ('بنها', 63, 25, 17), ('شبين القناطر', 76, 27, 20), ('طوخ', 89, 25, 21), ('قليوب', 100, 26, 9)]),
        ('الشرقية', [('أبو حماد', 112, 19, 21), ('الزقازيق', 128, 35, 23), ('بلبيس', 144, 39, 22), ('فاقوس', 158, 31, 44),
                     ('كفر صقر', 173, 20, 34), ('منيا القمح', 183, 47, 37), ('ههيا', 200, 35, 23)]),
        ('الدقهلية', [('أجا', 214, 54, 13), ('السنبلاوين', 229, 57, 35), ('المنزلة', 249, 9, 34), ('المنصورة', 260, 60, 6),
                      ('دكرنس', 276, 42, 13), ('فارسكور', 288, 18, 29), ('ميت غمر', 298, 52, 27)])],
    3: [('الغربية', [('السنطة', 48, 40, 16), ('المحلة الكبرى', 60, 38, 9), ('بلقاس', 72, 3, 20), ('بيلا', 78, 16, 20), ('دسوق', 89, 29, 26),
                     ('زفتى', 101, 30, 26), ('سمنود', 114, 18, 3), ('شربين', 122, 12, 21), ('طلخا', 129, 34, 10), ('طنطا', 140, 56, 12),
                     ('فوة', 157, 9, 14), ('كفر الزيات', 164, 45, 17), ('كفر الشيخ', 180, 55, 35)]),
        ('المنوفية', [('أشمون', 202, 37, 21), ('تلا', 216, 37, 30), ('شبين الكوم', 229, 47, 15), ('قويسنا', 244, 41, 25), ('منوف', 258, 47, 20)]),
        ('البحيرة', [('أبو المطامير', 276, 5, 18), ('أبو حمص', 282, 19, 11), ('إتياى البارود', 290, 34, 30), ('الدلنجات', 304, 16, 24),
                     ('المحمودية', 313, 17, 16), ('دمنهور', 327, 32, 29), ('رشيد', 343, 7, 13), ('شبراخيت', 349, 34, 33),
                     ('كفر الدوار', 362, 14, 40), ('كوم حمادة', 375, 39, 24)])],
    4: [('الجيزة', [('الجيزة', 44, 36, 11), ('الصف', 66, 24, 14), ('العياط', 79, 36, 17), ('إمبابة', 94, 40, 15)]),
        ('الفيوم', [('إبشواى', 112, 9, 23), ('إطسا', 122, 24, 24), ('الفيوم', 135, 25, 14), ('سنورس', 149, 24, 20)]),
        ('بنى سويف', [('الواسطى', 166, 26, 13), ('ببا', 177, 30, 44), ('بنى سويف', 191, 48, 30)]),
        ('المنيا', [('أبو قرقاص', 214, 24, 20), ('الفشن', 227, 22, 18), ('المنيا', 236, 26, 17), ('بنى مزار', 249, 31, 32),
                    ('سمالوط', 268, 26, 31), ('مغاغة', 284, 27, 32)])],
    5: [('أسيوط', [('أبنوب', 68, 7, 34), ('أبو تيج', 79, 10, 32), ('بندر أسيوط', 90, None, None), ('أسيوط', 92, 12, 20), ('البدارى', 98, 8, 28), ('ديروط', 107, 26, 38),
                   ('ملوى', 123, 33, 26), ('منفلوط', 140, 16, 36)]),
        ('جرجا', [('أخميم', 154, 6, 23), ('البلينا', 161, 7, 41), ('جرجا', 173, 9, 57), ('سوهاج', 188, 17, 36), ('طما', 200, 4, 29),
                  ('طهطا', 206, 9, 31)]),
        ('قنا', [('إسنا', 216, 13, 12), ('الأقصر', 225, 6, 19), ('دشنا', 233, 4, 21), ('قنا', 239, 7, 23), ('قوص', 248, 12, 21),
                 ('نجع حمادى', 257, 15, 49)]),
        ('أسوان', [('إدفو', 276, 1, 18), ('أسوان', 281, 10, 29), ('عنيبة', 295, 6, 26)]),
        # The table of the frontier districts is not legible line by line: no numbers to compare with.
        ('الصحراء الجنوبية', [('الواحات الداخلة', 306, None, None), ('الواحات الخارجة', 309, None, None)]),
        ('الصحراء الغربية', [('القسم الشرقى', 314, None, None), ('قسم مطروح', 317, None, None), ('قسم السلوم', 319, None, None),
                             ('قسم الواحات البحرية', 321, None, None), ('قسم سيوة', 323, None, None)]),
        ('سينا', [('قسم سينا الشمالى', 328, None, None), ('قسم سينا المتوسط', 330, None, None), ('قسم سينا الجنوبى', 332, None, None),
                  ('قسم القنطرة', 334, None, None), ('قسم البحر الأحمر', 336, None, None)])],
}
LETTERS = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'


def rank(name: str) -> int:
    """The place of the first letter in the alphabet; the lists of a markaz go by it, and begin again at "new"."""
    n = plain(name).strip()
    c = 'ا' if n[:1] in 'أإآاء' else 'ي' if n[:1] in 'ىي' else n[:1]
    return LETTERS.find(c)


def turn_of(entries: list[dict], old: int) -> int:
    """Where the new villages of a markaz begin when their title was not read: near the book's number of old villages,
    where the alphabet begins again."""
    ranks = [rank(e['list'] or e['head']) for e in entries]
    best, at = -1.0, min(old, len(entries))
    for i in range(max(1, old - 6), min(len(entries) - 1, old + 6) + 1):
        a = [r for r in ranks[max(0, i - 3):i] if r >= 0]
        b = [r for r in ranks[i:i + 3] if r >= 0]
        drop = (sum(a) / len(a) if a else 0) - (sum(b) / len(b) if b else 28) - abs(i - old) * 0.4
        if drop > best:
            best, at = drop, i
    return at


def same_page(a: list[dict], b: list[dict]) -> bool:
    """True when two pages of the scan are one page of the book (page 84 of part 2 is page 82 again)."""
    # Full lines only, and many of them: the same formula stands on many pages of a young markaz.
    x, y = ({key(l['p'])[:30] for l in q if len(key(l['p'])) > 34} for q in (a, b))
    return len(x & y) >= 6 and len(x & y) > 0.7 * min(len(x), len(y))


def entries_of(part: int, folder: Path, second: Path) -> tuple[list[dict], dict]:
    pages, pages2 = load(folder), load(second)
    a, b, start = PARTS[part]
    toc, toc2 = contents(pages, a, b), contents(pages2, a, b)
    # The second reading of the list: the like name at the same place.
    where = 0
    for t in toc:
        t['name2'] = ''
        for j in range(where, min(where + 12, len(toc2))):
            if similar(t['name'], toc2[j]['name']) >= 0.6:
                t['name2'], where = toc2[j]['name'], j + 1
                break
    toc = [t for t in toc if not re.search(r'^\W*\S{0,2}\)?\s*البلا?د? ال[محخج]*[حخج]دي|^[محخج]ر?\s?كز |^مركو |^مأمورية بندر', t['name'])]
    twice = {p for p in pages if p >= start and any(same_page(pages[p], pages.get(q, [])) for q in (p - 1, p - 2))}
    lines = [l for p in sorted(pages) if p >= start and p not in twice for l in pages[p]]
    looks = [is_heading(l, lines[i + 1] if i + 1 < len(lines) else None) for i, l in enumerate(lines)]
    # A lost heading: a paragraph opens an entry and no line above it can be its name. A mark stands for the heading.
    whole, seen_looks = [], []
    for j, l in enumerate(lines):
        if j and looks[j - 1] < 0.35 and OPEN.match(l['p']) and l['ind'] is not None and 0.012 <= l['ind'] <= 0.09 \
                and not SECTION.match(lines[j - 1]['p']) and lines[j - 1]['r'] - lines[j - 1]['l'] < 0.72:
            whole.append({**l, 'p': '', 't': '', 'lost': True})
            seen_looks.append(0.96)
        whole.append(l)
        seen_looks.append(looks[j])
    lines, looks = whole, seen_looks
    found = align([t['name'] for t in toc], lines, looks)
    # A name that found no line, between two neighbours that did: if one line alone stands there as a heading, it is
    # the heading of this name, however badly the scan reads (the name is then compared in `near`).
    taken = {j for j in found if j is not None}
    i = 0
    while i < len(found):
        if found[i] is not None:
            i += 1
            continue
        stop = i
        while stop < len(found) and found[stop] is None:
            stop += 1
        if i > 0 and stop < len(found):
            free = [k for k in range(found[i - 1] + 1, found[stop]) if k not in taken and looks[k] >= 0.8]
            if len(free) == stop - i:
                for n, k in enumerate(free):
                    found[i + n] = k
                    taken.add(k)
        i = stop
    heads: dict[int, dict] = {j: toc[i] for i, j in enumerate(found) if j is not None}
    # The section titles in the body: from here on the villages are "old" or "new".
    turns = {j: 'قد' in SECTION.match(l['p']).group(1) for j, l in enumerate(lines) if SECTION.match(l['p']) and l['r'] - l['l'] < 0.4}
    # A line that stands as a heading and has no name of the list: the list or the reading of it lost the name.
    extra = 0
    for j, s in enumerate(looks):
        if j not in heads and s >= 0.95:
            heads[j] = {}
            extra += 1
    text2 = {p: ls for p, ls in pages2.items()}
    out: list[dict] = []
    order = sorted(heads)
    current: dict = {}
    for n, j in enumerate(order):
        end = order[n + 1] if n + 1 < len(order) else len(lines)
        body, paras = lines[j + 1:end], []
        turn = max((k for k in turns if k < j), default=None)
        for l in body:
            if SECTION.match(l['p']):
                break
            if HEADER.match(l['p']) and l['r'] - l['l'] < 0.3:
                continue
            fresh = not paras or (l['ind'] is not None and 0.012 <= l['ind'] <= 0.09)
            if fresh:
                paras.append([])
            paras[-1].append([l['page'], l['p']])
        t = heads[j]
        if t:
            current = t
        else:
            # Two names of the list were read as one ("كفر أحمد صالح كفر الجراية"): the other heading has its share of it.
            near = [toc[i] for i, k in enumerate(found) if k is not None and k in order[max(0, n - 3):n + 4]] + \
                   [toc[i] for i, k in enumerate(found) if k is None]
            whole = key(lines[j]['p'])
            t = next(({**x, 'name': lines[j]['p'], 'name2': '', 'joined': True} for x in near if len(whole) > 4 and whole in key(x['name'])), t)
        head = re.sub(r'^[\W\d]+|[\W\d]+$', '', lines[j]['p'])
        h2 = max((l['p'] for l in text2.get(lines[j]['page'], []) if abs(l['y'] - lines[j]['y']) < 0.012), key=lambda x: similar(x, head), default='')
        out.append({'at': j, 'part': part, 'page': lines[j]['page'], 'head': head, 'head2': re.sub(r'^[\W\d]+|[\W\d]+$', '', h2) if similar(h2, head) > 0.5 else '',
                    'list': t.get('name', ''), 'list2': t.get('name2', ''), **({'lost': True} if lines[j].get('lost') else {}), 'markaz': current.get('markaz', ''), 'province': current.get('province', ''),
                    'old': turns[turn] if turn is not None else current.get('old'), 'look': round(looks[j], 2), 'text': paras})
    out = [e for e in out if not re.match(r'^(?:مركز|البلاد ال|القاموس الجغراف)', e['head'])]        # a title, not a village
    # Markaz, province and "old or new" from the book's frame, not from the list of contents.
    frame = [(page, province, *m[:1], *m[2:]) for province, ms in DIVISION[part] for m in ms for page in (m[1],)]
    frame.sort()
    counts = []
    for n, (page, province, markaz, n_old, n_new) in enumerate(frame):
        stop = frame[n + 1][0] if n + 1 < len(frame) else 10 ** 6
        inside = [e for e in out if page <= e['page'] < stop]
        titles = [k for k, new in turns.items() if not new and page <= lines[k]['page'] < stop]
        if titles:
            first = min(titles)
            at = sum(1 for e in inside if e['at'] < first)
        else:
            at = turn_of(inside, n_old) if n_old is not None else len(inside)
        for k, e in enumerate(inside):
            e['markaz'], e['province'], e['old'] = markaz, province, k < at
        counts.append([markaz, at - n_old, len(inside) - at - n_new, '' if titles else 'title not read'] if n_old is not None else [markaz, 0, 0, ''])
    for e in out:
        if e['page'] < frame[0][0]:
            e['markaz'], e['province'], e['old'] = '', '', None
        del e['at']
    missing = [f"{toc[i]['markaz']}: {toc[i]['name']}" for i, j in enumerate(found) if j is None]
    return out, {'part': part, 'in the list': len(toc), 'found': sum(1 for j in found if j is not None), 'headings that the list does not have': extra, 'missing': missing, 'pages that the scan has twice': sorted(twice),
                 'difference from the numbers of the book [markaz, old, new]': [c for c in counts if c[1] or c[2]]}


def main() -> int:
    ap = argparse.ArgumentParser(description='The entries of Ramzi’s dictionary of the villages of Egypt.')
    sub = ap.add_subparsers(dest='cmd', required=True)
    e = sub.add_parser('entries')
    e.add_argument('--ocr', required=True)
    e.add_argument('--out', required=True)
    e.add_argument('--parts', default='2,3,4,5')
    e.add_argument('--second', action='store_true', help='divide the second reading of the pages instead of the first')
    s = sub.add_parser('show')
    s.add_argument('file')
    s.add_argument('name')
    a = ap.parse_args()
    if a.cmd == 'show':
        for line in open(a.file, encoding='utf8'):
            r = json.loads(line)
            if key(a.name) in (key(r['head']), key(r['list'])):
                print(json.dumps({k: v for k, v in r.items() if k != 'text'}, ensure_ascii=False))
                for p in r['text']:
                    print('   ' + ' '.join(x[1] for x in p))
        return 0
    ocr = Path(a.ocr)
    with open(a.out, 'w', encoding='utf8') as f:
        for part in (int(x) for x in a.parts.split(',')):
            one, two = (ocr / f'{part}-native', ocr / f'{part}-400')
            got, report = entries_of(part, two, one) if a.second else entries_of(part, one, two)
            for r in got:
                f.write(json.dumps(r, ensure_ascii=False) + '\n')
            missing = report.pop('missing')
            print(report, len(missing), 'missing:', '; '.join(missing[:25]))
    return 0


if __name__ == '__main__':
    sys.exit(main())
