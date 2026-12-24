// Counts how often each sign occurs in the royal names of tests/fixtures/hiero/wikipedia-royal-names.jsonl and
// writes tools/fonts/hiero-common.json. tools/fonts/subset-hiero.py puts the most frequent signs into one font
// file, so that a typical royal name needs one download.   Use: node tools/hiero/sign-frequency.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MdcError, mdcToUnicode } from '../../site/lib/hiero/mdc.ts';
import { signsIn } from '../../site/lib/hiero/render.ts';

const ROOT = resolve(import.meta.dirname, '..', '..');
const rows = readFileSync(resolve(ROOT, 'tests/fixtures/hiero/wikipedia-royal-names.jsonl'), 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as { mdc: string });

const names = new Map<number, number>(); // sign -> the number of names that use it
let parsed = 0;
for (const row of rows) {
  let text: string;
  try {
    text = mdcToUnicode(row.mdc).text;
  } catch (error) {
    if (error instanceof MdcError) continue;
    throw error;
  }
  parsed++;
  for (const cp of signsIn(text)) names.set(cp, (names.get(cp) ?? 0) + 1);
}
const counts = [...names].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
const out = {
  about: 'Made by tools/hiero/sign-frequency.ts. The number of royal names that use each sign.',
  source: 'tests/fixtures/hiero/wikipedia-royal-names.jsonl (English Wikipedia, CC BY-SA 4.0)',
  names: parsed,
  signs: counts.map(([cp, n]) => [cp.toString(16).toUpperCase(), n]),
};
const text = JSON.stringify(out).replace(/\],\[/g, '],\n[').replace('"signs":[', '"signs":[\n');
writeFileSync(resolve(ROOT, 'tools/fonts/hiero-common.json'), text + '\n');
console.log(`${parsed} of ${rows.length} names parsed; ${counts.length} different signs`);
let seen = 0;
const total = counts.reduce((sum, [, n]) => sum + n, 0);
for (const [i, [, n]] of counts.entries()) {
  seen += n;
  if ([49, 99, 149, 199, 249, 299].includes(i)) console.log(`  the ${i + 1} most frequent signs cover ${((100 * seen) / total).toFixed(1)}% of uses`);
}
