// Records that share a label, and the figures of a town that are the district's (decision D260).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeInDescription, portLabel, tellApart, wordOfTitle } from '../tools/ingest/lib/tellapart.ts';
import { ownFigures } from '../tools/ingest/lib/townfigures.ts';
import type { Rec } from '../tools/ingest/lib/types.ts';

const rec = (id: string, label: string, more: Partial<Rec> = {}): Rec => ({ id, kind: 'x', label, src: [{ id: 'source/wikidata', loc: 'Q1' }], prov: { by: 'ingest/wikidata', v: 1 }, ...more } as Rec);
const label = (map: Record<string, string>) => (id: string) => map[id];

test('events that share a label get their year; the one whose article bears the label keeps it', () => {
  const recs = [
    rec('event/a', 'Battle of the Nile', { start: { y: 1798, p: 'day' }, ext: { enwiki: 'Battle of the Nile' } }),
    rec('event/b', 'Battle of the Nile', { start: { y: -47, p: 'year' } }),
    rec('event/c', 'Siege of Acre', { start: { y: 1189, p: 'year' }, end: { y: 1191, p: 'year' } }),
    rec('event/d', 'Siege of Acre', { start: { y: 1291, p: 'year' } }),
  ];
  tellApart('event', recs, label({}));
  assert.deepEqual(recs.map((r) => r.label), ['Battle of the Nile', 'Battle of the Nile (47 BCE)', 'Siege of Acre (1189–1191)', 'Siege of Acre (1291)']);
  assert.deepEqual(recs[1]!.names, [{ t: 'Battle of the Nile', lang: 'en', type: 'variant', s: 0 }]);
  assert.equal(recs[0]!.names, undefined);
});

test('a label that nothing tells apart stays, and so does the label of a person', () => {
  const two = [rec('event/a', 'Council', { start: { y: 363, p: 'year' } }), rec('event/b', 'Council', { start: { y: 363, p: 'year' } })];
  assert.deepEqual(tellApart('event', two, label({})), []);
  assert.deepEqual(tellApart('person', [rec('person/a', 'Huy'), rec('person/b', 'Huy')], label({})), []);
});

test('a century is no year of an event', () => {
  const recs = [rec('event/a', 'Riot', { start: { y: 1200, p: 'century' } }), rec('event/b', 'Riot', { start: { y: 1300, p: 'year' } })];
  tellApart('event', recs, label({}));
  assert.deepEqual(recs.map((r) => r.label), ['Riot', 'Riot (1300)']);
});

test('works by what they are, and by the year where they are of one kind', () => {
  const recs = [rec('work/a', 'Zaynab', { kind: 'book', desc: '1913 novel by Muhammad Husayn Haykal' }), rec('work/b', 'Zaynab', { kind: 'film' }),
    rec('work/c', 'Red Flag', { kind: 'film', start: { y: 1994, p: 'year' } }), rec('work/d', 'Red Flag', { kind: 'film', start: { y: 2026, p: 'year' } })];
  tellApart('work', recs, label({}));
  assert.deepEqual(recs.map((r) => r.label), ['Zaynab (novel)', 'Zaynab (film)', 'Red Flag (1994 film)', 'Red Flag (2026 film)']);
});

test('buildings by the title of the article, the description or the place; places by the title only', () => {
  const recs = [rec('monument/a', 'Temple of Khnum', { desc: 'Temple of Elephantine, Egypt' }), rec('monument/b', 'Temple of Khnum', { rel: [['located_in', 'place/esna', { s: 0 }]] })];
  tellApart('monument', recs, label({ 'place/esna': 'Esna' }));
  assert.deepEqual(recs.map((r) => r.label), ['Temple of Khnum (Elephantine)', 'Temple of Khnum (Esna)']);
  const places = [rec('place/a', 'Heliopolis', { ext: { enwiki: 'Heliopolis, Cairo' } }), rec('place/b', 'Heliopolis', { rel: [['located_in', 'place/cairo', { s: 0 }]] })];
  tellApart('place', places, label({ 'place/cairo': 'Cairo' }));
  assert.deepEqual(places.map((r) => r.label), ['Heliopolis (Cairo)', 'Heliopolis']);
});

test('a label that another tool has already given is taken', () => {
  const recs = [rec('holder/a', 'Museum of Islamic Art', { desc: 'Museum in Doha, Qatar', ext: { enwiki: 'Museum of Islamic Art' } })];
  tellApart('holder', recs, label({}), (l) => l === 'museum of islamic art');
  assert.equal(recs[0]!.label, 'Museum of Islamic Art (Doha)');
});

test('the word of a title and the place of a description', () => {
  assert.equal(wordOfTitle('Al-Fath Mosque', 'Al-Fath Mosque (Zagazig)'), 'Zagazig');
  assert.equal(wordOfTitle('Heliopolis', 'Heliopolis (ancient Egypt)'), 'ancient Egypt');
  assert.equal(wordOfTitle('Semna', 'Semna, Egypt'), undefined);
  assert.equal(placeInDescription('Mosque in Zagazig, Egypt'), 'Zagazig');
  assert.equal(placeInDescription('Mosque in Egypt'), undefined);
  assert.equal(placeInDescription('Monastery located west of Qamula, Egypt'), 'west of Qamula');
});

test('the inhabitants of the district are not those of the town', () => {
  const said: string[] = [];
  const run = (facts: object[], counts: { n: number; y: number }[], gn: number | undefined, own = true, kind = 'city') =>
    ownFigures(facts as never, kind, counts, gn, own, (x) => said.push(x)) as unknown as Record<string, unknown>[];
  // Samannud: 410,388 in 2020 and 57,177 in 2006.
  assert.deepEqual(run([{ k: 'population', v: 410388, at: '2020', s: 0 }], [{ n: 410388, y: 2020 }, { n: 57177, y: 2006 }], 56630), [{ k: 'population', v: 57177, at: '2006', s: 0 }]);
  // No older figure of its own: none stands.
  assert.deepEqual(run([{ k: 'population', v: 413584, at: '2021', s: 0 }], [{ n: 413584, y: 2021 }], 156000), []);
  // A town that does not give its name to the markaz keeps its figure, and so does one that agrees with GeoNames.
  assert.equal(run([{ k: 'population', v: 410388, at: '2020', s: 0 }], [{ n: 410388, y: 2020 }], 56630, false).length, 1);
  assert.equal(run([{ k: 'population', v: 160000, at: '2020', s: 0 }], [{ n: 160000, y: 2020 }], 128000).length, 1);
  // 1,436 for a city of 138,987; the people of today on an ancient city; the land of a district.
  assert.deepEqual(run([{ k: 'population', v: 1436, at: '2006', s: 0 }], [{ n: 1436, y: 2006 }], 138987), []);
  assert.deepEqual(run([{ k: 'population', v: 430609, at: '2020', s: 0 }], [{ n: 430609, y: 2020 }], undefined, false, 'ancient-city'), []);
  assert.deepEqual(run([{ k: 'area', v: 215.2, u: 'km²', s: 0 }], [], undefined), []);
  assert.equal(run([{ k: 'area', v: 12, u: 'km²', s: 0 }], [], undefined).length, 1);
  assert.equal(said.length, 5);
});

test('a port that a list of ports calls by its town gets its word', () => {
  assert.equal(portLabel('Bur Said'), 'Bur Said port');
  for (const l of ['Damietta Port', 'Zeit Bay Terminal', 'Mīnā al-Bassal', 'Marina Taba Heights', 'Port of Al Tor']) assert.equal(portLabel(l), l);
});
