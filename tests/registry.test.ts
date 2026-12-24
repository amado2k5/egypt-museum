import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Registry } from '../tools/ingest/lib/registry.ts';
import type { Rec } from '../tools/ingest/lib/types.ts';

const rec = (id: string, by: string, ext: Record<string, string>, aliases?: string[]): Rec =>
  ({ id, kind: 'painting', label: id, ext, src: [{ id: 'source/x' }], prov: { by, v: 1 }, ...(aliases ? { aliases } : {}) });
const own = (r: Rec) => r.prov.by === 'ingest/wikidata';

test('a known key gives the same id; a taken slug gives the next candidate, then a number', () => {
  const r = Registry.fromRecords([rec('object/jar', 'ingest/a', { met: '1' })]);
  assert.equal(r.mint('object', ['other'], ['met:1']), 'object/jar');
  assert.equal(r.mint('object', ['jar', 'jar-vessel'], ['met:2']), 'object/jar-vessel');
  assert.equal(r.mint('object', ['jar'], ['met:3']), 'object/jar-2');
});

// Two paintings had one name. The first became the record of a museum, its plain slug was free, and the next run
// gave it to the second: the old address led to another painting.
test('the id that a tool gave before goes back to its own entity and to no other', () => {
  const data = [rec('object/painting', 'ingest/wikidata', { wikidata: 'Q1' }), rec('object/painting-q2', 'ingest/wikidata', { wikidata: 'Q2' })];
  const r = Registry.fromRecords(data, own, { remember: true });
  assert.equal(r.mint('object', ['painting', 'painting-q2'], ['wikidata:Q2']), 'object/painting-q2');
  // An entity that is new does not get the slug that waits for Q1.
  assert.equal(r.mint('object', ['painting'], ['wikidata:Q3']), 'object/painting-2');
  assert.deepEqual(r.lost(new Set(['object/painting-q2', 'object/painting-2'])), ['object/painting']);
  assert.equal(r.mint('object', ['painting'], ['wikidata:Q1']), 'object/painting');
  assert.deepEqual(r.lost(new Set(['object/painting', 'object/painting-q2'])), []);
});

test('an alias is taken for good, and the tool that wrote it gets it back', () => {
  const data = [rec('object/met-1', 'ingest/objects-met', { met: '1', wikidata: 'Q1' }, ['object/painting'])];
  const other = Registry.fromRecords(data, own, { remember: true });
  assert.equal(other.mint('object', ['painting', 'painting-q2'], ['wikidata:Q2']), 'object/painting-q2');
  const met = Registry.fromRecords(data, (r) => r.prov.by === 'ingest/objects-met', { remember: true });
  assert.deepEqual(met.aliasesOf('object/met-1'), ['object/painting']);
  assert.equal(met.has('object/painting'), true);
});

test('without `remember` the records of the tool itself are not known, as before', () => {
  const r = Registry.fromRecords([rec('object/painting', 'ingest/wikidata', { wikidata: 'Q1' })], own);
  assert.equal(r.mint('object', ['painting'], ['wikidata:Q2']), 'object/painting');
});
