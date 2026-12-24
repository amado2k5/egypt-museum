// The guard of people who may be living. The line under a name comes from Wikidata, where anyone can write it. The last review
// of 24 December 2026 found a football player called "Assassin", a man called "Egyptian torturer" on no other source, and people whose
// faith or sexuality was their headline. Some of these lines can put a person in danger. So the museum does not look for bad words:
// it prints only what it knows to be plain.
//
// 1. The line of a person who may be living is printed only when every word in it stands in `words` of schema/living.json. These are the words that a
//    reader has read and found plain: countries, work, offices, sport. Otherwise the line is made from the occupations of the record.
// 2. An occupation or a genre is written only when it stands in `occupations` or `genres`.
// 3. A tie to a movement whose members can be prosecuted or harmed is not written, as a relation (`movements`) or as the words of a
//    fact (`movement_names`). An office of the state that the person held stays.
// 4. A record that says nothing but a charge or a private matter is left out as a whole (schema/wikidata-types.json, `out`).
//
// A person may be living when the record gives no death, and gives a birth in 1915 or later or no birth at all, with nothing that
// speaks of an older time. The records of islam.museum are not touched: that museum writes its lines itself.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.ts';

type Fact = { k: string; v: unknown };
type Person = { id: string; desc?: string; start?: { y?: number }; end?: unknown; facts?: Fact[]; rel?: [string, string, ...unknown[]][]; prov?: { by?: string } };
type Living = { born_from: number; words: string[]; occupations: string[]; genres: string[]; movements: string[]; movement_names: string[]; lines: Record<string, string> };

const table = JSON.parse(readFileSync(join(ROOT, 'schema', 'living.json'), 'utf8')) as Living;
const WORDS = new Set(table.words);
const OCCUPATIONS = new Set(table.occupations);
const GENRES = new Set(table.genres);
const MOVEMENTS = new Set(table.movements);
const MOVEMENT_NAMES = new Set(table.movement_names);
const { chapters } = JSON.parse(readFileSync(join(ROOT, 'schema', 'periods.json'), 'utf8')) as { chapters: { id: string; end?: number | null }[] };
/** The chapters that were over before anybody who lives now was born. */
const OVER = new Set(chapters.filter((c) => typeof c.end === 'number' && c.end < 1900).map((c) => c.id));

/** Words that speak of a time long ago, in a record without a year of birth. */
const LONG_AGO = /(?<![\p{L}\d])(?:ancient|pharaohs?|(?:pre|proto)-?dynastic|dynast\p{L}*|nomarch|viziers?|w[aā]li|prophet|messiah-like|saint|martyr|anchorite|century|BCE|CE|AD ?\d+|Ottoman|Mamluk|Fatimid|Abbasid|Umayyad|Ayyubid|Tulunid|Alid|Timurid|Ptolem\p{L}*|Seleucid|Achaemenid|Kushite|Hittite|Mitanni|Macedon\p{L}*|Neoplatonist|mythology|Khediva?|eparch|Muhammad|satrap|kings?|consort|High Priest|Sultan|Theophilus|Cyrene|Libu|Hagar)(?![\p{L}\d])/iu;
const OLD_YEAR = /\b(?:1[0-8]\d\d|[1-9]\d\d)\b/;
const wordsOf = (s: string): string[] => s.toLowerCase().match(/[\p{L}][\p{L}\p{N}_'’-]*/gu) ?? [];

export function mayBeLiving(r: Person): boolean {
  if (!r.id.startsWith('person/') || r.prov?.by !== 'ingest/wikidata' || r.end) return false;
  const y = r.start?.y;
  if (y !== undefined) return y >= table.born_from;
  const chapters = (r.rel ?? []).filter((x) => x[0] === 'in_period').map((x) => x[1]);
  if (chapters.length && chapters.every((c) => OVER.has(c))) return false;
  const said = [r.desc ?? '', ...(r.facts ?? []).filter((f) => ['occupation', 'title', 'office'].includes(f.k)).map((f) => String(f.v))].join(' ');
  return !LONG_AGO.test(said) && !OLD_YEAR.test(r.desc ?? '');
}

/** True when a reader has read every word of the line and found it plain. */
export const plainLine = (line: string): boolean => line.length <= 100 && wordsOf(line).every((w) => WORDS.has(w));

/** "Actor, singer and poet": at most three occupations, in the order of the record. */
export function lineOfWork(occupations: string[]): string | undefined {
  const seen = [...new Set(occupations)].slice(0, 3);
  if (!seen.length) return undefined;
  const text = seen.length === 1 ? seen[0]! : `${seen.slice(0, -1).join(', ')} and ${seen.at(-1)}`;
  return text[0]!.toUpperCase() + text.slice(1);
}

/** The ties of a person who may be living that are not written: the relation or the fact, as words. The data check asks the same. */
export function forbiddenTies(r: Person): string[] {
  if (!mayBeLiving(r)) return [];
  return [...(r.rel ?? []).filter((x) => MOVEMENTS.has(x[1])).map((x) => `${x[0]} ${x[1]}`),
    ...(r.facts ?? []).filter((f) => MOVEMENT_NAMES.has(String(f.v))).map((f) => `${f.k}: ${String(f.v)}`)];
}

/** Applies the four rules above to a record, in place. */
export function guardLiving(rec: Record<string, unknown>): void {
  const r = rec as unknown as Person;
  if (typeof r.id !== 'string' || !mayBeLiving(r)) return;
  if (r.facts) r.facts = r.facts.filter((f) => (f.k !== 'occupation' || OCCUPATIONS.has(String(f.v))) && (f.k !== 'genre' || GENRES.has(String(f.v))) && !MOVEMENT_NAMES.has(String(f.v)));
  if (r.rel) r.rel = r.rel.filter((x) => !MOVEMENTS.has(x[1]));
  if (table.lines[r.id]) { r.desc = table.lines[r.id]; return; }
  if (r.desc !== undefined && !plainLine(r.desc)) {
    const line = lineOfWork((r.facts ?? []).filter((f) => f.k === 'occupation').map((f) => String(f.v)));
    if (line) r.desc = line; else delete r.desc;
  }
  if (r.facts && !r.facts.length) delete r.facts;
  if (r.rel && !r.rel.length) delete r.rel;
}
