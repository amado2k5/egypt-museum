"""Which place record of the museum is the village of an entry of Ramzi.

A match needs the name and the district. The name: one of the readings of the heading or of the list of contents is,
letter for letter after `key`, an Arabic name of the place. The district: the villages of 1945 lie in other districts
today, so the tool first learns from the names that exist once in the province which districts of today hold the
villages of a markaz of 1945, and takes a district only where enough of them lead there. One place must fit, and one
entry must claim it: where two villages of a markaz share a name, or two places of the districts do, both are left out.

    uv run --with rapidfuzz python -I tools/library/ramzi_match.py --entries entries.jsonl --places data/place --out matches.jsonl
"""
from __future__ import annotations

import argparse
import collections
import glob
import json
import math
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ramzi import key, plain, similar  # noqa: E402

# The governorates of today that hold land of a province of 1945.
LAND = {
    'القليوبية': ['EG14', 'EG01', 'EG13'], 'الشرقية': ['EG13', 'EG19', 'EG14', 'EG12'], 'الدقهلية': ['EG12', 'EG11', 'EG13', 'EG03', 'EG14'],
    'الغربية': ['EG16', 'EG15', 'EG12', 'EG11', 'EG17'], 'المنوفية': ['EG17', 'EG16', 'EG14'], 'البحيرة': ['EG18', 'EG02', 'EG15', 'EG33'],
    'الجيزة': ['EG21', 'EG01', 'EG22'], 'الفيوم': ['EG23', 'EG22'], 'بنى سويف': ['EG22', 'EG23', 'EG21'], 'المنيا': ['EG24', 'EG22'],
    'أسيوط': ['EG25', 'EG24', 'EG26'], 'جرجا': ['EG26', 'EG25', 'EG27'], 'قنا': ['EG27', 'EG29', 'EG26'], 'أسوان': ['EG28', 'EG29'],
    'الصحراء الجنوبية': ['EG32'], 'الصحراء الغربية': ['EG33', 'EG21'], 'سينا': ['EG34', 'EG35', 'EG19', 'EG31'],
}
KINDS = {'village', 'hamlet', 'settlement', 'town', 'city', 'quarter', 'former-settlement', 'ancient-city'}


def forms(name: str) -> set[str]:
    """The keys of a name: with and without the words that the lists write or leave out."""
    n = re.sub(r'\(.*?\)', ' ', plain(name))
    n = re.sub(r'^(?:قرية|ناحية|مدينة|عزبة قرية) ', '', n)
    k = key(n)
    return {k} if len(k) > 2 else set()


# The scan loses and adds dots more than anything else: letters of one shape are one letter here. Only for the second
# pass, and only where one place and one entry have the shape.
SHAPE = str.maketrans({'ج': 'ح', 'خ': 'ح', 'ذ': 'د', 'ز': 'ر', 'ش': 'س', 'ض': 'ص', 'ظ': 'ط', 'غ': 'ع', 'ت': 'ب', 'ث': 'ب', 'ن': 'ب', 'ي': 'ب', 'ق': 'ف'})


def shape(k: str) -> str:
    return k.translate(SHAPE)


def middle(points: list) -> list | None:
    if not points:
        return None
    a, b = sorted(p[0] for p in points), sorted(p[1] for p in points)
    return [a[len(a) // 2], b[len(b) // 2]]


def of_places(folder: str) -> list[dict]:
    out = []
    for f in sorted(glob.glob(f'{folder}/*.jsonl')):
        for line in open(f, encoding='utf8'):
            r = json.loads(line)
            x = r.get('x', {})
            if not x.get('gov') or r['kind'] not in KINDS:
                continue
            ks: set[str] = set()
            for n in r.get('names', []):
                if n['lang'].split('-')[0] == 'ar' and n.get('type') != 'old':
                    ks |= forms(n['t'])
            if ks:
                out.append({'id': r['id'], 'kind': r['kind'], 'gov': x['gov'], 'dist': x.get('dist', ''), 'geo': r.get('geo') if r.get('geop') != 'centroid' else None,
                            'listed': 'oad' in r.get('ext', {}), 'keys': ks, 'label': r['label'], 'ar': next((n['t'] for n in r['names'] if n['lang'] == 'ar'), '')})
    return out


def km(a: list, b: list) -> float:
    dy, dx = (a[0] - b[0]) * 111.2, (a[1] - b[1]) * 111.2 * math.cos(math.radians((a[0] + b[0]) / 2))
    return math.hypot(dx, dy)


def names_of(e: dict) -> list[str]:
    """The readings of the name. The heading decides: a name of the list that is not like it is a neighbour's name."""
    heads = [n for n in (e['head'], e['head2']) if n]
    listed = [n for n in (e['list'], e['list2']) if n]
    return heads + [n for n in listed if any(similar(n, h) >= 0.7 for h in heads)] if heads else listed[:1]


def match(entries: list[dict], places: list[dict]) -> tuple[list[dict], collections.Counter, dict]:
    count: collections.Counter = collections.Counter()
    by_key: dict[str, list[dict]] = collections.defaultdict(list)
    for p in places:
        for k in p['keys']:
            by_key[k].append(p)
    for e in entries:
        votes = collections.Counter(k for n in names_of(e) for k in forms(n))
        e['keys'] = votes
    # 1. The districts of today of each markaz, from the names that one entry and one listed village alone have.
    per: dict[tuple, collections.Counter] = collections.defaultdict(collections.Counter)
    owners: dict[tuple, set] = collections.defaultdict(set)
    for i, e in enumerate(entries):
        for k in e['keys']:
            owners[(e['province'], k)].add(i)
    for i, e in enumerate(entries):
        for k in e['keys']:
            ps = [p for p in by_key.get(k, []) if p['gov'] in LAND[e['province']] and p['listed']]
            if len(ps) == 1 and len(owners[(e['province'], k)]) == 1 and ps[0]['dist']:
                per[(e['province'], e['markaz'])][ps[0]['dist']] += 1
                break
    districts: dict[tuple, dict[str, int]] = {}
    for m, c in per.items():
        total = sum(c.values())
        districts[m] = {d: n for d, n in c.items() if n >= 3 and n >= 0.04 * total or n >= 2 and n >= 0.15 * total}
    # 2. The places of those districts that have a name of the entry.
    claims: dict[str, list[int]] = collections.defaultdict(list)
    out = []
    for i, e in enumerate(entries):
        ds = districts.get((e['province'], e['markaz']), {})
        found: dict[str, dict] = {}
        for k in e['keys']:
            for p in by_key.get(k, []):
                if p['dist'] in ds:
                    found[p['id']] = p
        r = {'i': i, 'part': e['part'], 'page': e['page'], 'markaz': e['markaz'], 'province': e['province'], 'names': names_of(e)}
        listed = [p for p in found.values() if p['listed']]
        if not found:
            r['why'] = 'no place of these districts has the name'
        elif len(found) == 1:
            r['id'] = next(iter(found))
        elif len(listed) == 1 and all(p is listed[0] or p['geo'] and listed[0]['geo'] and km(p['geo'], listed[0]['geo']) < 4 for p in found.values()):
            r['id'] = listed[0]['id']           # the same village once more, from a gazetteer
            r['also'] = [p for p in found if p != r['id']]
        elif not listed and len(found) == 2 and (two := list(found.values())) and two[0]['geo'] and two[1]['geo'] and km(two[0]['geo'], two[1]['geo']) < 3:
            two.sort(key=lambda p: (p['kind'] != 'village', p['id']))      # the museum has the village twice
            r['id'], r['also'] = two[0]['id'], [two[1]['id']]
        else:
            r['why'], r['fits'] = 'more than one place has the name', sorted(found)
        if 'id' in r:
            claims[r['id']].append(i)
        out.append(r)
    def settle() -> None:
        for r in out:
            if 'id' in r and len(claims[r['id']]) > 1:
                r['why'], r['fits'] = 'two entries claim the place', [r.pop('id')]

    settle()
    at = {p['id']: p for p in places}
    # Where the villages of a markaz lie, and how far they reach.
    around: dict[tuple, list] = collections.defaultdict(list)
    for r in out:
        if 'id' in r and at[r['id']]['geo']:
            around[(r['province'], r['markaz'])].append(at[r['id']]['geo'])
    centre = {m: middle(ps) for m, ps in around.items()}
    reach = {m: sorted(km(p, centre[m]) for p in ps)[int(0.95 * (len(ps) - 1))] for m, ps in around.items()}
    taken = {r['id'] for r in out if 'id' in r}
    more: dict[str, list[dict]] = collections.defaultdict(list)
    # 3. The same shape without the dots, in the districts of the markaz.
    by_shape: dict[str, dict[str, dict]] = collections.defaultdict(dict)
    for p in places:
        for k in p['keys']:
            if len(k) >= 5:
                by_shape[shape(k)][p['id']] = p
    shapes = collections.Counter((r['province'], r['markaz'], q) for r in out for q in {shape(k) for k in entries[r['i']]['keys']})
    for r in out:
        if 'id' in r or not r['why'].startswith('no place'):
            continue
        m = (r['province'], r['markaz'])
        ks = {shape(k) for k in entries[r['i']]['keys'] if len(k) >= 5}
        fits = {i: p for q in ks if shapes[(*m, q)] == 1 for i, p in by_shape.get(q, {}).items() if p['dist'] in districts.get(m, {})}
        if len(fits) == 1 and not set(fits) & taken:
            more[next(iter(fits))].append({**r, 'way': 'shape'})
            continue
        # The seat of the markaz: the city or town that has its name, where the governorates of the province have one.
        # The capitals lie in urban districts of today that hold no village, so step 2 cannot see them.
        if key(r['markaz'].replace('بندر ', '')) in entries[r['i']]['keys']:
            fits = {p['id']: p for k in entries[r['i']]['keys'] for p in by_key.get(k, []) if p['gov'] in LAND[r['province']] and p['kind'] in ('city', 'town', 'quarter')}
            fits = {i: p for i, p in fits.items() if p['kind'] == 'city'} or fits
            if len(fits) == 1 and not set(fits) & taken:
                more[next(iter(fits))].append({**r, 'way': 'seat'})
                continue
        # 4. A name that the governorates of the province have once, near the other villages of the markaz.
        fits = {p['id']: p for k in entries[r['i']]['keys'] if len(owners[(r['province'], k)]) == 1 for p in by_key.get(k, []) if p['gov'] in LAND[r['province']]}
        if len(fits) == 1 and not set(fits) & taken:
            p = next(iter(fits.values()))
            if p['listed'] and p['geo'] and centre.get(m) and km(p['geo'], centre[m]) <= min(30, 1.5 * reach[m]):
                more[p['id']].append({**r, 'way': 'near'})
    for i, rs in more.items():
        if len(rs) == 1:
            r = out[rs[0]['i']]
            r['id'], r['way'] = i, rs[0]['way']
            del r['why']
    # A match far outside the villages of its markaz is no match: the two signs do not agree.
    for r in out:
        m = (r['province'], r['markaz'])
        if 'id' in r and at[r['id']]['geo'] and centre.get(m) and len(around[m]) >= 8:
            d = km(at[r['id']]['geo'], centre[m])
            if d > max(2 * reach[m], 12):
                r['why'], r['fits'], r['km'] = 'far from the other villages of the markaz', [r.pop('id')], round(d)
        count['matched' + (f" ({r['way']})" if 'way' in r else '') if 'id' in r else r['why']] += 1
    return out, count, districts


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--entries', required=True)
    ap.add_argument('--places', required=True)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    entries = [e for e in (json.loads(x) for x in open(a.entries, encoding='utf8')) if e['province']]
    out, count, districts = match(entries, of_places(a.places))
    with open(a.out, 'w', encoding='utf8') as f:
        for r in out:
            f.write(json.dumps(r, ensure_ascii=False) + '\n')
    print(dict(count), 'of', len(entries))
    for m, ds in districts.items():
        print(m[0], m[1], dict(sorted(ds.items(), key=lambda x: -x[1])))
    return 0


if __name__ == '__main__':
    sys.exit(main())
