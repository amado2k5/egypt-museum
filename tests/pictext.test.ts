import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanPicture, isFileName, pictureText, wordsOfFileName } from '../site/lib/pictext.ts';

test('the words of a picture say what it shows, not where the print lies', () => {
  assert.equal(pictureText('Title: Colossi of Great Temple, Abū Sunbul, Egypt Abstract/medium: 1 photographic print : albumen.'), 'Colossi of Great Temple, Abū Sunbul, Egypt');
  assert.equal(pictureText('IdentificatieTitel(s): The temple of Kalabshe - NubiaObjecttype: foto Objectnummer: RP-F-F25401-X'), 'The temple of Kalabshe - Nubia');
  assert.equal(pictureText('The mosque of Kaitbey, RP-F-F25403-H'), 'The mosque of Kaitbey');
  assert.equal(pictureText('Pylône et obélisque de Louqsor - Bonfils. LCCN2004667879'), 'Pylône et obélisque de Louqsor - Bonfils.');
  assert.equal(pictureText('Ceiling (1878) by Émile Prisse d\'Avennes (1807-1879).Digitally enhanced by rawpixel.'), 'Ceiling (1878) by Émile Prisse d\'Avennes (1807-1879).');
  assert.equal(pictureText('Photograph: Menufia Canal, Egypt'), 'Photograph: Menufia Canal, Egypt');
});

test('a form text of a contest, a library or an upload tool is not what the picture shows', () => {
  for (const t of ['This work was uploaded within an activity of Egypt Wikimedians User Group. Feel free to drop your question on the workshop discussion page.',
    'This is a photo of a monument in Egypt identified by the ID', 'This is an image with the theme "Rites and Rituals" from:',
    'Title from item.; Date from item.; Gift of Mrs. T. Stevens to the Boston Public Library.', 'Identifier: storyofcairo00stan (find matches) Title: The story of Cairo Year: 1906',
    "Description de l'Égypte, ou Recueil des observations et des recherches qui ont été faites en Égypte"]) assert.equal(pictureText(t), '', t);
  assert.equal(pictureText('Lantern Slide Collection: Views, Objects: Egypt. General Views\\\\People [selected images]. View 007: Egypt - Onion Bazaar, Old Cairo., n.d.'), 'Egypt - Onion Bazaar, Old Cairo., n.d.');
  assert.equal(pictureText('Egypt: en:Islamic Cairo'), 'Egypt: Islamic Cairo');
  assert.deepEqual(cleanPicture('Al Mu\'izz Street 1', 'This is a photo of a monument in Egypt identified by the ID'), { label: 'Al Mu\'izz Street 1' });
});

test('a picture never loses all its words', () => {
  assert.deepEqual(cleanPicture('A vintage map', 'Free download under CC Attribution (CC BY 4.0).'), { label: 'A vintage map' });
  assert.deepEqual(cleanPicture('LCCN2004667879', 'The Sphinx'), { label: 'The Sphinx', desc: 'The Sphinx' });
});

test('the number of a camera, a scan or an upload is no part of a caption', () => {
  for (const [from, to] of [['Al-Azhar roof view DSCF5473', 'Al-Azhar roof view'], ['Al Azhar Mosque (2346942587)', 'Al Azhar Mosque'],
    ['Al-Maridani Mosque 20260528 123913', 'Al-Maridani Mosque'], ['View at Girgeh MET DP116340', 'View at Girgeh'],
    ['162. Kaire. Ayoucha assise - btv1b6903014t', '162. Kaire. Ayoucha assise'], ['Cairo. Fum El Khalig, asset Y2WRSVPKIOFB2bGTUZ4ptmY7', 'Cairo. Fum El Khalig'],
    ['Cairo. Sharia KamelCreator: L. & H. (Caïro)Format original: breedte 89 mm', 'Cairo. Sharia Kamel'], ['KITLV A699 - Avenue Choudra te Caïro in Egypte, KITLV 52338', 'Avenue Choudra te Caïro in Egypte'],
    // A year and the number of a tomb stay.
    ['Luna Park, Cairo 1915', 'Luna Park, Cairo 1915'], ['Tomb KV62, burial chamber', 'Tomb KV62, burial chamber']]) assert.equal(pictureText(from!), to);
});

test('a raw file name is no caption', () => {
  for (const t of ['HatshepsutStatuette MuseumOfFineArtsBoston', '121012-N-WO496-004', 'AbuQirBay', 'Blue-mosque-bradybd', 'Buchari001', 'DSC_0321', '4XNqf', 'Cairomosque2.jpg']) assert.equal(isFileName(t), true, t);
  for (const t of ['Abusir', 'Al-Tarfa', 'KV62', 'Alan McAllister at Karnak', 'The Citadel', 'Cairo 1915', 'Bab al-Futuh', 'أبو الهول']) assert.equal(isFileName(t), false, t);
  assert.equal(wordsOfFileName('AbuQirSingleOldHouse'), 'Abu Qir Single Old House');
  assert.equal(wordsOfFileName('DSC 5684-01'), '');
  // First what the source says of the picture, then the words of the name, then the caller names the record.
  assert.deepEqual(cleanPicture('AbuTigFarghalMosque', 'El-Farghal mosque in Abu Tig, Asyut governorate, Egypt'), { label: 'El-Farghal mosque in Abu Tig, Asyut governorate, Egypt', desc: 'El-Farghal mosque in Abu Tig, Asyut governorate, Egypt' });
  assert.deepEqual(cleanPicture('CairoCitadel', 'CairoCitadel'), { label: 'Cairo Citadel', desc: 'Cairo Citadel' });
  assert.equal(cleanPicture('Inbound4676039551002061718', undefined).unnamed, true);
});
