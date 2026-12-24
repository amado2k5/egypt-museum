import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { paxPath, tarEntries } from '../tools/ingest/lib/tar.ts';
import { aicSpot } from '../tools/ingest/objects/aic.ts';
import { dateWords, fitzPlace, inEgypt, isEgyptianPlace, mapFitz, type Fitz } from '../tools/ingest/objects/fitzwilliam.ts';
import { ancientOrModern, datesOf, descFor, dynastyNumbers, dynastyTerms, isGenericTitle, labelDate, labelFor, nameHead, placeHedge, plain, sharedEntities, spotCertainty, spotPredicate, spotText, tidyTitle } from '../tools/ingest/objects/lib.ts';
import { dateWords as clevelandDate, isModernWork, ofEgypt } from '../tools/ingest/objects/cleveland.ts';
import { address, isModernMet, isPlaceholder, mapMet } from '../tools/ingest/objects/met.ts';
import { pennList, pennPlace, worthARecord } from '../tools/ingest/objects/penn.ts';
import { dimensionText, mapVessel, modelRecord, periodDoubt, vesselSpot, vesselText, type ModelNote } from '../tools/ingest/objects/petrie.ts';
import { commaParts, siNumbers, siPlace } from '../tools/ingest/objects/smithsonian.ts';
import { mapWalters, ofAnotherLand } from '../tools/ingest/objects/walters.ts';
import { aboutEgypt, kindWords, splitTitle } from '../tools/ingest/objects/wellcome.ts';
import { objectKind } from '../tools/ingest/lib/object-kind.ts';
import { tarHeader, tarPadding, TAR_END } from '../tools/media/lib/tar-write.ts';

test('label: the title, or the object name with the date when the title is empty or generic', () => {
  assert.equal(labelFor({ title: 'Statue of Hatshepsut', name: 'Statue', dateText: 'ca. 1479–1458 B.C.' }, 'statue'), 'Statue of Hatshepsut');
  // The date in a label is in the house style ("BCE"); the fact "date" keeps the words of the museum ("B.C.").
  // (Until the review of the objects the label kept "B.C.", and a page showed both styles.)
  assert.equal(labelFor({ title: 'Scarab', name: 'Scarab', dateText: 'ca. 1479–1458 B.C.' }, 'scarab'), 'Scarab, ca. 1479–1458 BCE');
  assert.equal(labelFor({ title: '', name: 'Ink saucer', dateText: 'ca. 1802–1640 B.C. check' }, 'vessel'), 'Ink saucer, ca. 1802–1640 BCE');
  assert.equal(labelFor({ title: '', name: 'Necklace', dateText: 'ca. 1900–1850 B.C..' }, 'jewellery'), 'Necklace, ca. 1900–1850 BCE');
  assert.equal(labelFor({ title: '', name: 'Anklet', dateText: 'A.D. 3rd century' }, 'jewellery'), 'Anklet, 3rd century CE');
  assert.equal(labelDate('30 B.C.–A.D. 364'), '30 BCE–364 CE');
  assert.equal(labelDate('A.D. 1913–1916; original ca. 1400 B.C.'), '1913–1916 CE; original ca. 1400 BCE');
  // A doubt on the first term of the name stays in the label.
  assert.equal(labelFor({ title: '', name: 'Weight (uncertain)', dateText: '' }, 'weight'), 'Weight (uncertain)');
  assert.equal(labelFor({ title: '', name: 'razor, perhaps', dateText: '' }, 'tool'), 'Razor, perhaps');
  assert.equal(labelFor({ title: '', name: 'Flesh (?)', dateText: '' }, 'statue'), 'Flesh (?)');
  assert.equal(nameHead('Hexagonal Jug, Perfume (uncertain)'), 'Hexagonal Jug');
  assert.equal(nameHead('Shabti, worker, Nauny'), 'Shabti');
  assert.equal(plain('Wood (<em>Ficus sycomorus</em>?)'), 'Wood (Ficus sycomorus?)');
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
  assert.equal(d, 'Shabti (faience), Third Intermediate Period, Dynasty 21, ca. 1050 BCE, from Egypt, Upper Egypt, Thebes, Deir el-Bahri.');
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
  // A word is read whole. Penn calls the line of the Ptolemies its "Thirty-Third Dynasty" (always beside
  // "Ptolemaic Period", 305-30 BCE): it is not the Third Dynasty, and it is no dynasty of the numbered list.
  assert.deepEqual(dynastyNumbers('Ptolemaic Period, Thirty-Third Dynasty'), []);
  assert.deepEqual(dynastyNumbers('Late Period, Twenty-Sixth Dynasty'), [26]);
  assert.deepEqual(dynastyNumbers('Third Dynasty'), [3]);
  assert.deepEqual(dynastyNumbers('Old Kingdom, Fifth Dynasty, Sixth Dynasty'), [5, 6]);
  assert.deepEqual(dynastyNumbers('Thirtieth Dynasty'), [30]);
  // The fact "dynasty" holds a dynasty, and no period that has the word in its name.
  assert.equal(dynastyTerms(['Egyptian Predynastic Period']), undefined);
  assert.equal(dynastyTerms(['Egyptian Early Dynastic']), undefined);
  assert.equal(dynastyTerms(['Pre-1st Dynasty']), undefined);
  assert.equal(dynastyTerms(['New Kingdom', 'Eighteenth Dynasty']), 'Eighteenth Dynasty');
  assert.equal(dynastyTerms(['Ptolemaic Period', 'Thirty-Third Dynasty']), 'Thirty-Third Dynasty');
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
  assert.deepEqual(siPlace('place made', 'Egypt: Al Uqşur, Luxor'), { type: 'Made in', country: 'Egypt', region: 'Al Uqşur', subregion: undefined, site: 'Luxor', governorate: true });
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
  assert.equal(splitTitle('Rock tombs at Beni Hassan. This painting, from the tomb of Khnumenhotep, shows him with a draw net.').made, '');
  assert.ok(aboutEgypt('The pyramids at Giza. Photograph.', []));
  assert.ok(aboutEgypt('A street scene', ['Cairo (Egypt)']));
  assert.ok(!aboutEgypt('A Tibetan banner', ['Tibet']));
  assert.ok(!aboutEgypt('General Tom Thumb : exhibiting every day in the Egyptian Hall, Piccadilly', ['Dwarfs']));
  assert.deepEqual(splitTitle('Luxor, Egypt; blacksmith selling his wares. Trades such as smithing are often performed by landless villagers.'),
    { shows: 'Luxor, Egypt; blacksmith selling his wares. Trades such as smithing are often performed by landless villagers.', made: '' });
});

test('Wellcome Collection: words that only sound Egyptian, another country, and words that count in a title alone', () => {
  // A bare pyramid or obelisk is not Egypt; the pyramids of a place and a pyramid in a view are.
  assert.ok(!aboutEgypt('An ornate garden obelisk decorated with urns and cherubs. Etching by J. Schynvoet.', ['Monuments', 'Obelisks', 'Pyramids']));
  assert.ok(!aboutEgypt('A number of men have formed a pyramid as part of a gymnastic exercise. Process print.', []));
  assert.ok(aboutEgypt('The outside and inside of the first pyramid', []));
  assert.ok(aboutEgypt('A jerboa, with pyramids in the background. Etching.', []));
  // The heading "Mummies" is given to a museum of the Congo; a mummy in a title is what the picture shows.
  assert.ok(!aboutEgypt('Musée du Congo, Tervuren, Belgium: one of five interior scenes. Collotype.', ['Museums', 'Mummies']));
  assert.ok(aboutEgypt('Profile view of a mummified male head', []));
  // Things that only sound Egyptian.
  assert.ok(!aboutEgypt('The Egyptian or drug bazaar at Constantinople. Watercolour by J. F. Lewis.', ['Istanbul']));
  assert.ok(!aboutEgypt('London Pavilion : the Egyptian Giant : every evening.', ['Giants (Folklore)', 'Egyptian Giant.']));
  assert.ok(!aboutEgypt('What the doctor found : in the body of Frank Wilson, who was operated on in a hospital at Cairo (Ill.)', []));
  assert.ok(!aboutEgypt("Bullock's Museum, (Egyptian Hall or London Museum), Piccadilly. Engraving, 1818.", ['Architecture, Egyptian', 'London']));
  // Another country, and Egypt itself not named.
  assert.ok(!aboutEgypt('Battle of Omdurman, Sudan: troops are massing next to the River Nile. Chromolithograph.', ['Nile River', 'Sudan - History']));
  assert.ok(!aboutEgypt('James Bruce of Kinnaird, having reached a fountain at Gisha (Abyssinia) regarded as the source of the Nile', ['Nile River', 'Ethiopia']));
  assert.ok(aboutEgypt('A woman in Cairo holding a child, accompanied by an Abyssinian slave woman. Coloured lithograph.', ['Cairo']));
  assert.ok(aboutEgypt('Egyptian and Sudanese soldiers on the Nile in Egypt, on their way to the Sudan. Wood engraving.', []));
  // Places and names that the first rule did not know.
  assert.ok(aboutEgypt('Mortuary temple of Queen Hatshepsut, Deir el-Bahri, Thebes.', []));
  assert.ok(aboutEgypt('Cloud formation as seen in Thebes, November 3rd 1862.', ['Cloud']));
  assert.ok(!aboutEgypt('Oedipus, king of Thebes. Engraving.', []));
  assert.ok(aboutEgypt('The fatal wounding of Sir Ralph Abercrombie at Alexandria, 1801. Line engraving.', ['Battles']));
  assert.ok(aboutEgypt('The execution of Suleiman Daoud by hanging in the Great Square. Wood engraving.', ['Alexandria']));
  assert.ok(!aboutEgypt('Smyrnium olusatrum L. The English name may derive from Alexandria or Alexander the Great.', ['Herbal remedies']));
  assert.ok(!aboutEgypt('Saint Catherine of Alexandria. Engraving.', ['Saints']));
  assert.ok(aboutEgypt('Goddess Hathorfeeding her son Ihy, wall relief', []));
  assert.ok(aboutEgypt('Colossal head of the Sphynx, frontal view.', []));
});

test('Wellcome Collection: a work is a picture or a book unless the catalogue says that it is a museum object', () => {
  const kind = (shows: string, made = '', genres: string[] = [], number?: string) => objectKind(kindWords({ shows, made, genres, number }));
  assert.equal(kind('The temple at Karnac', 'Coloured lithograph by Louis Haghe, 1849'), 'print');
  assert.equal(kind('A mummy brought from Egypt', '', ['Bookplates']), 'print');
  assert.equal(kind('A voyage to the Levant: or, travels in the principal parts of Asia Minor', '', ['Travel literature']), 'book');
  assert.equal(kind('The tender mercies of Bonaparte in Egypt! : Britons beware', '', ['Ephemera', 'Broadsides', 'Posters']), 'document');
  assert.equal(kind('A bazaar in Cairo', '', ['Oil paintings', 'Paintings']), 'painting');
  assert.equal(kind('Seals: Egyptian and Syrian, Group 16', '', ['Museum object']), 'seal');
  assert.equal(kind('El-Amarna, Egypt; washing pots and pans in the Nile', '', [], 'N0022561'), 'photograph');
  assert.equal(kind('Papyros Ebers : das hermetische Buch über die Arzeneimittel der alten Ägypter / herausgegeben von Georg Ebers', '', [], 'L0002145'), 'book');
  assert.equal(kind('De medicina Ægyptiorum libri quatuor / [Prosper Alpini]', '', [], 'L0005845'), 'book');
  assert.equal(kind('Nubian Females: Kanoosee Tribe. Philae. In Oriental album : characters, costumes, and modes of life / with descriptions', '', [], 'L0071553'), 'print');
  assert.equal(kind('Arrival of some foreigners in Egypt. From Beni Hassan Plate XII.', '', [], 'L0027408'), 'print');
  assert.equal(kind('Limestone jackal-headed canopic jar, used to house removed stomach', '', [], 'L0035525'), 'canopic-jar');
  assert.equal(kind('Egyptian Papyrus, Hieratic funerary liturgy 300-30 BC', '', [], 'L0015012'), 'papyrus');
  // A genre of prints comes before "Sketches" and "Photographs": the work is the print of a sketch.
  assert.equal(kind('Drunken sailors round a table as a man recounts the Battle of the Nile', '', ['Book illustrations', 'Sketches', 'Photomechanical prints', 'Prints']), 'print');
  assert.equal(kind('Wellcome Historical Medical Museum: casts of Egyptian reliefs', '', [], 'L0014519'), 'photograph');
  assert.equal(kind('View of friezes in the Egyptian gallery in the WHMM', '', [], 'L0017316'), 'photograph');
  assert.equal(kind('Cloud formation as seen in Thebes, November 3rd 1862. (Glass negative of a sketch)', '', [], 'L0041083'), 'photograph');
  assert.equal(kind("Dedication page by Sir James M'Gregor in 'Medical Sketches of the expedition to Egypt, from India'", '', [], 'L0040240'), 'book');
});

test('the Met: an address with spaces can be followed, and the subject terms reach the prophet rule', () => {
  assert.equal(address('https://images.metmuseum.org/CRDImages/eg/original/16.10.400  1.jpg'), 'https://images.metmuseum.org/CRDImages/eg/original/16.10.400%20%201.jpg');
  assert.equal(address('https://images.metmuseum.org/CRDImages/eg/original/DP342611.jpg'), 'https://images.metmuseum.org/CRDImages/eg/original/DP342611.jpg');
  assert.equal(address(undefined), undefined);
  const o = mapMet({ objectID: 1, title: 'Fragment of a hanging', tags: ['Christ', 'Virgin Mary'], isPublicDomain: true, primaryImage: 'https://images.metmuseum.org/a  b.jpg' }, { url: 'https://images.metmuseum.org/a  b.jpg', licence: 'CC0' });
  assert.deepEqual(o.subjects, ['Christ', 'Virgin Mary']);
  assert.equal(o.images?.[0].url, 'https://images.metmuseum.org/a%20%20b.jpg');
});

test('Cleveland: a work of Egypt, a modern forgery, and a date without the note of a cataloguer', () => {
  assert.ok(ofEgypt({ culture: ['Egypt, New Kingdom (1540–1069 BCE), Dynasty 18'] }));
  assert.ok(ofEgypt({ culture: ['Antonine-era Roman Empire (Egypt), unknown painter'], collection: 'Egypt - Greco-Roman' }));
  assert.ok(ofEgypt({ culture: [], collection: 'Egypt - Ptolemaic Dynasty' }));
  assert.ok(!ofEgypt({ culture: ['Iran, Luristan'], collection: 'Near Eastern Art' }));
  assert.ok(!ofEgypt({ culture: ["Sudan, Napatan; lion's head component: probably Egypt"], collection: 'Egypt - New Kingdom' }));
  assert.ok(!ofEgypt({ culture: [], collection: 'Near Eastern Art' }));
  assert.ok(isModernWork({ culture: ['Egypt, Modern forgery'] }));
  assert.ok(isModernWork({ culture: ['Egypt, Modern forgery (?)'] }));
  assert.ok(isModernWork({ culture: ['Egypt, Modern pastiche'] }));
  assert.ok(isModernWork({ culture: ['Egypt, Probably a modern forgery'], type: 'Forgery' }));
  assert.ok(isModernWork({ culture: ['Egypt, Style of late Dynasty 18 but essentially modern'] }));
  // A doubt of the museum about an object that may be ancient, and old parts strung in modern times.
  assert.ok(!isModernWork({ culture: ['Egypt, Roman Empire or modern forgery'] }));
  assert.ok(!isModernWork({ culture: ['Egypt, elements of various periods, but arrangement is modern'] }));
  assert.ok(!isModernWork({ culture: ['Egypt, Predynastic (5000–2950 BCE), Naqada III (3200–3000 BCE) jar, with modern painted decoration'] }));
  assert.equal(clevelandDate('before 1920    this is common era, not BCE'), 'before 1920');
  assert.equal(clevelandDate('INVALID'), undefined);
  assert.equal(clevelandDate('c. 1391–1353 BCE'), 'c. 1391–1353 BCE');
});

test('the Walters: a work of another land that only names Egypt is left out', () => {
  assert.ok(ofAnotherLand({ Culture: 'Islamic; Persian', DateText: '10th century AH/AD 16th century (Safavid)' }));
  assert.ok(ofAnotherLand({ Culture: 'Islamic', DateText: 'early 10th century AH/AD 16th century (Safavid)' }));
  assert.ok(ofAnotherLand({ Culture: 'French', DateText: '1350-1360 (Medieval)' }));
  assert.ok(ofAnotherLand({ Culture: 'Russian', DateText: '16th century (Early Modern)' }));
  assert.ok(!ofAnotherLand({ Culture: 'Egyptian', DateText: 'ca. 1350 BC (New Kingdom)' }));
  assert.ok(!ofAnotherLand({ Culture: 'Islamic', DateText: '14th century (Mamluk)' }));
  assert.ok(!ofAnotherLand({ Culture: 'Coptic', DateText: '5th-6th century' }));
  assert.ok(!ofAnotherLand({ Culture: 'Syrian or Egyptian', DateText: '13th century' }));
});

test('Penn: lists with commas, the place, and the rule for a row that is worth a record', () => {
  assert.deepEqual(pennList('New Kingdom,Eighteenth Dynasty'), ['New Kingdom', 'Eighteenth Dynasty']);
  assert.deepEqual(pennList('Amos II\\, Septuagint Version'), ['Amos II, Septuagint Version']);
  assert.deepEqual(pennPlace({ placeName: 'Egypt,Mit-Rahineh', siteName: '' }), { country: 'Egypt', region: undefined, site: 'Mit-Rahineh', unsure: false });
  assert.deepEqual(pennPlace({ placeName: 'Egypt', siteName: 'Abydos' }), { country: 'Egypt', region: undefined, site: 'Abydos', unsure: false });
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

// Fitzwilliam 53969: -664 and 332 for the Late Period, and no word on the era of the end. The label said
// "Dish, 664 BCE–332 CE" although the end had been left out of the record.
test('a date that was refused stands in no label and no sentence', () => {
  const late = datesOf({ sid: '1', url: 'u', dateText: '664 BCE–332 CE', begin: -664, end: 332, trustDates: 'numbers', endEraStated: false, period: 'Late Period' });
  assert.equal(late.refused, 'end-against-period');
  // 664 BCE is where a range begins, and not the year of the dish.
  assert.deepEqual(late.span, { start: { y: -664, p: 'year', note: 'or later' } });
  assert.equal(late.shown, 'from 664 BCE');
  assert.equal(late.fact, '-664 to 332');
  // The museum says itself that the end is in the common era: nothing is changed.
  assert.equal(datesOf({ sid: '1', url: 'u', dateText: '30 BCE–100 CE', begin: -30, end: 100, trustDates: 'numbers', endEraStated: true, period: 'Ptolemaic' }).shown, '30 BCE–100 CE');
  // The words are the museum's own, and only the numbers are wrong: the words stay.
  assert.equal(datesOf({ sid: '1', url: 'u', dateText: 'Ptolemaic Period or later (304 BCE–30 BCE)', begin: -304, end: 30, trustDates: 'numbers', period: 'Ptolemaic Period or later' }).shown, 'Ptolemaic Period or later (304 BCE–30 BCE)');
  // An end before the start, and a year with five digits: the fact keeps the words of the source.
  for (const [text, b, e] of [['1292 - 1910 BCE', -1292, -1910], ['1292 - 11890 BCE', undefined, undefined], ['2500', 2500, 2500]] as const) {
    const d = datesOf({ sid: '1', url: 'u', dateText: text, begin: b, end: e });
    assert.equal(d.shown, undefined, text);
    assert.equal(d.fact, text);
    assert.deepEqual(d.span, {}, text);
  }
  // "26th - 30th dynasties" gives no year and is no slip: it stays.
  assert.equal(datesOf({ sid: '1', url: 'u', dateText: '26th - 30th dynasties' }).shown, '26th - 30th dynasties');
});

test('the mark "(Near)" behind a name is a doubt; "near" in the words of a spot is not', () => {
  assert.equal(placeHedge('Thebes (Near)', 'locale'), 'near');
  assert.equal(placeHedge('Luxor (At Or Near)', 'locale'), 'near');
  assert.equal(placeHedge('near the Tomb of Dagi (MMA 807)', 'locale'), undefined);
});

const fitz = (title: string): Fitz => ({ priref: '1', names: ['jar'], categories: [], materials: [], techniques: [], dimensions: [], found: [{ title }], made: [], periods: [], makers: [] }) as unknown as Fitz;
test('Fitzwilliam: "said to be from" before a site is a doubt about the find and no spot', () => {
  const spot = mapFitz(fitz('said to be from Dendera Egypt')).spot!;
  assert.deepEqual([spot.type, spot.site, spot.locale], ['Said to be from', 'Dendera', undefined]);
  assert.equal(spotCertainty(spot.type), 'said to be');
  assert.equal(spotPredicate(spot.type), 'found_at');
  assert.equal(mapFitz(fitz('Dendera Egypt')).spot!.type, 'Found in');
});

test('the Walters: a period in the field "Dynasty" is a period', () => {
  const w = (Dynasty: string, Period?: string) => { const o = mapWalters({ ObjectID: '1', Dynasty, Period } as never, []); return [o.dynasty, o.period]; };
  assert.deepEqual(w('Predynastic'), [undefined, 'Predynastic']);
  assert.deepEqual(w('Predynastic|First Dynasty'), ['First Dynasty', 'Predynastic']);
  assert.deepEqual(w('18th Dynasty', 'New Kingdom'), ['18th Dynasty', 'New Kingdom']);
});

test('the Smithsonian: the number of a lot is not the number of an object', () => {
  const ids = (...pairs: [string, string][]) => pairs.map(([label, content]) => ({ label, content }));
  assert.deepEqual(siNumbers('fsg', ids(['Accession Number', 'F1909.1185'])), { accession: 'F1909.1185' });
  assert.deepEqual(siNumbers('nmnhanthro', ids(['Accession Number', '303644'], ['USNM Number', 'A466351-0'])),
    { own: { k: 'USNM number', v: 'A466351-0' }, lot: { k: 'accession lot', v: '303644' } });
  // A row of nines fills the field where the lot is not known.
  assert.deepEqual(siNumbers('nmnhanthro', ids(['Accession Number', '999999'], ['USNM Number', 'A1-0'])), { own: { k: 'USNM number', v: 'A1-0' } });
  assert.deepEqual(siNumbers('nmah', ids(['ID Number', 'NU.74.47.37'], ['catalog number', '74.47.37'], ['accession number', '314071'])),
    { own: { k: 'ID number', v: 'NU.74.47.37' }, lot: { k: 'accession lot', v: '314071' } });
});

test('a piece that is ancient or modern gets no year and no chapter; its words stay', () => {
  assert.ok(ancientOrModern('ca. 1380–1360 BCE (?); 20th century (?)'));
  assert.ok(ancientOrModern('ca. 1340 BCE or early 20th century'));
  // A modern copy of a known ancient original, and a plain date, are no doubt.
  assert.ok(!ancientOrModern('early 20th century; original ca. 1400 BCE'));
  assert.ok(!ancientOrModern('ca. 1340 BCE'));
  const when = datesOf({ sid: '1', url: '', title: 'Signet ring', dateText: 'ca. 1380–1360 BCE (?); 20th century (?)', begin: 1901, end: 2000 } as never);
  assert.deepEqual(when.span, {});
  assert.equal(when.refused, 'ancient-or-modern');
});

test('one Wikidata id on two objects of a museum belongs to neither', () => {
  const r = (id: string, q?: string) => ({ id, ext: { met: id, ...(q ? { wikidata: q } : {}) } }) as never;
  assert.deepEqual(sharedEntities([r('object/a', 'Q1'), r('object/b', 'Q2'), r('object/c', 'Q1'), r('object/d')]).map((x) => x.id), ['object/a', 'object/c']);
});

test('the Walters: the period in the brackets of the date', () => {
  assert.equal(mapWalters({ ObjectID: '1', DateText: 'ca. 2040 BCE (Middle Kingdom)' } as never, []).periodWords, 'Middle Kingdom');
  assert.equal(mapWalters({ ObjectID: '1', DateText: 'ca. 2040 BCE' } as never, []).periodWords, undefined);
});

test('the Fitzwilliam: "unknown" is no name of an object', () => {
  const f = mapFitz({ ...fitz('Dendera Egypt'), names: ['unknown'], categories: ['Vessels'] });
  assert.equal(f.name, undefined);
});
