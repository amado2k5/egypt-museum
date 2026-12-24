import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { paxPath, tarEntries } from '../tools/ingest/lib/tar.ts';
import { aicSpot } from '../tools/ingest/objects/aic.ts';
import { dateWords, fitzPlace, inEgypt, isEgyptianPlace } from '../tools/ingest/objects/fitzwilliam.ts';
import { descFor, dynastyNumbers, isGenericTitle, labelFor, spotCertainty, spotPredicate, spotText, tidyTitle } from '../tools/ingest/objects/lib.ts';
import { isModernMet, isPlaceholder } from '../tools/ingest/objects/met.ts';
import { pennList, pennPlace, worthARecord } from '../tools/ingest/objects/penn.ts';
import { dimensionText, mapVessel, modelRecord, periodDoubt, vesselSpot, vesselText, type ModelNote } from '../tools/ingest/objects/petrie.ts';
import { commaParts, siPlace } from '../tools/ingest/objects/smithsonian.ts';
import { aboutEgypt, splitTitle } from '../tools/ingest/objects/wellcome.ts';
import { tarHeader, tarPadding, TAR_END } from '../tools/media/lib/tar-write.ts';

test('label: the title, or the object name with the date when the title is empty or generic', () => {
  assert.equal(labelFor({ title: 'Statue of Hatshepsut', name: 'Statue', dateText: 'ca. 1479–1458 B.C.' }, 'statue'), 'Statue of Hatshepsut');
  assert.equal(labelFor({ title: 'Scarab', name: 'Scarab', dateText: 'ca. 1479–1458 B.C.' }, 'scarab'), 'Scarab, ca. 1479–1458 B.C.');
  assert.equal(labelFor({ title: '', name: 'Shabti, worker', dateText: '' }, 'shabti'), 'Shabti');
  assert.equal(labelFor({ name: undefined, title: undefined }, 'artefact'), 'Artefact');
  assert.ok(isGenericTitle('Relief fragment'));
  assert.ok(!isGenericTitle('Shabti Nauny'));
  assert.equal(tidyTitle('  "Book of the Dead" . '), 'Book of the Dead');
});

test('desc: one sentence from the fields of the source, with no word said twice', () => {
  const d = descFor({
    sid: '1', url: 'https://example.org/1', name: 'Shabti, worker', medium: 'Faience', period: 'Third Intermediate Period',
    dynasty: 'Dynasty 21', dateText: 'ca. 1050 B.C.', spot: { type: 'From', country: 'Egypt', region: 'Upper Egypt, Thebes', subregion: 'Deir el-Bahri' },
  }, 'shabti');
  assert.equal(d, 'Shabti (faience), Third Intermediate Period, Dynasty 21, ca. 1050 B.C., from Egypt, Upper Egypt, Thebes, Deir el-Bahri.');
  const twice = descFor({ sid: '2', url: 'https://example.org/2', name: 'textile', period: 'Mamluk period', dateText: 'Mamluk period (1250–1517), 14th century' }, 'textile');
  assert.equal(twice, 'Textile, Mamluk period (1250–1517), 14th century.');
  const long = descFor({ sid: '3', url: 'https://example.org/3', name: 'Band', medium: 'Warp: S-spun linen. Wefts: S-spun wool.' }, 'textile');
  assert.equal(long, 'Band.');
});

test('a statement of place gives found_at, made_in or no edge', () => {
  assert.equal(spotPredicate('From'), 'found_at');
  assert.equal(spotPredicate('Probably from'), 'found_at');
  assert.equal(spotPredicate('Made in'), 'made_in');
  assert.equal(spotPredicate('Country of Origin'), 'made_in');
  assert.equal(spotPredicate('Purchased in'), undefined);
  assert.equal(spotPredicate('Used in'), undefined);
  assert.equal(spotPredicate('Associated with'), undefined);
  assert.equal(spotCertainty('Probably from'), 'probably');
  assert.equal(spotCertainty('Said to be from'), 'said to be');
  assert.equal(spotCertainty('From near'), 'near');
  assert.equal(spotCertainty('From'), undefined);
  assert.equal(spotText({ type: 'From', country: 'Egypt', region: 'Upper Egypt', site: 'Qena' }), 'From Egypt, Upper Egypt, Qena');
  assert.equal(spotText({}), '');
});

test('dynasty numbers in the forms of the museums', () => {
  assert.deepEqual(dynastyNumbers('Dynasty 12–13'), [12, 13]);
  assert.deepEqual(dynastyNumbers('18th-19th Dynasty'), [18, 19]);
  assert.deepEqual(dynastyNumbers('Eighteenth Dynasty'), [18]);
  assert.deepEqual(dynastyNumbers('New Kingdom'), []);
  assert.deepEqual(dynastyNumbers(undefined), []);
});

test('the Met: placeholder cards and modern replicas', () => {
  assert.ok(isPlaceholder('https://images.metmuseum.org/CRDImages/eg/original/image-number-only.jpg'));
  assert.ok(isPlaceholder('https://images.metmuseum.org/CRDImages/eg/original/Images-Restricted.jpg'));
  assert.ok(!isPlaceholder('https://images.metmuseum.org/CRDImages/eg/original/DP112589.jpg'));
  assert.ok(isModernMet({ objectID: 1, objectName: 'Scarab (replica)' }));
  assert.ok(isModernMet({ objectID: 1, period: 'Modern' }));
  assert.ok(!isModernMet({ objectID: 1, period: 'Late Period and Modern' }));
  assert.ok(!isModernMet({ objectID: 1, objectName: 'Facsimile', period: 'New Kingdom' }));
});

test('the Art Institute of Chicago hedges inside the name of the place', () => {
  assert.deepEqual(aicSpot('Egypt', 'possibly Akhmin'), { type: 'Possibly made in', country: 'Egypt', site: 'Akhmin' });
  assert.deepEqual(aicSpot('Egypt', 'probably from Hawara, Egypt'), { type: 'Probably made in', country: 'Egypt', site: 'Hawara' });
  assert.deepEqual(aicSpot('Egypt', 'Memphis, Egypt'), { type: 'Made in', country: 'Egypt', site: 'Memphis' });
  assert.deepEqual(aicSpot('Egypt', undefined), { type: 'Made in', country: 'Egypt' });
});

test('the Smithsonian writes a place in three ways', () => {
  assert.deepEqual(commaParts('Fayum District (Fayyum, Faiyum), Upper Egypt, Egypt'), ['Fayum District (Fayyum, Faiyum)', 'Upper Egypt', 'Egypt']);
  assert.deepEqual(siPlace('Place', 'Helwan, Cairo, Lower Egypt, Egypt, Africa'),
    { type: 'From', country: 'Egypt', region: 'Lower Egypt', subregion: 'Cairo', site: 'Helwan' });
  assert.deepEqual(siPlace('place made', 'Egypt: Al Uqşur, Luxor'), { type: 'Made in', country: 'Egypt', region: 'Al Uqşur', subregion: undefined, site: 'Luxor' });
  assert.deepEqual(siPlace('made in', 'possibly Port Said, Egypt'), { type: 'Possibly made in', country: 'Egypt', region: undefined, subregion: undefined, site: 'Port Said' });
  assert.equal(siPlace('Place', 'Giza Plateau (not certain), Lower Egypt (not certain), Egypt, Africa')?.type, 'Possibly from');
  assert.equal(siPlace('Place', 'Cairo (purchased here), Lower Egypt, Egypt, Africa')?.type, 'Purchased in');
  assert.equal(siPlace('Place', 'Alexandria (near), Northern, Egypt, Africa')?.type, 'From near');
  assert.equal(siPlace('Place', 'Not Given, Egypt, Africa')?.site, undefined);
  assert.equal(siPlace('possibly made in', 'Egypt, Syria, Lebanon')?.country, 'Egypt, Syria, Lebanon');
  // Not Egypt: a town named Egypt in the United States, a place that is only shown, a style.
  assert.equal(siPlace('Place', 'Egypt, Chatham County, North Carolina, United States, North America'), undefined);
  assert.equal(siPlace('place depicted', 'Alexandria, Egypt'), undefined);
  assert.equal(siPlace('Place', 'Egypto-Arabic'), undefined);
});

test('Wellcome Collection: what a work shows and how it was made; works that do not name Egypt are left out', () => {
  assert.deepEqual(splitTitle('The temple at Karnac, Thebes, Egypt. Coloured lithograph by Louis Haghe, 1849, after David Roberts, 1838.'),
    { shows: 'The temple at Karnac, Thebes, Egypt', made: 'Coloured lithograph by Louis Haghe, 1849, after David Roberts, 1838' });
  assert.deepEqual(splitTitle('A mummy brought from Egypt'), { shows: 'A mummy brought from Egypt', made: '' });
  assert.ok(aboutEgypt('The pyramids at Giza. Photograph.', []));
  assert.ok(aboutEgypt('A street scene', ['Cairo (Egypt)']));
  assert.ok(!aboutEgypt('A Tibetan banner', ['Tibet']));
  assert.ok(!aboutEgypt('General Tom Thumb : exhibiting every day in the Egyptian Hall, Piccadilly', ['Dwarfs']));
  assert.deepEqual(splitTitle('Luxor, Egypt; blacksmith selling his wares. Trades such as smithing are often performed by landless villagers.'),
    { shows: 'Luxor, Egypt; blacksmith selling his wares. Trades such as smithing are often performed by landless villagers.', made: '' });
});

test('Penn: lists with commas, the place, and the rule for a row that is worth a record', () => {
  assert.deepEqual(pennList('New Kingdom,Eighteenth Dynasty'), ['New Kingdom', 'Eighteenth Dynasty']);
  assert.deepEqual(pennList('Amos II\\, Septuagint Version'), ['Amos II, Septuagint Version']);
  assert.deepEqual(pennPlace({ placeName: 'Egypt,Mit-Rahineh', siteName: '' }), { country: 'Egypt', region: undefined, site: 'Mit-Rahineh' });
  assert.deepEqual(pennPlace({ placeName: 'Egypt', siteName: 'Abydos' }), { country: 'Egypt', region: undefined, site: 'Abydos' });
  assert.ok(worthARecord({ objectName: 'Amulet', title: '', placeName: 'Egypt,Meydum', siteName: '', dateMade: '', period: '' }));
  assert.ok(worthARecord({ objectName: 'Amulet', title: '', placeName: 'Egypt', siteName: '', dateMade: '', period: 'New Kingdom' }));
  assert.ok(!worthARecord({ objectName: 'Amulet', title: '', placeName: 'Egypt', siteName: '', dateMade: '', period: '' }));
  assert.ok(!worthARecord({ objectName: '', title: '', placeName: 'Egypt,Meydum', siteName: '', dateMade: '100 CE', period: '' }));
});

test('the Fitzwilliam: one string for the spot, the site and the country; coordinates decide for a bare name', () => {
  assert.deepEqual(fitzPlace('Naukratis Egypt'), { site: 'Naukratis', unsure: false });
  assert.deepEqual(fitzPlace('Tell el Amarna ? Egypt'), { site: 'Tell el Amarna', unsure: true });
  assert.deepEqual(fitzPlace('foundation deposit of Ahmose Abydos Egypt'), { site: 'Abydos', locale: 'foundation deposit of Ahmose', unsure: false });
  assert.deepEqual(fitzPlace('El Amrah and Abydos Egypt'), { site: 'El Amrah and Abydos', unsure: false });
  assert.deepEqual(fitzPlace('San el Hagar (Tanis) Egypt'), { site: 'San el Hagar (Tanis)', unsure: false });
  assert.deepEqual(fitzPlace('Amarna, el- Egypt'), { site: 'el-Amarna', unsure: false });
  assert.deepEqual(fitzPlace('Egypt'), { unsure: false });
  assert.ok(inEgypt(25.7, 32.6)); // Luxor
  assert.ok(inEgypt(31.2, 29.9)); // Alexandria
  assert.ok(!inEgypt(38.3, 23.3)); // Thebes in Greece
  assert.ok(!inEgypt(40.2, 26.4)); // Abydos on the Hellespont
  assert.ok(!inEgypt(31.5, 34.5)); // Gaza
  assert.ok(!inEgypt(15.6, 32.5)); // Khartoum
  assert.ok(isEgyptianPlace({ title: 'Thebes (Egypt)' }));
  assert.ok(!isEgyptianPlace({ title: 'Thebes', lat: 38.3, lng: 23.3 }));
  assert.equal(dateWords(-1773, -1650), '1773–1650 BCE');
  assert.equal(dateWords(undefined, undefined), undefined);
});

test('the Petrie vessels: the words of the deposit with its doubt, and no place where it gives none', () => {
  const catalogue = { accession: 'UC4356', catalogue_identifier: 'LDUCE-UC4356', material: 'Basalt', period: 'Possibly Naqada II', site: 'Naqada, Cemetery T', tomb: 'T16',
    dimensions: [{ label: 'Height', value: 8, unit: 'cm' }, { label: 'Diameter', value: 6.8, unit: 'cm', qualifier: '(rim)' }] };
  assert.equal(vesselText(catalogue), 'Stone vessel of basalt, possibly Naqada II, from Naqada, Cemetery T, tomb T16.');
  assert.equal(vesselText({ accession: 'x', catalogue_identifier: 'x', material: 'Andesite' }), 'Stone vessel of andesite.');
  assert.deepEqual(vesselSpot(catalogue), { type: 'From', country: 'Egypt', site: 'Naqada', locale: 'Cemetery T, tomb T16' });
  assert.equal(vesselSpot({ ...catalogue, site: undefined }), undefined);
  assert.equal(dimensionText(catalogue), 'Height 8 cm; diameter (rim) 6.8 cm');
  assert.equal(periodDoubt('Possibly Naqada II'), 'possibly');
  assert.equal(periodDoubt('Naqada period (research attribution)'), 'research attribution');
  assert.equal(periodDoubt('Naqada II'), undefined);
  const n: ModelNote = { accession: 'UC4356', capture: 'UC4356-hi', member: 'Publish/UC4356-hi.stl', method: 'Holes were filled.', original_triangles: 900000, triangles: 39999,
    p95_mm: 0.01, max_mm: 0.2, bytes: 490000, catalogue };
  const rec = modelRecord(n, 'A round vessel.')('object/petrie-uc4356');
  assert.deepEqual(rec.play, { key: 'petrie/uc4356.glb', n: 490000 });
  assert.equal(rec.x?.repaired, true, 'a file that the makers repaired says so');
  assert.equal(modelRecord({ ...n, method: 'Publication copy of one whole raw capture. No mesh completion.' }, 'x')('object/x').x?.repaired, undefined);
  assert.equal(mapVessel(n, 'x').periodCert, 'possibly');
});

test('the tar reader gives the wanted files of a .tar.gz and understands long names', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'egypt-tar-'));
  try {
    const a = Buffer.from('{"a":1}');
    const b = Buffer.from('skip me');
    const c = Buffer.from('{"c":3}'.repeat(200));
    const longName = `json/objects-json/${'d'.repeat(120)}.json`;
    const pax = Buffer.from(`${String(`path=${longName}\n`.length + 4).padStart(3, ' ')} path=${longName}\n`);
    const paxHeader = tarHeader('PaxHeader', pax.length);
    paxHeader.write('x', 156, 'ascii');
    // The checksum of the changed header.
    paxHeader.fill(0x20, 148, 156);
    paxHeader.write(paxHeader.reduce((s, x) => s + x, 0).toString(8).padStart(6, '0') + '\0 ', 148, 'ascii');
    const tar = Buffer.concat([
      tarHeader('json/objects-json/object-1.json', a.length), a, tarPadding(a.length),
      tarHeader('json/other/readme.txt', b.length), b, tarPadding(b.length),
      paxHeader, pax, tarPadding(pax.length),
      tarHeader('short-name', c.length), c, tarPadding(c.length),
      TAR_END,
    ]);
    const file = join(dir, 't.tar.gz');
    writeFileSync(file, gzipSync(tar));
    const got: [string, string][] = [];
    for await (const e of tarEntries(file, (n) => n.startsWith('json/objects-json/'))) got.push([e.name, e.data.toString('utf8').slice(0, 7)]);
    assert.deepEqual(got, [['json/objects-json/object-1.json', '{"a":1}'], [longName, '{"c":3}']]);
    assert.equal(paxPath(Buffer.from('18 path=some/name\n')), 'some/name');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
