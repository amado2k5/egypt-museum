import assert from 'node:assert/strict';
import { test } from 'node:test';
import { holderKind } from '../tools/ingest/lib/holders.ts';

// The labels are those of the harvest (Wikidata, December 2026).
test('the kind of a holder comes from its label and the labels of its types', () => {
  assert.equal(holderKind('Department of Egyptian Antiquities of the Louvre', ['art collection']), 'collection');
  assert.equal(holderKind('Egyptian Museum', ['national museum', 'museum building', 'egyptological museum']), 'museum');
  assert.equal(holderKind('Berlin Papyrus Collection', ['collection']), 'collection');
  assert.equal(holderKind('Museum of Grenoble', ['art museum', 'collection']), 'museum');
  assert.equal(holderKind('Leipzig University Library', ['academic library']), 'library');
  assert.equal(holderKind('British Library additional manuscripts', ['manuscript collection']), 'collection');
  assert.equal(holderKind('Kunstbibliothek Berlin', ['museum']), 'library');
  assert.equal(holderKind('Liebieghaus', ['art museum']), 'museum');
  assert.equal(holderKind('Old Fund', ['collection', 'museum']), 'collection');
  assert.equal(holderKind('Alliance Israélite Universelle', ['educational institution', 'library']), 'library');
});

test('a place where an object stands is no holder, and neither is a person or a diocese that owned it', () => {
  assert.equal(holderKind('Constantin von Economo', ['human']), undefined);
  assert.equal(holderKind('Roman Catholic Archdiocese of Vienna', ['Catholic archdiocese']), undefined);
  assert.equal(holderKind('Tahrir Square', ['square']), undefined);
  assert.equal(holderKind('Temple of Seti I', ['Egyptian temple']), undefined);
  assert.equal(holderKind('Room 642, display case 3', ['display case']), undefined);
});
