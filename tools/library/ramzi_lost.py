"""The villages that are gone, in the first part of Muhammad Ramzi's dictionary (al-Qamus al-jughrafi, part 1).

The part lists in the order of the alphabet the names that the old books give and that no village of 1945 bears. Many
entries only lead to another name. This tool takes the entries in which Ramzi says that the village is gone AND on
the land of which village of which markaz it lay; the tool reads this from two readings of the page and keeps what
both say. The village of the land must be a place record of the museum: it is looked up in the matches of the other
four parts (`ramzi_match.py`), by name and markaz.

    uv run --with rapidfuzz python -I tools/library/ramzi_lost.py --ocr <folder with 1-400 and 1-native> \\
        --matches matches.jsonl --out lost.jsonl
"""
from __future__ import annotations

import argparse
import collections
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ramzi import DIVISION, key, load, similar  # noqa: E402
from ramzi_facts import facts_of, spaced  # noqa: E402
from ramzi_text import clean, read_entry  # noqa: E402

FIRST, LAST = 42, 517                     # the pages of the PDF from the letter alef to the letter ya
SECTION = re.compile(r'^\W*حرف ال')
VERB = re.compile(r'^\W*(?:و?وردت?|و?ذكرت?|[أا]نظر|و?قال|و?بالبحث|هى|هو|كانت?|ناحية [إأ]دارية|لا |ثم )(?= |$)')


BEGINS = re.compile(r'^\W*(?:و?وردت?|و?ذكرت?|[أا]نظر|قال |هى من|هو من|هى |كانت? |ناحية [إأ]دارية|من |فى )')


def heads(lines: list[dict]) -> list[bool]:
    """Which lines of a page are the heading of an entry: a short line, one indent from the margin, with an indented
    line below it, and either more space above it than between two lines of a text, or a line below it that begins
    as an entry does while the line above it ends one."""
    out = []
    for i, l in enumerate(lines):
        w = l['r'] - l['l']
        above, below = lines[i - 1] if i else None, lines[i + 1] if i + 1 < len(lines) else None
        gap = above['y'] - l['y'] if above else 1.0
        opens = below is not None and bool(BEGINS.match(below['p'])) and (above is None or above['r'] - above['l'] < 0.66 or bool(re.search(r'[.،]\W*$', above['p'])))
        out.append(l['ind'] is not None and 0.008 <= l['ind'] <= 0.09 and w < 0.42 and (gap > 0.0335 or opens and gap > 0.022)
                   and not VERB.match(l['p']) and not SECTION.match(l['p']) and len(key(l['p'])) >= 2
                   and not re.search(r'[.،,]\s*$', l['p'])
                   and (below is None or below['ind'] is None or below['ind'] > 0.008))
    return out


def entries_of(pages: dict[int, list[dict]]) -> list[dict]:
    out: list[dict] = []
    for p in range(FIRST, LAST + 1):
        lines = pages.get(p, [])
        for l, h in zip(lines, heads(lines)):
            if SECTION.match(l['p']):
                continue
            if h:
                out.append({'page': p, 'head': re.sub(r'[^\u0621-\u064a() ]+', ' ', l['p']).strip(), 'text': []})
            elif out:
                if l['ind'] is not None and l['ind'] > 0.012 or not out[-1]['text']:
                    out[-1]['text'].append([])
                out[-1]['text'][-1].append([p, l['p']])
    return out


# ------------------------------------------------------------------------------------------- where the village lay

LOST = re.compile(r'(?<![\u0621-\u064a])[وف]?(?:اندثرت?|اندئرت?|اندترت?|اندرست?|زالت?|خربت?|اختفت?|تلاشت?)(?= |$|\.)')
MARK = re.compile(r'(?:(?:[أا]ضيف|[إا]ضافة) زمام(?:ها|ه)|مكانها|مكانه|محلها|محله|موقعها|موقعه|مكان هذه|محل هذه|كانت? واقعة?|كان سكنها|كانت? مساكنها)')
ALIVE = re.compile(r'(?:لا|لم) ?(?:[تي]زال|[تي]زل) (?:موجود|باق)|باق[يى]ة إلى|هى (?:بذاتها )?(?:التى|الى) تعرف (?:اليوم|الآن)|وهى التى تعرف اليوم')
LAND = re.compile(r'(?:أراضى|اراضى|أراض|زمام|أطيان|(?:[أا]ضيف|[إا]ضافة) زمام(?:ها|ه) (?:إلى|الى|على)) (?!أراض|اراض)(?:(?:[نتبي][اأ][حجخ][يبنتم]?\S{0,2}[ةه]|بلدة|مدينة|قرية) )?(?P<of>[\u0621-\u064a() ]{2,48}?)[\s،]*(?:ب|من |إحدى قرى |قاعدة |من قرى |التابعة ل)?مركز (?P<markaz>[\u0621-\u064a]+(?: [\u0621-\u064a]+)?)')
# What follows the name of a village and is no part of it: "and west of its houses", "in its northern part".
AFTER = re.compile(r' (?:و?غرب[ىي]|و?شرق[ىي]|و?شمال[ىي]?|و?جنوب[ىي]?|و?بحر[ىي]|و?قبل[ىي]|فى|من|على|المجاورة|المتاخمة|المتاخم|القريبة|وفاصل|تجاه|جنوف|بينها|قسم|المحرفة|الواقعة|الواقع|التى|وهى|وتقع|بالقرب|بجوار|المذكورة|وبجوار|بين) .*$')
# The markazes of 1945, by their key.
MARKAZ = {key(m): m for part in DIVISION.values() for _, ms in part for m, *_ in ms}
PROVINCE_OF = {key(m): prov for part in DIVISION.values() for prov, ms in part for m, *_ in ms}
# What stands on the place now, in the words of the book.
NOW = re.compile(r'(?:مكانها|مكانه|محلها|محله|موقعها|موقعه)(?: القديم)?(?: اليوم| الآن| الحالى)?[ ،]+(?:هو |هى )?(?P<now>(?:عزبة|كوم|تل|نجع|كفر|قرية|عزب|نزلة|منشاة|أبعادية|دير|قصر|ساقية|مقام|بلدة|حوض) [\u0621-\u064a ]{2,40})')


# The words after the name of the hamlet, the mound or the field ("lying in", "known as", "number").
NOT_NOW = re.compile(r'(?:\s+(?:(?:و?الواقعة?|و?الكائنة?|الواردة?|المحرفة?|الشهيرة?|المعروفة?|المنسوبة?|المتاخمة?|المجاورة?|ب?أراضى|اراضى|بحوض|بجوار|يجوار|رقم|على|فى|من|عن|شرقى|غربى|بحرى|قبلى|'
                     r'شمال\S*|جنوب\S*|التى|الذى|وذكر\S*|وهى|وهو|ناحية|وبه|وبها|قسم|بمركز|قديم|يعرف|بعرف|و?حوض)(?= |$).*|\S*رقم.*))$')


def now_of(words: str) -> str:
    """The name of what stands on the place: one word for the kind of thing and one to four for its name."""
    kind, _, name = words.strip().partition(' ')
    name = NOT_NOW.sub('', ' ' + name).strip()
    return f'{kind} {name}' if name and len(name.split()) <= 4 and len(key(name)) > 1 else ''


def markaz_of(words: str) -> str:
    """The markaz of 1945 that the words after "markaz" begin with: two words ("كفر الشيخ") before one ("كفر")."""
    w = words.split()
    return MARKAZ.get(key(' '.join(w[:2]))) or MARKAZ.get(key(w[0])) or ''


def names_of_land(words: str) -> list[str]:
    """The name of the village of the land, and the one in brackets: "الفوزيه ( الطراديه سابقا )"."""
    m = re.match(r'(?P<a>[^()]+)(?:\(\s*(?P<b>[^()]+?)\s*\))?', words)
    out = [AFTER.sub('', ' ' + m['a'].strip() + ' ').strip()] if m else []
    if m and m['b']:
        out.append(re.sub(r'(?:سابقا|حاليا|الآن|اليوم|قديما)', '', m['b']).strip())
    return [n for n in out if len(key(n)) > 1]


# A heading that `heads` did not see: "... in the markaz of Biyala. Kiman al-Suwayt It is named in ...".
MISSED = re.compile(r'\. ?(?:[\u0621-\u064a\\()]+ ){1,5}?\.? ?(?=(?:وردت?|انظر|أنظر) (?:فى|ضمن|باسم|مع|[\u0621-\u064a]+ [\u0621-\u064a ]*بمركز))')


def body(e: dict) -> str:
    """The text of the entry, up to a heading that was not seen."""
    text = ' '.join(clean(t) for para in e['text'] for _, t in para)
    for m in MISSED.finditer(text):
        if not re.search(r'(?:^|\s)(?:و\S+|قد|هذه|كما|ثم|التى|أنها) ', m.group(0)):
            return text[:m.start() + 1]
    return text


def land_of(text: str) -> dict | None:
    """The village and the markaz on whose land the lost village lay, when the entry says that it is gone."""
    lost, mark = LOST.search(text), MARK.search(text)
    if ALIVE.search(text) and not lost or not (lost or mark):
        return None
    start = min(x.start() for x in (lost, mark) if x)
    found = []
    for m in LAND.finditer(text):
        names, markaz = names_of_land(m['of']), markaz_of(m['markaz'])
        if m.start() >= start and names and markaz:
            found.append((names, markaz))
    if not found:
        return None
    now = NOW.search(text)
    return {'of': found[0][0], 'markaz': found[0][1], 'lost': bool(lost), 'lands': len({(key(n[0]), key(m)) for n, m in found}),
            **({'now': now['now'].strip()} if now else {})}


ANY_LAND = re.compile(r'(?:أراضى|اراضى|أراض|زمام|أطيان|(?:[أا]ضيف|[إا]ضافة) زمام(?:ها|ه) (?:إلى|الى|على)) (?!أراض|اراض)(?:[نتبي][اأ][حجخ][يبنتم]?\S{0,2}[ةه]|بلدة|مدينة|قرية|ناحيتى|نواحى) (?!المذكور|هذه|الناحية)(?P<of>\S+(?: \S+)?)')
# "First ... second", "the said Dima is gone": the entry speaks of more than one place that is gone.
SEVERAL = re.compile(r'\(? ?(?:أولا|ثانيا|أولهما|إحداهما|الأولى منهما) ?\)?|(?:المذكورة|المذكور) (?:قد )?(?:اند\S+|زالت|خربت)')


def unclear(text: str, land: dict) -> str:
    """Why a reader must look at the entry: it names more than one land, or more than one place that is gone."""
    if SEVERAL.search(text):
        return 'several places'
    start = min(x.start() for x in (LOST.search(text), MARK.search(text)) if x)
    first = ANY_LAND.search(text, start)
    if first and not any(key(n).startswith(key(first['of'].split()[0])) for n in land['of']):
        return 'another land first'
    return 'several lands' if land['lands'] > 1 else ''


def same_land(a: dict, b: dict | None) -> bool:
    return b is not None and key(a['markaz']) == key(b['markaz']) and similar(a['of'][0], b['of'][0]) >= 0.75


class Hosts:
    """The villages of 1945 with their place records, by markaz."""

    def __init__(self, matches: Path):
        self.at: dict[str, list[dict]] = collections.defaultdict(list)
        self.province: dict[str, list[dict]] = collections.defaultdict(list)
        with matches.open(encoding='utf8') as f:
            for line in f:
                m = json.loads(line)
                self.at[key(m['markaz'])].append(m)
                self.province[m['province']].append(m)

    def find(self, names: list[str], markaz: str) -> tuple[dict | None, str]:
        """The village of the markaz that bears one of the names, letter for letter; else the only one that is very
        like it; else the only one of the province that bears the name, because a village went from one markaz to
        another between two parts of the book. Two villages of one name are none."""
        for least in (1.0, 0.86):
            hit = [m for m in self.at[key(markaz)] if any(similar(n, x) >= least for n in names for x in m['names'] if x)]
            if len(hit) == 1:
                return hit[0], 'name' if least == 1.0 else 'like'
            if len(hit) > 1:
                return None, 'several villages'
        hit = [m for m in self.province[PROVINCE_OF.get(key(markaz), '')] if any(key(n) == key(x) for n in names for x in m['names'] if x)]
        return (hit[0], 'province') if len(hit) == 1 else (None, 'no village')


def said(text: str) -> str:
    """The words from "it is gone" or "its place is" to the markaz."""
    start = min(x.start() for x in (LOST.search(text), MARK.search(text)) if x)
    lands = [m.end() for m in LAND.finditer(text) if m.start() >= start]
    return text[start:(lands[0] if lands else start + 160) + 12]


def before_search(paragraphs: list) -> list:
    """The entry up to the words "I searched for its place"."""
    out = []
    for para in paragraphs:
        cut = next((i for i, (_, t) in enumerate(para) if re.search(r'(?:^|\s)(?:و?بالبحث|وتبين لى)(?= )', clean(t))), None)
        if cut is None:
            out.append(para)
            continue
        first = re.split(r'(?:^|\s)(?:و?بالبحث|وتبين لى)(?= )', clean(para[cut][1]))[0]
        out.append(para[:cut] + ([[para[cut][0], first]] if first.strip() else []))
        break
    return [p for p in out if p]


def told_of(a: dict, b: dict, count: collections.Counter) -> dict:
    """What both readings say of the lost place: the provinces with their books, and the books that give none."""
    full = lambda e: {**e, 'list': '', 'head2': '', 'list2': '', 'old': True, 'markaz': '', 'province': ''}  # noqa: E731
    units = [{'u': u['u'], 'w': u['w']} for u in facts_of({**full(a), 'text': before_search(a['text'])}, {**full(b), 'text': before_search(b['text'])}, count)['units'] if u.get('u')]
    have = {w for u in units for w in u['w']}
    # The books that name the place stand before the search for it. After "I searched" comes the survey that has a field of the name.
    ids = [[m['w'] + (f"-{m['ah']}" if 'ah' in m else f"-{m['ce']}" if 'ce' in m else '') for m in read_entry(before_search(e['text']), e['head'])['mentions']] for e in (a, b)]
    rest = [w for w in dict.fromkeys(ids[0]) if w in ids[1] and w not in have]
    # A second mention of a register without its year ("the scribe of the register") is the same register.
    rest = [w for w in rest if not any(re.fullmatch(re.escape(w) + r'-\d{3,4}', x) for x in {*have, *rest})]
    return {**({'units': units} if units else {}), **({'w': rest} if rest else {})}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--ocr', type=Path, required=True, help='the folder with the two readings of part 1: 1-400 and 1-native')
    ap.add_argument('--matches', type=Path, required=True)
    ap.add_argument('--eye', type=Path, help='lines {p, head, t?, of?, markaz?, now?, drop?}: the heading or the land, read in the picture of the page or in the whole entry')
    ap.add_argument('--said', action='store_true', help='add the words that name the land, for a reader')
    ap.add_argument('--out', type=Path, required=True)
    a = ap.parse_args()
    one, two = entries_of(load(a.ocr / '1-400')), entries_of(load(a.ocr / '1-native'))
    print('entries', len(one), len(two))
    count: collections.Counter = collections.Counter()
    hosts = Hosts(a.matches)
    eye = {(r['p'], r['head']): r for r in map(json.loads, a.eye.read_text('utf8').splitlines())} if a.eye else {}
    at: dict[int, list[dict]] = collections.defaultdict(list)
    for e in two:
        at[e['page']].append(e)
    out = []
    for e in one:
        land = land_of(body(e))
        seen = eye.get((e['page'], e['head']))
        if not land:
            count['no place that is gone, or no land named'] += 1
            continue
        # The entry of the other reading: the same heading, or the same text where the scan spoilt the heading.
        other = max(at[e['page']], key=lambda b: similar(b['head'], e['head']) + similar(body(b)[:80], body(e)[:80]), default=None)
        if other is None or similar(body(other)[:80], body(e)[:80]) < 0.7:
            count['entry in one reading'] += 1
            continue
        there = land_of(body(other))
        if not same_land(land, there):
            count['the land differs between the readings'] += 1
            continue
        if seen and seen.get('of'):                  # the land that a reader found in the picture
            land = {**land, 'of': [seen['of']], 'markaz': seen['markaz']}
            there = land
        host, how = hosts.find(land['of'] + there['of'], land['markaz'])
        count['the village of the land: ' + how] += 1
        if not host or not host.get('id'):
            count['left out: the village of the land has no record'] += bool(host)
            continue
        if seen and seen.get('drop'):
            count['left out by eye'] += 1
            continue
        if not (seen and seen.get('t')) and key(e['head']) != key(other['head']):
            count['left out: the heading differs between the readings'] += 1
            print('  heading:', e['page'], e['head'], '|', other['head'])
            continue
        why = unclear(body(e), land)
        if why and not (seen and seen.get('of')):
            count['left out: the entry names ' + why] += 1
            print('  unclear:', e['page'], e['head'], '|', why, '|', land['of'], land['markaz'], '|', body(e)[:900])
            continue
        now = now_of(land.get('now', ''))
        now = now if key(now) == key(now_of(there.get('now', ''))) else ''
        if seen and 'now' in seen:
            now = seen['now']
        out.append({'id': host['id'], 'p': e['page'], 't': seen['t'] if seen and seen.get('t') else spaced(e['head'], other['head']),
                    **told_of(e, other, count), **({'now': now} if now else {}), **({'said': said(body(e))} if a.said else {})})
        count['places'] += 1
    out.sort(key=lambda r: (r['id'], r['p']))
    with a.out.open('w', encoding='utf8') as f:
        for r in out:
            f.write(json.dumps(r, ensure_ascii=False) + '\n')
    for k, n in sorted(count.items()):
        print(f'{n:6}  {k}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
