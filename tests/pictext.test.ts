import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanPicture, pictureText } from '../site/lib/pictext.ts';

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
