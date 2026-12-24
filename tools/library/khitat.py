"""The villages in Ali Mubarak's al-Khitat al-Tawfiqiyya (Bulaq, 1305 and 1306 AH): where each one has its entry, and the
province and the district that the entry states.

Parts 8 to 17 tell of the towns and villages of Egypt in the order of the alphabet. An entry begins with the name in
brackets: "(name) a village of the province of X, in the markaz of Y, on the bank of ...". Each part has a list of
contents with the printed page of each name.

    uv run --with rapidfuzz python -I tools/library/khitat.py entries --read DIR --read DIR ... --out entries.jsonl

`DIR` holds the readings of `ocr-vision.py --boxes`, one folder for each scan: `<DIR>/<item>/boxes.json`. A line of the
output:

    {"part": 11, "item": "AAlexandrina-058690", "page": 252, "print": 36, "names": {"دمياط": 3}, "list": ["دمياط"],
     "province": {"الدقهلية": 3}, "district": {"المنصورة": 3}, "tails": ["..."]}

    uv run --with rapidfuzz python -I tools/library/khitat.py places --book entries.jsonl --entries ENTRIES --matches MATCHES \
        --places data/place --eye derived/gazetteer/khitat-read-by-eye.jsonl --all all.jsonl --out derived/gazetteer/khitat.jsonl

`ENTRIES` and `MATCHES` are the villages of Ramzi's dictionary and their places (ramzi.py, ramzi_match.py). A line of
the output is one place: `id`, the part, the scan `i` and its page `p`, the province `u` and the district `m` of the entry.
Design: docs/engineering/08-places.md, 12j.
"""
from __future__ import annotations

import argparse
import collections
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ramzi import key, plain, ratio, similar  # noqa: E402

# Part -> the scan, its first and last page of text, its pages of contents. Read from the title pages and the ends of the parts.
PARTS = {
    8: ('AAlexandrina-164344', 366, 462, (361, 365)),
    9: ('AAlexandrina-058690', 8, 111, (1, 7)),
    10: ('AAlexandrina-058690', 112, 213, (104, 111)),
    11: ('AAlexandrina-058690', 218, 315, (214, 217)),
    12: ('AAlexandrina-058690', 324, 472, (316, 323)),
    13: ('AAlexandrina-187873', 269, 358, (265, 268)),
    14: ('AAlexandrina-187873', 363, 507, (359, 362)),
    15: ('AAlexandrina-187873', 511, 613, (506, 510)),
    16: ('AAlexandrina-187872', 11, 100, (1, 10)),
    17: ('AAlexandrina-187872', 103, 169, (101, 102)),
}
# The provinces of the book and their districts (markaz or qism), as the entries write them. After "=" another spelling.
DISTRICTS = {
    'القليوبية': 'قليوب|بنها=بنها العسل|أجهور الورد=أجهور|طوخ الملق=طوخ|الخانقاه=الخانكاه|شبرى الخيمة',
    'الشرقية': 'بلبيس|العرين|القنيات|العلاقمة|الصوالح|العزيزية|الإبراهيمية|العائد|منية القمح=منيا القمح=مينا القمح|الزقازيق',
    'الدقهلية': 'دكرنس|منية غمر=ميت غمر|منية سمنود|نوسا الغيط=نوسة الغيط=نوسا|المنصورة|السنبلاوين|فارسكور|شها|طناح|المنزلة',
    'الغربية': 'الجعفرية|محلة منوف|كفر الشيخ|كفر الزيات|سمنود|المحلة الكبرى|شربين|زفتة|دسوق|أبيار|صا الحجر|نبروه|بسيون|بلاد الأرز|طنتدا|فوة|طلخا',
    'المنوفية': 'تلا|منوف|مليج|سبك=سبك الضحاك|أشمون=أشمون جريس|شبين الكوم',
    'البحيرة': 'دمنهور|النجيلة|شبراخيت=شبرى خيت|دفينة|بلاد الأرز|الحاجر=بلاد الحاجر|حوش عيسى|الدلنجات|مريوط|أبو حمص',
    'الجيزة': 'أول=الأول|ثانى=الثانى|إطفيح|إنبابة',
    'بنى سويف': 'الزاوية|ببا=ببا الكبرى|بنى سويف|بوش',
    'الفيوم': 'المدينة=مدينة الفيوم|العجميين|سنورس',
    'المنية': 'بنى مزار|المنية|الفشن|قلوصنا|سمالوط|آبة الوقف=أبا الوقف',
    'أسيوط': 'ملوى|منفلوط|أبنوب=أبنوب الحمام|أبو تيج=بوتيج=أبى تيج|الدوير|الشروق|أسيوط',
    'جرجا': 'سوهاج|طهطا|طما|المنشأة|أخميم|جرجا|برديس',
    'قنا': 'فرشوط|قوص|قنا|دشنا',
    'إسنا': 'إدفو|حلفا|الدر|إسنا|أسوان',
}
PROVINCES = list(DISTRICTS)


def lines(page: dict) -> list[str]:
    """The lines of the text, from the top down: one column, without the notes in the margin and the foot of the page."""
    boxes = [b for b in page['first'] if len(plain(b[0]).strip()) > 1]
    if not boxes:
        return []
    wide = [b for b in boxes if b[2][2] > 0.35]
    if not wide:
        return []
    left, right = min(b[2][0] for b in wide), max(b[2][0] + b[2][2] for b in wide)
    inside = [b for b in boxes if b[2][0] > left - 0.02 and b[2][0] + b[2][2] < right + 0.02 and b[2][3] < 0.06]
    rows: list[list] = []
    for b in sorted(inside, key=lambda b: -(b[2][1] + b[2][3] / 2)):
        mid = b[2][1] + b[2][3] / 2
        if rows and rows[-1][0] - mid < 0.008:
            rows[-1][1].append(b)
        else:
            rows.append([mid, [b]])
    return [' '.join(b[0] for b in sorted(r[1], key=lambda b: -b[2][0])) for r in rows]


# An entry begins with its name in brackets. The machine sees many shapes of bracket, and the star that stands before some.
HEAD = re.compile(r'[(（﴿{\[<«]\s*([ء-ي][ء-ي ]{1,34}?)\s*[)）﴾}\]>»*]')
# A name of which the machine saw only the opening bracket, or only the closing one, right before "a village of ...".
AFTER = r'[ .،,]*(?=(?:هى |هي )?(?:قري[ةه] من |بلد[ةه] |بليد[ةه] |مدين[ةه] |بفتح |بكسر |بضم |بالتصغير))'
OPENED = re.compile(r'[(（﴿«]\s*([ء-ي]{3,}(?: [ء-ي]{2,}){0,2})' + AFTER)
CLOSED = re.compile(r'(?<=[ء-ي] )([ء-ي]{3,})\s*[)）﴾»]+' + AFTER)
# What stands after the name of an entry, and does not stand after a word in brackets inside a text.
KIND = re.compile('قر[يب][ةه]|قري[ةه]?|قرى|بلد[ةه]|بليد|مدين[ةه]|ناحي[ةه]|كفر|كفور|نزل[ةه]|جزير[ةه]|محل[ةه]|من مدير')
SPELL = re.compile('^[ .،,:*]*(?:بفتح|بكسر|بضم|بالتصغير|بصيغ|بالم|بال[أا]لف|بهمز|بمي?م|بنون|بباء|بموحد|بشين|بسين|بصاد|بطاء|بعين|بغين|بفاء|بقاف|بكاف|بلام|بهاء|بواو|بيا|بتاء|بثاء|بجيم|بحاء|بخاء|بدال|براء|بزا|قال|فى |هى |هذه|من ال|من م|اسم)')
FOOT = re.compile('خطط مصر|ثامن|تاسع|عاشر|(?:حادى|ثانى|ثالث|رابع|خامس|سادس|سابع)\\s*عش|حرف ال')


# Lines of the list of contents that are no village: a life, a question, a note on a word.
NO_PLACE = re.compile('ترج|تريج|زجة|«|"|مطلب|معنى|وصف|كلام|بيان|ذكر|^الشيخ|الشيخ ')


def text_of(pages: dict[int, dict], first: int, last: int) -> tuple[str, list[tuple[int, int]]]:
    """The text of a part as one line, and where in it each page begins."""
    text, starts = '', []
    for p in range(first, last + 1):
        starts.append((len(text), p))
        text += re.sub(r'\s+', ' ', plain(' '.join(lines(pages[p])))) + ' ' if p in pages else ''
    return text, starts


def nearest(word: str, names: list[str], least: float = 0.76) -> str | None:
    """The one name of a closed list that a word of the text is."""
    s = sorted(((ratio(key(word), key(n)), n) for n in names), reverse=True)
    return s[0][1] if s[0][0] >= least and s[0][0] - s[1][0] >= 0.06 else None


DISTRICT = re.compile(r'(?:[مب]?ركز|مكز|مركن|قسي?م|قدم)\s?')
SEAT = re.compile(r'(?:رأس|راس|هى|هي|كان[تب]?|من)\s*(?:مركز|قسم)|(?:مركز|قسم)\s+(?:من|مدير|ديوان|يقال)')


def province_of(tail: str) -> str | None:
    """The province that the entry names first: after the word mudiriyya, which the machine misreads in many ways, or "of the villages of"."""
    # Far from the name the word can belong to the next entry, whose brackets the machine did not see.
    words = re.sub('[^ء-ي ]', ' ', re.sub('[ـ-]', '', tail[:240 if SPELL.match(tail) else 130])).split()
    for i, w in enumerate(words):
        k = key(w)
        if k in ('اعمال', 'بلاد') or max(ratio(k, 'مديريه'), ratio(k, 'بمديريه')) >= 0.72:
            nexts = [' '.join(words[i + 1:i + 1 + n]) for n in (1, 2) if len(words) > i + n]
        elif re.match('ب?[مع]?ديريه..', k):          # written as one word with the name
            nexts = [re.sub('^ب?[مع]?ديريه', '', k)]
        else:
            continue
        for x in nexts:
            got = {'سيوط': 'أسيوط', 'دجرجا': 'جرجا', 'حرجا': 'جرجا'}.get(key(x)) or nearest(x, PROVINCES + ['المنيا']) or next((n for n in PROVINCES if len(key(n)) > 3 and key(x).startswith(key(n))), None)
            if got:
                return 'المنية' if got == 'المنيا' else got
    return None


def district_of(tail: str, province: str | None) -> tuple[str, str] | None:
    """(province, district) that the entry names first. Without a province the name of the district must be one of a single province."""
    names = {s: (p, d.split('=')[0]) for p in ([province] if province else PROVINCES) for d in DISTRICTS[p].split('|') for s in d.split('=')}
    if not province:
        many = collections.Counter(key(s.split('=')[0]) for p in PROVINCES for s in DISTRICTS[p].split('|'))
        names = {s: x if many[key(x[1])] < 2 and x[1] not in ('أول', 'ثانى', 'المدينة', 'الزاوية') else None for s, x in names.items()}
    for m in DISTRICT.finditer(tail[:220]):
        w = re.sub('[^ء-ي ]', ' ', tail[m.end():m.end() + 45]).split()
        for n in (2, 1, 3):
            word = ' '.join(w[:n])
            ranked = sorted(((ratio(key(word), key(s)), s) for s in names), reverse=True)
            if len(w) >= n and ranked and ranked[0][0] >= 0.78 and all(names[s] == names[ranked[0][1]] or r < ranked[0][0] - 0.05 for r, s in ranked[1:]):
                return names[ranked[0][1]]
        joined = key(' '.join(w[:2]))        # two words that the machine wrote as one
        long_ = [s for s in names if len(key(s)) > 3 and joined.startswith(key(s))]
        if long_:
            return names[max(long_, key=len)]
        if SEAT.search(tail[max(0, m.start() - 6):m.end() + 12]):
            return None
    return None


def heads(pages: dict[int, dict], first: int, last: int) -> list[dict]:
    """The entries of one part in one reading: page, name, and the text that follows the name."""
    text, starts = text_of(pages, first, last)
    found = [m for m in HEAD.finditer(text) if not FOOT.search(m.group(1)) and not FOOT.match(text[max(0, m.start() - 12):m.start()].strip())]
    for half in (OPENED, CLOSED):
        found += [m for m in half.finditer(text) if not FOOT.search(m.group(1)) and not any(abs(m.end() - f.end()) < 15 for f in found)]
    found.sort(key=lambda m: m.start())
    out = []
    for i, m in enumerate(found):
        end = min(m.end() + 420, next((n.start() for n in found[i + 1:] if KIND.search(text[n.end():n.end() + 45])), len(text)))
        tail = text[m.end():end].strip()
        if not KIND.search(tail[:60]) and not SPELL.match(tail):
            continue
        a = m.start()
        while m.re is CLOSED and (first_word := FIRST.search(text[max(0, a - 14):a])):
            a -= len(first_word.group(0))
        name = text[a:m.start()] + m.group(1).strip()
        out.append({'page': max(p for at, p in starts if at <= m.start()), 'at': m.start() / max(1, len(text)), 'end': m.end(), 'name': name, 'tail': tail, 'kind': bool(KIND.search(tail[:60]))})
    return out


def listed(pages: dict[int, dict], first: int, last: int) -> list[tuple[int | None, str]]:
    """The names of the list of contents of a part, each with its printed page where the machine saw it."""
    out = []
    for p in range(first, last + 1):
        for text, _, (x, y, w, h) in pages.get(p, {}).get('first', []):
            m = re.match(r'^\W*(\d{1,3})?\W*([ء-ي].*)$', plain(text))
            if m and len(key(m.group(2))) > 1:
                out.append((int(m.group(1)) if m.group(1) else None, m.group(2)))
    return out


FIRST = re.compile('(?:[مسن]ن?ي[ةه]|كفر|شبر[ىيا]|محل[ةه]|س[فق]ط|كوم|بن[ىي]|منش[أا][ةه]|نزل[ةه]|زاوي[ةه]|أبو|طوخ|قصر|دير|برك[ةه]|جزير[ةه]|تل|عزب[ةه]|معصر[ةه]|سلمون|فيش[ةه]|حص[ةه]|برج|بير|ساحل|سنديون|كنيس[ةه]|كياد) $')


def by_list(pages: dict[int, dict], first: int, last: int, names: list[tuple[int, str]], off: int, have: list[dict]) -> list[dict]:
    """
    The entries whose brackets no reading has whole: the name of the list, on its page, before "a village of the province of
    ..." or before the note on how it is spoken.
    """
    text, starts = text_of(pages, first, last)
    out = []
    for n, name in names:
        size, page = len(name.split()), n + off
        here = [i for i, (_, p) in enumerate(starts) if abs(p - page) <= 1]
        if not here or any(abs(h['page'] - page) <= 1 and similar(h['name'], name) >= 0.8 for h in have + out):
            continue
        lo, hi = starts[here[0]][0], starts[here[-1] + 1][0] if here[-1] + 1 < len(starts) else len(text)
        words = [m for m in re.finditer('[ء-ي]+', text[lo:hi])]
        for i in range(len(words) - size + 1):
            a, b = lo + words[i].start(), lo + words[i + size - 1].end()
            if any(abs(h['end'] - b) < 25 for h in have + out):
                continue
            tail = re.sub(r'^[\s)）﴾}\]>»*.،,]+', '', text[b:b + 420])
            if ratio(key(text[a:b]), key(name)) >= 0.86 and (re.match(r'(?:\S+ ){0,2}(?:قري[ةه]|بلد[ةه]|مدين[ةه]|ناحي[ةه])', tail[:30]) or SPELL.match(tail) and KIND.search(tail[:90])):
                first_word = FIRST.search(text[max(0, a - 14):a])       # the list writes a ditto mark for the word that many names begin with
                a -= len(first_word.group(0)) if first_word else 0
                out.append({'page': max(p for at, p in starts if at <= a), 'at': a / max(1, len(text)), 'end': b, 'name': text[a:b], 'tail': tail, 'kind': bool(KIND.search(tail[:60]))})
                break
    return out


def together(readings: list[list[dict]]) -> list[dict]:
    """
    One line for each entry, with what each reading makes of it. The text after the name decides, not the name: on a page of
    ten villages called Saft or Shubra the names are too much alike.
    """
    out: list[dict] = []
    def same(e: dict, h: dict) -> float:
        a, b = key(e['heads'][0]['tail'][:170]), key(h['tail'][:170])
        n = max(25, min(len(a), len(b)))
        return ratio(a[:n], b[:n])
    for i, r in enumerate(readings):
        pairs = sorted(((same(e, h), j, k) for j, e in enumerate(out) for k, h in enumerate(r) if abs(e['page'] - h['page']) <= 1 and abs(e['at'] - h['at']) < 0.006), reverse=True)
        used: set = set()
        for s, j, k in pairs:
            if s >= 0.7 and ('e', j) not in used and ('h', k) not in used:
                used |= {('e', j), ('h', k)}
                out[j]['heads'].append(r[k])
        out += [{'page': h['page'], 'at': h['at'], 'heads': [h]} for k, h in enumerate(r) if ('h', k) not in used]
    return sorted(out, key=lambda e: e['at'])


def entries(folders: list[str], out: str) -> None:
    result = []
    for part, (item, first, last, (c0, c1)) in PARTS.items():
        reads = [{p['page']: p for p in json.load(open(Path(d) / item / 'boxes.json', encoding='utf8'))} for d in folders if (Path(d) / item / 'boxes.json').exists()]
        found = [heads(r, first, last) for r in reads]
        names = [x for r in reads for x in listed(r, c0, c1)]
        # The printed page of a scan page: what most names of the list say.
        off = collections.Counter(e['page'] - n for r in found for e in r for n, x in names if n and similar(e['name'], x) >= 0.95).most_common(1)[0][0]
        places = [(n, x) for n, x in names if n and not NO_PLACE.search(x)]
        # An entry that one reading has in brackets is looked for in the others as well.
        lists = [places + [(e['page'] - off, e['name']) for o in found if o is not h for e in o] for h in found]
        es = together([sorted(h + by_list(r, first, last, l, off, h), key=lambda e: e['at']) for r, h, l in zip(reads, found, lists)])
        for e in es:
            shown = e['page'] - off
            words = collections.Counter(h['name'] for h in e['heads'])
            e['list'] = sorted({x for n, x in names if (n is None or abs(n - shown) <= 1) and max(similar(w, x) for w in words) >= 0.8})
            provinces = collections.Counter(filter(None, (province_of(h['tail']) for h in e['heads'])))
            best = provinces.most_common(1)[0][0] if provinces else None
            districts = collections.Counter(filter(None, (district_of(h['tail'], province_of(h['tail']) or best) for h in e['heads'])))
            alone = not provinces
            if alone:       # the district alone can say the province
                provinces.update(p for (p, _), n in districts.items() for _ in range(n))
            result.append({'part': part, 'item': item, 'page': e['page'], 'print': shown, 'readings': len(e['heads']), 'kind': sum(h['kind'] for h in e['heads']), 'names': dict(words), 'list': e['list'],
                           'province': dict(provinces), 'district': {d: n for (_, d), n in districts.items()}, **({'by_district': True} if alone and districts else {}), 'tails': [h['tail'] for h in e['heads']]})
        print(f'part {part}: {len(reads)} readings, {len(es)} entries, {sum(len(e["heads"]) == len(reads) for e in es)} in each reading, {sum(bool(e["list"]) for e in es)} in the list; printed page = scan page - {off}')
    Path(out).write_text(''.join(json.dumps(x, ensure_ascii=False) + '\n' for x in result), encoding='utf8')


# The provinces of 1945 that hold the villages of a province of the book.
LAND = {'المنية': {'المنيا', 'بنى سويف'}, 'بنى سويف': {'بنى سويف', 'المنيا'}, 'إسنا': {'قنا', 'أسوان'}, 'قنا': {'قنا', 'أسوان'}, 'أسيوط': {'أسيوط', 'الصحراء الجنوبية'}, 'البحيرة': {'البحيرة', 'الصحراء الغربية'}}


def folded(name: str) -> str:
    """The key of a name without the differences between the spelling of the book and that of today: Minya and Mit, Shubra,
    Saft, the hamza and the last letter."""
    k = key(name)
    k = re.sub('^(?:مني[هت]|سنيه|منبه|نيه|ميت)(?=...)', 'ميت', k)
    k = re.sub('^(?:شبري|شبرا|شيري|شيبري)', 'شبرا', k)
    k = re.sub('^[سص][فقغ]ط', 'صفط', k)
    k = re.sub('^منش[ايو]?[هتي]?(?=...)', 'منشا', k)
    k = re.sub('^ابي|^بو(?=...)', 'ابو', k)
    k = re.sub('^بن(?=[^ي]....)', 'بني', k)
    return re.sub('[هاي]$', '', k) if len(k) > 4 else k


# "Fisha the Great, also called the red Fisha": two names of one village.
OTHER = re.compile(r'\s+و\s?يقال\s*(?:[لا]ها|لهم|له)?\s*')
# One entry for two or more villages of one name: its first province need not be that of the village.
MANY = re.compile(r'^(?:\S+ ){0,9}?(?:قر[يب][تن][اي]ن|قر[يت]ان|قرى|مواضع|موضع[اي]ن|قرينان|بلد[تن][اي]ن|ثلاث|أربع|خمس|عدة|مشترك)')


def voted(e: dict, field: str) -> str | None:
    """What the readings say with one voice, or with twice as many voices as anything else."""
    top = collections.Counter(e[field]).most_common(2)
    return top[0][0] if top and (len(top) == 1 or top[0][1] >= 2 * top[1][1]) else None


def places(book: str, first: str, matches: str, folder: str, out: str, all_: str, eye: list[dict]) -> None:
    """
    The place of each entry. The candidates are the villages of Ramzi's dictionary with the names of today and the older ones,
    also those that have no place in the museum. The province must agree, and a second sign as well: the district of 1945 is
    one to which other villages of the same district of the book belong, or the entry names two neighbours of the place.
    """
    from census import score
    from ramzi_match import KINDS, km, names_of
    es = [e for e in (json.loads(x) for x in open(first, encoding='utf8')) if e['province']]
    ms = [json.loads(x) for x in open(matches, encoding='utf8')]
    assert len(es) == len(ms)
    now, old, geo, gov = collections.defaultdict(set), collections.defaultdict(set), {}, {}
    for f in sorted(Path(folder).glob('[!.]*.jsonl')):
        for line in open(f, encoding='utf8'):
            r = json.loads(line)
            if r['kind'] not in KINDS or not r.get('x', {}).get('gov'):
                continue
            gov[r['id']] = (r['x']['gov'], r['x'].get('dist'))
            if r.get('geo') and r.get('geop') != 'centroid':
                geo[r['id']] = r['geo']
            for n in r.get('names', []):
                if n['lang'].split('-')[0] == 'ar':
                    (old if n.get('type') == 'old' else now)[r['id']].add(n['t'])
    cand = []
    for e, m in zip(es, ms):
        i = m.get('id')
        cand.append({'id': i, 'province': e['province'], 'markaz': e['markaz'], 'names': {n for n in names_of(e) if n} | now.get(i or '', set()), 'old': old.get(i or '', set()), 'geo': geo.get(i or '')})
    # Places of the museum that the dictionary does not have, in the province and the markaz of most places of their district.
    of: dict[tuple, collections.Counter] = collections.defaultdict(collections.Counter)
    for c in cand:
        if c['id']:
            of[gov[c['id']]][(c['province'], c['markaz'])] += 1
    known, said = {c['id'] for c in cand}, {(c['province'], folded(n)) for c in cand for n in c['names'] | c['old']}
    for i, g in gov.items():
        if i not in known and g[1] and of[g]:
            u, m = of[g].most_common(1)[0][0]
            if now[i] and not any((u, folded(n)) in said for n in now[i]):
                cand.append({'id': i, 'province': u, 'markaz': m, 'names': now[i], 'old': set(), 'geo': geo.get(i), 'more': True})
    by_name, by_old = collections.defaultdict(list), collections.defaultdict(list)
    for i, c in enumerate(cand):
        for k in {folded(n) for n in c['names']}:
            by_name[k].append(i)
        for k in {folded(n) for n in c['old']} - {folded(n) for n in c['names']}:
            by_old[k].append(i)
    # The names around each place, to find the neighbours that an entry speaks of ("to the north of X, to the west of Y").
    points = [(g, {k for n in now[i] | old[i] for k in [re.sub('^ال', '', key(n))] if len(k) >= 4}) for i, g in geo.items()]
    around: dict[str, set] = {}
    def near(c: dict) -> set[str]:
        if c['id'] not in around:
            own = {re.sub('^ال', '', key(n)) for n in c['names'] | c['old']}
            around[c['id']] = {k for g, ks in points if abs(g[0] - c['geo'][0]) < 0.13 and km(g, c['geo']) < 12 for k in ks} - own
        return around[c['id']]
    def neighbours(e: dict, c: dict) -> int:
        if not c['id'] or not c['geo']:
            return 0
        tails = [key(x) for x in e['tails']]
        hits = {k for k in near(c) if any(k in x for x in tails)}
        return len({k for k in hits if not any(k != q and k in q for q in hits)})
    count: collections.Counter = collections.Counter()
    book_ = [json.loads(x) for x in open(book, encoding='utf8')]
    fixed = {(x['part'], x['page'], x['name']): x for x in eye}
    # Headings that no reading has, seen by eye.
    book_ += [{'part': x['part'], 'item': PARTS[x['part']][0], 'page': x['page'], 'names': {x['name']: 1}, 'list': [], 'province': {}, 'district': {}, 'tails': ['']} for x in eye if x.get('add')]
    for n, e in enumerate(book_):
        e['n'], e['u'], e['m'] = n, voted(e, 'province'), voted(e, 'district')
        for w in e['names']:
            eyes = {k: v for k, v in fixed.get((e['part'], e['page'], w), {}).items() if k in ('read', 'u', 'm', 'is')}
            e.update({**eyes, 'fixed': [*e.get('fixed', ()), *eyes]} if eyes else {})
        e['many'] = sum(bool(MANY.match(x)) for x in e['tails']) * 2 > len(e['tails'])
        e['words'] = [e['read']] * 3 if 'read' in e else [x for w, v in e['names'].items() for x in OTHER.split(w) if x for _ in range(v)] + e['list']
    def fits(e: dict, i: int) -> bool:
        return not e['u'] or cand[i]['province'] in LAND.get(e['u'], {e['u']})
    def exact(e: dict) -> tuple[str | None, list[int]]:
        for how, table in (('name', by_name), ('older name', by_old)):
            votes = collections.Counter(i for k, v in collections.Counter(folded(w) for w in e['words']).items() for i in table.get(k, ()) if fits(e, i) for _ in range(v))
            if votes:
                top = max(votes.values())
                return how, [i for i, v in votes.items() if v * 2 >= top]
        return None, []
    # Which districts of 1945 hold the villages of a district of the book: from the names that fit one village only.
    links: dict[tuple, collections.Counter] = collections.defaultdict(collections.Counter)
    for e in book_:
        how, got = exact(e)
        if e['u'] and e['m'] and how == 'name' and len(got) == 1:
            links[(e['u'], e['m'])][cand[got[0]]['markaz']] += 1
    def linked(e: dict, i: int) -> int:
        return links[(e['u'], e['m'])][cand[i]['markaz']] if e['u'] and e['m'] else 0
    claims: dict[int, list[dict]] = collections.defaultdict(list)
    hand: set = set()
    for e in book_:
        e['why'] = None
        if 'is' in e:
            e['way'] = 'by hand' if e['is'] and e['is'] not in hand else None
            if not e['way']:
                e['why'] = 'the same entry once more' if e['is'] else 'by eye: no place'
            hand |= {e['is']} - {None}
            continue
        how, got = exact(e)
        ways = []
        for i in got:
            own = links[(e['u'], e['m'])][cand[i]['markaz']] if e['m'] else 0
            ways.append((min(2, neighbours(e, cand[i])), min(3, own), i))
        ways.sort(reverse=True)
        e['way'] = None
        if not got:
            here = [i for i in range(len(cand)) if e['u'] and fits(e, i) and (not e['m'] or linked(e, i) >= 2)]
            ranked = sorted(((*score(e['words'], cand[i]['names'] | cand[i]['old']), i) for i in here), reverse=True)[:3]
            gap = ranked[0][0] - ranked[1][0] if len(ranked) > 1 else 1
            nb = neighbours(e, cand[ranked[0][2]]) if ranked else 0
            # The same name in another province: some districts changed their province after the book.
            moved = [i for k in {folded(w) for w in e['words']} for i in by_name.get(k, ()) if e['u'] and neighbours(e, cand[i]) >= 2]
            if ranked and (ranked[0][0] >= 0.8 and gap >= 0.05 and nb >= 1 or ranked[0][0] >= 0.72 and gap >= 0.08 and nb >= 2):
                e['way'], e['to'] = 'like name and neighbours', ranked[0][2]
            elif len(moved) == 1:
                e['way'], e['to'] = 'name and neighbours, another province', moved[0]
            else:
                e['why'] = 'no village has the name' if e['u'] else 'no village has the name (the entry names no province)'
                e['best'] = [(round(s, 2), sorted(cand[i]['names'])[:1], cand[i]['markaz'], neighbours(e, cand[i])) for s, _, i in ranked]
        elif len(got) == 1:
            nb, own, i = ways[0]
            total = sum(links[(e['u'], e['m'])].values()) if e['m'] else 0
            seat = key(cand[i]['markaz']) in {key(n) for n in cand[i]['names']}
            if nb >= 2 or e['u'] and (own or nb or total < 4) or not e['u'] and (nb or seat and how == 'name'):
                e['way'], e['to'] = how, i
            else:
                e['why'], e['best'] = 'the name fits, no second sign', [(sorted(cand[i]['names'])[:1], cand[i]['province'], cand[i]['markaz'], nb, own)]
        else:
            (nb, own, i), (nb2, own2, _) = ways[:2]
            if nb >= 1 and own >= own2 and nb > nb2 or own >= 2 and own2 == 0 and nb >= nb2:
                e['way'], e['to'] = f'{how}, one of several', i
            else:
                e['why'], e['best'] = 'several villages have the name', [(cand[i]['province'], cand[i]['markaz'], nb, own) for nb, own, i in ways[:4]]
        if e['way']:
            claims[e['to']].append(e)
    def readings(e: dict) -> tuple[int, int]:
        return sum(e['names'].values()), bool(e['u']) + bool(e['m'])
    for i, group in claims.items():
        for e in group if cand[i]['id'] in hand else ():
            e['way'], e['why'] = None, 'its village has another entry, by hand'
        for e in sorted(group, key=readings, reverse=True)[1:]:
            twin = next((o for o in group if o is not e and o['way'] and o['part'] == e['part'] and abs(o['page'] - e['page']) <= 1 and readings(o) >= readings(e) and max(ratio(key(a), key(b)) for a in e['names'] for b in o['names']) >= 0.8), None)
            if twin and e['way']:
                e['way'], e['why'] = None, 'the same entry once more'
                twin['u'], twin['m'] = (twin['u'], twin['m']) if twin['u'] else (e['u'], e['m'])
    for i, group in claims.items():
        group = [e for e in group if e['way']]
        sure = [e for e in group if e['way'] == 'name']
        if len(group) > 1:
            for e in group:
                if len(sure) != 1 or e is not sure[0]:
                    e['way'], e['why'] = None, 'two entries claim one village'
    lines_ = []
    for e in book_:
        if e.get('way') and 'to' in e:
            e['id'] = cand[e['to']]['id']
            e['near'], e['own'] = neighbours(e, cand[e['to']]), linked(e, e['to'])
            if not e['id']:
                e['way'], e['why'] = None, 'a village that has no place in the museum'
        elif e.get('way'):
            e['id'] = e['is']
        count[f"matched: {e['way']}" if e.get('way') else f"left out: {e['why']}"] += 1
        if e.get('way') == 'name and neighbours, another province' and e.get('by_district'):
            e['u'] = e['m'] = None          # only the word for the district gave the province, and that was misread
        if e['many'] and not {'u', 'm'} & set(e.get('fixed', ())):
            e['u'] = e['m'] = None
        if e.get('way'):
            lines_.append({'id': e['id'], 'i': e['item'], 'part': e['part'], 'p': e['page'], **({'u': e['u']} if e['u'] else {}), **({'m': e['m']} if e['u'] and e['m'] else {})})
    twice = collections.Counter(x['id'] for x in lines_)
    lines_ = sorted((x for x in lines_ if twice[x['id']] == 1), key=lambda x: x['id'])
    Path(out).write_text(''.join(json.dumps(x, ensure_ascii=False) + '\n' for x in lines_), encoding='utf8')
    Path(all_).write_text(''.join(json.dumps(x, ensure_ascii=False) + '\n' for x in book_), encoding='utf8')
    for k, n in count.most_common():
        print(f'{n:6} {k}')
    print(f'{len(lines_):6} places, {sum("u" in x for x in lines_)} with a province, {sum("m" in x for x in lines_)} with a district')


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('do', choices=['entries', 'places'])
    ap.add_argument('--read', action='append', help='for entries: a folder with one reading of each scan')
    ap.add_argument('--book', help='for places: the entries of the book')
    ap.add_argument('--entries', help="for places: the entries of Ramzi's dictionary (ramzi.py)")
    ap.add_argument('--matches', help='for places: their places (ramzi_match.py)')
    ap.add_argument('--places', help='for places: the folder data/place')
    ap.add_argument('--eye', help='for places: what was read or decided by eye')
    ap.add_argument('--all', help='for places: every entry with what became of it')
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    if a.do == 'entries':
        entries(a.read, a.out)
    else:
        places(a.book, a.entries, a.matches, a.places, a.out, a.all, [json.loads(x) for x in open(a.eye, encoding='utf8')] if a.eye and Path(a.eye).exists() else [])
    return 0


if __name__ == '__main__':
    sys.exit(main())
