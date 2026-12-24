// The links that the check `doclinks` tests: a link in running text, and not an example between backticks.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linksOfLine } from '../tools/check/doclinks.ts';

test('a link in the text of a document is tested', () => {
  assert.deepEqual(linksOfLine('See [the maps](07-maps.md) and [search](11-search.md#the-check "title").'), ['07-maps.md', '11-search.md#the-check']);
});

test('a link between backticks is an example and is not tested', () => {
  assert.deepEqual(linksOfLine('Write `[Saladin](/person/saladin/)` for a link.'), []);
  // A real link beside an example is still tested.
  assert.deepEqual(linksOfLine('`[a](/x/)` and [b](decisions.md)'), ['decisions.md']);
});
