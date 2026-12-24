// The pictures that open the chapters and the halls (site/config/openings.json), and the figure that shows them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allRecords } from '../tools/ingest/lib/jsonl.ts';
import { openingOf, openings, type Opening } from '../site/lib/openings.ts';
import type { R, Store } from '../site/lib/store.ts';

const json = (f: string) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const chapters = (json('schema/periods.json').chapters as { id: string; n: number }[]).map((c) => c.id.slice(c.id.indexOf('/') + 1));
const reaches = (json('schema/reaches.json').reaches as { id: string }[]).map((r) => r.id.slice(r.id.indexOf('/') + 1));
const { chapters: ofChapters, reaches: ofReaches, halls } = openings();
const all: [string, Opening][] = [...Object.entries(ofChapters), ...Object.entries(ofReaches), ...Object.entries(halls)];

test('every chapter, every part of the River and every hall opens with a picture, and no picture stands twice', () => {
  assert.deepEqual(Object.keys(ofChapters), chapters);
  assert.deepEqual(Object.keys(ofReaches), reaches);
  // The hall of the places opens with the map of the night.
  assert.deepEqual(Object.keys(halls).sort(), (json('site/config/site.json').halls as { id: string }[]).map((h) => h.id).filter((id) => id !== 'places').sort());
  assert.equal(new Set(all.map(([, o]) => o.media)).size, all.length);
});

test('each picture has a file and a record, and shows no prophet, no Companion and no mummy', () => {
  const want = new Set(all.flatMap(([, o]) => [`media/${o.media}`, o.of]));
  const got = new Map<string, R>();
  for (const r of allRecords([...new Set([...want].map((id) => id.split('/')[0]!))])) if (want.has(r.id)) got.set(r.id, { ...r, url: `/${r.id}/` } as unknown as R);
  const store = { byId: got } as unknown as Store;
  for (const [name, o] of all) assert.ok(openingOf(store, o), `${name}: the picture ${o.media} or the record ${o.of} is not there, or carries a mark`);
  const first = all[0]![1];
  const marked = new Map(got).set(first.of, { ...got.get(first.of)!, flags: ['human-remains'] } as unknown as R);
  assert.equal(openingOf({ byId: marked } as unknown as Store, first), undefined);
  assert.equal(openingOf(store, undefined), undefined);
});

test('the caption names the thing, and the alternative text says what is seen', () => {
  for (const [name, o] of all) {
    assert.ok(o.says.length > 15 && o.alt.length > 30, name);
    assert.notEqual(o.says, o.alt, name);
    assert.doesNotMatch(`${o.says} ${o.alt}`, /\.(jpe?g|png|tiff?)\b|_|—/i, name);
    assert.doesNotMatch(o.alt, /^(a |an )?(picture|image|photo) of/i, name);
  }
});
