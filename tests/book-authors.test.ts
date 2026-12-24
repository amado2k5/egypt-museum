import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookAuthors, linkBooks } from '../tools/ingest/lib/book-authors.ts';
import { allRecords } from '../tools/ingest/lib/jsonl.ts';

const books = new Map([['person/a', ['source/x', 'source/y']]]);

test('a person gets a relation to each book, after the relations of the source', () => {
  const r: Record<string, unknown> = { id: 'person/a', rel: [['born_in', 'place/p', { s: 0 }]] };
  linkBooks(r, books);
  assert.deepEqual(r.rel, [['born_in', 'place/p', { s: 0 }], ['author_of', 'source/x', { by: 'library' }], ['author_of', 'source/y', { by: 'library' }]]);
  const once = JSON.stringify(r);
  linkBooks(r, books);
  assert.equal(JSON.stringify(r), once, 'a second run changes nothing');
});

test('a relation that the source itself states is not written twice, and a row that left the list goes', () => {
  const r: Record<string, unknown> = { id: 'person/a', rel: [['author_of', 'source/x', { s: 0 }], ['author_of', 'source/old', { by: 'library' }]] };
  linkBooks(r, books);
  assert.deepEqual(r.rel, [['author_of', 'source/x', { s: 0 }], ['author_of', 'source/y', { by: 'library' }]]);
  const gone: Record<string, unknown> = { id: 'person/b', rel: [['author_of', 'source/old', { by: 'library' }]] };
  linkBooks(gone, books);
  assert.equal('rel' in gone, false);
});

test('only people write books', () => {
  const r: Record<string, unknown> = { id: 'group/a' };
  linkBooks(r, new Map([['group/a', ['source/x']]]));
  assert.equal('rel' in r, false);
});

test('every person and every book of the list is a record, and the records have the relations', () => {
  const list = bookAuthors().books;
  const people = new Map<string, Set<string>>(), sources = new Set<string>();
  for (const r of allRecords()) {
    if (r.id.startsWith('source/')) sources.add(r.id);
    if (r.id.startsWith('person/') && list[r.id.slice(7)]) people.set(r.id.slice(7), new Set((r.rel ?? []).filter((e) => e[0] === 'author_of').map((e) => e[1])));
  }
  for (const [who, ids] of Object.entries(list)) {
    assert.ok(people.has(who), `schema/book-authors.json: person/${who} is no record`);
    for (const b of ids) {
      assert.ok(sources.has(`source/${b}`), `schema/book-authors.json: source/${b} is no record`);
      assert.ok(people.get(who)!.has(`source/${b}`), `person/${who} does not link to source/${b}: run node tools/ingest/retidy.ts`);
    }
  }
});
