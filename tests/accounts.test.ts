// An account of a record without its record, and the present ids in the texts.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { withFormerHits } from '../site/lib/store.ts';
import { accounts, accountsWithoutRecord, linksToNoRecord, textlinks } from '../tools/check/accounts.ts';
import { ROOT } from '../tools/check/lib.ts';
import { presentAccount, withPresentIds } from '../tools/ingest/content-ids.ts';

const heir = new Map([['person/old-name', 'person/new-name']]);

test('an account with no record is a problem, and a former id says where the record is now', () => {
  const ids = new Set(['person/new-name', 'deity/one']);
  const got = accountsWithoutRecord(['content/en/person/new-name.md', 'content/en/deity/one.cites.json', 'content/en/person/old-name.md',
    'content/en/deity/two.md', 'content/en/story/anything.md', 'content/en/period/kingdom.md', 'content/en/pages/about.md'], ids, heir);
  assert.deepEqual(got.map((p) => p.file), ['content/en/person/old-name.md', 'content/en/deity/two.md']);
  assert.match(got[0]!.message, /person\/new-name/);
  assert.match(got[1]!.message, /no record deity\/two/);
});

test('every account of the museum has its record', async () => {
  assert.deepEqual(await accounts.run(), []);
});

test('the present id takes the place of a former one, and only where the id stands alone', () => {
  const text = 'See [him](/person/old-name/) and person/old-name, not person/old-name-ii, x-person/old-name or https://a.org/x/person/old-name.';
  const got = withPresentIds(text, heir);
  assert.equal(got.text, 'See [him](/person/new-name/) and person/new-name, not person/old-name-ii, x-person/old-name or https://a.org/x/person/old-name.');
  assert.equal(got.found.length, 2);
});

test('the file of an account takes the present slug; a story does not', () => {
  assert.equal(presentAccount('content/en/person/old-name.cites.json', heir), 'content/en/person/new-name.cites.json');
  assert.equal(presentAccount('content/en/person/new-name.md', heir), undefined);
  assert.equal(presentAccount('schema/person/old-name.md', heir), undefined);
});

test('the library matches of a former id belong to the present record, one line for each book', () => {
  const hits = new Map([['person/old-name', [{ s: 'source/a', p: 1, n: 1 }, { s: 'source/b', p: 2, n: 1 }]], ['person/new-name', [{ s: 'source/a', p: 7, n: 4 }]]]);
  const got = withFormerHits(hits, [{ id: 'person/new-name', aliases: ['person/old-name'] }]);
  assert.deepEqual([...got], [['person/new-name', [{ s: 'source/a', p: 7, n: 4 }, { s: 'source/b', p: 2, n: 1 }]]]);
});

test('a link of a text to a record that does not exist is a problem, with its line', () => {
  const ids = new Set(['person/new-name', 'place/cairo']);
  const classes = new Set(['person', 'place']);
  const text = 'One [a](/person/new-name/) and [b](/place/cairo/#map).\n\nTwo [c](/person/old-name/), [d](/person/nobody/), [e](/story/any/) and [f](https://a.org/person/nobody/).';
  const got = linksToNoRecord('x.md', text, ids, heir, classes);
  assert.deepEqual(got.map((p) => p.line), [3, 3]);
  assert.match(got[0]!.message, /person\/new-name now/);
  assert.match(got[1]!.message, /person\/nobody, and there is no such record/);
});

test('every link of the texts to a record leads to one', async () => {
  assert.deepEqual(await textlinks.run(), []);
});

test('the texts write years as BCE and CE, outside quotations', () => {
  const base = join(ROOT, 'content', 'en');
  const bad: string[] = [];
  for (const f of (readdirSync(base, { recursive: true }) as string[]).filter((x) => x.endsWith('.md'))) {
    readFileSync(join(base, f), 'utf8').split('\n').forEach((line, i) => {
      const own = line.replace(/\{cite:[^{}]*\}/g, '').replace(/["“][^"”]*["”]/g, '').replace(/\]\([^)]*\)/g, ']');
      const m = /\d (?:BC|AD|B\.C\.|A\.D\.)(?![\w])|\b(?:AD|A\.D\.) \d/.exec(own);
      if (m) bad.push(`content/en/${f}:${i + 1}: "${m[0]}"`);
    });
  }
  assert.deepEqual(bad, []);
});
