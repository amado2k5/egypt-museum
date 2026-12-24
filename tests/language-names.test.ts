// Under a name on a page stands its language. A code ("el") is no answer for a visitor.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

test('every language of a name in the records has a word in the texts of the site', () => {
  const data = join(import.meta.dirname, '..', 'data');
  const strings = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'site', 'strings', 'en.json'), 'utf8')) as Record<string, string>;
  const without = new Set<string>();
  for (const cls of readdirSync(data)) {
    if (cls === 'media' || cls.includes('.')) continue;
    for (const f of readdirSync(join(data, cls))) {
      if (!f.endsWith('.jsonl')) continue;
      for (const m of readFileSync(join(data, cls, f), 'utf8').matchAll(/"lang":"([A-Za-z]+)/g)) if (!(`rec.lang.${m[1]}` in strings)) without.add(m[1]!);
    }
  }
  assert.deepEqual([...without], []);
});
