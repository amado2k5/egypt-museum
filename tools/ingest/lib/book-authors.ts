// Who wrote the books of the library: schema/book-authors.json, a list that was read row by row. A library catalogue writes one author in
// five ways ("Budge, E.A.Wallis", "Budge, E. A. Wallis (Ernest Alfred Wallis), Sir, 1857-1934"), and it also calls editors and translators
// authors, so a rule by name would be wrong in both directions.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.ts';

export type BookAuthors = { about: string; books: Record<string, string[]> };
export const bookAuthors = (): BookAuthors => JSON.parse(readFileSync(join(ROOT, 'schema', 'book-authors.json'), 'utf8')) as BookAuthors;

let table: Map<string, string[]> | undefined;
/** The person id with the ids of the books, sorted. */
export function booksByAuthor(): Map<string, string[]> {
  return table ??= new Map(Object.entries(bookAuthors().books).map(([who, books]) => [`person/${who}`, books.map((b) => `source/${b}`).sort()]));
}

/** Puts `author_of` for each book of the list on the record of a person, in place. A row of an earlier list goes. */
export function linkBooks(rec: Record<string, unknown>, books: Map<string, string[]> = booksByAuthor()): void {
  const id = String(rec.id ?? '');
  if (!id.startsWith('person/')) return;
  const rel = Array.isArray(rec.rel) ? (rec.rel as [string, string, Record<string, unknown>?][]) : [];
  const kept = rel.filter((e) => !(e[0] === 'author_of' && e[2]?.by === 'library'));
  const add = (books.get(id) ?? []).filter((b) => !kept.some((e) => e[0] === 'author_of' && e[1] === b));
  if (!add.length && kept.length === rel.length) return;
  const next = [...kept, ...add.map((b) => ['author_of', b, { by: 'library' }] as [string, string, Record<string, unknown>])];
  if (next.length) rec.rel = next; else delete rec.rel;
}
