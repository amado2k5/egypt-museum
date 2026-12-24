"""The village tables of the censuses of 1897 (printed 1898) and 1907 (printed 1909): the inhabitants of each village.

A row has its number in the markaz, the name, men, women and all. It is taken from many readings of the page at different
sizes, and it counts only when the numbers prove themselves: men and women make exactly the sum that is printed. The last
line of a markaz is its total, a second proof for all rows together. What no reading proves was read by eye
(derived/gazetteer/census-read-by-eye.jsonl), and so were the names of the rows that found no village:

    {"y", "p", "n", "m", "f"}           the numbers of row n of page p     {"y", "p", "total": [men, women]}   the total of a markaz
    {"y", "p", "n", "m", "f", "name"}   a row that no reading has          {"y", "p", "n", "drop": why}        a line that is no village
    {"y", "p", "t", "read": name, "is": place or null, "show": true}       the name of the row whose sum is t; its place, where
        Ramzi's text says that a village had another name; "show" if the page must say what the line counts

In the census of 1907 the tables stand on the odd pages 449 to 759 of the scan; the page after each one has the province and
the markaz. Of the census of 1897 only the volume of Upper Egypt has been found.

    uv run --with pymupdf --with ocrmac --with pillow python -I tools/library/census.py read --pdf census-1907.pdf --pages 449-760 \\
        --dpi 300 --bands 4 --span 0.15,0.66 --out a.json          (once for each size)
    uv run --with rapidfuzz python -I tools/library/census.py rows --read a.json --read b.json ... --eye census-read-by-eye.jsonl --out rows.jsonl
    uv run --with rapidfuzz python -I tools/library/census.py places --rows rows.jsonl --entries entries.jsonl --matches matches.jsonl \\
        --places data/place --out derived/gazetteer/census.jsonl   (entries and matches: ramzi.py and ramzi_match.py)
"""
from __future__ import annotations

import argparse
import collections
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ramzi import key, median, plain, ratio, similar  # noqa: E402

# First page of each table of 1907, with its province and markaz, read from the headings by eye. Some leaves are in the scan
# twice or three times; the number of the row in its markaz brings the copies together.
TABLES = """
449 البحيرة أبو حمص|453 البحيرة إتياى البارود|457 البحيرة الدلنجات|459 البحيرة الرمل|461 البحيرة دمنهور|465 البحيرة رشيد|467 البحيرة شبراخيت
471 البحيرة كفر الدوار|473 البحيرة كوم حمادة|477 البحيرة مريوط|479 البحيرة سيوة|481 الدقهلية السنبلاوين|487 الدقهلية المنصورة|491 الدقهلية دكرنس
493 الدقهلية السنبلاوين|497 الدقهلية المنصورة|501 الدقهلية دكرنس|507 الدقهلية دمياط|509 الدقهلية أجا|513 الدقهلية ميت غمر|519 الشرقية الزقازيق
523 الشرقية بلبيس|527 الشرقية فاقوس|531 الشرقية كفر صقر|535 الشرقية منيا القمح|541 الشرقية كفر صقر|545 الشرقية منيا القمح|551 الشرقية ههيا
555 الغربية البرلس|557 الغربية السنطة|561 الغربية المحلة الكبرى|565 الغربية دسوق|567 الغربية زفتى|571 الغربية شربين|573 الغربية طلخا|577 الغربية طنطا
581 الغربية فوه|583 الغربية كفر الزيات|587 الغربية كفر الشيخ|593 القليوبية ضواحى مصر|595 القليوبية طوخ|599 القليوبية قليوب|601 القليوبية نوى
605 المنوفية أشمون|609 المنوفية تلا|613 المنوفية شبين الكوم|617 المنوفية قويسنا|621 المنوفية منوف|625 أسيوط أبنوب|627 أسيوط أبوتيج|629 أسيوط أسيوط
631 أسيوط البدارى|633 أسيوط الواحات الخارجة|635 أسيوط الواحات الداخلة|637 أسيوط ديروط|641 أسيوط ملوى|645 أسيوط ديروط|649 أسيوط ملوى|653 أسيوط منفلوط
657 أسوان إدفو|659 أسوان أسوان|661 أسيوط ملوى|663 أسيوط منفلوط|667 أسوان إدفو|669 أسوان أسوان|671 أسوان الدر|673 الجيزة الجيزة|675 الجيزة الصف
677 الجيزة العياط|681 الجيزة إمبابة|685 الفيوم إطسا|689 الفيوم الفيوم|691 الفيوم سنورس|693 المنيا أبو قرقاص|697 المنيا الفشن|699 المنيا المنيا
703 المنيا الواحات البحرية|705 المنيا بنى مزار|709 المنيا سمالوط|713 المنيا مغاغة|717 بنى_سويف الواسطى|721 بنى_سويف ببا|725 بنى_سويف بنى سويف
729 جرجا أخميم|731 جرجا البلينا|735 جرجا جرجا|739 جرجا سوهاج|743 جرجا طهطا|747 قنا إسنا|749 قنا الأقصر|751 قنا القصير|753 قنا دشنا|755 قنا قنا
757 قنا قوص|759 قنا نجع حمادى
"""
# The same for 1897, from "the inhabitants of the towns and villages with their hamlets". Only the volume of Upper Egypt has
# been found. Each page has the page after it for the religions, so a markaz of two pages has its rows on every second page.
TABLES_1897 = """
18 بنى_سويف ببا|32 بنى_سويف بنى سويف|46 بنى_سويف الواسطى|76 الفيوم إطسا|86 الفيوم الفيوم|98 الفيوم سنورس|128 الجيزة العياط|136 الجيزة إطفيح
144 الجيزة إمبابة|156 الجيزة الجيزة|184 المنيا أبو قرقاص|192 المنيا بنى مزار|206 المنيا الفشن|214 المنيا مغاغة|228 المنيا المنيا|236 المنيا سمالوط
246 المنيا الواحات البحرية|274 أسيوط أبنوب|282 أسيوط أبوتيج|290 أسيوط أسيوط|298 أسيوط البدارى|306 أسيوط ديروط|318 أسيوط ملوى|330 أسيوط منفلوط
342 أسيوط الواحات الداخلة|372 جرجا البلينا|382 جرجا جرجا|396 جرجا سوهاج|410 جرجا طهطا|418 جرجا طما|448 قنا دشنا|456 قنا إسنا|464 قنا قنا|472 قنا قوص
480 قنا الأقصر|488 قنا نجع حمادى|500 قنا القصير|528 أسوان أسوان|536 أسوان إدفو|544 أسوان حلفا|550 أسوان الكنوز
"""
TWO_PAGES = {18, 32, 46, 144, 192, 214, 306, 318, 330, 382, 396}


def tables(year: int = 1907) -> dict[int, tuple[str, str]]:
    """Page -> (province, markaz), for each page that has the names and the inhabitants of villages."""
    starts = []
    for t in re.split(r'[|\n]', (TABLES if year == 1907 else TABLES_1897).strip()):
        page, province, markaz = t.split(' ', 2)
        starts.append((int(page), province.replace('_', ' '), markaz))
    if year == 1897:
        return {p: (u, m) for first, u, m in starts for p in ([first, first + 2] if first in TWO_PAGES else [first])}
    return {p: (u, m) for (first, u, m), nxt in zip(starts, [s[0] for s in starts[1:]] + [761]) for p in range(first, nxt, 2)}


# Where the columns stand from that of the men, in parts of the width of the page: the serial number to the right; the names
# to the left of the houses in 1907 (between them and the serial number) and to the left of the sum in 1897.
SHAPE_OF = {
    1907: {'step': (0.05, 0.13), 'near': 0.033, 'serial': lambda x, m, f, t: x > 2 * m - f + 0.28, 'name': lambda x, m, f, t: x > 2 * m - f + 0.04, 'houses': True},
    1897: {'step': (0.035, 0.08), 'near': 0.022, 'serial': lambda x, m, f, t: m + 0.02 < x < m + 0.075, 'name': lambda x, m, f, t: t - 0.21 < x < t - 0.015, 'houses': False},
}


def read_bands(pdf: str, pages: range, dpi: int, bands: int, span: tuple[float, float], out: str) -> None:
    """
    Reads the pages in bands across the page. On a whole page of thin columns Vision does not see half of the numbers;
    in a band, where they are large against the picture, it does. A box belongs to the band that holds its middle.
    """
    import pymupdf
    from ocrmac import ocrmac
    from PIL import Image
    doc = pymupdf.open(pdf)
    x0, x1 = span
    top, high, over = 0.08, 0.89, 0.02
    lines = []
    for p in pages:
        w, h = doc[p - 1].rect.width, doc[p - 1].rect.height
        boxes = []
        for i in range(bands):
            from_, to = top + high * i / bands, top + high * (i + 1) / bands
            a, b = max(0, from_ - over), min(1, to + over)
            q = doc[p - 1].get_pixmap(dpi=dpi, clip=pymupdf.Rect(w * x0, h * a, w * x1, h * b), colorspace=pymupdf.csGRAY)
            im = Image.frombytes('L', (q.width, q.height), q.samples)
            for text, conf, (bx, by, bw, bh) in ocrmac.OCR(im, language_preference=['ar-SA'], recognition_level='accurate').recognize():
                middle = a + (b - a) * (1 - by - bh / 2)
                if from_ < middle <= to:
                    boxes.append([text, round(conf, 2), [round(x0 + (x1 - x0) * bx, 4), round(1 - middle - (b - a) * bh / 2, 4), round((x1 - x0) * bw, 4), round((b - a) * bh, 4)]])
        lines.append({'page': p, 'first': boxes})
    Path(out).write_text(json.dumps(lines, ensure_ascii=False), encoding='utf8')


def number(t: str) -> int | None:
    """A box that holds one number. The scan leaves a dot, a stroke or a gap in it."""
    s = re.sub(r"[\s.,،:;|\\/'\"*()\[\]_\-]", '', plain(t))
    return int(s) if re.fullmatch(r'\d{1,6}', s) else None


def cells(page: dict) -> list[tuple[float, float, str, int | None]]:
    """(x, y, text, number) of each box: the middle of the box, from the left and from the foot of the page."""
    return [(b[2][0] + b[2][2] / 2, b[2][1] + b[2][3] / 2, b[0], number(b[0])) for b in page['first'] if b[0].strip()]


def triples(cs: list[tuple], year: int = 1907) -> list[tuple]:
    """Three numbers side by side of which the left one is the sum of the other two: men, women and all of one village."""
    ns = [c for c in cs if c[3] is not None]
    lo, hi = SHAPE_OF[year]['step']
    out = []
    for m in ns:
        for f in ns:
            if not (lo < m[0] - f[0] < hi and abs(m[1] - f[1]) < 0.007):
                continue
            for t in ns:
                if lo < f[0] - t[0] < hi and abs(f[1] - t[1]) < 0.007 and t[3] == m[3] + f[3] and min(m[3], f[3]) >= 10:
                    out.append((m, f, t))
    return out


def serials(heights: list[float], votes: list[collections.Counter], step: float) -> list[int]:
    """
    The number of each row of a page, from the top down. The printed numbers are small and often misread, and some rows
    stand further apart than others. So the whole column decides: the numbers rise, by one from row to row or by as many
    as the gap has room for, and as many readings as possible agree.
    """
    high = 140
    best: list[dict[int, tuple[float, int | None]]] = []
    for i, v in enumerate(votes):
        here: dict[int, tuple[float, int | None]] = {}
        room = max(1, round((heights[i - 1] - heights[i]) / step)) if i else 0
        for n in range(-2, high):
            gain = 2.0 * v.get(n, 0)
            if not i:
                here[n] = (gain, None)
                continue
            before = max(((s - (0 if n - m == 1 else 1.0 if 1 < n - m <= room else 4.0 * (n - m - 1)), m) for m, (s, _) in best[-1].items() if 0 < n - m <= 8), default=None)
            if before:
                here[n] = (before[0] + gain, before[1])
        best.append(here)
    out: list[int] = []
    n = max(best[-1], key=lambda n: best[-1][n][0])
    for here in reversed(best):
        out.append(n)
        n = here[n][1] if here[n][1] is not None else n
    return out[::-1]


def proof(votes: dict[str, collections.Counter]) -> tuple[int, int, int] | None:
    """
    (men, women, votes) when men and women, as the readings have them, make the sum. Three numbers that agree by chance are
    left out: in two of the three columns the number must be the one that most readings have, and in the third no other
    number may have more than three times as many. Of several such triples the one with the most readings stays.
    """
    fits = []
    for m in votes['m']:
        for f in votes['f']:
            if not votes['t'][m + f]:
                continue
            got = [(votes['m'], m), (votes['f'], f), (votes['t'], m + f)]
            first = sum(c[v] == max(c.values()) for c, v in got)
            if first >= 2 and all(3 * c[v] >= max(c.values()) for c, v in got):
                fits.append((sum(c[v] for c, v in got), m, f))
    fits.sort(reverse=True)
    if not fits or len(fits) > 1 and fits[1][0] == fits[0][0]:
        return None
    return fits[0][1], fits[0][2], fits[0][0]


TOTAL = re.compile('ال?[جحخ][مه]*ل')


def rows_of_page(readings: list[dict], year: int = 1907) -> list[dict]:
    """The rows of one page, each with its number in the markaz (0 for a line at the end that has none: the total)."""
    form = SHAPE_OF[year]
    found = [x for r in readings for x in triples(cells(r), year)]
    if len(found) < 4:
        return []
    xm, xf, xt = (median([x[i][0] for x in found]) for i in range(3))
    slope = median([(x[0][1] - x[2][1]) / (x[0][0] - x[2][0]) for x in found])
    at = (xm, xf, xt)
    xh = xm + (xm - xf) if form['houses'] else 9.0
    flat = [[(x, y - slope * (x - xm), s, n) for x, y, s, n in cells(r)] for r in readings]
    ys = sorted(y for r in flat for x, y, _, n in r if n is not None and (min(abs(x - c) for c in at) < form['near'] or form['serial'](x, *at) and n < 200))
    groups: list[list[float]] = []
    for y in ys:
        if groups and y - groups[-1][-1] < 0.0042 and y - groups[-1][0] < 0.0105:
            groups[-1].append(y)
        else:
            groups.append([y])
    heights = [median(g) for g in reversed(groups) if len(g) >= 3]
    gaps = [a - b for a, b in zip(heights, heights[1:]) if a - b > 0.010]
    step = median(gaps) if gaps else 0.0155
    lines = []
    for mid in heights:
        votes: dict[str, collections.Counter] = {k: collections.Counter() for k in 'mfths'}
        names = []
        for r in flat:
            row = [c for c in r if abs(c[1] - mid) < 0.0068]
            for k, cx in zip('mfth', (xm, xf, xt, xh)):
                near = [c for c in row if c[3] is not None and abs(c[0] - cx) < form['near']]
                if len(near) == 1:
                    votes[k][near[0][3]] += 1
            for c in row:
                if c[3] is not None and form['serial'](c[0], *at) and c[3] < 200:
                    votes['s'][c[3]] += 1
            words = sorted((c for c in row if form['name'](c[0], *at) and re.search('[\u0621-\u064a]{2}', plain(c[2]))), key=lambda c: -c[0])
            name = re.sub(r'\s+', ' ', re.sub(r'[^\u0621-\u064a ]', ' ', plain(' '.join(c[2] for c in words)))).strip()
            if name:
                names.append(name)
        if year == 1897:        # the serial number stands close to the men, and some readings have them as one number
            for v, n in list(votes['m'].items()):
                for s in votes['s']:
                    if len(str(v)) > len(str(s)) + 1 and str(v).endswith(str(s)) and votes['f']:
                        cut = int(str(v)[:-len(str(s))])
                        if any(votes['t'][cut + f] for f in votes['f']):
                            votes['m'][cut] += n
                            votes['m'][v] = 0
                            break
        # The line under the heading has the numbers of the columns: 1, 2, 3 ...
        if votes['m'][3] + votes['f'][4] + votes['t'][5] < 3:
            lines.append((mid, votes, names))
    if not lines:
        return []
    of = serials([l[0] for l in lines], [l[1]['s'] for l in lines], step)
    last = max((i for i, l in enumerate(lines) if l[1]['s'][of[i]]), default=-1)
    out = []
    for i, (mid, votes, names) in enumerate(lines):
        got = proof(votes)
        if of[i] >= 1 or got:           # where no serial number can be read, the first rows can get a number below 1
            out.append({'n': of[i], 'at': round(mid, 4), 'slope': round(slope, 4), 'xm': round(xm, 4), 'tail': i > last, 'sum': sum(bool(TOTAL.search(n)) for n in names) >= 2, 'names': names, **({'m': got[0], 'f': got[1], 't': got[0] + got[1], 'votes': got[2]} if got else {}),
                        'read': {k: dict(v.most_common(8)) for k, v in votes.items()}})
    return out


def like(a: list[str], b: list[str]) -> float:
    """How much two rows have one name: the best likeness between their readings."""
    return max((similar(x, y) for x in set(a) for y in set(b)), default=0.0)


def join(rows_: list[dict], count: collections.Counter) -> list[dict]:
    """
    The rows of one markaz from all its pages. Some leaves are in the scan twice: a second row with the same men and women
    is the same village, and so is one with the same name a few lines away. Where two copies prove two different numbers,
    the one that far more readings have stays, and otherwise none.
    """
    sets: dict[int, set] = collections.defaultdict(set)
    for r in rows_:
        if 't' in r:
            sets[r['p']].add((r['m'], r['f']))
    twin = {(p, q) for p in sets for q in sets if p != q and len(sets[p] & sets[q]) >= 3}
    out: list[dict] = []
    for r in rows_:
        # One line whose readings stand at two heights: the half with more readings has the name.
        half = next((q for q in out[-1:] if q['p'] == r['p'] and q['at'] - r['at'] < 0.011 and ('t' in r and (q.get('m'), q.get('f')) == (r['m'], r['f']) or 't' not in r and 't' in q)), None)
        if half:
            count['lines that were read as two'] += 1
            if r.get('votes', 0) > half.get('votes', 0):
                out[-1] = r
            continue
        same = next((q for q in out if (q['p'], r['p']) in twin and 't' in r and (q.get('m'), q.get('f')) == (r['m'], r['f'])), None)
        if not same:
            near = [q for q in out if (q['p'], r['p']) in twin and abs(q['n'] - r['n']) <= 6 and like(q['names'], r['names']) >= 0.8
                    and ('t' not in q or 't' not in r or any(q[k] == r[k] for k in 'mft'))]
            same = max(near, key=lambda q: like(q['names'], r['names']), default=None)
        if not same:
            out.append(r)
            continue
        count['rows of a leaf that is there twice'] += 1
        named = r.get('name') or same.get('name')
        same['names'] = [named] * 3 if named else same['names'] + r['names']
        if named:
            same['name'] = named
        if 't' in r and 't' not in same:
            same.update({k: r[k] for k in ('p', 'n', 'm', 'f', 't', 'votes', 'read', 'at', 'slope', 'xm')})
        elif 't' in r and (r['m'], r['f']) != (same['m'], same['f']):
            count['copies of a row that differ'] += 1
            a, b = sorted((r, same), key=lambda x: -x['votes'])
            if a['votes'] < 2 * b['votes']:
                same['why'] = [same.pop('t'), r['t']]
                del same['m'], same['f']
            else:
                same.update({k: a[k] for k in ('p', 'n', 'm', 'f', 't', 'votes', 'read', 'at', 'slope', 'xm')})
        elif 't' in r:
            same['votes'] += r['votes']
    return out


def options(read: dict[str, dict]) -> list[tuple[int, int]]:
    """The (men, women) that the readings of a row allow: two of the three numbers as they were read, by at least two
    readings together, and the third one by the sum."""
    m, f, t = ({int(k): v for k, v in read.get(c, {}).items() if v} for c in 'mft')
    out = {(a, b) for a in m for b in f if m[a] + f[b] >= 3} | {(a, c - a) for a in m for c in t if c > a and m[a] + t[c] >= 3} | {(c - b, b) for b in f for c in t if c > b and f[b] + t[c] >= 3}
    return [(a, b) for a, b in out if a > 0 and b > 0 and 0.4 < a / b < 2.5]


def close(mine: list[dict], total: tuple[int, int], count: collections.Counter) -> bool:
    """
    The second proof: the men of all rows make the printed total of the men, and the women that of the women. Rows that had
    no proof of their own get their numbers here, when only one choice among their readings fits both totals. If no row is
    open and the sum is wrong, a row was read wrong: it is put right when only one other reading of
    one row fits.
    """
    def rest() -> tuple[int, int]:
        return total[0] - sum(r.get('m', 0) for r in mine), total[1] - sum(r.get('f', 0) for r in mine)
    if rest() == (0, 0):
        mine[:] = [r for r in mine if 't' in r]        # a line that is no village, or the second copy of one
        return True
    open_ = [r for r in mine if 't' not in r]
    if open_ and len(open_) <= 5:
        ways: list[tuple[tuple[int, int], list]] = [(rest(), [])]
        for r in open_[:-1]:
            ways = [((m - a, f - b), done + [(a, b)]) for (m, f), done in ways for a, b in [(0, 0), *options(r['read'])] if m >= a and f >= b][:300000]
        last = {(0, 0), *options(open_[-1]['read'])}
        fits = [done + [left] for left, done in ways if left in last]
        if len(fits) == 1:
            for r, (m, f) in zip(open_, fits[0]):
                if m:
                    r.update({'m': m, 'f': f, 't': m + f, 'by': 'total'})
            mine[:] = [r for r in mine if 't' in r]
            count['rows proved by the total of the markaz'] += len(open_)
            return True
    if open_:
        return False
    # Every row has its proof and the sum is still wrong: a figure was read wrong in two columns at once, or a row is there twice.
    dm, df = rest()
    def also(r: dict) -> list[tuple[int, int]]:
        m, f = ({int(k) for k, v in r['read'][c].items() if v >= 2} for c in 'mf')
        return [(0, 0)] + [(a, b) for a in m for b in f if (a, b) != (r['m'], r['f'])]
    fits = [(r, a, b) for r in mine if r.get('by') != 'eye' for a, b in also(r) if (a - r['m'], b - r['f']) == (dm, df)]
    if len(fits) != 1:
        return False
    r, m, f = fits[0]
    if m:
        r.update({'m': m, 'f': f, 't': m + f, 'by': 'total'})
        count['rows put right by the total of the markaz'] += 1
    else:
        mine.remove(r)
        count['rows that the total shows to be there twice'] += 1
    return True


def called(x: dict, rows_: list[dict]) -> None:
    """Puts in a name that was read by eye, or a place that a person decided. The sum of the row says which row it is."""
    for r in rows_:
        if r['p'] == x['p'] and r.get('t') == x['t'] and x.get('m', r.get('m')) == r.get('m'):
            if 'read' in x:
                r['names'], r['name'] = [x['read']] * 3, x['read']
            r.update({k: x[k] for k in ('is', 'show') if k in x})


def rows(files: list[str], out: str, year: int = 1907, seen: list | None = None) -> None:
    readings = [{r['page']: r for r in json.load(open(f, encoding='utf8'))} for f in files]
    where = tables(year)
    by: dict[tuple, list] = collections.defaultdict(list)
    totals: dict[tuple, collections.Counter] = collections.defaultdict(collections.Counter)
    for p, m in where.items():
        got = rows_of_page([r[p] for r in readings if p in r], year)
        # The total of the markaz stands under the last row. It is as large as all rows of the page together, or larger.
        for i, r in enumerate(got):
            before = sum(x.get('t', 0) for x in got[:i])
            if r['tail'] and i >= 1 and (r['sum'] and r.get('t', before) >= 0.6 * before or r.get('t', 0) >= 0.9 * before and r.get('t', 0) > 20000):
                if 't' in r:
                    totals[m][(r['m'], r['f'])] += r['votes']
                else:
                    for a, b in options(r['read']):
                        if a + b >= before:
                            totals[m][(a, b)] += 1
                break
            by[m].append({'p': p, **r})
    for x in seen or []:           # the rows and the totals that no reading proves were read by eye
        if x['y'] != year:
            continue
        if 'read' in x or 'is' in x:
            called(x, by[where[x['p']]])
            continue
        if 'drop' in x:         # a line of another table on the same page
            by[where[x['p']]] = [r for r in by[where[x['p']]] if (r['p'], r['n']) != (x['p'], x['n'])]
            continue
        if 'total' in x:
            totals[where[x['p']]] = collections.Counter({tuple(x['total']): 1})
        if 'name' in x:         # a line that no reading has
            by[where[x['p']]].append({'p': x['p'], 'n': x['n'], 'm': x['m'], 'f': x['f'], 't': x['m'] + x['f'], 'names': [x['name']] * 3, 'by': 'eye', 'votes': 99, 'read': {}, 'at': 0.0, 'slope': 0.0, 'xm': 0.0})
            continue
        for r in by[where[x['p']]]:
            if r['p'] == x['p'] and r['n'] == x.get('n'):
                r.update({'m': x['m'], 'f': x['f'], 't': x['m'] + x['f'], 'by': 'eye', 'votes': 99})
    count: collections.Counter = collections.Counter()
    lines = []
    for m in dict.fromkeys(where.values()):
        mine = join(by[m], count)
        open_ = [(r['p'], r['n']) for r in mine if 't' not in r]
        total = next(((a, b) for (a, b), _ in totals[m].most_common(6) if close(mine, (a, b), count)), None)
        whole = total is not None
        for x in seen or []:        # some rows have their numbers only now
            if x['y'] == year and ('read' in x or 'is' in x) and where[x['p']] == m:
                called(x, mine)
        if not total and totals[m]:
            total = totals[m].most_common(1)[0][0]
        done = sum(r.get('t', 0) for r in mine)
        count['rows'] += len(mine)
        count['rows with a proof'] += sum('t' in r for r in mine)
        count['rows in a markaz whose total proves all rows together'] += len(mine) if whole else 0
        print(f"{'whole' if whole else 'OPEN '} {m[0]} {m[1]}: {len(mine)} rows, sum {done}, total {sum(total) if total else None}, rest {(total[0] - sum(r.get('m', 0) for r in mine), total[1] - sum(r.get('f', 0) for r in mine)) if total else '-'}, open {open_}")
        for r in mine:
            # The printed sum of a row can be wrong in the book itself. Then the row is left out.
            seen_t = {int(k): v for k, v in r['read'].get('t', {}).items()}
            if r.get('by') == 'total' and seen_t and max(seen_t.values()) >= 8 and max(seen_t, key=seen_t.get) != r['t']:
                r['why'] = ['the book prints another sum', max(seen_t, key=seen_t.get), r['m'], r['f']]
                count['rows whose printed sum is not that of men and women'] += 1
                del r['m'], r['f'], r['t']
            lines.append({'y': year, 'p': r['p'], 'n': r['n'], 'province': m[0], 'markaz': m[1], 'names': r['names'], **{k: r[k] for k in ('name', 'is', 'show', 'm', 'f', 't', 'why', 'by', 'at', 'slope', 'xm') if k in r}, 'votes': r.get('votes', 0), 'whole': whole, 'read': r['read']})
        lines.append({'province': m[0], 'markaz': m[1], 'total': {'m': total[0], 'f': total[1], 't': sum(total)} if total else None, 'whole': whole})
    Path(out).write_text('\n'.join(json.dumps(x, ensure_ascii=False) for x in lines) + '\n', encoding='utf8')
    print(dict(count))


# ------------------------------------------------------------------------------------------------- places

# The scan loses dots and takes letters of one shape for each other. In the second pass these are one letter.
LOOK = str.maketrans({'ج': 'ح', 'خ': 'ح', 'ذ': 'د', 'ز': 'ر', 'ش': 'س', 'ض': 'ص', 'ظ': 'ط', 'غ': 'ع', 'ت': 'ب', 'ث': 'ب', 'ن': 'ب', 'ي': 'ب', 'ق': 'ف'})


def score(readings: list[str], names: set[str], look: bool = False) -> tuple[float, int]:
    """(likeness, readings that are letter for letter a name). The likeness is the mean of the three best readings: one
    reading alone can be like a wrong name by chance. With `look` the letters of one shape count as one letter."""
    one = (lambda s: key(s).translate(LOOK)) if look else key
    keys = {one(n) for n in names}
    each = sorted((max((ratio(one(r), k) for k in keys), default=0.0) for r in readings), reverse=True)
    if not each:
        return 0.0, 0
    top = (each + [each[-1]] * 2)[:3]
    return sum(top) / 3, sum(one(r) in keys for r in readings)


def rank(name: str) -> str:
    """Where a name stands in the lists of the census: they sort by the letters as written, the article included."""
    k = key(name)
    return k[:3] if k.startswith('ال') else k[:2]


# A markaz of the census that has another name in Ramzi's dictionary.
SAME = {'نوى': 'شبين القناطر', 'إطفيح': 'الصف', 'فوه': 'فوة', 'الدر': 'عنيبة', 'حلفا': 'عنيبة', 'الكنوز': 'عنيبة', 'دمياط': 'فارسكور', 'أبوتيج': 'أبو تيج', 'الرمل': 'كفر الدوار',
        'سيوة': 'قسم سيوة', 'الواحات البحرية': 'قسم الواحات البحرية', 'البرلس': 'بيلا'}


# What the lists write after a name: "seat of the markaz", "town".
SEAT = re.compile(r'\s*محل\s?(?:ال)?(?:مرك|مدير|ملاح).*$|\s*مأموري.*$|\s*\(?بندر\)?$|^بندر ')
# A line for the soldiers of a town is not the town.
ARMY = re.compile(r'(?:الجيش|الحامي[ةه])$')
# "Mit Ghurab and its kafr", "Dandana and Kafr Hasan Saad": one line for land of two names.
AND = re.compile(r'\s+و\s?(?!راق|ادى|ادي|ابور|اصل|شاح|قف|ركان|الى|الي|صيف|ميح)(?=\S)')
ITS = re.compile(r'(?:كفرها|كفورها|عزبتها|عزبها|منشاتها|منشيتها|منشأتها|منيتها|حصتها|خلوتها|نزلتها|توابعها|ما معها)$')


def split(name: str) -> list[str]:
    """The names of a line that joins two or three villages; "and its kafr" names no other one."""
    return [x for x in AND.split(name) if x and not ITS.match(x)]


def lines_of(rows_: list[dict]) -> list[dict]:
    """The rows with clean names. A line of two names becomes one row for each of them, with the whole name beside it."""
    out = []
    for r in rows_:
        names = [SEAT.sub('', n).strip() for n in r['names']]
        parts = [split(n) for n in names if n]
        joint = 'is' not in r and sum(bool(AND.search(n)) for n in names) * 2 > len(names) and collections.Counter(len(p) for p in parts).most_common(1)
        if not joint:
            out.append({**r, 'names': [n for n in names if n]})
            continue
        k = joint[0][0]
        out.append({**r, 'names': names, 'whole_name': True})
        for i in range(min(k, 3)):
            out.append({**r, 'names': [p[i] for p in parts if len(p) == k], 'part': i, 'n': r['n'] + i / 10})
    return out


def match(rows_: list[dict], entries: list[dict], more: dict[str, set[str]], count: collections.Counter) -> list[dict]:
    """
    The place of each row. The villages of Ramzi's dictionary are the candidates, also those that have no place in the museum:
    a row that is one of them must not go to its neighbour. The districts of 1945 are not those of 1907, so the names that
    both have once in the province first show which districts of 1945 hold the villages of a markaz of the census.
    """
    cand = [{'i': i, 'id': e.get('id'), 'province': e['province'], 'markaz': e['markaz'], 'rank': rank(e.get('ar') or (e['names'] or [''])[0]), 'names': {n for n in e['names'] if n} | more.get(e.get('id') or '', set())} for i, e in enumerate(entries)]
    by_key: dict[str, list[dict]] = collections.defaultdict(list)
    for c in cand:
        for k in {key(n) for n in c['names']}:
            by_key[k].append(c)
    def land(r: dict) -> set[str]:
        return {r['province']} | ({'الصحراء الغربية', 'الصحراء الجنوبية'} if 'واحات' in r['markaz'] or r['markaz'] in ('سيوة', 'مريوط') else set()) | ({'المنيا', 'بنى سويف'} if r['markaz'] == 'الفشن' else set())
    links: dict[tuple, collections.Counter] = collections.defaultdict(collections.Counter)
    for r in rows_:
        votes = collections.Counter(key(n) for n in r['names'])
        for k, v in votes.most_common(1):
            cs = [c for c in by_key.get(k, []) if c['province'] in land(r)]
            if (v >= 2 or len(k) >= 5) and len(cs) == 1:
                links[(r['province'], r['markaz'])][(cs[0]['province'], cs[0]['markaz'])] += 1
    near: dict[tuple, set] = {m: {q for q, n in c.items() if n >= 2 and n >= 0.05 * sum(c.values())} for m, c in links.items()}
    named = {(c['province'], c['markaz']) for c in cand}
    for m in {(r['province'], r['markaz']) for r in rows_}:       # and the district of 1945 that has the name of the markaz
        near.setdefault(m, set()).update(q for q in named if key(q[1]) == key(SAME.get(m[1], m[1])))
    claims: dict[int, list[dict]] = collections.defaultdict(list)
    for r in rows_:
        m = (r['province'], r['markaz'])
        here = [c for c in cand if (c['province'], c['markaz']) in near.get(m, set())]
        ranked = sorted(((*score(r['names'], c['names']), c['i']) for c in here), reverse=True)[:4]
        r['way'] = None
        if ranked:
            (s, exact, i), rest = ranked[0], ranked[1:]
            second = max((x[0] for x in rest), default=0.0)
            others = max((x[1] for x in rest), default=0)
            if exact >= 2 and not others or exact >= 2 and exact >= 4 * others:
                r['way'], r['to'] = 'name', i
            elif s >= 0.84 and s - second >= 0.07 and not others:
                r['way'], r['to'] = 'like', i
        # The same village by the shape of its name, and by its place in the alphabet between the rows around it (below).
        looks = sorted(((*score(r['names'], c['names'], look=True), c['i']) for c in here), reverse=True)[:4]
        if not r['way'] and looks:
            (s, exact, i), second = looks[0], looks[1][0] if len(looks) > 1 else 0.0
            if (s >= (0.84 if 'name' in r else 0.72) and s - second >= 0.08) or exact >= 2 and looks[1][1] == 0 and s - second >= 0.04:
                r['may'] = i
        if not r['way']:
            keys = [k for k, v in collections.Counter(key(n) for n in r['names']).items() if v >= 2 and len(k) > 4]
            cs = {c['i'] for k in keys for c in by_key.get(k, []) if c['province'] in land(r)}
            if len(cs) == 1:
                r['way'], r['to'] = 'province', next(iter(cs))
        if r['way']:
            claims[r['to']].append(r)
        if r['way'] in (None, 'like'):
            r['best'] = [(round(s, 2), n, entries[i]['names'][0], entries[i]['markaz']) for s, n, i in ranked[:2]]
    lists: dict[tuple, list[dict]] = collections.defaultdict(list)
    for r in rows_:
        lists[(r['province'], r['markaz'])].append(r)
    for rs in lists.values():
        rs.sort(key=lambda r: r['n'])
        sure = [(r['n'], cand[r['to']]['rank']) for r in rs if r['way'] == 'name']
        def fits(r: dict, i: int) -> bool:
            above, below = [x for n, x in sure if n < r['n']][-2:], [x for n, x in sure if n > r['n']][:2]
            return bool(above or below) and all(x <= cand[i]['rank'] for x in above) and all(x >= cand[i]['rank'] for x in below)
        for r in rs:
            if r['way'] == 'like' and not fits(r, r['to']):
                count['rows with a like name in the wrong place of the alphabet'] += 1
                claims[r['to']].remove(r)
                r['way'] = None
            elif not r['way'] and 'may' in r and fits(r, r['may']):
                r['way'], r['to'] = 'shape and order', r['may']
                claims[r['to']].append(r)
    # A line of two names is one village if Ramzi has the whole name, and otherwise each of its villages.
    whole = {(r['p'], int(r['n']), r.get('t')) for rs in claims.values() for r in rs if r.get('whole_name') and r['way'] in ('name', 'province')}
    for i, rs in claims.items():
        for r in rs[:]:
            if 'part' in r and (r['p'], int(r['n']), r.get('t')) in whole or r.get('whole_name') and r['way'] not in ('name', 'province'):
                rs.remove(r)
                r['way'] = None
    out = []
    for i, rs in claims.items():
        e = entries[i]
        if not rs:
            continue
        sure = [r for r in rs if r['way'] == 'name']
        if len(rs) > 1 and len(sure) == 1:          # one row has the name letter for letter, the other is only like it
            for r in rs:
                if r is not sure[0]:
                    r['way'] = None
            rs = sure
        if len(rs) > 1:
            count['rows left out: two rows of the census claim one village'] += len(rs)
            for r in rs:
                r['way'], r['best'] = None, 'two rows'
        elif not e.get('id'):
            count['rows of a village that has no place in the museum'] += 1
        else:
            r = rs[0]
            r['id'], r['of'] = e['id'], e['ar']
            count[f"rows matched by {r['way']}"] += 1
            out.append(r)
    count['rows without a village'] += sum(not r['way'] for r in rows_)
    return out


def by_district(rows_: list[dict], found: list[dict], folder: str, count: collections.Counter) -> list[dict]:
    """
    The rows that are still open, against the places of the museum themselves, with the older names that Ramzi's dictionary gave
    them. The name must be the same letter for letter, and only one place of the districts of the markaz may have it. Which
    districts those are, the rows that have a place already show.
    """
    from ramzi_match import KINDS
    at, called_ = {}, collections.defaultdict(set)
    for f in sorted(Path(folder).glob('[!.]*.jsonl')):
        for line in open(f, encoding='utf8'):
            r = json.loads(line)
            if r['kind'] in KINDS:
                at[r['id']] = next((x[1] for x in r.get('rel', []) if x[0] == 'located_in'), '')
                for n in r.get('names', []):
                    if n['lang'].split('-')[0] == 'ar':
                        called_[key(n['t'])].add(r['id'])
    near: dict[tuple, collections.Counter] = collections.defaultdict(collections.Counter)
    for r in found:
        near[(r['province'], r['markaz'])][at.get(r['id'])] += 1
    have = {r['id'] for r in found}
    claims: dict[str, list[dict]] = collections.defaultdict(list)
    for r in rows_:
        if r['way'] or 'whole_name' in r or not r['names'] or not r.get('t'):
            continue
        k, votes = collections.Counter(key(n) for n in r['names']).most_common(1)[0]
        here = [i for i in called_.get(k, ()) if near[(r['province'], r['markaz'])][at[i]] >= 2]
        if len(here) == 1 and (votes >= 2 or len(k) >= 5) and here[0] not in have:
            claims[here[0]].append(r)
    out = []
    for i, rs in claims.items():
        if len(rs) == 1:
            rs[0].update({'way': 'district', 'id': i, 'of': None})
            count['rows matched by the name of the place in its district'] += 1
            count['rows without a village'] -= 1
            out.append(rs[0])
    return out


def places(files: list[str], entries: str, matches: str, folder: str, out: str, all_: str | None) -> None:
    from ramzi_match import names_of, of_places
    es = [e for e in (json.loads(x) for x in open(entries, encoding='utf8')) if e['province']]
    ms = [json.loads(x) for x in open(matches, encoding='utf8')]
    assert len(es) == len(ms)
    for e, m in zip(es, ms):
        assert m['page'] == e['page']
        e['id'], e['names'] = m.get('id'), names_of(e)
    ar = {p['id']: {p['ar']} for p in of_places(folder)}
    for e in es:
        e['ar'] = next(iter(ar.get(e['id'] or '', '')), None)
    count: collections.Counter = collections.Counter()
    lines, every = [], []
    for f in files:
        rs = lines_of([r for r in (json.loads(x) for x in open(f, encoding='utf8')) if 'y' in r and not (r['names'] and ARMY.search(r['names'][0]))])
        # Where Ramzi's text says that a village had another name at the time, a person decided the place of the row.
        hand, open_ = [r for r in rs if r.get('is')], [r for r in rs if 'is' not in r]
        for r in rs:
            r['way'] = 'hand' if r.get('is') else None
            if r['way']:
                r['id'], r['of'] = r['is'], None
        have = {r['id'] for r in hand}
        found = hand + [r for r in match(open_, es, ar, count) if r['id'] not in have or r.update({'way': None, 'id': None})]
        count['rows whose place was decided by hand'] += len(hand)
        for r in found + by_district(open_, found, folder, count):
            if 't' not in r:
                count['matched rows without a proven number'] += 1
                continue
            # The number is that of the whole line, also when the place has the name of only one half, or of both halves.
            other = 'part' in r or r.get('show') or 'whole_name' not in r and AND.search(r['of'] or '')
            if other:
                if 'name' not in r:         # the page shows the line as it stands, so its name must have been read by eye
                    count['lines of two names that nobody has read by eye'] += 1
                    print('read', r['y'], r['p'], r['n'], r['t'], r['names'][:2])
                    continue
                count['places in a line of other names'] += 1
            lines.append({'id': r['id'], 'p': r['p'], 'y': r['y'], 'n': r['t'], 'm': r['m'], 'f': r['f'], **({'t': r['name']} if other else {})})
        every += rs
    lines.sort(key=lambda x: (x['id'], x['y']))
    Path(out).write_text(''.join(json.dumps(x, ensure_ascii=False) + '\n' for x in lines), encoding='utf8')
    if all_:
        Path(all_).write_text(''.join(json.dumps(x, ensure_ascii=False) + '\n' for x in every), encoding='utf8')
    for k, n in count.most_common():
        print(f'{n:6} {k}')
    print(f'{len(lines):6} lines for {len({x["id"] for x in lines})} places')


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('do', choices=['read', 'rows', 'places'])
    ap.add_argument('--read', action='append', help='a reading of the pages: boxes.json')
    ap.add_argument('--pdf')
    ap.add_argument('--year', type=int, default=1907, choices=[1897, 1907])
    ap.add_argument('--pages', help='for example 449-760')
    ap.add_argument('--dpi', type=int, default=300)
    ap.add_argument('--bands', type=int, default=4)
    ap.add_argument('--span', default='0,1', help='the part of the width that is read, from the left: 0.15,0.66')
    ap.add_argument('--eye', help='for rows: what was read by eye')
    ap.add_argument('--rows', action='append', help='for places: the rows of a census')
    ap.add_argument('--entries', help="for places: the entries of Ramzi's dictionary (ramzi.py)")
    ap.add_argument('--matches', help='for places: their places (ramzi_match.py)')
    ap.add_argument('--places', help='for places: the folder data/place')
    ap.add_argument('--all', help='for places: every row with what became of it')
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    if a.do == 'read':
        first, last = map(int, a.pages.split('-'))
        lo, hi = map(float, a.span.split(','))
        read_bands(a.pdf, range(first, last + 1) if a.year == 1907 else [p for p in tables(a.year) if first <= p <= last], a.dpi, a.bands, (lo, hi), a.out)
        return 0
    if a.do == 'places':
        places(a.rows, a.entries, a.matches, a.places, a.out, a.all)
        return 0
    rows(a.read, a.out, a.year, [json.loads(x) for x in open(a.eye, encoding='utf8')] if a.eye else None)
    return 0


if __name__ == '__main__':
    sys.exit(main())
