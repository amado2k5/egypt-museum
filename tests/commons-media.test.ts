import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { aiMade, authorOf, authorUnknown, captionOf, categoriesOf, commonsFlags, commonsLicence, commonsMediaRecord, creditLine, creditOf, fileTitle, localPd, lookedProblems, originOf, plain, usGroundProblems } from '../tools/ingest/lib/commons-media.ts';
import { ROOT } from '../tools/ingest/lib/paths.ts';

const picture = { base: 'commons/123', w: [400, 960], ow: 1500, oh: 1000, fmt: 'avif' };
const side = {
  title: 'File:Karnak. Ruines du 3me pylône (Bonfils).jpg', pageid: '123',
  file_url: 'https://upload.wikimedia.org/wikipedia/commons/d/de/Karnak.jpg?utm_source=commons.wikimedia.org',
  description_url: 'https://commons.wikimedia.org/wiki/File:Karnak.jpg', license: 'Public domain', license_url: '',
  artist: 'Félix Bonfils', credit: 'Library of Congress', date: '1867', description: 'Karnak, the third pylon.',
  categories: 'PD-old-100-expired|Karnak|Images from the Library of Congress|1867 in Egypt', set: 'bonfils',
};

test('the title of a Commons file loses "File:" and the ending', () => {
  assert.equal(fileTitle('File:Karnak (Bonfils).jpg'), 'Karnak (Bonfils)');
  assert.equal(fileTitle('File:Zoologie. Ophiures (NYPL b14212718).tiff'), 'Zoologie. Ophiures (NYPL b14212718)');
  assert.equal(fileTitle('File:Al_Azhar_08.JPG'), 'Al Azhar 08');
  assert.equal(fileTitle(undefined), '');
});

test('markup and line breaks leave a field as plain text', () => {
  assert.equal(plain('<a href="x">Maison Bonfils</a>\n photographer'), 'Maison Bonfils photographer');
});

test('the author: a doubled template text is halved, an empty author is "Unknown author"', () => {
  assert.equal(authorOf('Unknown authorUnknown author'), 'Unknown author');
  assert.equal(authorOf(''), 'Unknown author');
  assert.equal(authorOf('Félix Bonfils'), 'Félix Bonfils');
  assert.equal(authorOf('CumaliOnal\nmore lines'), 'CumaliOnal');
  // A name that only looks doubled in part stays.
  assert.equal(authorOf('Abab'), 'Abab');
});

test('where the picture comes from: the first line, and nothing for "Own work"', () => {
  assert.equal(originOf('Library of Congress\n\nCatalog: https://lccn.loc.gov/2004667896'), 'Library of Congress');
  assert.equal(originOf('Own work'), '');
  assert.equal(originOf('Unknown sourceUnknown source'), '');
  assert.equal(originOf(undefined), '');
});

test('the credit names the author, the licence and Wikimedia Commons', () => {
  assert.equal(creditLine(side), 'Félix Bonfils, public domain, via Wikimedia Commons');
  assert.equal(creditLine({ artist: 'CumaliOnal', license: 'CC BY-SA 4.0' }), 'CumaliOnal, CC BY-SA 4.0, via Wikimedia Commons');
});

test('housekeeping categories of Commons are dropped', () => {
  assert.deepEqual(categoriesOf(side), ['Karnak', '1867 in Egypt']);
  assert.deepEqual(categoriesOf({ categories: 'Self-published work|Islamic Cairo|CC-PD-Mark|Taken with Sony DSC-S90' }), ['Islamic Cairo']);
});

test('a Commons record has the licence class, the credit, the file page and the source address', () => {
  const made = commonsMediaRecord(side, picture, '2026-12');
  assert.ok('rec' in made);
  const r = made.rec;
  assert.equal(r.id, 'media/commons-123');
  assert.equal(r.kind, 'image');
  assert.equal(r.label, 'Karnak. Ruines du 3me pylône (Bonfils)');
  assert.equal(r.desc, 'Karnak, the third pylon.');
  assert.equal(r.lic, 'pd');
  assert.equal(r.credit, 'Félix Bonfils, public domain, via Wikimedia Commons');
  assert.equal(r.page, 'https://commons.wikimedia.org/wiki/File:Karnak.jpg');
  assert.deepEqual(r.file, { base: 'commons/123', w: [400, 960], ow: 1500, oh: 1000, fmt: 'avif' });
  assert.deepEqual(r.src, [{ id: 'source/wikimedia-commons', loc: 'File:Karnak. Ruines du 3me pylône (Bonfils).jpg', url: 'https://upload.wikimedia.org/wikipedia/commons/d/de/Karnak.jpg', at: '2026-12' }]);
  assert.deepEqual(r.prov, { by: 'ingest/commons-media', v: 1 });
  assert.deepEqual(r.facts, [
    { k: 'author', v: 'Félix Bonfils', s: 0 }, { k: 'licence', v: 'Public domain', s: 0 },
    { k: 'date', v: '1867', s: 0 }, { k: 'origin', v: 'Library of Congress', s: 0 },
  ]);
  assert.equal(r.flags, undefined);
  assert.equal(r.rel, undefined);
  assert.deepEqual((r.x as { categories: string[] }).categories, ['Karnak', '1867 in Egypt']);
});

test('the character references that the Commons API leaves in its text are read', () => {
  assert.equal(plain('Convent of Sinai &amp; Plain of the Assemblage'), 'Convent of Sinai & Plain of the Assemblage');
  assert.equal(plain('Caire&#160;: l&#39;entr&eacute;e &quot;du&quot; port &lt;1870&gt;'), 'Caire : l\'entr&eacute;e "du" port <1870>');
  assert.equal(fileTitle('File:Types&amp;Portraits.jpg'), 'Types&Portraits');
});

test('the dump of a catalogue card gives its title, or nothing', () => {
  assert.equal(captionOf('IdentificatieTitel(s): Tempel in Nubië (Zuid-Egypte). Nubie Temple de Kerdusch (Egypte) (titel op object)Objecttype: foto Objectnummer: RP-F-F00992-BZ'),
    'Tempel in Nubië (Zuid-Egypte). Nubie Temple de Kerdusch (Egypte)');
  assert.equal(captionOf('IdentificatieTitel(s): Poort van de citadel, Caïro, EgypteObjecttype: stereofoto Objectnummer: RP-F-1999-103'), 'Poort van de citadel, Caïro, Egypte');
  assert.equal(captionOf('Title: Temple at Qirṭāsī, Egypt Abstract/medium: 1 photographic print : albumen.'), 'Temple at Qirṭāsī, Egypt');
  assert.equal(captionOf('Digital ID: 81485. Beato, Antonio -- Photographer. [186-188-] Source: [Collection of photographs of Egypt and Nubia.]'), undefined);
  assert.equal(captionOf('Photograph; Photographs'), undefined);
  assert.equal(captionOf('Sujet : Photographie -- 19e siècle Palestine -- photographie Égypte'), undefined);
  assert.equal(captionOf('Karnak, the third pylon.'), 'Karnak, the third pylon.');
  assert.equal(captionOf(''), undefined);
  // The record takes the title of the file when the card says nothing.
  const made = commonsMediaRecord({ ...side, description: 'Photograph; Photographs' }, picture);
  assert.ok('rec' in made);
  assert.equal(made.rec.desc, 'Karnak. Ruines du 3me pylône (Bonfils)');
});

test('a file that was asked for under another name keeps that name for the linker', () => {
  const made = commonsMediaRecord({ ...side, asked: ['File:Karnak_old_name.jpg', 'File:Karnak.jpg', side.title!] }, picture);
  assert.ok('rec' in made);
  const also = (made.rec.x as { also?: string[] }).also;
  assert.ok(also?.includes('File:Karnak_old_name.jpg'));
  assert.ok(!also?.includes(side.title!));
  const plainOne = commonsMediaRecord(side, picture);
  assert.ok('rec' in plainOne);
  assert.equal((plainOne.rec.x as { also?: string[] }).also, undefined);
});

test('a title that says nothing of the picture gives way to the description', () => {
  const made = commonsMediaRecord({
    ...side, title: 'File:Egyptian illustration from the public domain, digitally enhanced by rawpixel-com 92.jpg',
    description: "Types &amp; Portraits (Ladies of various eras) from Histoire de l'art égyptien (1878) by Émile Prisse d'Avennes (1807-1879). Digitally enhanced by rawpixel.",
  }, picture);
  assert.ok('rec' in made);
  assert.equal(made.rec.label, "Types & Portraits (Ladies of various eras) from Histoire de l'art égyptien (1878) by…");
  // The source still names the file.
  assert.equal(made.rec.src![0].loc, 'File:Egyptian illustration from the public domain, digitally enhanced by rawpixel-com 92.jpg');
  // Without a description the title stays.
  const bare = commonsMediaRecord({ ...side, title: 'File:Illustration by David Roberts, digitally enhanced by rawpixel-com 91.jpg', description: '' }, picture);
  assert.ok('rec' in bare);
  assert.equal(bare.rec.label, 'Illustration by David Roberts, digitally enhanced by rawpixel-com 91');
});

test('a description that is not in Latin letters is not the alternative text; the title is', () => {
  const made = commonsMediaRecord({ ...side, description: 'גשר על התעלה' }, picture);
  assert.ok('rec' in made);
  assert.equal(made.rec.desc, 'Karnak. Ruines du 3me pylône (Bonfils)');
});

test('no record without a licence that allows copying, a page id, a file page or a title', () => {
  assert.match((commonsMediaRecord({ ...side, license: 'All rights reserved' }, picture) as { why: string }).why, /does not allow copying/);
  assert.match((commonsMediaRecord({ ...side, license: '' }, picture) as { why: string }).why, /does not allow copying/);
  assert.deepEqual(commonsMediaRecord({ ...side, pageid: 'x1' }, picture), { why: 'no page id' });
  assert.deepEqual(commonsMediaRecord({ ...side, description_url: 'https://example.org/File:x' }, picture), { why: 'no file page' });
  assert.deepEqual(commonsMediaRecord({ ...side, title: 'File:.jpg' }, picture), { why: 'no title' });
});

test('the licences of Commons map to licence classes', () => {
  const cls = (license: string) => {
    const made = commonsMediaRecord({ ...side, license }, picture);
    return 'rec' in made ? made.rec.lic : made.why;
  };
  assert.equal(cls('CC BY-SA 4.0'), 'cc-by-sa');
  assert.equal(cls('CC BY 2.0'), 'cc-by');
  assert.equal(cls('CC0'), 'cc0');
  assert.equal(cls('CC BY-SA 3.0 igo'), 'cc-by-sa');
});

test('the flags of a Commons picture come from its title, its categories and its description', () => {
  assert.deepEqual(commonsFlags(side), []);
  assert.deepEqual(commonsFlags({ ...side, title: 'File:Mummy of Ramesses II.jpg' }), ['human-remains']);
  assert.deepEqual(commonsFlags({ ...side, categories: 'Karnak|Mummies in the Egyptian Museum' }), ['human-remains']);
  assert.deepEqual(commonsFlags({ ...side, title: 'File:Flight into Egypt - David Roberts.jpg' }), ['prophet-depiction']);
  assert.deepEqual(commonsFlags({ ...side, description: 'Coptic icon of the Virgin and Child.' }), ['prophet-depiction']);
  assert.deepEqual(commonsFlags({ ...side, title: 'File:Mummy mask.jpg', categories: 'Mummy masks' }), []);
});

test('a caption names what the picture shows: a mummy counts wherever it is named', () => {
  const flags = (title: string, categories = '') => commonsFlags({ title: `File:${title}.jpg`, categories });
  assert.deepEqual(flags("Egyptian views. Cairo (Masr). Pharoah's mummy in Cairo Museum LOC matpc.00097"), ['human-remains']);
  assert.deepEqual(flags('Musée égyptien - Intérieur d\'une salle - momie de d\'Aménophis Ier - Le Caire'), ['human-remains']);
  assert.deepEqual(flags('Cairo Museum 12', 'Merenre Nemtyemsaf I (mummy)|Egyptian Museum (Cairo)'), ['human-remains']);
  assert.deepEqual(flags('Félix Bonfils - Mumienhändler'), ['human-remains']);
  assert.deepEqual(flags('Le Caïre - Exécution capitale'), ['human-remains']);
  // Things made for a mummy, and animals.
  assert.deepEqual(flags('Egypt, mummy coffins in Cairo Museum LOC matpc.09547'), []);
  assert.deepEqual(flags("Thèbes. Hypogées. Momies d'oiseaux", 'Mummified animals'), []);
  assert.deepEqual(flags("Thèbes. Hypogées. Peintures d'enveloppes de momies, et divers fragmens en bois peint"), []);
  assert.deepEqual(flags('Zoologie. Mammifères. Chauve-souris', 'Bat skulls|Taphozous skeletons'), []);
  assert.deepEqual(flags('150682 amirim-mitzpe menachem', 'Monuments based on the skeleton of a Mirage aircraft'), []);
  assert.deepEqual(flags('City of the Dead (north)', 'City of the dead (Cairo)'), []);
});

test('the name of a person or of a place in a caption is not a depiction of a prophet', () => {
  const flags = (title: string, categories = '') => commonsFlags({ title: `File:${title}.jpg`, categories });
  // The photographer, an officer, a diplomat, an activist.
  assert.deepEqual(flags('141. Kaire. Gâma Amr. Arc ext. - btv1b69030105', 'Joseph-Philibert Girault de Prangey|Cairo in the 1840s'), []);
  assert.deepEqual(flags('Yom Kippur War. XXXVII', 'David Elazar|Yekutiel Adam|Mordechai Hod'), []);
  assert.deepEqual(flags('Secretary Kerry Is Greeted', 'David M. Satterfield|Events in Cairo'), []);
  assert.deepEqual(flags('François Joseph Édouard De Campigneulles - Mosquée d\'Ibrahim Agha, le Caire'), []);
  // Places.
  assert.deepEqual(flags('Le Kaire (Citadelle). 1-4. Puits de Joseph; 5-10. Plan et détails de la Mosquée'), []);
  assert.deepEqual(flags('Le Caire, vue extérieure du Divan de Joseph'), []);
  assert.deepEqual(flags("Virgin Mary's Tree in Cairo", 'Virgin Mary tree'), []);
  assert.deepEqual(flags("Abraham's Oak) - Bonfils LCCN92500736", 'Oak of Mamre'), []);
  assert.deepEqual(flags('Graftombe van koning David op de Berg Sion bij Jeruzalem Tombeau de David sur le Mont Sion'), []);
  assert.deepEqual(flags('Ascension de la grande pyramide par un touriste - Bonfils'), []);
  assert.deepEqual(flags('Gezicht weg op de Ecce Homo-boog Palestine - 167.- Arc de l\'Ecce Homo'), []);
  assert.deepEqual(flags('Matara22', 'Grotto of Jeremiah|Buildings in Jerusalem'), []);
  // A scene stays a scene.
  assert.deepEqual(flags('David Roberts-IsraelitesLeavingEgypt 1828', 'Departure of the Israelites|1830 paintings'), ['prophet-depiction']);
  assert.deepEqual(flags('Joseph vendu par ses frères'), ['prophet-depiction']);
  assert.deepEqual(flags('Plate 12', 'Moses in art'), ['prophet-depiction']);
  assert.deepEqual(flags('Plate 12', 'Moses'), ['prophet-depiction']);
  assert.deepEqual(flags('Plate 12', 'Joseph (Genesis)'), ['prophet-depiction']);
  assert.deepEqual(flags('Brooklyn Museum - Garden of the Citadel', 'The Life of Jesus Christ by James Tissot'), ['prophet-depiction']);
  assert.deepEqual(flags('Rest on the Flight into Egypt'), ['prophet-depiction']);
});

test('a hidden picture has a record with the flag and no file', () => {
  const made = commonsMediaRecord({ ...side, title: 'File:Icon of the Virgin and Child.jpg' }, picture);
  assert.ok('rec' in made);
  assert.deepEqual(made.rec.flags, ['prophet-depiction']);
  assert.equal(made.rec.file, undefined);
  assert.equal((made.rec.x as { base: string }).base, 'commons/123');
});

test('a full stop that ends a sentence leaves the author; the stop of an initial or a short form stays', () => {
  assert.equal(authorOf('Frith, Francis, photographer.'), 'Frith, Francis, photographer');
  assert.equal(authorOf('The original uploader was Zerida at English Wikipedia.'), 'The original uploader was Zerida at English Wikipedia');
  assert.equal(authorOf('No machine-readable author provided. Hajor assumed (based on copyright claims).'), 'No machine-readable author provided. Hajor assumed (based on copyright claims)');
  assert.equal(authorOf('Schmoranz, F.'), 'Schmoranz, F.');
  assert.equal(authorOf('L. Scortzis & Co.'), 'L. Scortzis & Co.');
  assert.equal(authorOf('Rafael Tuck & Sons, Ltd.'), 'Rafael Tuck & Sons, Ltd.');
  assert.equal(authorOf('Tyrwhitt, Walter S.S.'), 'Tyrwhitt, Walter S.S.');
  assert.equal(creditLine({ artist: 'Frith, Francis, photographer.', license: 'Public domain' }), 'Frith, Francis, photographer, public domain, via Wikimedia Commons');
  assert.equal(authorOf('AnonymousUnknown author'), 'Unknown author');
});

test('when Commons names no author and the licence asks for a credit, the line names whom the file credits', () => {
  assert.ok(authorUnknown('Unknown author') && authorUnknown('Unknown artist') && authorUnknown('Anonymous'));
  assert.ok(!authorUnknown('Unknown Egyptian Studio') && !authorUnknown('Félix Bonfils'));
  // A photograph of an ancient relief: the artist is unknown, the photographer holds the licence.
  assert.equal(creditLine({ artist: 'Unknown artistUnknown artist', credit: 'Mbzt 2011', license: 'CC BY 3.0' }),
    'Unknown artist; credit: Mbzt 2011, CC BY 3.0, via Wikimedia Commons');
  const wellcome = 'https://wellcomeimages.org/indexplus/obf_images/26/e8/ff.jpg Gallery: https://wellcomeimages.org/indexplus/image/V0019291.html Wellcome Collection gallery (2018-03-22): https://wellcomecollection.org/works/ha8vqfre CC-BY-4.0';
  assert.equal(creditLine({ artist: '', credit: wellcome, license: 'CC BY 4.0' }), 'Unknown author; credit: Wellcome Collection, CC BY 4.0, via Wikimedia Commons');
  assert.equal(creditOf('Library of Congress Prints and Photographs Division Washington, D.C. 20540 USA. LC-DIG-ppmsca-02745.'),
    'Library of Congress Prints and Photographs Division Washington, D.C. 20540 USA. LC-DIG-ppmsca-02745');
  assert.equal(creditOf('This image comes from the Travelers in the Middle East Archive (TIMEA) where it is available at the following Uniform Resource Identifier (URI): 9166'),
    'Travelers in the Middle East Archive (TIMEA)');
  assert.equal(creditOf('SMB-digital : Bild'), 'SMB-digital');
  assert.equal(creditOf('https://finna.fi/Record/museovirasto.b5d1c87e'), 'Finnish Heritage Agency');
  assert.equal(creditOf('http://hdl.handle.net/1887.1/item:920648'), 'Leiden University Libraries');
  assert.equal(creditLine({ artist: 'Unknown, 9th-century mint masters', credit: 'CNG', license: 'CC BY-SA 2.5' }),
    'Unknown, 9th-century mint masters; credit: CNG, CC BY-SA 2.5, via Wikimedia Commons');
  assert.equal(creditOf('Own work'), '');
  // Nothing to name: the line stays as it was. The public domain asks for no credit.
  assert.equal(creditLine({ artist: '', credit: 'Own work', license: 'CC BY-SA 4.0' }), 'Unknown author, CC BY-SA 4.0, via Wikimedia Commons');
  assert.equal(creditLine({ artist: '', credit: 'Library of Congress', license: 'Public domain' }), 'Unknown author, public domain, via Wikimedia Commons');
  // A named author is credited as before.
  assert.equal(creditLine({ artist: 'Charles Bour', credit: wellcome, license: 'CC BY 4.0' }), 'Charles Bour, CC BY 4.0, via Wikimedia Commons');
});

test('"No restrictions" is the statement of a holder, with a class of its own; it is not the public domain', () => {
  assert.deepEqual(commonsLicence({ license: 'No restrictions' }), { cls: 'no-known-restrictions', copy: true, name: 'No known copyright restrictions' });
  const made = commonsMediaRecord({ ...side, license: 'No restrictions', license_url: 'https://www.flickr.com/commons/usage/', artist: 'Cornell University Library' }, picture);
  assert.ok('rec' in made);
  assert.equal(made.rec.lic, 'no-known-restrictions');
  assert.equal(made.rec.credit, 'Cornell University Library, no known copyright restrictions, via Wikimedia Commons');
  assert.deepEqual(made.rec.facts!.find((f) => f.k === 'licence'), { k: 'licence', v: 'No known copyright restrictions', s: 0 });
});

test('a file that is public domain on the ground of Egyptian law alone is not copied', () => {
  const why = (categories: string, license = 'Public domain') => commonsLicence({ license, categories });
  assert.equal(why('PD Egypt|Egyptian women').cls, 'egypt-pd');
  assert.equal(why('PD Egypt|Egyptian women').copy, false);
  assert.equal(why('PD-Egypt-stamp|Stamps of Egypt').cls, 'egypt-pd');
  assert.equal(why('PD Egypt|PD-old missing SDC copyright status|CC-PD-Mark').cls, 'egypt-pd');
  // A second ground makes it the public domain; so does a licence that is not the public domain at all.
  assert.deepEqual(why('PD Egypt|PD US expired'), { cls: 'pd', copy: true, name: 'Public domain' });
  assert.deepEqual(why('CC-PD-Mark|PD Egypt|PD Old'), { cls: 'pd', copy: true, name: 'Public domain' });
  assert.deepEqual(why('PD-old-100-expired|Karnak'), { cls: 'pd', copy: true, name: 'Public domain' });
  assert.deepEqual(why('Karnak'), { cls: 'pd', copy: true, name: 'Public domain' });
  assert.deepEqual(why('CC-Zero|PD Egypt', 'CC0'), { cls: 'cc0', copy: true, name: 'CC0' });
  assert.match((commonsMediaRecord({ ...side, categories: 'PD Egypt|Cairo' }, picture) as { why: string }).why, /public domain in Egypt only/);
});

test('a file that is public domain by the law of one other country alone is not copied either', () => {
  const why = (categories: string) => commonsLicence({ license: 'Public domain', categories });
  for (const c of ['PD Israel|Jaffa', 'PD-Syria', 'PD France|Postcards of Alexandria', 'PD China|PD Egypt', 'PD-New Zealand', 'PD China 1996', 'PD-Ottoman', 'PD-Tunisia']) {
    assert.deepEqual({ cls: why(c).cls, copy: why(c).copy }, { cls: 'read-only', copy: false }, c);
    assert.match(why(c).why!, /law of one country only/);
  }
  // A ground of the United States, an old work, or the author's own gift make it the public domain.
  for (const c of ['PD France|PD US expired', 'PD Sweden|PD-1996', 'PD Israel|PD Old', 'PD-self', 'PD France|PD-old-100-expired', 'PD US|PD-Syria|PD Old']) {
    assert.deepEqual(why(c), { cls: 'pd', copy: true, name: 'Public domain' }, c);
  }
  // Commons names the long death of the author in a category of its own.
  assert.equal(why('PD Egypt|Author died more than 100 years ago public domain images|CC-PD-Mark').cls, 'pd');
  assert.equal(why('PD-Ottoman|Author died more than 70 years ago public domain images').cls, 'pd');
  assert.equal(why('PD Egypt|Author died more than 50 years ago public domain images').cls, 'egypt-pd');
});

// Commons keeps many photographs from Egypt on the ground of Egyptian law alone. Such a file is copied only when a person
// read the file page and wrote down why it is free in the United States too.
test('a word on the United States lets in a file that is public domain by the law of one country', () => {
  const egypt = { ...side, categories: 'PD Egypt|1955 in Egypt' };
  const why = 'Printed in Egypt in 1955; free there before 1 January 1996, so the United States did not restore it.';
  assert.equal(commonsLicence(egypt).copy, false);
  assert.deepEqual([commonsLicence(egypt, why).copy, commonsLicence(egypt, why).cls], [true, 'pd']);
  assert.deepEqual([localPd(egypt), localPd(side), localPd({ ...side, license: 'CC BY-SA 4.0', categories: '' })], [true, false, false]);
  // "PD-self" is the word of the person who sent the file, who is not always the photographer: a ground may stand beside it.
  assert.equal(localPd({ ...side, categories: 'PD Egypt|PD-self' }), true);
  const made = commonsMediaRecord(egypt, picture, undefined, (f) => f, why) as { rec: { facts: { k: string; v: string }[] } };
  assert.equal(made.rec.facts.find((f) => f.k === 'public domain in the United States')?.v, why, 'the page shows the ground');
  // The word opens no other door: a licence that forbids copies and a picture of an AI tool stay out.
  assert.equal(commonsLicence({ ...side, license: 'CC BY-NC 4.0' }, why).copy, false);
  assert.ok('why' in commonsMediaRecord({ ...egypt, categories: 'PD Egypt|AI-generated images' }, picture, undefined, (f) => f, why));
});

test('each ground for the United States names one file and gives a reason that can be read', () => {
  assert.deepEqual(usGroundProblems(JSON.parse(readFileSync(join(ROOT, 'schema', 'commons-us-grounds.json'), 'utf8'))), []);
  const why = 'Printed in Egypt in 1955; free there before 1 January 1996.';
  assert.equal(usGroundProblems({ grounds: [{ id: 'media/commons-1', why }, { id: 'media/commons-1', why }, { id: 'met-1', why }, { id: 'media/commons-2', why: 'old' }] }).length, 3);
  assert.equal(usGroundProblems({}).length, 1);
});

test('a Creative Commons licence without the number of its version is not copied (D73)', () => {
  assert.equal(commonsLicence({ license: 'CC BY-SA' }).copy, false);
  assert.match(commonsLicence({ license: 'CC BY' }).why!, /names no version/);
  assert.equal(commonsLicence({ license: 'CC BY-SA 2.5' }).copy, true);
  assert.equal(commonsLicence({ license: 'CC BY 3.0 pl' }).copy, true);
});

test('a picture that an AI tool made or changed gets no record', () => {
  assert.equal(aiMade({ title: 'File:Bonfils - 613 - Joueurs de violon bedouins upscayl 1x upscayl-standard-4x.jpg' }), 'upscayl');
  assert.equal(aiMade({ title: 'File:Khaled.png', categories: 'Al-Azhar University|AI upscaler software unknown' }), 'AI upscaler');
  assert.equal(aiMade({ title: 'File:Cleopatra.png', categories: 'AI-generated images of women|PD-algorithm' }), 'AI-generated');
  assert.equal(aiMade({ title: "File:Sama'khana, veduta dalle celle della takiyya.jpg", categories: 'Mevlevi Sama Khana' }), undefined);
  assert.equal(aiMade(side), undefined);
  assert.match((commonsMediaRecord({ ...side, categories: 'Karnak|AI-generated images' }, picture) as { why: string }).why, /made or changed by an AI tool/);
});

test('what a person saw in the picture adds a flag or clears a flag of the words', () => {
  // A mosaic of Christ that no word names: the record has the flag and no file.
  const hidden = commonsMediaRecord(side, picture, '2026-12', (flags) => [...flags, 'prophet-depiction']);
  assert.ok('rec' in hidden);
  assert.deepEqual(hidden.rec.flags, ['prophet-depiction']);
  assert.equal(hidden.rec.file, undefined);
  assert.equal((hidden.rec.x as { base: string }).base, 'commons/123');
  // The record gives the address of the file page, not of the picture (D134).
  assert.equal(hidden.rec.src![0].url, side.description_url);
  // A place whose name holds the name of a prophet: the look clears the flag and the picture has its file.
  const place = { ...side, title: 'File:Flight into Egypt - David Roberts.jpg' };
  assert.deepEqual((commonsMediaRecord(place, picture) as { rec: { flags?: string[] } }).rec.flags, ['prophet-depiction']);
  const shown = commonsMediaRecord(place, picture, '2026-12', (flags) => flags.filter((f) => f !== 'prophet-depiction'));
  assert.ok('rec' in shown);
  assert.equal(shown.rec.flags, undefined);
  assert.ok(shown.rec.file);
});

test('a set enters only when the list says that exactly its pictures were looked at', () => {
  const looked = new Map([['bonfils', 3]]);
  assert.deepEqual(lookedProblems(looked, { bonfils: 3 }), []);
  assert.match(lookedProblems(looked, { bonfils: 4 })[0], /has 4 pictures and the list says that 3 were looked at/);
  assert.match(lookedProblems(looked, { bonfils: 2 })[0], /has 2 pictures and the list says that 3/);
  assert.match(lookedProblems(looked, { bonfils: 3, 'history-of-cairo': 10 })[0], /"history-of-cairo" has 10 pictures and the list does not say that anyone looked/);
});
