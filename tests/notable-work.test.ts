// "Notable work" of a person at Wikidata: author of a book, but not of a film or of a book by someone else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { notableWork } from '../tools/ingest/lib/notable.ts';
import type { WdEntity } from '../tools/ingest/lib/wd.ts';

const work = (c: Record<string, unknown[]>): WdEntity => ({ q: 'Q1', en: 'x', sl: {}, nsl: 0, c });

test('a writer is the author of a book, also where the source names no author', () => {
  assert.equal(notableWork('Q9', work({ P50: ['Q9'] }), 'work', 'literary-work'), 'author_of');
  assert.equal(notableWork('Q9', work({ P50: ['Q8', { v: 'Q9', q: {} }] }), 'work', 'literary-work'), 'author_of');
  assert.equal(notableWork('Q9', undefined, 'work', 'literary-work'), 'author_of');
});

test('the editor of an old book is not its author', () => {
  assert.equal(notableWork('Q9', work({ P50: ['Q8'] }), 'work', 'literary-work'), 'notable_work');
});

test('an actress is not the author of a film', () => {
  assert.equal(notableWork('Q9', work({ P57: ['Q8'], P161: ['Q7'] }), 'work', 'film'), 'notable_work');
  assert.equal(notableWork('Q9', undefined, 'work', 'television-series'), 'notable_work');
});

test('where the film, the tower or the stela names the person itself, there is no second relation', () => {
  assert.equal(notableWork('Q9', work({ P161: ['Q7', 'Q9'] }), 'work', 'film'), undefined);
  assert.equal(notableWork('Q9', work({ P84: ['Q9'] }), 'monument', 'tower'), undefined);
  assert.equal(notableWork('Q9', work({ P88: ['Q9'] }), 'object', 'stela'), undefined);
  assert.equal(notableWork('Q9', work({ P86: ['Q9'] }), 'work', 'music'), undefined);
  assert.equal(notableWork('Q9', work({ P921: ['Q9'] }), 'work', 'inscription'), undefined);
});

test('a painting has a painter and no author', () => {
  assert.equal(notableWork('Q9', work({}), 'object', 'painting'), 'notable_work');
});
