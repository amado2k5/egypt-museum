#!/usr/bin/env python3
"""Lists the texts that stay silent about killing, slavery, plunder or persecution while the passage they cite speaks of it.

A citation checker proves that a sentence stands on its page. It does not see what the same passage says and
the text leaves out, and what writers leave out is nearly always the hardest fact (docs/engineering/lessons/
true-to-the-page-is-not-the-whole-page.md). This tool does not judge: most hits are harmless, because the page
speaks of another event, or uses the word in another sense. A person or a reviewer reads the list and the pages.

    uv run python tools/cite/hard-facts.py                 every text of content/en
    uv run python tools/cite/hard-facts.py event state     only these classes
    uv run python tools/cite/hard-facts.py content/en/person/apion.md   only these files
    uv run python tools/cite/hard-facts.py --kind slavery  only one kind of hard fact

It writes nothing. Python standard library only.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import citelib  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
CLASSES = ['event', 'group', 'monument', 'period', 'person', 'place', 'reach', 'state', 'story', 'topic', 'work']

# For each kind: what the page says, and what the text would say if it told of it.
# "The execution of the work", "a cruciform hall" and the slave of a god in an Arabic name are not meant.
KINDS = {
    'killing': (
        r'massacr|slaughtered|tortured?\b|put to death|\b(?:was|were|been|and) executed\b|behead|crucified|\bslain\b|'
        r'(?:were|was|been|people|persons|men) (?:killed|murdered|hanged|drowned|shot)|burn(?:t|ed) alive|starvation|'
        r'\b\d[\d,]* (?:killed|dead)\b|loss of life|\bpersons? perished|فقتل|قتلوا|عذبوه|صلبوا|وصلبهم|القتلى',
        r"kill|\bdead\b|death|\bdie[sd]?\b|massacr|murder|execut|behead|tortur|slain|starv|crucif|hang|drown|\bshot\b|"
        r"slaughter|cost (?:\w+ ){1,3}lives|lost (?:their|his|her) li|corpse|bodies|victim|wounded|\bfell in\b"),
    'slavery': (
        r'\bslaves\b|\bslavery\b|enslav|forced labou?r|corv[ée]e|السخرة|سبايا|\bسبي\b',
        r'slave|enslav|forced|corv[ée]e|captive|servant|prisoner'),
    'plunder': (
        r'plundered|pillag|\blooted\b|\blooting\b|\bsacked\b|ransack|demolished|فنهب|نهبوا|فهدم|هدموا',
        r'plunder|pillag|\bloot|\bsack|ransack|demolish|destroy|robb|\bstole|torn down|pulled down|broke|\bburn'),
    'persecution': (
        r'persecut|flogg|bastinado|scourg|mutilat|\bexpelled\b|\bexpulsion\b|imprisoned|confiscat|\bpogrom|\bplague\b|\bfamine\b',
        r'persecut|flogg|scourg|beat|whip|maim|mutilat|expel|expulsion|banish|exile|drove|driven|prison|arrest|jail|confiscat|seiz|'
        r'pogrom|plague|famine|epidemic|hunger|Black Death'),
}
KINDS = {kind: (re.compile(page, re.I), re.compile(text, re.I)) for kind, (page, text) in KINDS.items()}
CITE = re.compile(r'\{cite:([a-z0-9-]+)((?: [vp]\.[^ }"]+)*)(?: "([^"]*)")?\}')
BEFORE, AFTER = 450, 550


def main() -> int:
    ap = argparse.ArgumentParser(description='List texts that are silent about a hard fact while their page speaks of it.')
    ap.add_argument('classes', nargs='*', help='classes of content/en, or files (default: all classes but objects)')
    ap.add_argument('--index', type=Path, help='the library index (default: $EGYPT_INDEX, then the LaCie)')
    ap.add_argument('--kind', choices=list(KINDS), help='only this kind (default: all four)')
    args = ap.parse_args()
    texts: list[Path] = []
    for name in args.classes or CLASSES:
        files = [ROOT / name] if name.endswith('.md') else sorted((ROOT / 'content' / 'en' / name).glob('*.md'))
        # A name that leads to no text must stop the tool: "0 passages" would look like a clean list.
        if not files or not files[0].is_file():
            ap.error(f'no text at {name}: give a class of content/en or a path such as content/en/person/apion.md')
        texts += files
    kinds = [args.kind] if args.kind else list(KINDS)
    sources, db = citelib.load_sources(), citelib.open_index(args.index)
    pages: dict[tuple[str, str], str] = {}

    def page(slug: str, loc: str) -> str:
        if (slug, loc) not in pages:
            text = ''
            volume, number = re.search(r'v\.(\S+)', loc), re.search(r'p\.(\d+)', loc)
            vols = sources.get(f'source/{slug}', {}).get('vols', [])
            vol = next((v for v in vols if volume and v['v'] == volume.group(1)), None) if volume else (vols[0] if len(vols) == 1 else None)
            if number and vol and vol.get('f'):
                row = db.execute('select p.text from pages p join volumes v on v.vol_id = p.vol_id where v.folder = ? and p.page = ?',
                                 (vol['f'], int(number.group(1)))).fetchone()
                text = re.sub(r'\s+', ' ', row[0] or '') if row else ''
            pages[slug, loc] = text
        return pages[slug, loc]

    found = 0
    for file in texts:
        cls = file.parent.name
        body = file.read_text(encoding='utf-8').split('---', 2)[2]
        for part in re.split(r'\n## ', body) if cls == 'story' else [body]:
            said = CITE.sub('', part)
            open_kinds = [kind for kind in kinds if not KINDS[kind][1].search(said)]
            for slug, loc, hint in CITE.findall(part) if open_kinds else []:
                text = page(slug, loc)
                low = text.lower()
                at = next((i for h in hint.split('|') if len(h) > 3 and (i := low.find(re.sub(r'\s+', ' ', h.lower()))) >= 0), -1)
                if at < 0:
                    continue
                near = text[max(0, at - BEFORE): at + AFTER]
                for kind in list(open_kinds):
                    m = KINDS[kind][0].search(near)
                    if not m:
                        continue
                    open_kinds.remove(kind)
                    found += 1
                    where = f'{cls}/{file.stem}' + (f' # {part.splitlines()[0][:40]}' if cls == 'story' else '')
                    print(f'{kind:<11} {where} [{slug}{loc}] …{near[max(0, m.start() - 110): m.end() + 120]}…')
    print(f'{found} passages to read beside their texts; {len(texts)} texts read')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
