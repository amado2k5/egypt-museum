// Makes schema/quran-grams.json: the filter of word groups of the Qur'an for the check `quran`
// (tools/ingest/lib/grams.ts says why a filter). The source is islam.museum's frozen verse records
// (data/passage/quran-<sura>-<verse>.yaml on its main branch): the Tanzil text without vowel marks
// (`text_search`) and the English translation that each record holds (Pickthall, public domain).
// The text itself is not written anywhere in this repository.
//
//   IM_REPO=/path/to/islam-museum node tools/ingest/quran-grams.ts
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Filter, GROUP, arabicWords, englishWords, groups } from './lib/grams.ts';
import { ROOT } from './lib/paths.ts';

const IM = process.env.IM_REPO ?? '/Users/ahmedabdelaal/islam-museum';
const REF = 'origin/main';
const suras = (JSON.parse(readFileSync(join(ROOT, 'schema', 'quran-suras.json'), 'utf8')) as { suras: { n: number; verses: number }[] }).suras;
const names: string[] = [];
for (const s of suras) for (let v = 1; v <= s.verses; v++) names.push(`${REF}:data/passage/quran-${s.n}-${v}.yaml`);
const blobs = execFileSync('git', ['-C', IM, 'cat-file', '--batch'], { input: names.join('\n') + '\n', maxBuffer: 1 << 30 });

const ar: string[][] = suras.map(() => []), en: string[][] = suras.map(() => []);
let at = 0, i = 0;
for (const s of suras) {
  for (let v = 1; v <= s.verses; v++, i++) {
    const nl = blobs.indexOf(10, at);
    const head = blobs.subarray(at, nl).toString('utf8').split(' ');
    if (head[1] !== 'blob') throw new Error(`islam.museum has no ${names[i]}`);
    const size = Number(head[2]);
    const text = blobs.subarray(nl + 1, nl + 1 + size).toString('utf8');
    at = nl + 1 + size + 1;
    const a = /^text_search: "((?:[^"\\]|\\.)*)"/m.exec(text);
    const e = /^ {2}en: \{ text: "((?:[^"\\]|\\.)*)"/m.exec(text);
    if (!a || !e) throw new Error(`${names[i]}: the Arabic text or the English translation was not found`);
    ar[s.n - 1].push(...arabicWords(JSON.parse(`"${a[1]}"`)));
    en[s.n - 1].push(...englishWords(JSON.parse(`"${e[1]}"`)));
  }
}
const make = (lists: string[][], n: number) => {
  const all = new Set<string>();
  for (const words of lists) for (const g of groups(words, n)) all.add(g);
  const f = new Filter(all.size);
  for (const g of all) f.add(g);
  return { n, items: all.size, data: Buffer.from(f.bits).toString('base64') };
};
const out = {
  note: "Made by tools/ingest/quran-grams.ts. A filter of word groups, not a text: see tools/ingest/lib/grams.ts.",
  from: 'https://islam.museum (the Tanzil text v1.1 and the translation of M. Pickthall, as its verse records hold them)',
  commit: execFileSync('git', ['-C', IM, 'rev-parse', '--short=11', REF], { encoding: 'utf8' }).trim(),
  verses: names.length,
  ar: make(ar, GROUP.ar),
  en: make(en, GROUP.en),
};
writeFileSync(join(ROOT, 'schema', 'quran-grams.json'), JSON.stringify(out) + '\n');
console.log(`${names.length} verses; Arabic: ${ar.reduce((a, w) => a + w.length, 0)} words, ${out.ar.items} groups of ${GROUP.ar}; English: ${en.reduce((a, w) => a + w.length, 0)} words, ${out.en.items} groups of ${GROUP.en}`);
