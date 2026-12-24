import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  digNumbers, isListedPlace, NameIndex, namesFor, normName, reignNames, resolveFindspot, resolveRuler, rulerNames, tombNumbers,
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
  rec('place/saqqara', 'village', 'Saqqara'),
  rec('monument/saqqara', 'archaeological-site', 'Saqqara'),
  rec('monument/bubastis', 'archaeological-site', 'Bubastis', { names: [{ t: 'Tell-Basta', lang: 'en' }, { t: 'تل بسطة', lang: 'ar' }] }),
  rec('monument/twin-a', 'temple', 'Twin Temple'),
  rec('monument/twin-b', 'temple', 'Twin Temple'),
  rec('person/thutmose-iii', 'human', 'Thutmose III', { desc: 'Pharaoh of the Eighteenth Dynasty' }),
  rec('person/thutmose-iii-scribe', 'human', 'Thutmose III', { desc: 'A scribe' }),
  rec('person/senusret-i', 'human', 'Senusret I', { rel: [['member_of', 'state/twelfth-dynasty-of-egypt']] }),
  rec('person/akhenaten', 'human', 'Akhenaten', { desc: 'pharaoh' }),
  rec('person/wah', 'human', 'Wah', { desc: 'An estate manager' }),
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
  assert.deepEqual(tomb, { id: 'monument/tt280', level: 'tomb', via: 'TT280' });
  const dig = resolveFindspot(ix, { subregion: 'Deir el-Bahri', locale: 'Tomb MMA 60, Chamber 2' });
  assert.equal(dig?.id, 'monument/mma-60');
  const temple = resolveFindspot(ix, { subregion: 'Deir el-Bahri', locale: 'Temple of Hatshepsut, Hathor shrine' });
  assert.equal(temple?.id, 'monument/mortuary-temple-of-hatshepsut');
  const site = resolveFindspot(ix, { region: 'Upper Egypt, Thebes', subregion: 'Deir el-Bahri' });
  assert.deepEqual(site, { id: 'monument/deir-el-bahari', level: 'subregion', via: 'Deir el-Bahari' });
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

test('one name, several records: the label wins over another name, a place wins over a monument', () => {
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
  assert.deepEqual(resolveFindspot(later, { region: 'Upper Egypt, Thebes' }), { id: 'place/thebes', level: 'region', via: 'Thebes' });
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
});

test('a dynasty number gives the dynasty record', () => {
  assert.equal(ix.dynasty(12), 'state/twelfth-dynasty-of-egypt');
  assert.equal(ix.dynasty(13), undefined);
});
