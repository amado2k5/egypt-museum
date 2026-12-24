// The hieroglyphic signs: one record `sign/<code>` for each sign of the first Unicode block of Egyptian
// hieroglyphs (U+13000 to U+1342F). Output: data/sign/unicode-00.jsonl.
//
//   node tools/ingest/signs.ts [--dry]
//
// Input: $EGYPT_RAW/hieroglyphs/unicode-tables/Unikemet.txt, a data file of the Unicode Character Database
// (Unicode License V3; the harvest manifest records its address). Every value of a record is a value of that
// file: the code (kEH_UniK without the padding zeros), the description (kEH_Desc), the function (kEH_Func), the
// phonetic value (kEH_FVal) and the catalogue numbers. Nothing is added and nothing is guessed.
//
// Not used, and why (docs/engineering/decisions.md):
// - the names of the categories ("Man and his occupations"): a record carries the letter of its category, and the
//   templates read the names from site/lib/hiero/categories.json, which comes from the names list of Unicode;
// - the JSesh sign descriptions: the harvest holds no licence file for them.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tables } from '../../site/lib/hiero/data.ts';
import { writeShards } from './lib/jsonl.ts';
import { harvestMonth, manifestFor } from './lib/manifest.ts';
import { RAW } from './lib/paths.ts';
import { Registry } from './lib/registry.ts';
import { BASIC_FIRST, BASIC_LAST, categoryOrder, codePointLabel, parseUnikemet, shortCode, signRecord, signSlug } from './lib/signs.ts';
import type { Rec } from './lib/types.ts';

const BY = 'ingest/signs';
const LOCAL = 'hieroglyphs/unicode-tables/Unikemet.txt';
const dry = process.argv.includes('--dry');

const manifest = manifestFor([LOCAL]);
const line = manifest.get(LOCAL);
if (!line?.source_url) throw new Error(`The harvest manifest has no line with an address for ${LOCAL}`);
const file = parseUnikemet(readFileSync(join(RAW, LOCAL), 'utf8'));
if (!file.name || !file.date) throw new Error(`${LOCAL}: the header does not name the file and its date`);
const source = { url: line.source_url, at: harvestMonth(manifest.values()), file: file.name, date: file.date };

const registry = Registry.load((rec) => rec.prov.by === BY);
const recs: Rec[] = [];
const missing: string[] = [];
for (let cp = BASIC_FIRST; cp <= BASIC_LAST; cp++) {
  const values = file.signs.get(cp);
  if (!values) { missing.push(codePointLabel(cp)); continue; }
  const code = shortCode(values.kEH_UniK ?? '');
  const id = registry.mint('sign', [signSlug(code)], [`unicode:${cp.toString(16).toUpperCase()}`]);
  recs.push(signRecord(cp, values, id, source));
}
if (missing.length) throw new Error(`Unikemet has no line for ${missing.length} code points of the block: ${missing.slice(0, 8).join(', ')}`);

const has = (k: string) => recs.filter((r) => r.facts?.some((f) => f.k === k)).length;
const glyphs = tables().glyphs;
const noGlyph = recs.filter((r) => !glyphs.has(parseInt(String(r.x!.cp), 16)));
const cats = categoryOrder(recs.map((r) => ({ cat: String(r.x!.cat), cp: parseInt(String(r.x!.cp), 16) })));
const perCat = cats.map((c) => `${c} ${recs.filter((r) => r.x!.cat === c).length}`);
const written = dry ? recs.length : writeShards('sign', 'unicode', recs);
console.log(`signs: ${written} records${dry ? ' (not written)' : ''} from ${file.name} of ${file.date}`);
console.log(`  with a description ${recs.filter((r) => r.desc).length}, with a function ${has('function')}, with a phonetic value ${has('phonetic value')}`);
console.log(`  with no glyph in the font of the site ${noGlyph.length}${noGlyph.length ? ': ' + noGlyph.map((r) => r.label).join(', ') : ''}`);
console.log(`  ${cats.length} categories: ${perCat.join(', ')}`);
