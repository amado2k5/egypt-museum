// Prints the signs that the SVG fallback draws in the test set and in the corpus of royal names, as code points
// in hexadecimal. tools/hiero/outlines.py takes the list:
//   uv run --with fonttools python tools/hiero/outlines.py $(node tools/hiero/fallback-signs.ts)
// A file of Unicode hieroglyphic text can be added: node tools/hiero/fallback-signs.ts more-text.txt
import { readFileSync } from 'node:fs';
import { MdcError, mdcToUnicode } from '../../site/lib/hiero/mdc.ts';
import { fallbackSigns } from '../../site/lib/hiero/render.ts';
import { readCorpus, readTestSet } from '../check/hiero-set.ts';

const texts: string[] = readTestSet().strings.map((s) => s.text);
for (const row of readCorpus()) {
  try {
    texts.push(mdcToUnicode(row.mdc).text);
  } catch (error) {
    if (!(error instanceof MdcError)) throw error;
  }
}
for (const file of process.argv.slice(2)) texts.push(readFileSync(file, 'utf8'));

const signs = new Set<number>();
for (const text of texts) for (const cp of fallbackSigns(text)) signs.add(cp);
console.log([...signs].sort((a, b) => a - b).map((cp) => cp.toString(16).toUpperCase()).join(' '));
