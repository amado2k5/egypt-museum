"""The villages of al-Tuhfa al-Saniyya, the register of Ibn al-Jiʿan (edition of Cairo, 1898), for the places of the museum.

The register lists the villages of each province in the order of the alphabet. An entry begins on a new line between two
stars and follows one pattern: name * its area N feddans, of these N feddans of endowments, its ʿibra N dinars, who held it.
The ʿibra is the value by which a village was assessed; the introduction (scan pages 11 and 12) says that it is the value
as it stood to the end of Shawwal 777 AH, and where it had changed since, the value of the time of writing.

    {"id": "place/...", "p": 22, "u": "qalyubiyya", "feddan": 7134, "dinar": 41000, "t": "ناى وطنان"}

`p` is the page of the PDF, `u` the province, `was` an earlier ʿibra. `t` is there when the entry joins two villages: it is the
entry as the register writes it, and the numbers are of both. A number is here only when the readings of the page agree on it
(`agreed`) or when it was read by eye; the numbers with a 2 or a 3, which the readings confuse, were all compared by eye. An entry goes to a place by way of Ramzi's dictionary: Ramzi names the village
and says that the Tuhfa has it, under which name and in which province; the entry must have that name in that province, and
no second entry of the province may have it.

    uv run --with rapidfuzz python -I tools/library/tuhfa.py --read native/boxes.jsonl --read 400/boxes.jsonl ... \\
        --first entries.jsonl --second entries-2.jsonl --matches matches.jsonl --ramzi derived/gazetteer/ramzi.jsonl \\
        --out derived/gazetteer/tuhfa.jsonl
"""
from __future__ import annotations

import argparse
import collections
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ramzi import key, plain, rows_of, similar  # noqa: E402
from ramzi_match import shape  # noqa: E402
from ramzi_text import clean, read_entry  # noqa: E402

# Where a province begins: (page of the PDF, height on the page from 1 at the top to 0, province). Read from the headings.
# The scan has printed pages 116 to 129 twice (PDF pages 125-138 and 139-152): the second set is not read.
PROVINCES = [(14, 0.46, 'dawahi-al-qahira'), (17, 0.76, 'qalyubiyya'), (23, 0.77, 'sharqiyya'), (55, 0.79, 'daqahliyya-murtahiyya'),
             (71, 0.30, 'dimyat'), (72, 0.38, 'gharbiyya'), (108, 0.13, 'manufiyya'), (120, 0.31, 'jazirat-bani-nasr'), (125, 0.48, 'buhayra'),
             (159, 0.05, 'fuwwa'), (160, 0.27, 'nastarawa'), (161, 0.93, 'iskandariyya'), (161, 0.20, 'jiziyya'), (170, 0.44, 'itfihiyya'),
             (173, 0.27, 'fayyumiyya'), (181, 0.10, 'bahnasawiyya'), (196, 0.29, 'ashmunayn'), (207, 0.83, 'manfalutiyya'),
             (207, 0.31, 'asyutiyya'), (211, 0.53, 'ikhmimiyya'), (213, 0.17, 'qusiyya')]
LAST = (218, 0.55)
TWICE = range(139, 153)

STAR = r'[*•·●×✱※٭]'
FOOT = re.compile(r'^\W*\(?\s*\d{1,2}\s*\)?\W*(?:[دشسقكأامت]|ساقط|سافط|من)\b')
# "Its area" (its, theirs) and "its ʿibra", with the letters that the scan changes.
AREA_WORD = r'\bم[سش]\w?ا?\s?\w{0,3}ت\s?ه(?:ما|ا|م)?'
IBRA_WORD = r'\b[عءغ]\w{0,2}[بيتن]\w?[رد]\s?ت\s?ه(?:ما|ا|م)?'
DINAR = r'\W{0,3}د[يب]?[نتذ]\w?[ار]'
AREA = re.compile(AREA_WORD + r'\W{1,3}(\d{1,5})\W{0,3}(?:[فقنغ]\s?[در]\s?ا\s?[نت]|[اأ]?\s?فد[نت])')
IBRA = re.compile(IBRA_WORD + r'\W{1,3}(كانت?\W{1,3})?(\d{1,6})' + DINAR)
SETTLED = r'^\w*\W{1,3}(?:و?الا\s?[نت]|(?:ثم |و)?استقر\w*)\W{1,3}'
NOW = re.compile(SETTLED + r'(\d{1,6})' + DINAR)
# "Then it was settled in the year 780 at 5500 dinars": the scan can turn the two numbers round, and only one can be a year.
NOW_SINCE = re.compile(SETTLED + r'فى سنه?ة?\W{1,3}(\d{1,6})\W{1,3}(\d{1,6})' + DINAR)
CHANGED = re.compile(r'^\W{0,3}(?:و|ثم )?\s?(?:استقر|الا\s?[نت]\W{1,3}\d)')
BREAK = re.compile(AREA_WORD + r'\b|' + IBRA_WORD + r'\b|\bلم (?:تكتب|يذكر|تذكر|يكتب|تسح|تمسح|تسع)|\bخارجا\b|\bنقلا\b|\bعدتها\b|\bبحق\b')


def province_at(page: int, y: float) -> str | None:
    got = None
    for p, h, u in PROVINCES:
        if page > p or (page == p and y < h):
            got = u
    return None if page > LAST[0] or (page == LAST[0] and y < LAST[1]) else got


def lines_of(rec: dict) -> list[dict]:
    """The lines of the text of a page: without the page number, the numbers in the margin (5, 10, 15 ...) and the notes."""
    boxes = [b for b in rec['first'] if not (re.fullmatch(r'[\W]*\d{1,2}[\W]*', plain(b[0])) and b[2][2] < 0.06)]
    out = []
    for l in rows_of(boxes):
        t = plain(l['t'])
        if l['y'] > 0.915 or l['y'] < 0.055 or not re.search('[\u0621-\u064a]{2}', t):
            continue
        if l['y'] < 0.3 and FOOT.match(t) and not BREAK.search(t[:60]):
            break
        out.append({'t': re.sub(r'^\s*(?:5|10|15|20|25)\s+(?=\S)', '', t), 'y': l['y']})
    return out


def entries(pages: dict[int, dict]) -> list[dict]:
    """The entries of one reading: {p, y, u, t, body}."""
    out: list[dict] = []
    last = None
    for p in sorted(pages):
        if p < PROVINCES[0][0] or p > LAST[0] or p in TWICE:
            continue
        for l in lines_of(pages[p]):
            u = province_at(p, l['y'])
            t = l['t']
            b = BREAK.search(t)
            head = t[:b.start()] if b else t
            star = re.match(rf'^\W*{STAR}', t)
            # A line that begins an entry has a star at its head, or a name of a few words before the word "its area".
            begins = u and ((star and not re.search(r'فدان|دينار', head)) or
                            (b and 1 < len(head.strip()) < 45 and not re.search(r'\d{3}|فد[ان]|دينار|كانت?|والا|باسم|رزق', head)))
            if re.search(r'اخر\s?ا?\s?قليم|^\W*\(?\s*ا?لاعمال', t.replace('آ', 'ا')):
                last = None
                continue
            if begins:
                name = re.split(STAR, head.lstrip(' *•·●×✱※٭.,،'))[0]
                name = re.sub(r'\(?\s*\d{1,2}\s*\)|\(\s*\d{1,2}', ' ', name)
                last = {'p': p, 'y': round(l['y'], 3), 'u': u, 't': clean(re.sub(r'[()\[\]{}*]', ' ', name)), 'body': t}
                out.append(last)
            elif last:
                last['body'] += ' ' + t
    return out


# A zero is a dot in this print, and a reading can take it for a full stop: ".500" is 5000.
LOST = re.compile(r'[.,،•·:]\s?\d|\d\s?[.,،•·:]')


def numbers(body: str) -> dict:
    """The area and the ʿibra of an entry, where the words around the number are the fixed ones."""
    # The number of a note stands in brackets: "its area (3) 219 feddans". The scan often turns the pair round: "(219 (3".
    # A third star is the head of another entry, whose line the scan put on this one.
    out = {}
    stars = [m.start() for m in re.finditer(STAR, body)]
    body = body[:stars[2]] if len(stars) > 2 else body
    t = re.sub(r'\((\d{2,6}) \(\s?\d\b\)?', r'\1', re.sub(r'\(\s*\d{1,2}\s*\)', ' ', body))
    if (m := AREA.search(t)) and not LOST.search(m.group(0)):
        out['feddan'] = int(m.group(1))
    if m := IBRA.search(t):
        rest = t[m.end():]
        now, since = NOW.match(rest), NOW_SINCE.match(rest)
        years = [int(x) for x in since.groups() if 700 <= int(x) <= 890] if since else []
        if now:
            out['dinar'], out['was'] = int(now.group(1)), int(m.group(2))
        elif len(years) == 1:
            out['dinar'], out['was'] = next(int(x) for x in since.groups() if int(x) != years[0]), int(m.group(2))
        elif not (m.group(1) or CHANGED.match(re.sub(r'^\w*', '', rest))):
            out['dinar'] = int(m.group(2))
        else:
            out['changed'] = True
        if LOST.search(m.group(0)) or any(x and LOST.search(x.group(0)) for x in (now, since)):
            out.pop('dinar', None)
            out.pop('was', None)
    return out


def agreed(values: list[int | None]) -> int | None:
    """The number on which the readings of a page agree: at least two have it, and none has another."""
    count = collections.Counter(v for v in values if v)
    return next(iter(count)) if len(count) == 1 and sum(count.values()) >= 2 else None


def together(readings: list[list[dict]], count: collections.Counter) -> list[dict]:
    """The entries of all readings, joined where they begin at the same height of the same page."""
    by: dict[int, list[dict]] = collections.defaultdict(list)
    for i, r in enumerate(readings):
        for e in r:
            e['i'] = i
            for g in by[e['p']]:
                if abs(g['y'] - e['y']) < 0.012 and i not in g['of']:
                    g['of'][i] = e
                    break
            else:
                by[e['p']].append({'y': e['y'], 'of': {i: e}})
    out = []
    for p in sorted(by):
        for g in sorted(by[p], key=lambda g: -g['y']):
            es = list(g['of'].values())
            count['entries'] += 1
            if len(es) < 2:
                count['entry in one reading only'] += 1
                continue
            ns = [numbers(e['body']) for e in es]
            r = {'p': p, 'y': g['y'], 'u': es[0]['u'], 'names': [e['t'] for e in es], 'body': es[0]['body']}
            for k in ('feddan', 'dinar', 'was'):
                v = agreed([n.get(k) for n in ns])
                if v:
                    r[k] = v
                elif any(n.get(k) for n in ns):
                    count[f'{k} left out: the readings differ'] += 1
            if 'was' in r and 'dinar' not in r or any(n.get('changed') for n in ns) and 'was' not in r:
                r.pop('dinar', None)
                r.pop('was', None)
                count['dinar left out: the register gives a change in other words'] += 1
            out.append(r)
    return out


INDEX = range(226, 300)     # the list of the names at the end of the book: "منية غمر ص ٤٤ س ٦", name, page, line
ENTRY = re.compile(r'^\W*(.*?[\u0621-\u064a])\W*(?:ص|ض|س|م)?\W{0,3}(\d{1,3})\W{0,3}[سشص]\W{0,3}(\d{1,2})\W*$')


def pdf_page(printed: int) -> int:
    return printed + 9 if printed < 130 else printed + 23


def index_names(pages: dict[int, dict]) -> list[tuple[int, float, str]]:
    """(page of the PDF, height on the page, name) from the list of names at the end of the book. A page has 25 lines."""
    out = []
    for p in INDEX:
        for b in pages.get(p, {'first': []})['first']:
            if (m := ENTRY.match(plain(b[0]))) and 11 <= int(m.group(2)) <= 200 and 1 <= int(m.group(3)) <= 28:
                out.append((pdf_page(int(m.group(2))), 0.898 - (int(m.group(3)) - 1) * 0.0289, clean(m.group(1))))
    return out


def add_index(regs: list[dict], listed: list[tuple[int, float, str]], count: collections.Counter) -> None:
    """The name of the list to the entry that begins on that line of that page, if the two are alike."""
    by: dict[int, list[dict]] = collections.defaultdict(list)
    for r in regs:
        by[r['p']].append(r)
    for p, y, name in listed:
        near = [(max(similar(name, n) for n in r['names']), r) for r in by[p] if abs(r['y'] - y) < 0.05 and r['names']]
        best = max(near, key=lambda x: x[0], default=(0, None))
        if best[0] >= 0.6:
            best[1].setdefault('index', []).append(name)
            count['names of the list at the end of the book that found their entry'] += 1
        else:
            count['names of the list that found no entry'] += 1


# "and its hamlets", "and its share", "and its island": the entry is still the entry of the village.
WITH = re.compile(r'\s*(?:و\s?(?:كفور|كفر|حصت|حصص|جزير|منشا|نزل|توابع|ضواح|عزب|حوض|حقوق|خليج|بركت|اراض|أراض)\S*(?:ها|هما|ه)?\b.*|بما فيها.*|خارجا.*|وما معها.*|المعروفة? .*|وتعرف .*|وهى .*)$')


def bare(name: str) -> str:
    return WITH.sub('', name).strip()


def old_form(name: str) -> str:
    """The key of a name with the words of the register: Mit is written Minya, Abu and Bani in one case."""
    words = plain(name).split()
    return key(' '.join({'ميت': 'منية', 'أبى': 'أبو', 'ابى': 'أبو', 'أبا': 'أبو', 'ابا': 'أبو', 'بنو': 'بنى', 'بن': 'بنى', 'بى': 'بنى', 'صفط': 'سفط'}.get(w, w) for w in words))


def match(regs: list[dict], first: list[dict], second: list[dict], matches: list[dict], ramzi: dict[str, dict], count: collections.Counter) -> list[dict]:
    """The entries of the register that Ramzi's dictionary ties to a place of the museum."""
    from ramzi_facts import pair
    twins = pair(first, second)
    whole = [{old_form(n) for t in r['names'] + r.get('index', []) for n in (t, bare(t)) if n} - {''} for r in regs]
    # "Asfun and Tafnis": one entry for two villages. The numbers are of both together, and the page shows the entry as it stands.
    parts = [{old_form(n) for t in r['names'] + r.get('index', []) for n in re.split(r'\s+و\s?', bare(t))[:3] if len(key(n)) > 2} - w for r, w in zip(regs, whole)]
    by: dict[str, list[int]] = collections.defaultdict(list)
    for i, r in enumerate(regs):
        by[r['u']].append(i)
    asked = []
    lies: dict[tuple, collections.Counter] = collections.defaultdict(collections.Counter)    # the provinces in which the villages of a markaz lay
    for e, b, m in zip(first, twins, matches):
        if not m.get('id') or b is None:
            continue
        a_ = [x for x in read_entry(e['text'], e['head'] or e['list'])['mentions'] if x['w'] == 'tuhfa']
        b_ = [x for x in read_entry(b['text'], b['head'] or b['list'])['mentions'] if x['w'] == 'tuhfa']
        if not a_ or not b_:
            continue
        count['villages of Ramzi that the Tuhfa has'] += 1
        ua, ub = a_[0].get('unit'), b_[0].get('unit')
        unit = ua if ua == ub else None
        units = ({unit} | ({'daqahliyya-murtahiyya'} if unit in ('daqahliyya', 'murtahiyya') else set())) if unit else set()
        old = [o['t'] for o in ramzi.get(m['id'], {}).get('old', []) if 'tuhfa' in o.get('w', [])]
        said = [x['name'] for x in (a_[0], b_[0]) if x.get('name')]
        names = {old_form(n) for n in (old + said or [e['head'], e['head2'], e['list'], b['head']]) if n} - {''}
        asked.append((m['id'], (e['province'], e['markaz']), units & set(by), names))
        lies[(e['province'], e['markaz'])].update(units & set(by))
    want: list[tuple[str, int, str]] = []
    for pid, where, units, names in asked:
        # Without a province in Ramzi: the one in which nearly all other villages of the markaz lay.
        most = lies[where].most_common(1)
        around = {most[0][0]} if most and most[0][1] >= 5 and most[0][1] >= 0.85 * sum(lies[where].values()) else set()
        pool = [i for u in units or around for i in by[u]]
        way = 'name and province' if units else 'name; the province from the villages around it'
        hits = [i for i in pool if whole[i] & names]
        if not hits:
            hits, way = [i for i in pool if parts[i] & names], 'one of two names of the entry'
        if not hits and units:
            shapes = {shape(n) for n in names if len(n) > 2}
            hits, way = [i for i in pool if shapes & {shape(f) for f in whole[i]}], 'the letters without their dots'
        if not hits and units:
            near = sorted(((max((similar(n, f) for n in names for f in whole[i]), default=0), i) for i in pool), reverse=True)[:2]
            if near and near[0][0] >= 0.86 and (len(near) < 2 or near[0][0] - near[1][0] > 0.06):
                hits, way = [near[0][1]], 'one letter apart'
        if len(hits) != 1:
            count['no match: ' + ('no entry of that name in the province' if not hits else 'two entries of that name in the province')] += 1
            continue
        want.append((pid, hits[0], way))
    twice = collections.Counter(i for _, i, way in want if way != 'one of two names of the entry')
    out = []
    for pid, i, way in want:
        if twice[i] > 1:
            count['no match: two places claim the entry'] += 1
            continue
        count['matched: ' + way] += 1
        out.append({'id': pid, **regs[i]})
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--read', action='append', required=True, help='boxes.jsonl of one reading; give at least two')
    for f in ('first', 'second', 'matches', 'ramzi', 'out'):
        ap.add_argument(f'--{f}', required=True)
    ap.add_argument('--eye', help='numbers that were read on the page by eye: {p, t, feddan, dinar, was}')
    ap.add_argument('--all', help='also write every entry of the register to this file')
    a = ap.parse_args()
    load = lambda f: [json.loads(x) for x in open(f, encoding='utf8')]  # noqa: E731
    count: collections.Counter = collections.Counter()
    readings = [{r['page']: r for r in load(f)} for f in a.read]
    regs = together([entries(r) for r in readings], count)
    for r in readings:
        add_index(regs, index_names(r), count)
    # What was read by eye on the page: a number that the readings have wrong or not at all, or that cannot be read (null).
    eye = load(a.eye) if a.eye else []
    for x in eye:
        for r in regs:
            if 'p' in x and r['p'] == x['p'] and x['t'] in r['names']:
                r.update({k: v for k, v in x.items() if k in ('feddan', 'dinar', 'was')})
                count['entries with a number read by eye'] += 1
    first = [e for e in load(a.first) if e['province']]
    second = [e for e in load(a.second) if e['province']]
    got = match(regs, first, second, load(a.matches), {r['id']: r for r in load(a.ramzi)}, count)
    if a.all:
        Path(a.all).write_text('\n'.join(json.dumps(r, ensure_ascii=False) for r in regs) + '\n', encoding='utf8')
    lines = []
    joint, wrong = {x['id']: x['joint'] for x in eye if 'joint' in x}, {x['id'] for x in eye if 'not' in x}
    for r in sorted(got, key=lambda r: r['id']):
        if r['id'] in wrong:
            count['left out by eye: the entry is of another village'] += 1
            continue
        count['places'] += 1
        for k in ('feddan', 'dinar', 'was'):
            count[f'  with {k}'] += bool(r.get(k))
        count['  in one entry with another village'] += r['id'] in joint
        lines.append({**{k: r[k] for k in ('id', 'p', 'u', 'feddan', 'dinar', 'was') if r.get(k)}, **({'t': joint[r['id']]} if r['id'] in joint else {})})
    Path(a.out).write_text('\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in lines) + '\n', encoding='utf8')
    print('\n'.join(f'{v:6}  {k}' for k, v in count.most_common()))
    print(collections.Counter(r['u'] for r in regs))
    return 0


if __name__ == '__main__':
    sys.exit(main())
