import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  countryOf, digNumbers, inOneTomb, isListedPlace, NameIndex, namesFor, normName, regionBoxes, reignNames, resolveFindspot, resolveRuler, rulerNames, tombNumbers,
} from '../tools/ingest/lib/resolve.ts';
import type { Rec } from '../tools/ingest/lib/types.ts';

const rec = (id: string, kind: string, label: string, more: Partial<Rec> = {}): Rec =>
  ({ id, kind, label, src: [{ id: 'source/test' }], prov: { by: 'test', v: 1 }, ...more });

const records: Rec[] = [
  rec('monument/deir-el-bahari', 'archaeological-site', 'Deir el-Bahari', { rel: [['part_of', 'monument/theban-necropolis']] }),
  rec('monument/theban-necropolis', 'necropolis', 'Theban Necropolis'),
  rec('monument/mortuary-temple-of-hatshepsut', 'temple', 'Mortuary Temple of Hatshepsut', { rel: [['part_of', 'monument/deir-el-bahari']] }),
  rec('monument/tt280', 'tomb', 'TT280', { rel: [['part_of', 'monument/theban-necropolis']] }),
  rec('monument/tt22', 'tomb', 'TT22', { names: [{ t: 'Tomb of Wah', lang: 'en' }] }),
  rec('monument/mma-60', 'tomb', 'MMA 60'),
  rec('monument/karnak-temple-complex', 'archaeological-site', 'Karnak Temple Complex', { names: [{ t: 'Karnak', lang: 'en', type: 'variant' }] }),
  rec('monument/luxor-temple', 'archaeological-site', 'Luxor Temple'),
  rec('monument/luxor-international-airport', 'airport', 'Luxor International Airport', { names: [{ t: 'Luxor', lang: 'en' }] }),
  rec('monument/temple-of-amun-siwa', 'temple', 'Temple of Amun'),
  rec('monument/small-temple', 'temple', 'Small Temple', { rel: [['part_of', 'monument/deir-el-bahari']] }),
  rec('monument/abydos', 'archaeological-site', 'Abydos'),
  // The village and its ruins: two records of one site, a few hundred metres apart. The gazetteer of the ancient world knows the village.
  rec('place/saqqara', 'village', 'Saqqara', { geo: [29.871, 31.216], ext: { pleiades: '1' } }),
  rec('monument/saqqara', 'archaeological-site', 'Saqqara', { geo: [29.875, 31.218] }),
  rec('monument/bubastis', 'archaeological-site', 'Bubastis', { names: [{ t: 'Tell-Basta', lang: 'en' }, { t: 'تل بسطة', lang: 'ar' }] }),
  rec('monument/twin-a', 'temple', 'Twin Temple'),
  rec('monument/twin-b', 'temple', 'Twin Temple'),
  rec('person/thutmose-iii', 'human', 'Thutmose III', { desc: 'Pharaoh of the Eighteenth Dynasty' }),
  rec('person/thutmose-iii-scribe', 'human', 'Thutmose III', { desc: 'A scribe' }),
  rec('person/senusret-i', 'human', 'Senusret I', { rel: [['member_of', 'state/twelfth-dynasty-of-egypt']] }),
  rec('person/akhenaten', 'human', 'Akhenaten', { desc: 'pharaoh' }),
  rec('person/wah', 'human', 'Wah', { desc: 'An estate manager' }),
  // Three of the house of a king, and one of them ruled.
  rec('person/sobekemsaf-queen', 'human', 'Sobekemsaf', { desc: 'Ancient Egyptian queen consort', rel: [['member_of', 'state/twelfth-dynasty-of-egypt']] }),
  rec('person/thutmose-prince', 'human', 'Thutmose', { desc: 'Eldest son of pharaoh Amenhotep III and Queen Tiye, High Priest of Ptah' }),
  rec('person/ptolemy-eupator', 'human', 'Ptolemy Eupator', { desc: 'Egyptian Ptolemaic prince', rel: [['held_office', 'topic/pharaoh']] }),
  rec('state/twelfth-dynasty-of-egypt', 'dynasty', 'Twelfth Dynasty of Egypt', { x: { dynasty: 12 } }),
];
const ix = NameIndex.fromRecords(records);

test('normName makes museum spellings of one name equal', () => {
  assert.equal(normName('Deir el-Bahri'), normName('Dayr al Bahri'));
  assert.equal(normName('Tell el-Amarna'), normName('Tall al-‘Amarna'));
  assert.equal(normName('TT 280'), normName('TT280'));
  assert.equal(normName('Sheikh Abd el-Qurna'), normName('Shaykh ‘Abd al-Qurna'));
  assert.notEqual(normName('Abydos'), normName('Abusir'));
});

test('tomb numbers and excavation numbers are read from a locale', () => {
  assert.deepEqual(tombNumbers('Tomb of Meketre (TT 280, MMA 1101), serdab'), ['TT280']);
  assert.deepEqual(tombNumbers('Valley of the Kings, KV 62'), ['KV62']);
  assert.deepEqual(tombNumbers('Year 12 of the king'), []);
  assert.deepEqual(digNumbers('Tomb MMA 60, Chamber 3'), ['MMA 60', 'Tomb MMA 60']);
});

test('a museum spelling is tried under the names of the table', () => {
  assert.deepEqual(namesFor('Deir el-Bahri'), ['Deir el-Bahari']);
  assert.deepEqual(namesFor('Tell Basta (Bubastis)'), ['Bubastis', 'Tell Basta']);
  assert.ok(isListedPlace('Dayr al-Bahri'));
  assert.ok(!isListedPlace('Nowhere Hill'));
  assert.deepEqual(namesFor('Egypt'), []);
});

test('the closest statement wins: a tomb number, then a listed locale, then the subregion', () => {
  const tomb = resolveFindspot(ix, { region: 'Upper Egypt, Thebes', subregion: 'Deir el-Bahri', locale: 'Tomb of Meketre (TT 280)' });
  assert.deepEqual(tomb, { id: 'monument/tt280', level: 'tomb', via: 'TT280', from: 'Tomb of Meketre (TT 280)' });
  const dig = resolveFindspot(ix, { subregion: 'Deir el-Bahri', locale: 'Tomb MMA 60, Chamber 2' });
  assert.equal(dig?.id, 'monument/mma-60');
  const temple = resolveFindspot(ix, { subregion: 'Deir el-Bahri', locale: 'Temple of Hatshepsut, Hathor shrine' });
  assert.equal(temple?.id, 'monument/mortuary-temple-of-hatshepsut');
  const site = resolveFindspot(ix, { region: 'Upper Egypt, Thebes', subregion: 'Deir el-Bahri' });
  assert.deepEqual(site, { id: 'monument/deir-el-bahari', level: 'subregion', via: 'Deir el-Bahari', from: 'Deir el-Bahri' });
});

test('a tomb named by its owner is never matched by the name: many people shared a name', () => {
  const a = resolveFindspot(ix, { subregion: 'Asasif', locale: 'Tomb of Wah (MMA 1102)' });
  assert.equal(a?.id, undefined);
});

test('a locale that the table does not list is taken only inside the wider place of the record', () => {
  const inside = resolveFindspot(ix, { subregion: 'Deir el-Bahri', locale: 'Small Temple' });
  assert.equal(inside?.id, 'monument/small-temple');
  // "Temple of Amun" at Karnak is not the temple of the same name at Siwa.
  const other = resolveFindspot(ix, { subregion: 'Karnak', locale: 'Temple of Amun' });
  assert.equal(other?.id, 'monument/karnak-temple-complex');
});

test('a town is not given the record of a building that carries its name', () => {
  // "Luxor" is also a name of the airport, and the table does not turn the town into its temple.
  const a = resolveFindspot(ix, { site: 'Luxor' });
  assert.deepEqual(a, { why: 'none', tried: 'Luxor' });
  const thebes = resolveFindspot(ix, { region: 'Upper Egypt, Thebes' });
  assert.deepEqual(thebes, { why: 'none', tried: 'Upper Egypt, Thebes' });
});

test('one name, several records: the label wins over another name; of the village and its ruins, the place wins', () => {
  assert.equal(resolveFindspot(ix, { site: 'Saqqara' })?.id, 'place/saqqara');
  assert.equal(resolveFindspot(ix, { site: 'Karnak' })?.id, 'monument/karnak-temple-complex');
  assert.equal(resolveFindspot(ix, { site: 'Tell Basta' })?.id, 'monument/bubastis');
  assert.deepEqual(resolveFindspot(ix, { site: 'Twin Temple' }), { why: 'ambiguous', tried: 'Twin Temple' });
});

test('a country or a wide region is not a findspot, and an unknown site is reported', () => {
  assert.deepEqual(resolveFindspot(ix, { country: 'Egypt' }), { why: 'too-wide', tried: 'Egypt' });
  assert.deepEqual(resolveFindspot(ix, { country: 'Egypt', region: 'Upper Egypt' }), { why: 'too-wide', tried: 'Upper Egypt' });
  assert.deepEqual(resolveFindspot(ix, { country: 'Egypt', site: 'Mit-Rahineh' }), { why: 'none', tried: 'Mit-Rahineh' });
  assert.equal(resolveFindspot(ix, {}), undefined);
});

test('a new place record gives the edge on the next run with no change to the code', () => {
  const later = NameIndex.fromRecords([...records, rec('place/memphis', 'ancient-city', 'Memphis'), rec('place/thebes', 'ancient-city', 'Thebes')]);
  assert.equal(resolveFindspot(later, { country: 'Egypt', site: 'Mit-Rahineh' })?.id, 'place/memphis');
  assert.deepEqual(resolveFindspot(later, { region: 'Upper Egypt, Thebes' }), { id: 'place/thebes', level: 'region', via: 'Thebes', from: 'Upper Egypt, Thebes' });
});

// ── The context of a findspot ────────────────────────────────────────────────────────────────────────────
// Records with the shape of the real ones that the review of the objects found linked by mistake.
const land: Rec[] = [
  // Two cities of one name. The one in the Delta carries the name as its label.
  rec('place/hermopolis', 'ancient-city', 'Hermopolis', { geo: [30.95, 31.42], ext: { pleiades: '2', enwiki: 'Hermopolis (Lower Egypt)' }, imp: 2, x: { gov: 'EG12' } }),
  rec('place/el-ashmouneen', 'village', 'El-Ashmouneen', { geo: [27.77, 30.8], ext: { pleiades: '3', enwiki: 'Hermopolis' }, imp: 1, x: { gov: 'EG24' }, names: [{ t: 'Hermopolis Magna', lang: 'en' }] }),
  // A village of the Delta and an excavation site of Upper Egypt.
  rec('place/al-abadiyah', 'village', 'Al-Abadiyah', { geo: [31.3, 31.1], ext: { oad: 'EG1' }, x: { gov: 'EG15' }, names: [{ t: 'Abadiya', lang: 'en' }] }),
  rec('monument/abadiyeh', 'archaeological-site', 'Abadiyeh', { geo: [26.04, 32.39] }),
  // A hamlet of the Delta that a gazetteer also calls Nuri; the royal cemetery of Nuri in Sudan has no record.
  rec('place/izbat-ar-rawdah', 'hamlet', 'Izbat ar Rawdah', { geo: [30.9, 31.5], ext: { geonames: '1' }, x: { gov: 'EG12' }, names: [{ t: 'Nuri', lang: 'en' }] }),
  rec('place/el-khartoum', 'village', 'El-Khartoum', { geo: [30.5, 30.65], ext: { oad: 'EG2' }, x: { gov: 'EG18' } }),
  rec('monument/buhen', 'fortress', 'Buhen', { geo: [21.92, 31.28] }),
  rec('monument/sayala', 'archaeological-site', 'Sayala', { geo: [22.64, 31.87] }),
  rec('place/nubia', 'region', 'Nubia', { geo: [18.95, 32.26] }),
  // A village that no gazetteer of the ancient world knows, and the only record of its name.
  rec('place/al-bahri', 'village', 'Al Baḩrī', { ext: { wikidata: 'Q1' }, x: { gov: 'EG15' }, geo: [31.2, 30.7] }),
  rec('place/el-matmar', 'village', 'El-Matmar', { geo: [27.1, 31.33], ext: { oad: 'EG3' }, x: { gov: 'EG25' } }),
  // A hill of Thebes with its tombs.
  rec('place/thebes', 'ancient-city', 'Thebes', { geo: [25.72, 32.61] }),
  rec('place/sheikh-abd-el-qurna', 'necropolis', 'Sheikh Abd el-Qurna', { geo: [25.732, 32.607] }),
  rec('monument/tt71', 'tomb', 'TT71', { names: [{ t: 'Tomb of Senenmut', lang: 'en' }], rel: [['located_in', 'place/sheikh-abd-el-qurna']] }),
  rec('monument/tt319', 'tomb', 'TT319', { rel: [['located_in', 'place/sheikh-abd-el-qurna']] }),
  rec('monument/kampp-313', 'archaeological-site', 'Kampp 313', { names: [{ t: 'Tomb of Hatnefer and Ramose', lang: 'en' }], rel: [['located_in', 'place/sheikh-abd-el-qurna']] }),
  rec('monument/tt82', 'tomb', 'TT82', { names: [{ t: 'Tomb of Amenemhat', lang: 'en' }], rel: [['located_in', 'place/sheikh-abd-el-qurna']] }),
  rec('monument/tt97', 'tomb', 'TT97', { names: [{ t: 'Tomb of Amenemhat', lang: 'en' }], rel: [['located_in', 'place/sheikh-abd-el-qurna']] }),
  // Sites of a museum whose place field holds several names.
  rec('monument/abydos', 'archaeological-site', 'Abydos', { geo: [26.185, 31.919] }),
  rec('monument/umm-el-qaab', 'necropolis', 'Umm El Qa\'ab', { geo: [26.175, 31.908], rel: [['part_of', 'monument/abydos']] }),
  rec('place/naqada', 'town', 'Naqada', { geo: [25.9, 32.72], ext: { pleiades: '4' } }),
  rec('place/deir-el-ballas', 'archaeological-site', 'Deir el-Ballas', { geo: [26.05, 32.75], ext: { pleiades: '5' } }),
  rec('place/faiyum', 'city', 'Faiyum', { geo: [29.31, 30.84], ext: { enwiki: 'Faiyum' } }),
  rec('place/faiyum-oasis', 'oasis', 'Faiyum Oasis', { geo: [29.45, 30.58], ext: { pleiades: '6' } }),
  rec('place/giza', 'city', 'Giza', { geo: [29.99, 31.21], ext: { enwiki: 'Giza' } }),
  rec('place/giza-governorate', 'governorate', 'Giza Governorate', { geo: [29.3, 30.5] }),
];
const lx = NameIndex.fromRecords(land);

test('the region before the name tells two places of one name apart', () => {
  assert.equal(resolveFindspot(lx, { country: 'Egypt', region: 'Middle Egypt', subregion: 'Hermopolis (Ashmunein; Khemenu)' })?.id, 'place/el-ashmouneen');
  assert.equal(resolveFindspot(lx, { country: 'Egypt', region: 'Eastern Delta', subregion: 'Hermopolis' })?.id, 'place/hermopolis');
  // With no region, the article of the encyclopedia is a label of the village, and the record of more weight wins.
  assert.equal(resolveFindspot(lx, { country: 'Egypt', site: 'Hermopolis' })?.id, 'place/el-ashmouneen');
  // A village of the Delta is not the excavation site of Northern Upper Egypt.
  assert.equal(resolveFindspot(lx, { country: 'Egypt', region: 'Northern Upper Egypt', subregion: 'Abadiya', locale: 'Cemetery B' })?.id, 'monument/abadiyeh');
  assert.deepEqual(regionBoxes('Upper Egypt, Thebes').length, 1);
  assert.deepEqual(regionBoxes('Eastern Delta or Fayum').length, 2);
  assert.deepEqual(regionBoxes('Western Desert; Kharga Oasis'), regionBoxes('Kharga Oasis'));
  assert.deepEqual(regionBoxes('Canaan'), []);
});

test('a place outside Egypt gets no Egyptian village', () => {
  assert.equal(countryOf('Egypt'), 'egypt');
  assert.equal(countryOf('Sudan'), 'sudan');
  assert.equal(countryOf('Nubia (Sudan)'), 'sudan');
  assert.equal(countryOf('Egypt and Sudan'), 'both');
  assert.equal(countryOf('Egypt or Italy'), 'egypt');
  assert.equal(countryOf('Greece'), 'outside');
  assert.equal(countryOf(''), 'none');
  // Nuri is a royal cemetery in Sudan; a hamlet of the Delta that a gazetteer also calls Nuri is not it.
  assert.deepEqual(resolveFindspot(lx, { country: 'Sudan', site: 'Nuri' }), { why: 'none', tried: 'Nuri' });
  // With "Nubia" the region is still true, and it is all that is linked.
  assert.equal(resolveFindspot(lx, { country: 'Sudan', region: 'Nubia', site: 'Nuri' })?.id, 'place/nubia');
  assert.equal(resolveFindspot(lx, { country: 'Sudan / Egypt', site: 'Khartoum' })?.id, undefined);
  assert.equal(resolveFindspot(lx, { country: 'Sudan', region: 'Nubia', site: 'Buhen' })?.id, 'monument/buhen');
  // Old lists write "Sudan" for all of Nubia: an ancient site of Lower Nubia is taken, north of the border as it is.
  assert.equal(resolveFindspot(lx, { country: 'Sudan', site: 'Sayala' })?.id, 'monument/sayala');
  assert.deepEqual(resolveFindspot(lx, { country: 'Greece', region: 'Aegean', subregion: 'Island of Melos' }), { why: 'outside', tried: 'Greece, Island of Melos, Aegean' });
});

test('a village of today\'s map is taken only when the source confirms where it lies', () => {
  // "Bahri" is the end of "Deir el-Bahri"; the only record of the name is a village of the Delta.
  assert.deepEqual(resolveFindspot(lx, { country: 'Egypt', site: 'Bahri' }), { why: 'unsure', tried: 'Bahri' });
  assert.deepEqual(resolveFindspot(lx, { country: 'Egypt', site: 'Matmar' }), { why: 'unsure', tried: 'Matmar' });
  // The region confirms the one village of the name; the point that the source itself gives does too.
  assert.equal(resolveFindspot(lx, { country: 'Egypt', region: 'Northern Upper Egypt', subregion: 'Matmar' })?.id, 'place/el-matmar');
  assert.equal(resolveFindspot(lx, { country: 'Egypt', site: 'Matmar', at: [27.1, 31.3] })?.id, 'place/el-matmar');
  assert.equal(resolveFindspot(lx, { country: 'Egypt', site: 'Matmar', at: [24.4, 27.6] })?.id, undefined);
  // A wrong region refuses it.
  assert.equal(resolveFindspot(lx, { country: 'Egypt', region: 'Eastern Delta', subregion: 'Matmar' })?.id, undefined);
});

test('an object beside a tomb, or in one of two tombs, is linked to the site and not to a tomb', () => {
  const qurna = { country: 'Egypt', region: 'Upper Egypt, Thebes', subregion: 'Sheikh Abd el-Qurna' };
  assert.equal(inOneTomb('Tomb of Senenmut (TT 71)'), true);
  assert.equal(inOneTomb('below the Tomb of Senenmut (TT 71)'), false);
  assert.equal(inOneTomb('Tomb of Neferu or Khety (TT 319/311, MMA 31/508)'), false);
  assert.equal(inOneTomb('Tombs TT 65 and TT 66'), false);
  assert.equal(inOneTomb('Tomb MMA 828 (Ḫ 4), or Tomb TT 200'), false);
  assert.equal(resolveFindspot(lx, { ...qurna, locale: 'Tomb of Senenmut (TT 71)' })?.id, 'monument/tt71');
  assert.equal(resolveFindspot(lx, { ...qurna, locale: 'below the Tomb of Senenmut (TT 71)' })?.id, 'place/sheikh-abd-el-qurna');
  assert.equal(resolveFindspot(lx, { ...qurna, locale: 'Tomb of Neferu or Khety (TT 319/311, MMA 31/508)' })?.id, 'place/sheikh-abd-el-qurna');
  // The tomb below TT 71 has a record of its own, under the names of its owners, in this very site.
  assert.deepEqual(resolveFindspot(lx, { ...qurna, locale: 'Tomb of Hatnefer and Ramose (below TT 71)' }),
    { id: 'monument/kampp-313', level: 'tomb', via: 'Tomb of Hatnefer and Ramose', from: 'Tomb of Hatnefer and Ramose (below TT 71)' });
  // Two tombs of the site share the owner's name: neither is taken. In another site the name is not tried at all.
  assert.equal(resolveFindspot(lx, { ...qurna, locale: 'Tomb of Amenemhat' })?.id, 'place/sheikh-abd-el-qurna');
  assert.equal(resolveFindspot(lx, { country: 'Egypt', region: 'Upper Egypt, Thebes', locale: 'Tomb of Hatnefer and Ramose' })?.id, 'place/thebes');
});

test('several site names in one field: one place, either of two, or no link', () => {
  // A site and a part of it: the part.
  assert.equal(resolveFindspot(lx, { country: 'Egypt', sites: ['Abydos', 'Umm el-Qaab'] })?.id, 'monument/umm-el-qaab');
  // Two sites, each marked as uncertain: both, and the caller marks both as uncertain.
  const either = resolveFindspot(lx, { country: 'Egypt', sites: ['Ballas (uncertain)', 'Naqada (uncertain)'], eitherOr: true });
  assert.equal(either?.id, 'place/deir-el-ballas');
  assert.deepEqual(either && 'or' in either ? either.or : undefined, [{ id: 'place/naqada', via: 'Naqada' }]);
  // Two sites and no word on which: nothing is guessed.
  assert.deepEqual(resolveFindspot(lx, { country: 'Egypt', sites: ['Ballas', 'Naqada'] }), { why: 'several', tried: 'Ballas | Naqada' });
  assert.deepEqual(resolveFindspot(lx, { country: 'Egypt', sites: ['Abydos', 'Nowhere Hill'] }), { why: 'several', tried: 'Abydos | Nowhere Hill' });
  // "Said to be from Upper Egypt, Thebes or Northern Upper Egypt, Akhmim": the second place is no better than the first.
  assert.deepEqual(resolveFindspot(lx, { country: 'Egypt', region: 'Upper Egypt, Thebes or Northern Upper Egypt', subregion: 'Abydos' }), { why: 'several', tried: 'Upper Egypt, Thebes or Northern Upper Egypt' });
  assert.deepEqual(resolveFindspot(lx, { country: 'Egypt', site: 'Abydos or Naqada' }), { why: 'several', tried: 'Abydos or Naqada' });
  // With a region, the region is still true.
  assert.equal(resolveFindspot(lx, { country: 'Sudan', region: 'Nubia', sites: ['Halfa', 'Buhen'] })?.id, 'place/nubia');
});

// Found by reading every pair of a source name and its record (24 December 2026).
test('a neighbour, a part, one of two, or one of two of the same name is not the findspot', () => {
  const more = NameIndex.fromRecords([...land,
    rec('place/el-assasif', 'valley', 'El-Assasif', { geo: [25.7357, 32.612], names: [{ t: 'Asasif', lang: 'en' }] }),
    rec('monument/tt66', 'tomb', 'TT66', { rel: [['located_in', 'place/sheikh-abd-el-qurna']] }),
    rec('place/hibis', 'ancient-place', 'Hibis', { geo: [25.4766, 30.5559] }),
    rec('monument/temple-of-hibis', 'temple', 'Temple of Hibis', { geo: [25.4768, 30.556] }),
    rec('place/el-amrah', 'village', 'El-Amrah', { geo: [26.138, 31.985], ext: { pleiades: '7' } }),
    rec('place/athribis', 'settlement', 'Athribis', { geo: [26.511, 31.665], ext: { pleiades: '8' }, imp: 1 }),
    rec('monument/athribis', 'archaeological-site', 'Athribis', { geo: [30.467, 31.183], imp: 2 }),
    rec('place/san-el-hagar', 'village', 'San el-Hagar', { geo: [30.977, 31.88], ext: { pleiades: '9' }, imp: 1, names: [{ t: 'Tanis', lang: 'en' }] }),
    rec('place/tanis-fayum', 'ancient-place', 'Old Tanis', { geo: [29.4, 30.6], imp: 3, names: [{ t: 'Tanis', lang: 'en' }] }),
  ]);
  const thebes = 'Upper Egypt, Thebes';
  // The valley of the tomb of Meketre is not the Asasif before Deir el-Bahri.
  assert.equal(resolveFindspot(more, { region: thebes, subregion: 'Asasif' })?.id, 'place/el-assasif');
  assert.equal(resolveFindspot(more, { region: thebes, subregion: 'Southern Asasif', locale: 'Tomb of Wah (MMA 1102)' })?.id, 'place/thebes');
  assert.equal(resolveFindspot(more, { region: thebes, subregion: 'Southern Asasif, unfinished temple area' })?.id, 'place/thebes');
  // The town is not its temple.
  assert.equal(resolveFindspot(more, { region: 'Western Desert; Kharga Oasis', subregion: 'Hibis' })?.id, 'place/hibis');
  // Two sites, two tombs: neither. One tomb of two people is one tomb.
  assert.deepEqual(resolveFindspot(more, { country: 'Egypt', site: 'Amrah, el- and Abydos' }), { why: 'several', tried: 'Amrah, el- and Abydos' });
  assert.equal(resolveFindspot(more, { region: thebes, subregion: 'Sheikh Abd el-Qurna', locale: 'Tomb of Dagi (MMA 807) and Tomb TT 66' })?.id, 'place/sheikh-abd-el-qurna');
  assert.equal(resolveFindspot(more, { region: thebes, subregion: 'Sheikh Abd el-Qurna', locale: 'Tomb of Hatnefer and Ramose' })?.id, 'monument/kampp-313');
  assert.equal(resolveFindspot(more, { country: 'Egypt', site: 'Tomb of Iniuia and Iuy, Thebes' })?.id, 'place/thebes');
  // Two sites of one name, both known: the source has to say which. A known site comes before an obscure one.
  assert.deepEqual(resolveFindspot(more, { site: 'Athribis' }), { why: 'ambiguous', tried: 'Athribis' });
  assert.equal(resolveFindspot(more, { country: 'Egypt', site: 'Tanis' })?.id, 'place/san-el-hagar');
});

test('"Fayum" is the region and not the city; a governorate is not the city of its name', () => {
  assert.equal(resolveFindspot(lx, { country: 'Egypt', region: 'Fayum' })?.id, 'place/faiyum-oasis');
  assert.equal(resolveFindspot(lx, { country: 'Egypt', site: 'Medinet el-Fayum' })?.id, 'place/faiyum');
  assert.equal(resolveFindspot(lx, { country: 'Egypt', region: 'Giza', regionIs: 'governorate', site: 'Al Manṣūrīyah' })?.id, 'place/giza-governorate');
  assert.equal(resolveFindspot(lx, { country: 'Egypt', site: 'Giza' })?.id, 'place/giza');
});

test('reign texts give the names of the rulers', () => {
  assert.deepEqual(reignNames('reign of Thutmose III'), { names: ['Thutmose III'], uncertain: false });
  assert.deepEqual(reignNames('Joint reign of Hatshepsut and Thutmose III'), { names: ['Hatshepsut', 'Thutmose III'], uncertain: false });
  assert.deepEqual(reignNames('reign of Senwosret I or later'), { names: ['Senwosret I'], uncertain: true });
  assert.deepEqual(reignNames(undefined), { names: [], uncertain: false });
});

test('a ruler is found under the spelling of the museum, and only a person who ruled is taken', () => {
  assert.deepEqual(rulerNames('Sesostris I'), ['Sesostris I', 'Senusret I']);
  assert.equal(resolveRuler(ix, 'Senwosret I').id, 'person/senusret-i');
  assert.equal(resolveRuler(ix, 'Thutmosis III').id, 'person/thutmose-iii');
  assert.equal(resolveRuler(ix, 'Tuthmosis III').id, 'person/thutmose-iii');
  assert.equal(resolveRuler(ix, 'Amenophis IV').id, 'person/akhenaten');
  assert.equal(resolveRuler(ix, 'Wah').id, undefined);
  assert.equal(resolveRuler(ix, 'Nobody II').id, undefined);
  // "Sobekemsaf" in the reign text of a museum is a king, and the wife or the son of a king is not taken for one.
  assert.equal(resolveRuler(ix, 'Sobekemsaf').id, undefined);
  assert.equal(resolveRuler(ix, 'Thutmose').id, undefined);
  assert.equal(resolveRuler(ix, 'Ptolemy Eupator').id, 'person/ptolemy-eupator');
});

test('a dynasty number gives the dynasty record', () => {
  assert.equal(ix.dynasty(12), 'state/twelfth-dynasty-of-egypt');
  assert.equal(ix.dynasty(13), undefined);
});
