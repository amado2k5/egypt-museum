#!/usr/bin/env python3
"""Writes schema/quran-suras.json: the number, the name and the count of verses of each sura.

The museum prints no text of the Qur'an. A story or a chapter cites a verse by its numbers, and the page links
to the reader of islam.museum. This table lets the build refuse a citation of a verse that does not exist. The
figures are read from the 114 sura records of islam.museum (data/passage/quran-<n>.yaml on its main branch,
made from Tanzil v1.1), never typed.

    python3 -I tools/ingest/quran-suras.py [path of a clone of islam.museum]

The clone is only read (git show); nothing in it is changed.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
clone = sys.argv[1] if len(sys.argv) > 1 else '/Users/ahmedabdelaal/islam-museum'
ref = 'origin/main'
commit = subprocess.run(['git', '-C', clone, 'rev-parse', ref], capture_output=True, text=True, check=True).stdout.strip()
suras = []
for n in range(1, 115):
    text = subprocess.run(['git', '-C', clone, 'show', f'{ref}:data/passage/quran-{n}.yaml'], capture_output=True, text=True, check=True).stdout
    label = re.search(r'^label:\s*\{\s*en:\s*"Sura (\d+): ([^"]+)"', text, re.M)
    verses = re.search(r'en:\s*"Sura (\d+) of the Qur\'an, [^"]*?, has (\d+) verses\."', text)
    sura = re.search(r'^sura:\s*(\d+)\s*$', text, re.M)
    if not label or not verses or not sura or not (int(label.group(1)) == int(verses.group(1)) == int(sura.group(1)) == n):
        sys.exit(f'quran-{n}.yaml: the record does not have the expected form')
    suras.append({'n': n, 'name': label.group(2), 'verses': int(verses.group(2))})
total = sum(s['verses'] for s in suras)
out = {
    'about': 'The suras of the Qur\'an: number, name and count of verses. Read from the sura records of islam.museum '
             f'(data/passage/quran-<n>.yaml, commit {commit[:12]}, made from Tanzil v1.1) by tools/ingest/quran-suras.py. '
             'The museum prints no verse; this table only checks the numbers of a citation.',
    'reader': 'https://islam.museum/en/words/quran/{sura}/#v{verse}',
    'verses': total,
    'suras': suras,
}
lines = ['{', f' "about": {json.dumps(out["about"], ensure_ascii=False)},', f' "reader": {json.dumps(out["reader"])},', f' "verses": {total},', ' "suras": [']
lines += ['  ' + json.dumps(s, ensure_ascii=False) + (',' if i < 113 else '') for i, s in enumerate(suras)]
lines += [' ]', '}']
(ROOT / 'schema' / 'quran-suras.json').write_text('\n'.join(lines) + '\n', encoding='utf-8')
print(f'{len(suras)} suras, {total} verses, from {commit[:12]}')
