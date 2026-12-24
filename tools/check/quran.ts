// check:quran. The museum shows no text of the Qur'an, not in Arabic and not in translation: a verse is cited by
// its numbers (`{cite:quran 12:21}`) and read at islam.museum, which shows it from a frozen source. This check
// looks for the text in this museum's own records and in the prose files: Arabic words in a row that stand so in
// the Qur'an (four in prose, six in a record), seven English words in a row that stand so in the translation of
// the frozen records, and the signs that frame a verse. It reads a filter of word groups (schema/quran-grams.json), not the text.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Filter, GROUP, IN_A_ROW, arabicWords, englishWords, runsIn } from '../ingest/lib/grams.ts';
import { texts } from './honorifics.ts';
import { ROOT, read, trackedFiles, type Check, type Problem } from './lib.ts';

type Grams = { ar: { n: number; items: number; data: string }; en: { n: number; items: number; data: string } };
let filters: { ar: Filter; en: Filter } | undefined;
function load(): { ar: Filter; en: Filter } {
  if (filters) return filters;
  const g = JSON.parse(readFileSync(join(ROOT, 'schema', 'quran-grams.json'), 'utf8')) as Grams;
  if (g.ar.n !== GROUP.ar || g.en.n !== GROUP.en) throw new Error('schema/quran-grams.json was made with other group sizes; run tools/ingest/quran-grams.ts');
  filters = { ar: new Filter(g.ar.items, new Uint8Array(Buffer.from(g.ar.data, 'base64'))), en: new Filter(g.en.items, new Uint8Array(Buffer.from(g.en.data, 'base64'))) };
  return filters;
}

// The ornate parentheses that frame a verse, the sign of the end of a verse, the sign of a quarter and of a prostration.
const VERSE_SIGNS = /[\ufd3e\ufd3f\u06dd\u06de\u06e9]/;

/** What a text holds of the Qur'an: the runs of words, and a verse sign. */
export function quranIn(text: string, record = false): string[] {
  const f = load();
  const out: string[] = [];
  if (/[\u0621-\u064a]/.test(text)) out.push(...runsIn(arabicWords(text), GROUP.ar, f.ar, record ? IN_A_ROW.record.ar : IN_A_ROW.prose));
  if (/[A-Za-z]/.test(text)) out.push(...runsIn(englishWords(text), GROUP.en, f.en, record ? IN_A_ROW.record.en : IN_A_ROW.prose));
  const sign = VERSE_SIGNS.exec(text);
  if (sign) out.push(`the sign U+${sign[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`);
  return out;
}

export function quranProblems(file: string, text: string): Problem[] {
  const problems: Problem[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i]) continue;
    let parts: string[];
    const record = file.endsWith('.jsonl');
    if (record) {
      const rec = JSON.parse(lines[i]) as { own?: string };
      // A record that islam.museum owns is its text, copied and never edited here; its own validator rules it.
      // (The title of a printed book can hold the words of a verse: "A treatise on the saying …".)
      if (rec.own === 'im') continue;
      parts = [];
      texts(rec, '', parts);
    }
    // In prose, a citation marker and the address of a link are not text for a reader.
    else parts = [lines[i].replace(/\{cite:[^}]*\}/g, ' ').replace(/\]\([^)]*\)/g, '] ')];
    for (const p of parts) {
      for (const run of quranIn(p, record)) {
        problems.push({ file, line: i + 1, message: `words that stand in the Qur'an ("${run.length > 90 ? run.slice(0, 90) + '…' : run}"); the museum shows no verse: cite it with {cite:quran <sura>:<verse>}` });
      }
    }
  }
  return problems;
}

export const quranCheck: Check = {
  name: 'quran',
  about: "no record and no prose file holds text of the Qur'an, in Arabic or in the translation of the frozen records",
  run() {
    const problems: Problem[] = [];
    for (const file of trackedFiles()) {
      const record = (file.startsWith('data/') || file.startsWith('derived/')) && file.endsWith('.jsonl');
      const prose = file.startsWith('content/') && file.endsWith('.md');
      if (record || prose) problems.push(...quranProblems(file, read(file).toString('utf8')));
    }
    return problems;
  },
};
