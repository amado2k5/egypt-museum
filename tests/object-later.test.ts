// The Coptic, Islamic and modern objects: the other departments of the Metropolitan Museum and of Cleveland, and the
// second harvest of the Art Institute of Chicago.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Importance, importanceByRule, importanceProblems } from '../tools/ingest/lib/object-importance.ts';
import { rulersIn } from '../tools/ingest/lib/later-rulers.ts';
import { photographShows } from '../tools/ingest/lib/photograph-places.ts';
import { objectKind } from '../tools/ingest/lib/object-kind.ts';
import { aicTown, isEgyptAic } from '../tools/ingest/objects/aic.ts';
import { clevelandKind, clevelandSpot, isPart, landOf, laterClevelandLeftOut } from '../tools/ingest/objects/cleveland-later.ts';
import { spotCertainty, spotPredicate } from '../tools/ingest/objects/lib.ts';
import { isLaterMet, isMinor, laterKind, laterLeftOut, laterMaker, laterPlace, mapMetLater, withCsv } from '../tools/ingest/objects/met-later.ts';
import type { Met } from '../tools/ingest/objects/met.ts';

const met = (m: Partial<Met>): Met => ({ objectID: 1, department: 'Islamic Art', objectName: 'Bowl', title: 'Bowl', ...m }) as Met;

test('the Met: a place with a doubt stays a doubt, and "attributed to" is a place of making', () => {
  assert.deepEqual(laterPlace(met({ geographyType: 'Attributed to', country: 'Egypt', city: 'Fustat' })), { spot: { type: 'Attributed to', country: 'Egypt', site: 'Fustat' } });
  assert.deepEqual(laterPlace(met({ geographyType: 'Attributed to', country: 'Egypt or Syria' })), { spot: { type: 'Attributed to', country: 'Egypt or Syria' } });
  assert.equal(laterPlace(met({ geographyType: 'Found/excavated', country: 'Egypt' })).spot?.type, 'Found or excavated in');
  assert.equal(spotPredicate('Attributed to'), 'made_in');
  assert.equal(spotPredicate('Found or excavated in'), 'found_at');
  assert.equal(spotCertainty('Said to be from'), 'said to be');
  // Without a word of the museum ("Made in", "Found") the town gives no link.
  assert.deepEqual(laterPlace(met({ country: 'Egypt', city: 'Cairo' })).spot, { country: 'Egypt', locus: 'Cairo' });
  // The land stands in another field, or only the town is there.
  assert.equal(laterPlace(met({ geographyType: 'Made in', country: '', county: 'Byzantine Egypt' })).spot?.country, 'Byzantine Egypt');
  assert.deepEqual(laterPlace(met({ geographyType: 'Attributed to', country: '', city: 'Cairo' })).spot, { type: 'Attributed to', country: 'Egypt', site: 'Cairo' });
  // "Kush" is a town on some textiles and Nubia on others: the word is kept and steers no search.
  assert.deepEqual(laterPlace(met({ geographyType: 'Found', country: 'Egypt', region: 'Kush' })).spot, { type: 'Found in', country: 'Egypt', locus: 'Kush' });
});

test('the Met: a thing made in one land and found in Egypt keeps both places', () => {
  const api = met({ geographyType: 'Found', country: 'Egypt', city: 'Kus' });
  const both = withCsv(api, { places: { geographyType: 'Attributed to|Found', country: 'Spain|Egypt', city: 'Manises, Valencia|Kus' } });
  assert.deepEqual(laterPlace(both), { spot: { type: 'Found in', country: 'Egypt', site: 'Kus' }, other: 'Attributed to Manises, Valencia, Spain' });
  assert.deepEqual(laterPlace(met({ geographyType: 'Made in|Found', country: 'India|Egypt', county: 'Gujarat', city: 'near Fustat' })),
    { spot: { type: 'Found in', country: 'Egypt', site: 'near Fustat' }, other: 'Made in Gujarat, India' });
  // Without a second place the record of the API stays as it is; a culture that only the CSV has is added.
  assert.equal(withCsv(api, {}).country, 'Egypt');
  assert.equal(withCsv(met({ culture: '' }), { culture: 'possibly Egyptian' }).culture, 'possibly Egyptian');
  assert.equal(withCsv(met({ culture: 'Coptic' }), { culture: 'Other' }).culture, 'Coptic');
  // The API writes the county of the CSV into the field "state".
  const kharga = withCsv(met({ geographyType: 'Made in', country: 'Byzantine Egypt', state: 'Kharga Oasis' }), {});
  assert.deepEqual(laterPlace(kharga).spot, { type: 'Made in', country: 'Byzantine Egypt', region: 'Kharga Oasis' });
  assert.equal(laterLeftOut(withCsv(met({ geographyType: 'Made in', state: 'Egypt' }), {})), undefined);
});

test('the Met: a place outside Egypt is told in words and gives no spot', () => {
  const armour = met({ department: 'Arms and Armor', culture: 'Mamluk', geographyType: 'Used', country: 'Ottoman Empire', city: 'Istanbul' });
  assert.deepEqual(laterPlace(armour), { other: 'Used in Istanbul, Ottoman Empire' });
  assert.equal(laterLeftOut(armour), undefined);
  assert.deepEqual(laterPlace(met({ culture: 'Egyptian or Syrian', geographyType: 'Current location', country: 'Syria' })), {});
  assert.deepEqual(laterPlace(met({ culture: 'Roman, Egyptian' })), {});
});

test('the Met: what is left out, and why', () => {
  assert.match(laterLeftOut(met({ title: 'Darabukka (copy)', country: 'Egypt' })) ?? '', /replica/);
  assert.match(laterLeftOut(met({ culture: 'Turkish or Mamluk', geographyType: 'Country of Origin', country: 'Syria' })) ?? '', /another land/);
  assert.match(laterLeftOut(met({ country: 'India', county: 'probably based on an Egyptian original' })) ?? '', /after an Egyptian original/);
  assert.match(laterLeftOut(met({ country: 'France', artistNationality: 'Egyptian', artistRole: 'Sitter' })) ?? '', /only the sitter/);
  assert.equal(laterLeftOut(met({ department: 'Modern and Contemporary Art', artistNationality: 'Egyptian', artistRole: 'Artist' })), undefined);
  assert.equal(laterLeftOut(met({ department: 'Photographs', culture: '' })), undefined);
  assert.equal(laterLeftOut(met({ geographyType: 'Attributed to', country: 'Egypt or Syria' })), undefined);
  assert.equal(isLaterMet(met({ department: 'Egyptian Art' })), false);
});

test('the Met: every maker of the record with the part that they had', () => {
  const both = [{ role: 'Artist', name: 'Félix Teynard' }, { role: 'Printer', name: 'Imprimerie Photographique de H. de Fonteny et Cie' }];
  assert.equal(laterMaker(met({ constituents: both, artistDisplayName: 'Félix Teynard' })), 'Félix Teynard (Artist); Imprimerie Photographique de H. de Fonteny et Cie (Printer)');
  assert.equal(laterMaker(met({ artistDisplayName: 'Shaykh Muhammad', artistRole: 'Calligrapher' })), 'Shaykh Muhammad (Calligrapher)');
  assert.equal(laterMaker(met({ constituents: [{ role: 'Artist', name: 'Unknown' }] })), undefined);
  assert.equal(laterMaker(met({ constituents: null })), undefined);
});

test('the kind of a thing that the museum names by its shape comes from its class', () => {
  const kind = (objectName: string, classification: string, department = 'Islamic Art') => objectKind(laterKind({ objectName, classification, department, title: objectName })!);
  assert.equal(kind('Roundel', 'Textiles-Woven'), kind('Textile', ''));
  assert.equal(kind('Fragment', 'Ceramics'), kind('Potsherd', ''));
  assert.equal(kind('Tunic', 'Textiles-Costumes'), kind('Garment', ''));
  assert.equal(kind('Folio', 'Codices'), kind('Manuscript', ''));
  assert.equal(kind('Ostrakon', 'Ceramics', 'Medieval Art'), kind('Ostracon', ''));
  assert.equal(kind('Photograph', 'Photographs', 'Photographs'), kind('Photograph', ''));
  assert.equal(kind('', '', 'The Libraries'), kind('Book', ''));
  // A textile that wrapped a mummy is a textile: no human remains are to be seen on it.
  assert.equal(objectKind(clevelandKind({ title: 'Mummy Linen', type: 'Textile' })!), kind('Textile', ''));
});

test('a sherd and a scrap are not pieces for a map', () => {
  assert.ok(isMinor(met({ objectName: 'Fragment' })));
  assert.ok(isMinor(met({ objectName: 'Ostrakon' })));
  assert.ok(!isMinor(met({ objectName: 'Mosque lamp', title: 'Mosque Lamp of Amir Qawsun' })));
  assert.equal(importanceByRule({ picture: true, spot: true }), 2);
  assert.equal(importanceByRule({ picture: true, spot: true, minor: true }), 3);
  assert.equal(importanceByRule({ picture: true, spot: false }), 3);
  assert.equal(importanceByRule({ picture: false, spot: false, minor: true, highlight: true }), 1);
});

test('the importance by hand: one entry for each object, with a reason, and none that no run has met', () => {
  const list = new Importance([{ id: 'object/met-1', imp: 1, why: 'A reason.' }, { id: 'object/cleveland-2', imp: 2, why: 'A reason.' }]);
  assert.equal(list.of('object/met-1'), 1);
  assert.equal(list.of('object/met-9'), undefined);
  assert.deepEqual(list.unused('met'), []);
  assert.deepEqual(list.unused('cleveland'), ['object/cleveland-2']);
  assert.equal(importanceProblems([{ id: 'met-1', imp: 1, why: 'x' }]).length, 1);
  assert.equal(importanceProblems([{ id: 'object/met-1', imp: 1, why: 'x' }, { id: 'object/met-1', imp: 2, why: ' ' }]).length, 2);
  assert.throws(() => new Importance([{ id: 'object/met-1', imp: 4 as never, why: 'x' }]));
});

test('the Met: a photograph links to the place that its English title names, and keeps its French title', () => {
  const o = mapMetLater(met({ department: 'Photographs', objectName: 'Photograph', title: 'Karnak', geographyType: '', country: '' }), undefined);
  assert.deepEqual(o.shows, ['monument/karnak-temple-complex']);
  assert.equal(o.spot, undefined);
  assert.equal(o.shard, 'met-later');
  assert.deepEqual(photographShows('Great Temple of Abu Simbel'), ['monument/abu-simbel', 'monument/great-temple-of-abu-simbel']);
  // The wide names count only when nothing nearer is named; a view from a place does not show it.
  assert.deepEqual(photographShows('Mosque of Sultan Hasan, Cairo'), ['monument/masjid-sultan-hasan']);
  assert.deepEqual(photographShows('View of Cairo'), ['place/cairo']);
  assert.ok(!photographShows('Cairo from the Citadel').includes('monument/citadel-of-cairo'));
  assert.deepEqual(photographShows('Children from the Village of Kalabshah, Nubia'), []);
  assert.deepEqual(photographShows('The garden of the Hotel of the Nile'), []);
  assert.deepEqual(photographShows(undefined), []);
});

test('the Met: only a picture that the museum marks as public domain is taken', () => {
  const picture = { url: 'https://images.metmuseum.org/x.jpg', licence: 'CC0 1.0' };
  assert.equal(mapMetLater(met({ isPublicDomain: true, primaryImage: 'https://images.metmuseum.org/x.jpg' }), picture).images?.[0].base, 'later/met-1');
  assert.deepEqual(mapMetLater(met({ isPublicDomain: false, primaryImage: 'https://images.metmuseum.org/x.jpg' }), picture).images, []);
});

test('a ruler is linked when the words speak of a reign and the dates meet the reign', () => {
  const span = (a: number, b: number) => ({ start: { y: a, p: 'year' as const }, end: { y: b, p: 'year' as const } });
  assert.deepEqual(rulersIn('Egypt, Fatimid period, Caliphate of al-Hafiz, AH 524-544', span(1130, 1149)), [{ id: 'person/al-hafiz' }]);
  assert.deepEqual(rulersIn('Mosque Lamp of Sultan Barquq', span(1382, 1399)), [{ id: 'person/barquq' }]);
  assert.deepEqual(rulersIn('Caliphate of al-Mustansir or al-Musta\'li', span(1082, 1101)).map((r) => r.cert), ['uncertain', 'uncertain']);
  // The name alone, or a time that is not that of the ruler, gives no link.
  assert.deepEqual(rulersIn('Mosque of al-Hakim', span(990, 1013)), []);
  assert.deepEqual(rulersIn('Caliphate of al-Hakim', span(1301, 1340)), []);
  assert.deepEqual(rulersIn('Caliphate of al-Hakim', {}), []);
});

test('Cleveland: the land, the town and the doubt come out of one line', () => {
  assert.equal(landOf('Egypt or Syria, Mamluk period'), 'Egypt or Syria');
  assert.equal(landOf('Probably Egypt, Fatimid period'), 'Probably Egypt');
  assert.equal(landOf('Egypt?'), 'Egypt (?)');
  assert.equal(landOf('Egypt (?), Mamluk period'), 'Egypt (?)');
  assert.deepEqual(clevelandSpot('Egypt, Tinnis, Tulunid period'), { type: 'Origin:', country: 'Egypt', site: 'Tinnis' });
  assert.equal(clevelandSpot('Egypt, probably Tinnis, Fatimid period').site, 'probably Tinnis');
  assert.deepEqual(clevelandSpot('Egypt, Umayyad period'), { type: 'Origin:', country: 'Egypt' });
  assert.equal(spotPredicate('Origin:'), 'made_in');
  assert.match(laterClevelandLeftOut({ culture: ['Greece, minted at Abydos (Egypt)'] }) ?? '', /mint/);
  assert.match(laterClevelandLeftOut({ culture: ['Syria, Damascus, Mamluk period'] }) ?? '', /not Egypt/);
  assert.equal(laterClevelandLeftOut({ culture: ['Egypt or Syria, Mamluk period'] }), undefined);
});

test('Cleveland: a side or a piece of a work is a part, and the whole is not', () => {
  assert.ok(isPart('1933.480.a'));
  assert.ok(isPart('1933.473.2'));
  assert.ok(isPart('1933.473.2.b'));
  assert.ok(!isPart('1933.480'));
  assert.ok(!isPart(undefined));
});

test('the Art Institute of Chicago: a town stands for Egypt, and the Alexandria of Virginia is left out', () => {
  assert.deepEqual(aicTown('Old Cairo'), { country: 'Egypt', site: 'Old Cairo' });
  assert.equal(aicTown('Syria'), undefined);
  assert.ok(!isEgyptAic({ place_of_origin: 'Alexandria', artist_display: 'American, active 1810', title: 'Teapot' }));
  assert.ok(isEgyptAic({ place_of_origin: 'Egypt', artist_display: 'American, 1909–1974', title: 'Travel Sketch, Egypt' }));
  assert.ok(isEgyptAic({ place_of_origin: 'Cairo', artist_display: 'Egyptian; Cairo', title: 'Panel' }));
});
