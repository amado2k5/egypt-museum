// What the statement "notable work" of a person says about one work (Wikidata P800). The source uses it for the book
// that a writer wrote, for the film that an actor played in, for the tower that an engineer planned and for the old
// book that a scholar edited. Only the first of these is "author of".
import type { WdEntity } from './wd.ts';

/** The statements of a work that name a person and make a relation of the work's own record (P921: what it is about). */
const NAMED_IN_THE_WORK = ['P50', 'P57', 'P58', 'P86', 'P161', 'P84', 'P112', 'P88', 'P921'];
const PLAYED = new Set(['film', 'television-series']);

/** Every person that the stored work names, by the property. */
const people = (work: WdEntity | undefined, prop: string): string[] =>
  (work?.c[prop] ?? []).map((v) => typeof v === 'string' ? v : (v as { v?: unknown }).v).filter((v): v is string => typeof v === 'string');

/**
 * The relation from the person `q` to a work that the source calls notable. `author_of` is for a written work whose
 * author the source does not name, or names as this person. `notable_work` says only what the source says. Nothing at
 * all when the work names the person itself, as director, actor, composer or architect: its own relation says more.
 * The composer of a song with no named poet is not its author.
 */
export function notableWork(q: string, work: WdEntity | undefined, cls: string, kind: string | undefined): 'author_of' | 'notable_work' | undefined {
  const written = cls === 'work' && !PLAYED.has(kind ?? '');
  const authors = people(work, 'P50');
  if (written && authors.includes(q)) return 'author_of';
  if (NAMED_IN_THE_WORK.some((p) => people(work, p).includes(q))) return undefined;
  return written && !authors.length ? 'author_of' : 'notable_work';
}
