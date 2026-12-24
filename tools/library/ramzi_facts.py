"""The facts of Ramzi's dictionary for the places of the museum: derived/gazetteer/ramzi.jsonl.

One line for each place that an entry was matched to:

    {"id": "place/...", "v": 2, "p": 100,
     "old":    [{"t": "ججهور السمن", "w": ["ibn-mammati"], "p": 100, "inf": true}],
     "units":  [{"u": "sharqiyya", "w": ["ibn-mammati", "irshad"], "p": 100}, {"m": "قليوب", "u": "...", "y": 1945, "p": 100}],
     "origin": {"of": "...", "id": "place/...", "ah": 1228, "p": 100}}

`v` is the volume of the reprint, `p` the page of its PDF. The pages were read twice, at two sizes, and each reading was
taken apart by itself: a name, a province or a year is here only when both readings give it. `inf` marks what Ramzi
says that his own research led him to. What the book calls a distorted or mistaken form is never a name.

Both readings can lose the same dot. So a name must stand somewhere else too: in part 1, which lists the older names, at
the head of another entry, or a second time in its own entry. A name that stands nowhere else was compared with the
page by eye: derived/gazetteer/ramzi-read-by-eye.jsonl keeps what was read ("read") and, where that was wrong, what the
page has ("is"; null: not a name of the village). A name that is in neither is left out.

    uv run --with rapidfuzz python -I tools/library/ramzi_facts.py --first entries.jsonl --second entries-2.jsonl --matches matches.jsonl \\
        --part1 1-native/pages.json --part1 1-400/pages.json --eye derived/gazetteer/ramzi-read-by-eye.jsonl --out derived/gazetteer/ramzi.jsonl
"""
from __future__ import annotations

import argparse
import collections
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ramzi import DIVISION, key, plain, similar  # noqa: E402
from ramzi_match import shape  # noqa: E402
from ramzi_text import clean, read_entry  # noqa: E402

# The books before the survey of 933 AH. The book calls a village "new" when none of them has it.
EARLY = {'ibn-duqmaq-qawanin', 'ibn-mammati', 'mushtarak-irshad', 'irshad', 'tuhfa', 'ibn-duqmaq', 'yaqut-mushtarak', 'yaqut-mujam', 'idrisi', 'ibn-hawqal',
         'ibn-khurradadhbih', 'yaqubi', 'muqaddasi', 'qudama', 'fayyum', 'subh', 'maqrizi', 'mabahij'}

MARKAZ = {key(m): m for ps in DIVISION.values() for _, ms in ps for m, *_ in ms}
MARKAZ |= {key(m): m for m in ('الإبراهيمية', 'الجنزة', 'العارين', 'القنايات', 'منية سمنود', 'محلة منوف', 'الجعفرية', 'النجيلة', 'قلوصنا', 'بسيون')}
# A word that stands at the head of a name and that print and scan often glue to the next word.
HEADS = ('أبو', 'أم', 'بنى', 'كفر', 'ميت', 'منية', 'شبرا', 'محلة', 'منشاة', 'دير')

BARE = {'كفر', 'ميت', 'منية', 'محلة', 'منشاة', 'منشية', 'عزبة', 'نزلة', 'نزلة', 'جزيرة', 'بنى', 'دير', 'كوم', 'أبو', 'شبرا', 'أولاد', 'نجع', 'الكفر', 'حصة', 'زاوية', 'صفط', 'سفط'}


def markaz_of(name: str) -> str:
    """The markaz that the words name, or ''."""
    k = key(name)
    if k in MARKAZ:
        return MARKAZ[k]
    near = sorted(((similar(name, m), m) for m in MARKAZ.values()), reverse=True)[:2]
    return near[0][1] if near[0][0] >= 0.85 and near[0][0] - near[1][0] > 0.1 else ''


def spaced(a: str, b: str) -> str:
    """Of two readings with the same letters the better spaced one: the scan breaks words after a letter that does not
    join ("ما كوسة"), and glues the head of a name to it ("أبوزعبل")."""
    # A semicolon after an alef is read as a hamza.
    if a != b and a.rstrip('ء') == b.rstrip('ء'):
        return a.rstrip('ء')
    a, b = sorted((a, b), key=lambda x: x.count(' '))
    if a.count(' ') == b.count(' '):
        return a
    extra = [w for w in b.split() if w in HEADS and w not in a.split()]
    return b if extra else a


def spelled(name: str, known: list[str]) -> str:
    """The words of an older name as the heading writes them, where they are the same word: the scan adds a hamza
    ("سألم") or loses the last ya ("الصيرف")."""
    words = [w for n in known for w in n.split()]
    out = []
    for w in name.split():
        same = [x for x in words if key(x) == key(w)]
        longer = [x for x in words if key(x) == key(w) + 'ي' and len(w) > 3]
        out.append(same[0] if same and re.search(r'(?<=.)[أإؤئ]', w) and w not in same else longer[0] if longer and not same else w)
    return ' '.join(out)


def one_name(name: str) -> bool:
    """False for "X and Y" (two villages in one line of a register) and for a phrase."""
    words = name.split()
    return len(words) <= 4 and len(key(name)) >= 3 and name not in BARE and not any(re.match(r'^و(?:ال|[بكمشمدن]\S{2,})', w) for w in words[1:]) and 'مع' not in words


def pair(first: list[dict], second: list[dict]) -> list[dict | None]:
    """For each entry of the first reading the same entry of the second one."""
    at: dict[tuple, list[dict]] = collections.defaultdict(list)
    for b in second:
        at[(b['part'], b['page'])].append(b)
    out, used = [], set()
    for a in first:
        name = a['head'] or a['list']
        best = max((b for b in at[(a['part'], a['page'])] if id(b) not in used), key=lambda b: similar(b['head'] or b['list'], name), default=None)
        if best is not None and similar(best['head'] or best['list'], name) >= 0.6:
            used.add(id(best))
            out.append(best)
        else:
            out.append(None)
    return out


def facts_of(a: dict, b: dict, count: collections.Counter, villages: set[str] = frozenset()) -> dict:
    """What both readings of one entry say."""
    name = a['head'] or a['list']
    fa, fb = read_entry(a['text'], name), read_entry(b['text'], name)
    where = lambda m: (m['w'], m.get('ah'), m.get('ce'))  # noqa: E731
    mb = {where(m): m for m in fb['mentions']}
    old: dict[str, dict] = {}
    units: list[dict] = []
    known = {key(n) for n in (a['head'], a['list'], a['head2'], a['list2']) if n}

    def add_name(t: str, w: str | None, p: int, inf: bool = False) -> None:
        t = spelled(t, [n for n in (a['head'], a['list'], b['head'], b['list']) if n])
        k = key(t)
        # "The city, that is Qalyub": the word for the chief town of a province is no part of its name.
        if not one_name(t) or k in known or t.startswith('المدينة ') and key(t[8:]) in known:
            return
        o = old.setdefault(k, {'t': t, 'w': [], 'p': p})
        if w and w not in o['w']:
            o['w'].append(w)
        if inf or re.search(r'(?:أرجح|تبين لى|البحث|دلنى|يتبين|والظاهر|يستفاد)[^.]{0,50}?(?:تسمى|يسمى|تعرف|اسم(?:ها|ه)(?: الأصلى| القديم)?|باسم|هى|هو|[\s:]أن|[\s:]إن) (?:هو |هى )?' + re.escape(t), body):
            o['inf'] = True

    body = ' '.join(clean(line) for para in a['text'] for _, line in para)
    oa, ob = fa.get('original'), fb.get('original')
    if oa and ob:
        if key(oa['name']) == key(ob['name']):
            add_name(spaced(oa['name'], ob['name']), None, oa['p'], bool(oa.get('found') or ob.get('found')))
        else:
            count['first name left out: the readings differ'] += 1
    if fa.get('was') and fb.get('was') and key(fa['was']['name']) == key(fb['was']['name']):
        add_name(spaced(fa['was']['name'], fb['was']['name']), None, fa['was']['p'])
    if fa.get('gone'):
        count['entry that tells of an older village on the same land: names and provinces left out'] += 1
    for m in fa['mentions']:
        n = mb.get(where(m))
        if m['w'] in EARLY and not a['old']:
            count['older book cited for a village that the book calls new: it speaks of another place'] += 1
            continue
        if n is None:
            count['witness left out: one reading only'] += 1
            continue
        w = m['w'] + (f"-{m['ah']}" if 'ah' in m else f"-{m['ce']}" if 'ce' in m else '')
        if m.get('name') and n.get('name') and m['how'] in ('stated', 'original') and n['how'] in ('stated', 'original'):
            if key(m['name']) == key(n['name']):
                add_name(spaced(m['name'], n['name']), w, m['p'], bool(m.get('found')))
            else:
                count['name left out: the readings differ'] += 1
        u, v = m.get('unit'), n.get('unit')
        if u and u == v and not (m.get('chain') or n.get('chain')):
            if units and units[-1]['u'] == u and units[-1]['p'] == m['p']:
                units[-1]['w'].append(w)
            else:
                units.append({'u': u, 'w': [w], 'p': m['p']})
        elif u or v:
            count['province left out: ' + ('given once for several books' if u == v else 'the readings differ')] += 1
    out: dict = {}
    if old:
        out['old'] = list(old.values())
    # From one markaz to another, then the division of 1945.
    ma = [x for x in fa.get('moves', []) if any((x['ce'], markaz_of(x['from']), markaz_of(x['to'])) == (y['ce'], markaz_of(y['from']), markaz_of(y['to'])) for y in fb.get('moves', []))]
    if len(ma) == 1 and markaz_of(ma[0]['from']) and markaz_of(ma[0]['to']) == a['markaz'] != markaz_of(ma[0]['from']):
        units.append({'m': markaz_of(ma[0]['from']), 'until': ma[0]['ce'], 'p': ma[0]['p']})
        units.append({'m': a['markaz'], 'of': a['province'], 'y': ma[0]['ce'], 'p': ma[0]['p']})
    else:
        if fa.get('moves') or fb.get('moves'):
            count['move between districts left out: not clear'] += 1
        units.append({'m': a['markaz'], 'of': a['province'], 'y': 1945, 'p': a['page']})
    out['units'] = units
    ra, rb = fa.get('origin'), fb.get('origin')
    if ra and rb:
        # Two readings that differ by a dot: the one that is a village of the same province.
        if key(ra['of']) != key(rb['of']) and shape(key(ra['of'])) == shape(key(rb['of'])):
            there = [r['of'] for r in (ra, rb) if key(r['of']) in villages]
            if len(there) == 1:
                ra['of'] = rb['of'] = there[0]
        if key(ra['of']) == key(rb['of']) and one_name(ra['of']):
            o = {'of': spaced(ra['of'], rb['of']), 'p': ra['p']}
            for f in ('ah', 'ce', 'era'):
                if f in ra and ra[f] == rb.get(f):
                    o[f] = ra[f]
            if not {'ah', 'ce', 'era'} & set(o):
                count['year of the separation left out'] += 1
            if ra.get('by') and ra.get('by') == rb.get('by'):
                o['by'] = ra['by']
            out['origin'] = o
        else:
            count['mother village left out: the readings differ'] += 1
    da, db = fa.get('made'), fb.get('made')
    if 'origin' not in out and da and db:
        if (da.get('ce'), da.get('ah')) == (db.get('ce'), db.get('ah')):
            out['origin'] = {k: v for k, v in da.items() if k in ('ce', 'ah', 'p', 'by')}
        else:
            count['year of the founding left out: the readings differ'] += 1
    return out


# Words that are part of many names.
COMMON = {key(w) for w in ('منية محلة كفر عزبة كوم جزيرة منشية منشأة نزلة أبو بو أبى بنى أم بن ابن دير تل بئر بير برك بركة الكبرى الصغرى القبلية '
                           'البحرية الشرقية الغربية القبلى البحرى الشرقى الغربى').split()}


class Known:
    """The names and the words that the book has in other places than the entry itself."""

    def __init__(self, part1: list[dict[int, str]], heads: list[str]):
        lines = [{key(plain(x)) for x in self.short(p)} for p in part1]
        words = [{key(w) for x in self.short(p) for w in plain(x).split()} for p in part1]
        self.names = {k for k in (set.intersection(*lines) if lines else set()) if len(k) >= 3} | {key(h) for h in heads}
        self.words = {w for w in (set.intersection(*words) if words else set()) | {key(w) for h in heads for w in h.split()} if len(w) >= 3} | COMMON

    @staticmethod
    def short(pages: dict[int, str]) -> list[str]:
        """The headings of part 1, from the page where its list begins."""
        return [x for p, t in pages.items() if p >= 42 for x in t.split('\n') if x.strip() and len(x.split()) <= 6]

    def has(self, name: str, body: str) -> bool:
        k = key(name)
        return k in self.names or body.count(k) >= 2 or all(key(w) in self.words for w in name.split())


def settle(r: dict, e: dict, known: Known, eye: dict[tuple, dict], near: set[str], count: collections.Counter, unread: list) -> None:
    """The names of one line, each confirmed by another place in the book or by the eye."""
    body = key(' '.join(line for para in e['text'] for _, line in para))
    own = {key(n) for n in (e['head'], e['list'], e['head2'], e['list2']) if n}

    def right(kind: str, name: str, p: int) -> str | None:
        seen = eye.get((r['v'], p, kind, name))
        # A mother village that has an entry of its own in the province is confirmed by that entry.
        if seen is None and not known.has(name, body) and not (kind == 'of' and key(name) in near):
            count['name left out: nothing else in the book has it and nobody compared it with the page'] += 1
            unread.append([r['v'], p, r['name'], name, kind, r['id']])
            return None
        if seen is not None and seen.get('is', name) != name:
            count['name corrected by eye'] += 1
        return name if seen is None else seen.get('is', name)

    old: dict[str, dict] = {}
    for o in r.pop('old', []):
        # A book that the page of the book itself shows to have another name than Ramzi's words let one think.
        o['w'] = [w for w in o['w'] if w not in eye.get((r['v'], o['p'], 'not', o['t']), {}).get('w', [])]
        t = right('old', o['t'], o['p'])
        if t is None or key(t) in own:
            continue
        if key(t) in old:
            old[key(t)]['w'] += [w for w in o['w'] if w not in old[key(t)]['w']]
        else:
            old[key(t)] = {**o, 't': t}
    if old:
        r['old'] = list(old.values())
    if 'of' in r.get('origin', {}):
        t = right('of', r['origin']['of'], r['origin']['p'])
        if t is None:
            del r['origin']
        else:
            r['origin']['of'] = t


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    for f in ('first', 'second', 'matches', 'out'):
        ap.add_argument(f'--{f}', required=True)
    ap.add_argument('--part1', action='append', default=[], help='the text of part 1 (pages.json); give both readings')
    ap.add_argument('--eye', help='the names that were compared with the page by eye')
    ap.add_argument('--unread', help='write the names that somebody has to compare with the page to this file')
    ap.add_argument('--all', help='also write the facts of every entry, matched or not, to this file')
    a = ap.parse_args()
    read = lambda f: [json.loads(x) for x in open(f, encoding='utf8')]  # noqa: E731
    first = [e for e in read(a.first) if e['province']]
    second = [e for e in read(a.second) if e['province']]
    matches = read(a.matches)
    if len(matches) != len(first):
        raise SystemExit('The matches were made from other entries: run ramzi_match.py again.')
    count: collections.Counter = collections.Counter()
    twins = pair(first, second)
    heads = [e['head'] for e, b in zip(first, twins) if b is not None and e['head'] and key(e['head']) == key(b['head'])]
    part1 = [{x['page']: x['text'] for x in json.load(open(f, encoding='utf8'))} for f in a.part1]
    known = Known(part1, heads)
    near: dict[str, set[str]] = collections.defaultdict(set)
    for e in first:
        near[e['province']] |= {key(n) for n in (e['head'], e['head2'], e['list']) if n}
    eye = {(x['v'], x['p'], x['k'], x['read']): x for x in read(a.eye)} if a.eye else {}
    lines, unread = [], []
    villages: dict[str, set[str]] = collections.defaultdict(set)
    for e in first:
        villages[e['province']] |= {key(n) for n in (e['head'], e['list']) if n and similar(e['head'] or n, e['list'] or n) >= 0.7}
    for e, b, m in zip(first, twins, matches):
        if b is None:
            count['entry left out: only one reading has it'] += 1
            f = {'units': [{'m': e['markaz'], 'of': e['province'], 'y': 1945, 'p': e['page']}]}
        else:
            f = facts_of(e, b, count, villages[e['province']])
        r = {'id': m.get('id'), 'v': e['part'], 'p': e['page'], **f, 'name': e['head'] or e['list'], 'markaz': e['markaz'], 'province': e['province']}
        settle(r, e, known, eye, near[e['province']], count, unread)
        lines.append(r)
    # A province that hardly any other village of the same modern province has is a word of the story and not a province.
    pairs = collections.Counter((r['province'], u['u']) for r in lines for u in r['units'] for _ in u.get('w', []))
    for r in lines:
        rare = [u for u in r['units'] if 'w' in u and pairs[(r['province'], u['u'])] <= 3]
        if rare:
            count['province left out: three books at the most give it in the same modern province'] += len(rare)
            r['units'] = [u for u in r['units'] if u not in rare]
    # The mother village as a place, where the same markaz has one matched entry of that name.
    by: dict[tuple, set] = collections.defaultdict(set)
    for r, e in zip(lines, first):
        for n in {key(x) for x in (e['head'], e['head2'], e['list']) if x}:
            by[(r['province'], r['markaz'], n)].add(r['id'])
            by[(r['province'], '', n)].add(r['id'])
    for r in lines:
        o = r.get('origin')
        if o and 'of' in o:
            ids = by.get((r['province'], r['markaz'], key(o['of']))) or by.get((r['province'], '', key(o['of']))) or set()
            if len(ids) == 1 and None not in ids and r['id'] not in ids:
                o['id'] = next(iter(ids))
    if a.unread:
        with open(a.unread, 'w', encoding='utf8') as f:
            json.dump([u for u in unread if u[5]], f, ensure_ascii=False)
    if a.all:
        with open(a.all, 'w', encoding='utf8') as f:
            for r in lines:
                f.write(json.dumps(r, ensure_ascii=False) + '\n')
    out = sorted((r for r in lines if r['id']), key=lambda r: r['id'])
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    with open(a.out, 'w', encoding='utf8') as f:
        for r in out:
            f.write(json.dumps({k: v for k, v in r.items() if k not in ('name', 'markaz', 'province')}, ensure_ascii=False, separators=(',', ':')) + '\n')
    has = collections.Counter()
    for r in out:
        has['places'] += 1
        has['with an older name'] += 'old' in r
        has['with a province of an older book'] += any('w' in u for u in r['units'])
        has['with a move between districts'] += any('until' in u for u in r['units'])
        has['with a mother village'] += 'of' in r.get('origin', {})
        has['  that is a place of the museum'] += 'id' in r.get('origin', {})
        has['with a year of founding'] += bool({'ah', 'ce'} & set(r.get('origin', {})))
    for c in (has, count):
        print('\n'.join(f'{v:6}  {k}' for k, v in c.most_common()))
    return 0


if __name__ == '__main__':
    sys.exit(main())
