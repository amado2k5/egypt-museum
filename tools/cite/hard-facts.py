#!/usr/bin/env python3
"""Lists the texts that stay silent about killing or torture while the passage they cite speaks of it.

A citation checker proves that a sentence stands on its page. It does not see what the same passage says and
the text leaves out, and what writers leave out is nearly always the hardest fact (docs/engineering/lessons/
true-to-the-page-is-not-the-whole-page.md). This tool does not judge: most hits are harmless, because the page
speaks of another event. A person or a reviewer reads the list and the pages.

    uv run python tools/cite/hard-facts.py                 every text of content/en
    uv run python tools/cite/hard-facts.py event state     only these classes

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

# What the page says. "The execution of the work" and "a cruciform hall" are not meant.
HARD = re.compile(
    r'massacr|slaughtered|tortured?\b|put to death|\b(?:was|were|been|and) executed\b|behead|crucified|\bslain\b|'
    r'(?:were|was|been|people|persons|men) (?:killed|murdered|hanged|drowned|shot)|burn(?:t|ed) alive|starvation|'
    r'\b\d[\d,]* (?:killed|dead)\b|loss of life|فقتل|قتلوا|عذبوه|صلبوا', re.I)
# What the text would say if it told of it.
SAID = re.compile(
    r"kill|\bdead\b|death|\bdie[sd]?\b|massacr|murder|execut|behead|tortur|slain|starv|crucif|hang|drown|\bshot\b|"
    r"slaughter|cost (?:\w+ ){1,3}lives|lost (?:their|his|her) li|corpse|bodies|victim|wounded|\bfell in\b", re.I)
CITE = re.compile(r'\{cite:([a-z0-9-]+)((?: [vp]\.[^ }"]+)*)(?: "([^"]*)")?\}')
BEFORE, AFTER = 450, 550


def main() -> int:
    ap = argparse.ArgumentParser(description='List texts that are silent about killing while their page speaks of it.')
    ap.add_argument('classes', nargs='*', help='classes of content/en (default: all but objects)')
    ap.add_argument('--index', type=Path, help='the library index (default: $EGYPT_INDEX, then the LaCie)')
    args = ap.parse_args()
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
    for cls in args.classes or CLASSES:
        for file in sorted((ROOT / 'content' / 'en' / cls).glob('*.md')):
            body = file.read_text(encoding='utf-8').split('---', 2)[2]
            for part in re.split(r'\n## ', body) if cls == 'story' else [body]:
                if SAID.search(CITE.sub('', part)):
                    continue
                for slug, loc, hint in CITE.findall(part):
                    text = page(slug, loc)
                    low = text.lower()
                    at = next((i for h in hint.split('|') if len(h) > 3 and (i := low.find(re.sub(r'\s+', ' ', h.lower()))) >= 0), -1)
                    if at < 0:
                        continue
                    near = text[max(0, at - BEFORE): at + AFTER]
                    m = HARD.search(near)
                    if m:
                        found += 1
                        where = f'{cls}/{file.stem}' + (f' # {part.splitlines()[0][:40]}' if cls == 'story' else '')
                        print(f'{where} [{slug}{loc}] …{near[max(0, m.start() - 110): m.end() + 120]}…')
                        break
    print(f'{found} texts to read beside their pages')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
