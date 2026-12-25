import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flagsFor, isHumanRemains, isHumanRemainsCaption, isProphetDepiction, prophetWords, prophetWordsInHeading, saysNotHumanMummy, type FlagText } from '../tools/ingest/lib/flags.ts';

// Human remains: the body of a person or a part of it. A thing made for a mummy is not the mummy.
const remains: [boolean, FlagText][] = [
  [false, { title: 'Mummy mask of Khonsu' }],
  [true, { title: 'Mummy of a child' }],
  [false, { name: 'Mummy board', title: 'Mummy board of Henettawy' }],
  [false, { name: 'Coffin', title: 'Coffin of Khnumnakht' }],
  [false, { name: 'Mummy bandage', title: 'Mummy bandage with a spell' }],
  [true, { name: 'Mummy', title: 'Mummy of Ukhhotep' }],
  [true, { title: 'Coffin with the mummy of Nesmin' }],
  [true, { title: 'Head of a mummy' }],
  [true, { title: 'Mummified hand' }],
  [true, { name: 'Mummy', medium: 'Human remains, linen' }],
  [true, { name: 'Human Skull', medium: 'Human Bone' }],
  [true, { name: 'Skeleton' }],
  [true, { name: 'Hair' }],
  [true, { name: 'Hair, Human Remains' }],
  // A wig and a bundle of hair extensions are made things of cut hair, worn in life (D135).
  [false, { name: 'Wig', medium: 'Human hair' }],
  [false, { name: 'Wig, Nauny', title: 'Wig', medium: 'Hair (probably human), beeswax' }],
  [false, { name: 'Bundle of Hair Extensions', title: 'Bundle of Hair Extensions', medium: 'Hair (probably human)' }],
  // A loose braid is the hair of a person (D308, D357).
  [true, { name: 'Hair locks', title: 'Braid of Hair and Linen', medium: 'Hair (probably human), linen' }],
  [true, { name: 'Fragments; hair; braid; textile', title: 'Textile Fragments and braid', medium: 'Cotton (?) and human hair' }],
  [false, { name: 'Mask, woman, plaited hair', title: 'Mask of a woman with a large coil of plaited hair', medium: 'Plaster, paint, glass' }],
  [true, { name: 'Wig, human remains', medium: 'Hair' }],
  // A picture of a mummy shows human remains.
  [true, { name: 'Photograph', title: 'An Egyptian mummy in the Museo Nazionale, Naples' }],
  // Animals, models and things that only came from a mummy.
  [false, { name: 'Cat mummy' }],
  [false, { title: 'Mummy of a cat' }],
  [false, { name: 'Corn mummy' }],
  [false, { name: 'Model mummy' }],
  [false, { name: 'Bracelet', title: 'Bracelet from the mummy of Wah' }],
  [false, { name: 'Mummy portrait', title: 'Portrait of a young woman' }],
  [false, { name: 'Skull-cap', title: 'Skull-Caps 2' }],
  // A mummy as the subject of a scene, and a head of stone.
  [false, { name: 'Stela', title: 'Stela showing Anubis and a mummy on a bed' }],
  [false, { name: 'Canopic jar', title: 'Canopic jar with a lid in the form of a human head' }],
];

for (const [want, text] of remains) {
  test(`human remains ${want ? 'yes' : 'no '}: ${JSON.stringify(text)}`, () => {
    assert.equal(isHumanRemains(text), want);
  });
}

// The object tools veil the picture of an object of the kind "mummy" unless its words say that it is not a person.
const notHuman: [boolean, FlagText][] = [
  [true, { name: 'Mummy, Ibis', title: 'Sacred animal mummy of an ibis', medium: 'Dyed linen, animal remains' }],
  [true, { title: 'Tab from Mummy Band', medium: 'stained leather' }],
  [true, { name: 'Mummy, corn, falcon case', title: 'Falcon-form case containing a corn mummy' }],
  [true, { name: 'Mummified leg of beef case', title: 'Mummified leg of beef case', medium: 'Limestone' }],
  [false, { title: 'Profile view of a mummified male head' }],
  [false, { title: 'A mummy brought from Egypt' }],
  [false, { name: 'Mummy', title: 'Mummy of a child' }],
  [false, { name: 'Mummy, cat', medium: 'Linen, human remains' }],
];

for (const [want, text] of notHuman) {
  test(`a mummy that is not a person ${want ? 'yes' : 'no '}: ${JSON.stringify(text)}`, () => {
    assert.equal(saysNotHumanMummy(text), want);
  });
}

// The prophet rule. A figurative depiction of a prophet or of a Companion is never shown, so the classifier
// flags in doubt. But a person who only has the name of a prophet is not the prophet:
//   - "Mose" and "Ramose" are Egyptian names, and "the scribe Moses", "Apa Moses" or "Rabbi Moses" is a person
//     with a title before the name;
//   - "Stela of Moses" and "Letter from Joseph" name an owner or a writer, not a scene;
//   - "David Roberts" is a name in two parts;
//   - "Saint Moses the Black" is a later saint with a byname;
//   - a church or a mosque that is named after a prophet or a Companion is a building;
//   - "prophet of Amun" is the title of an Egyptian priest.
// A scene is a name with what happens ("The Finding of Moses", "Joseph sold by his brothers"), a subject that
// always shows a prophet ("Virgin and Child", "The Nativity", "Flight into Egypt"), or a title that is only the name.
const prophet: [boolean, FlagText][] = [
  [true, { title: 'Icon of the Virgin and Child' }],
  [false, { title: 'Statue of Isis nursing Horus' }],
  [false, { title: 'Stela of the scribe Moses' }],
  [false, { title: 'Stela of Mose' }],
  [false, { title: 'Tomb of Ramose' }],
  [true, { title: 'The Finding of Moses' }],
  [true, { title: "Pharaoh's daughter finds the infant Moses in the bulrushes" }],
  [true, { title: 'Moses and Aaron before Pharaoh' }],
  [true, { title: 'The Flight into Egypt' }],
  [true, { title: 'The Holy Family' }],
  [true, { title: 'Madonna and Child with saints' }],
  [true, { title: 'The Nativity' }],
  [true, { title: 'The Crucifixion' }],
  [true, { title: 'Baptism of Christ' }],
  [true, { title: 'Scenes from the Life of Christ' }],
  [true, { title: 'Head of Christ' }],
  [true, { title: 'Joseph sold by his brothers' }],
  [true, { title: "Joseph interpreting Pharaoh's dream" }],
  [true, { title: 'The Sacrifice of Isaac' }],
  [true, { title: 'Abraham and the three angels' }],
  [true, { title: 'Jonah and the whale' }],
  [true, { title: 'David and Goliath' }],
  [true, { title: 'Job and his friends' }],
  [true, { title: 'The Israelites leaving Egypt' }],
  [true, { title: 'Yusuf and Zulaykha' }],
  [true, { title: 'The Prophet Muhammad ascending on Buraq' }],
  [true, { title: 'Ali ibn Abi Talib on horseback' }],
  [true, { title: 'Textile fragment', desc: 'The medallion depicts the adoration of the magi; the seated Virgin holds the child.' }],
  [false, { title: 'The Great Sphinx, by David Roberts' }],
  [false, { title: 'Letter from Joseph to his brother' }],
  [false, { title: 'Ostracon with a letter', desc: 'A letter from the monk Moses to Apa Victor about wine.' }],
  [false, { title: 'Saint Moses the Black' }],
  [false, { title: 'Church of Saint John the Baptist, Alexandria' }],
  [false, { title: 'Mosque of Amr ibn al-As, Old Cairo' }],
  [false, { title: 'Portrait of Muhammad Ali Pasha' }],
  [false, { title: 'Statue of a prophet of Amun' }],
  [false, { title: 'Statue of Ramesses II' }],
  [false, { title: 'Print job lot of Egyptian views' }],
  [false, { title: 'Bowl', desc: 'Made in the reign of Solomon ibn Yusuf.' }],
];

for (const [want, text] of prophet) {
  test(`prophet depiction ${want ? 'yes' : 'no '}: ${JSON.stringify(text)}`, () => {
    assert.equal(isProphetDepiction(text), want);
  });
}

test('flagsFor gives both flags in a fixed order and nothing for a plain object', () => {
  assert.deepEqual(flagsFor({ name: 'Shabti', title: 'Shabti of Nauny' }), []);
  assert.deepEqual(flagsFor({ title: 'Mummy of a child' }), ['human-remains']);
  assert.deepEqual(flagsFor({ title: 'Virgin and Child' }), ['prophet-depiction']);
});

test('a caption names the remains of a person wherever they stand', () => {
  assert.equal(isHumanRemainsCaption("Egyptian views. Pharaoh's mummy in Cairo Museum"), true);
  assert.equal(isHumanRemainsCaption('Seti I (mummy)'), true);
  assert.equal(isHumanRemainsCaption("Profil et face d'une tête de momie d'homme"), true);
  assert.equal(isHumanRemainsCaption('People with corpses'), true);
  assert.equal(isHumanRemainsCaption('Human skulls in museums'), true);
  assert.equal(isHumanRemainsCaption('Nazlet Khater Skeleton'), true);
  // Not the remains of a person.
  assert.equal(isHumanRemainsCaption('Mummy coffins in Cairo Museum'), false);
  assert.equal(isHumanRemainsCaption('Mummified animals'), false);
  assert.equal(isHumanRemainsCaption("Momies d'ibis"), false);
  assert.equal(isHumanRemainsCaption('Sarcophage en forme de momie'), false);
  assert.equal(isHumanRemainsCaption('Bat skulls'), false);
  assert.equal(isHumanRemainsCaption('Skeleton of a crocodile'), false);
  assert.equal(isHumanRemainsCaption('Taphozous skeletons', 'category'), false);
  assert.equal(isHumanRemainsCaption('Human skeletons in Egypt', 'category'), true);
  assert.equal(isHumanRemainsCaption('City of the Dead (Cairo)'), false);
  assert.equal(isHumanRemainsCaption('Funerary mask of Tutankhamun'), false);
});

test('in a heading a prophet\'s name counts in a scene or as the whole heading, not inside the name of a person', () => {
  assert.equal(prophetWordsInHeading('Moses'), 'moses');
  assert.equal(prophetWordsInHeading('Joseph (Genesis)'), 'joseph (genesis)');
  assert.equal(prophetWordsInHeading('Moses in art'), 'moses in');
  assert.equal(prophetWordsInHeading('Finding of Moses'), 'finding of moses');
  assert.equal(prophetWordsInHeading('Madonna and Child in Coptic art'), 'madonna');
  assert.equal(prophetWordsInHeading('Yekutiel Adam'), undefined);
  assert.equal(prophetWordsInHeading('Joseph-Philibert Girault de Prangey'), undefined);
  assert.equal(prophetWordsInHeading('David M. Satterfield'), undefined);
  assert.equal(prophetWordsInHeading("Yusuf's Well (Cairo Citadel)"), undefined);
  assert.equal(prophetWordsInHeading('Cairo in the 1840s'), undefined);
});

test('more names of people and places that are not depictions', () => {
  // A second given name with an accent, a given name of two parts, an initial.
  assert.equal(isProphetDepiction({ title: 'Portrait of François Joseph Édouard de Campigneulles' }), false);
  assert.equal(isProphetDepiction({ title: 'Mosque of Amr, by Joseph-Philibert Girault de Prangey' }), false);
  assert.equal(isProphetDepiction({ title: 'David M. Satterfield in Cairo' }), false);
  // Places in French and Dutch, and a tree.
  assert.equal(isProphetDepiction({ title: 'Le Kaire. Puits de Joseph' }), false);
  assert.equal(isProphetDepiction({ title: 'Poort van David te Jeruzalem' }), false);
  assert.equal(isProphetDepiction({ title: "The Virgin's Tree at Matariya" }), false);
  assert.equal(isProphetDepiction({ title: 'Ascension de la grande pyramide par un touriste' }), false);
  // A longer word that begins with a name.
  assert.equal(isProphetDepiction({ title: 'A flowering Lunaria fruticosa and a flowering Jacobæa ægyptiaca' }), false);
  // The scenes still count.
  assert.equal(isProphetDepiction({ title: 'The Ascension' }), true);
  assert.equal(isProphetDepiction({ title: 'Joseph vendu par ses frères' }), true);
  assert.equal(isProphetDepiction({ title: 'Moses Striking the Rock' }), true);
  assert.equal(prophetWords({ title: 'Icon of the Virgin and Child' }), 'virgin and child');
});
