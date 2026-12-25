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
    uv run python tools/cite/hard-facts.py --deep person   finer kinds, more words, a wider passage and the next page
    uv run python tools/cite/hard-facts.py --deep --web <folder> person   the cited web pages too, as tools/cite/fetch-cited.py saved them

The first form stays silent when the text speaks of any killing at all. A text that tells how a king was murdered can
still leave out the people whom he murdered, so --deep asks for each kind by itself: torture, captives, massacre,
murder, execution, violence against women. Use it before a review of new texts.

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
# For --deep. Here the text must speak of the same kind of deed, and not only of a death.
DEEP = {
    'torture': (
        r'tortur|bastinad|\bflogg|scourg|\bbeating\b|\bbeaten with|double rod|smiting their|\bblinded\b|gouged|put out (?:his|their) eyes|mutilat|'
        r'castrat|impal|on the rack|thumb-?screw|عذب|عوقب|المعاصير|سمل|كحل|وسطه|توسيط|سمره|سمروا|قطع (?:يده|أيديهم|لسانه)',
        r'tortur|\bbeat|flogg|whip|scourg|blind|mutilat|castrat|eunuch|impal|nailed|cut (?:in two|off|out)|cut-off|\brod\b'),
    'captives': (
        r'captives?\b|captivity|\bslaves?\b|slavery|enslav|slave-|forced labou?r|corv[ée]e|sold into|carried (?:off|away) (?:the )?(?:women|inhabitants|people|children|wives)|'
        r'السخرة|سخر|سبايا|سبى|فسبى|\bسبي|الأسرى|أسارى',
        r'captive|slave|enslav|forced (?:labour|to work|to dig|work)|corv[ée]e|prisoner|carried off|deport|had to (?:work|dig)'),
    'massacre': (
        r'massacr|slaughter|put to the sword|neither age nor sex|butcher(?:ed|y)|exterminat|razed|whole (?:population|garrison)|'
        r'thousands? (?:were |was )?(?:killed|slain|perished)|\d[\d,]+ (?:were )?(?:killed|slain|dead|perished)|مقتلة|مذبحة|ذبحوا|قتل(?:وا)? منهم|خلق كثير|بذلوا السيف|وضع السيف',
        r'massacr|slaughter|butcher|put to the sword|(?:kill|murder|died|dead|lost their lives|cost the lives)\w*\b.{0,40}(?:\d|many|all|thousand|hundred|people|men|soldiers|both sides)|'
        r'(?:\d|many|all|thousands?|hundreds?|people|men|soldiers) .{0,40}(?:kill|murder|died|dead|perish)'),
    'murder': (
        r'poison|strangl|assassin|murder|smother|stabbed|خنق|مسموم|بالسم|سقاه|اغتيل|اغتال',
        r'poison|strangl|assassin|murder|smother|stab|\bkill'),
    'execution': (
        r'behead|decapitat|crucif|\bhanged\b|\bexecuted\b|put to death|impaled|death sentence|sentenced to death|صلب|ضرب عنق|ضربت عنق|شنق|فقتله|أمر بقتل',
        r'behead|crucif|hanged|execut|put to death|impal|sentenced|had .{0,40}killed|cut-off|\bkill'),
    'women': (
        r'\brape|\braped|violat(?:ed|ing) (?:the )?(?:women|wives|virgins|nuns|girls)|ravish|dishonou?r|women of respectab|outrages? (?:on|upon)|فضح|هتك|الحريم',
        r'\brape|violat|women|girls|nuns|harem'),
    'plunder': (
        KINDS['plunder'][0] + r'|robbed|extort|\bspoil(?:s|ed)\b|burn(?:t|ed) (?:the |down )?(?:town|city|village|library|church|houses|crops)|أحرق|صادر|مصادرة',
        KINDS['plunder'][1] + r'|extort|robber|took (?:all|the money|their)|carried off|seiz|confiscat|forced .{0,30}(?:pay|money)'),
    'persecution': (
        KINDS['persecution'][0] + r'|fanatic|forcibly|by force to|deport|apostat|\bheretic|\briot',
        KINDS['persecution'][1] + r'|deport|forced|heretic|riot|attack|hatred|closed (?:the )?(?:church|synagog|temple)'),
    'hunger': (
        r'\bfamine|starv|\bplague\b|pestilence|epidemic|cholera|ate (?:dogs|cats|human)|الغلاء|الطاعون|الوباء|المجاعة',
        r'famine|starv|hung(?:er|ry)|plague|epidemic|cholera|disease|bread'),
}
DEEP = {kind: (re.compile(page, re.I), re.compile(text, re.I)) for kind, (page, text) in DEEP.items()}
KINDS = {kind: (re.compile(page, re.I), re.compile(text, re.I)) for kind, (page, text) in KINDS.items()}
CITE = re.compile(r'\{cite:([a-z0-9-]+)((?: [vp]\.[^ }"]+)*)(?: "([^"]*)")?\}')
BEFORE, AFTER = 450, 550
DEEP_BEFORE, DEEP_AFTER = 900, 1100
WEB_HEAD = 12000


def main() -> int:
    ap = argparse.ArgumentParser(description='List texts that are silent about a hard fact while their page speaks of it.')
    ap.add_argument('classes', nargs='*', help='classes of content/en, or files (default: all classes but objects)')
    ap.add_argument('--index', type=Path, help='the library index (default: $EGYPT_INDEX, then the LaCie)')
    ap.add_argument('--kind', choices=list(KINDS), help='only this kind (default: all four)')
    ap.add_argument('--deep', action='store_true', help='finer kinds, more words, a wider passage and the next page')
    ap.add_argument('--web', type=Path, help='read the web pages that tools/cite/fetch-cited.py saved in this folder, and no books')
    args = ap.parse_args()
    if args.web and not any(args.web.glob('*.txt')):
        ap.error(f'no saved page in {args.web}: run tools/cite/fetch-cited.py first')
    texts: list[Path] = []
    for name in args.classes or CLASSES:
        files = [ROOT / name] if name.endswith('.md') else sorted((ROOT / 'content' / 'en' / name).glob('*.md'))
        # A name that leads to no text must stop the tool: "0 passages" would look like a clean list.
        if not files or not files[0].is_file():
            ap.error(f'no text at {name}: give a class of content/en or a path such as content/en/person/apion.md')
        texts += files
    table = DEEP if args.deep else KINDS
    before, after = (DEEP_BEFORE, DEEP_AFTER) if args.deep else (BEFORE, AFTER)
    if args.kind and args.kind not in table:
        ap.error(f'--kind {args.kind} is no kind of --deep: {", ".join(table)}')
    kinds = [args.kind] if args.kind else list(table)
    sources, db = citelib.load_sources(), citelib.open_index(args.index)
    pages: dict[tuple[str, str], str] = {}

    def following(loc: str) -> str:
        return re.sub(r'p\.(\d+)', lambda m: f'p.{int(m.group(1)) + 1}', loc)

    def page(slug: str, loc: str) -> str:
        if (slug, loc) not in pages:
            text = ''
            if args.web:
                saved = args.web / f'{slug}.txt'
                pages[slug, loc] = re.sub(r'\s+', ' ', saved.read_text(encoding='utf-8')) if saved.is_file() and not loc else ''
                return pages[slug, loc]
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
            open_kinds = [kind for kind in kinds if not table[kind][1].search(said)]
            for slug, loc, hint in CITE.findall(part) if open_kinds else []:
                text = page(slug, loc)
                low = text.lower()
                at = next((i for h in hint.split('|') if len(h) > 3 and (i := low.find(re.sub(r'\s+', ' ', h.lower()))) >= 0), -1)
                if at < 0 and not args.web:
                    continue
                # A web page is cited as a whole. The words of the hint lead to the passage; without them the page is read from its head.
                near = text[max(0, at - before): at + after] if at >= 0 else text[:WEB_HEAD]
                # A sentence that runs on, or the next sentence of the same story, stands on the next page.
                if args.deep and not args.web and at + after > len(text):
                    near += ' ⟶ ' + page(slug, following(loc))[:at + after - len(text)]
                for kind in list(open_kinds):
                    m = table[kind][0].search(near)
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
