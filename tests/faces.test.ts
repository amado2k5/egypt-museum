// The wall of people in the hall of the people, and the pictures of the chapters in the hall of time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../site/lib/store.ts';
import { peopleToStartWith } from '../site/lib/guides.ts';
import { faces, hasThumb } from '../site/templates/parts.ts';
import { ribbonList, riverList } from '../site/templates/halls.ts';

const store = load();
const list = peopleToStartWith(store);

test('every person of the wall has a tile with a picture or a name in Arabic letters', () => {
  const html = String(faces(store, list));
  assert.equal(html.split('<span class="face">').length - 1, list.length);
  const pictures = list.filter((r) => hasThumb(store, r)).length;
  assert.equal(html.split('<img class="thumb"').length - 1, pictures);
  assert.equal(html.split('lang="ar"').length - 1, list.length - pictures, 'a tile without a picture needs a name in Arabic');
  assert.ok(pictures >= 20, `only ${pictures} of ${list.length} have a picture`);
});

test('the wall shows nobody whom the museum never shows', () => {
  for (const r of list) assert.ok(!r.flags?.includes('no-depiction'), r.id);
});

test('each chapter of the hall of time and each reach of the hall of places has its picture; the list on the home page has none', () => {
  assert.equal(String(ribbonList(store, { pics: true })).split('<img class="thumb"').length - 1, store.chapters.length);
  assert.equal(String(riverList(store, { pics: true })).split('<img class="thumb"').length - 1, store.reaches.length);
  assert.ok(!String(ribbonList(store)).includes('<img') && !String(riverList(store)).includes('<img'));
});
