// Does a record of islam.museum name Egypt? The first list of its records about Egypt was made by a search for letters, and
// "مصر" (Egypt) also stands in "مصرفي" (banker), "مصراتة" (the Libyan town), "مصرع" (death) and "مصراع" (half a verse). So the
// bankers of Jakarta and the last emperor of Constantinople came in. Here a word must stand alone. The English words are those
// of the rule on Wikidata (schema/belong.json), the Arabic ones stand beside them.
import type { BelongFile } from './belong.ts';

type Im = Record<string, any>;
/** Parts of a record that say nothing about the thing itself: where a sentence came from, and the names of ages. */
const SILENT = new Set(['provenance', 'sources', 'periods', 'id', 'status', '_strong', 'categories', 'external_ids']);
const MARKS = /[\u064b-\u0652\u0670\u0640\u200e\u200f\u2066-\u2069]/g;

/** The relations that carry a tie over from a record that names Egypt: who took part, the family, the teacher, the author, the subject. */
const CLOSE = new Set(['had_participant', 'participated_in', 'child_of', 'parent_of', 'spouse_of', 'sibling_of', 'student_of', 'teacher_of', 'authored', 'written_by', 'about', 'part_of', 'occurred_at', 'commissioned', 'commissioned_by']);

function* strings(v: unknown): Generator<string> {
  if (typeof v === 'string') yield v.replace(MARKS, '');
  else if (Array.isArray(v)) for (const x of v) yield* strings(x);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!SILENT.has(k)) yield* strings(x);
}

export function egyptReader(f: Pick<BelongFile, 'words' | 'words_ar' | 'places_im'>): (r: Im) => string | undefined {
  // islam.museum writes "a mamluk of Malik-shah" too: the word alone is a slave soldier of any country, and only the state is of Egypt.
  const words = f.words.filter((w) => !/^mam(?:lu|el)/.test(w));
  const en = new RegExp(`\\b(?:${words.join('|')}|al-Misr\\w*|Misr|(?:bahri|burji|circassian) mamluks?|mamluk (?:sultan|state|egypt|cairo|period|era|age|dynasty|rule|army|empire|kingdom)\\w*)\\b`, 'iu');
  // An Arabic word with the letters that Arabic writes together with it: "and", "in", "to", "the".
  const ar = new RegExp(`(?<![\\u0621-\\u064a])[وف]?[بلك]?(?:ال|لل)?(?:${f.words_ar.join('|')})(?![\\u0621-\\u064a])`, 'u');
  const places = new Set(f.places_im);
  return (r) => {
    for (const s of strings(r)) {
      if (places.has(s)) return s;
      const m = /^[a-z]+\/[a-z0-9-]+$/.test(s) ? undefined : en.exec(s) ?? ar.exec(s);
      if (m) return m[0];
    }
    return undefined;
  };
}

/**
 * The records that stay: those that name Egypt themselves, those on a list made by hand (`kept`: schema/im-more.json, with the
 * reason of each), and those one close step from a record that names Egypt (an event of an Egyptian's life, the son of a sultan).
 */
export function aboutEgypt(records: Im[], names: (r: Im) => string | undefined, kept: Set<string>, out: Set<string>): Set<string> {
  const own = new Set(records.filter((r) => !out.has(r.id) && names(r)).map((r) => r.id as string));
  const stay = new Set([...own, ...kept]);
  for (const r of records) {
    for (const x of r.relations ?? []) {
      if (!CLOSE.has(x?.type) || typeof x.target !== 'string') continue;
      if (own.has(r.id) && !out.has(x.target)) stay.add(x.target);
      if (own.has(x.target) && !out.has(r.id)) stay.add(r.id);
    }
  }
  return stay;
}
