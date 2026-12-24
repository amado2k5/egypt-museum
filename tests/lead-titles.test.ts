// The list of lead pictures to harvest: the order of need, and who is never asked for.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leadTitles } from '../tools/ingest/lead-titles.ts';
import type { TargetRec } from '../tools/ingest/lib/picture-targets.ts';

const t = (id: string, imp: number, p18: string[], x: Partial<TargetRec> = {}): TargetRec =>
  ({ id, cls: id.slice(0, id.indexOf('/')), label: id, flags: [], p18, imp, own: false, ...x });

test('the leads come in the order of need: rank 1 before rank 2, places before monuments before people', () => {
  const { leads, stats } = leadTitles([
    t('person/hatshepsut', 1, ['Hatshepsut.jpg']), t('work/pyramid-texts', 1, ['Texts.jpg']), t('monument/karnak', 1, ['Karnak.jpg']),
    t('place/cairo', 1, ['Cairo.jpg']), t('place/abjij', 2, ['Abjij.jpg']), t('event/battle', 1, ['Battle.png']),
    t('state/ancient-egypt', 1, ['Egypt.jpg']), t('place/far', 3, ['Far.jpg']), t('deity/amun', 1, ['Amun.jpg']),
  ], new Set(), new Set());
  assert.deepEqual(leads.map((l) => l.for), ['place/cairo', 'monument/karnak', 'person/hatshepsut', 'state/ancient-egypt', 'event/battle', 'work/pyramid-texts', 'place/abjij']);
  assert.deepEqual(leads[0], { title: 'File:Cairo.jpg', for: 'place/cairo', imp: 1 });
  assert.equal(stats['rank 3: not asked for'], 1);
});

test('nobody asks for the picture of a person who is never shown, for whatever record', () => {
  const { leads, stats } = leadTitles([
    t('person/a-companion', 1, ['Roundel.jpg', 'Miniature.jpg'], { flags: ['no-depiction'] }),
    // A mosque whose image statement is the same file as the person's.
    t('monument/mosque', 1, ['Miniature.jpg']),
    t('event/the-israelites-leaving-egypt', 1, ['Exodus.jpg'], { label: 'The Israelites leaving Egypt' }),
    t('place/cairo', 1, ['Cairo.jpg']),
  ], new Set(), new Set());
  assert.deepEqual(leads.map((l) => l.for), ['place/cairo']);
  assert.equal(stats['a person who is never shown: not asked for'], 1);
  assert.equal(stats['the file is the image statement of a person who is never shown: not asked for'], 1);
  assert.equal(stats['the name is a scene of a prophet: not asked for'], 1);
});

test('a record that has a picture, a file that is held, and a file that is no picture are not asked for', () => {
  const { leads, stats } = leadTitles([
    t('place/a', 1, ['A.jpg'], { own: true }), t('place/b', 1, ['B.jpg']), t('place/c', 1, ['c_held.jpg']),
    t('place/d', 1, ['D.svg']), t('place/e', 1, ['E.ogv']), t('place/f', 1, ['F.JPG', 'Second.jpg']), t('place/g', 1, ['F.JPG']),
    t('place/h', 1, []),
  ], new Set(['place/b']), new Set(['C held.jpg']));
  // Only the first image statement of a record is asked for, and one file is asked for once.
  assert.deepEqual(leads, [{ title: 'File:F.JPG', for: 'place/f', imp: 1 }]);
  assert.equal(stats['has a picture already'], 2);
  assert.equal(stats['the harvest holds the file already, in another set'], 1);
  assert.equal(stats['not a picture file (a film, a sound, a drawing in SVG, a document)'], 2);
  assert.equal(stats['the same file for a second record (asked for once)'], 1);
});
