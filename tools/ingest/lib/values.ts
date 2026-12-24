// The occupations, offices and titles of people (schema/values.json, decision D260). Wikidata links such a statement to any item:
// "position held: onychomycosis" (a nail disease) on King Menkaure, "occupation: holocaust denier" on a politician. So the museum
// prints only a value that a reader has read and found to be an occupation, an office or a title. A value that no list holds stops
// the ingest: it is read first, and then it is added to `known`, `out` or `as`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.ts';

export type ValueKind = 'occupation' | 'office' | 'title';
type Lists = { known: string[]; out: Record<string, string>; as: Record<string, string> };
export type Values = Record<ValueKind, Lists>;
export const VALUE_KINDS: ValueKind[] = ['occupation', 'office', 'title'];
export const isValueKind = (k: string): k is ValueKind => (VALUE_KINDS as string[]).includes(k);

/**
 * A genre says what form a work has: a comedy, a novel, a tale. "LGBTQ-related film" and "pornographic film" say what the work
 * shows, or judge it, and the source gives no reason. They are not printed as the genre of a film or of a person.
 */
export const isNoGenre = (value: string): boolean => /^(?:LGBTQ?|gay|lesbian|transgender|erotic)\b|\bpornograph/i.test(value);

export function valuesFile(): Values {
  return JSON.parse(readFileSync(join(ROOT, 'schema', 'values.json'), 'utf8')) as Values;
}

export function valueReader(values: Values) {
  const known = new Map(VALUE_KINDS.map((k) => [k, new Set(values[k].known)]));
  const unread = new Map<string, string>();
  return {
    /** The words to print, or nothing when the value is no occupation, office or title. */
    read(kind: ValueKind, raw: string, id: string): string | undefined {
      // Labels of the source hold double spaces and marks that nobody sees.
      const value = raw.normalize('NFC').replace(/[\u200b-\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim();
      if (values[kind].out[value] !== undefined) return undefined;
      const v = values[kind].as[value] ?? value;
      if (known.get(kind)!.has(v)) return v;
      unread.set(`${kind} "${value}"`, id);
      return undefined;
    },
    /** Stops the run when a value stands in no list. */
    done(): void {
      if (!unread.size) return;
      throw new Error(`schema/values.json does not know ${unread.size} value(s). Read each and add it to "known", "out" or "as":\n${[...unread].map(([v, id]) => `  ${v} on ${id}`).join('\n')}`);
    },
  };
}

/** The problems of a finished record, for the check: a value that is not on the list of known values. */
export function valueProblems(facts: { k: string; v: unknown }[], known: Map<ValueKind, Set<string>>): string[] {
  return facts.filter((f) => isValueKind(f.k) && !known.get(f.k)!.has(String(f.v))).map((f) => `the ${f.k} "${f.v}" is not on the list of values that were read (schema/values.json)`);
}

/**
 * True for a record whose website is the medium of a political party or of a political or religious movement. The museum tells about
 * them in its own words and from books; it sends nobody to what they write about themselves.
 */
export const ownMedium = (cls: string, kind: string): boolean => cls === 'group' && (kind === 'political-party' || kind === 'movement');

/**
 * The language and the type of a name that the source calls native. Nobody wrote Egyptian in Latin letters: for a king or
 * a god such a name is a spelling of another language ("Neb-Jeperu-Ra" is the Spanish one, "Sacmis" the Latin one), and
 * the page must not show it as his Egyptian name. For a subject it is the transliteration ("r n km.t", the word for the
 * Egyptian language).
 */
export function nativeName(cls: string, text: string, lang: string): { lang: string; type: 'native' | 'variant' } {
  if (lang !== 'egy' || !/\p{Script=Latin}/u.test(text)) return { lang, type: 'native' };
  return cls === 'person' || cls === 'deity' ? { lang: 'und-Latn', type: 'variant' } : { lang: 'egy-Latn', type: 'native' };
}

/**
 * True for a name of a person that is the title of an article about a part of the life: "سيرة ويني الذاتية" (the
 * autobiography of Weni), "مقتل مروة الشربيني" (the killing of Marwa El-Sherbini). The first Arabic name stands large on the
 * page. "حياة" (life) is no such word: it is a name of women.
 */
export const titleOfALife = (name: string): boolean => /^(?:سيرة|اغتيال|إغتيال|مقتل|وفاة|أعمال|مؤلفات|مذكرات|جنازة|محاكمة|واقعة|حادثة|قضية|حرب)\s|^(?:death|killing|murder|assassination|autobiography|trial) of /iu.test(name.trim());
