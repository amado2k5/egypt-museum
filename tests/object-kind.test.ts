import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { objectKind, type KindText } from '../tools/ingest/lib/object-kind.ts';

const cases: [string, KindText][] = [
  ['shabti', { name: 'Shabti, worker, Nauny' }],
  ['scarab', { name: 'Scarab' }],
  ['mask', { name: 'Mummy mask' }],
  ['mummy', { name: 'Mummy' }],
  ['artefact', { title: 'Tab from Mummy Band', classification: 'Funerary Equipment' }],
  ['artefact', { title: 'Mummy Band', classification: 'Funerary Equipment' }],
  ['human-remains', { name: 'Human Skull' }],
  ['sample', { name: 'Animal skull' }],
  ['relief', { name: 'Relief fragment' }],
  ['canopic-jar', { name: 'Canopic jar' }],
  ['coffin', { name: 'Coffin' }],
  ['statue', { title: 'Head of a king' }],
  ['statue', { name: 'Statue', title: 'Block statue of Ay' }],
  ['statue', { name: 'Arm from a statue' }],
  ['cosmetic-vessel', { name: 'Cosmetic spoon' }],
  ['papyrus', { name: 'Papyrus' }],
  ['ostracon', { name: 'Ostracon' }],
  ['stela', { name: 'Stela' }],
  // The first term of an object name says what the thing is; the terms after it describe it.
  ['amulet', { name: 'Amulet, wedjat eye' }],
  ['amulet', { name: 'Wedjat Eye Amulet' }],
  ['inlay', { name: 'Inlay, eye' }],
  ['jewellery', { name: 'Necklace' }],
  ['bead', { name: 'Bead' }],
  ['vessel', { name: 'Jar' }],
  ['vessel', { name: 'Miniature vase' }],
  ['vessel', { name: 'Ring stand' }],
  ['mould', { name: 'Bread mold' }],
  ['sealing', { name: 'Sealing' }],
  ['coin', { name: 'Coin' }],
  ['textile', { name: 'Textile fragment' }],
  ['clothing', { name: 'Tunic' }],
  ['model', { name: 'Model boat' }],
  ['lamp', { name: 'Lamp' }],
  ['tile', { name: 'Tile' }],
  ['manuscript', { name: 'Manuscript' }],
  ['painting', { name: 'Facsimile', title: 'Facsimile painting' }],
  ['print', { classification: 'Prints' }],
  ['photograph', { name: 'Photograph' }],
  ['artefact', { name: 'Thing' }],
  ['artefact', {}],
  // The names that the review of the objects found classed wrongly. Each is a name of a museum, as written.
  // A bell krater is a wine bowl, and no bell (the Fitzwilliam).
  ['vessel', { name: 'bell krater' }],
  ['musical-instrument', { name: 'Bell' }],
  // The last word of a title names the thing (Cleveland, which gives a title and a class only).
  ['jewellery', { title: 'Oyster-Shell Pendant', classification: 'Jewelry' }],
  ['amulet', { title: 'Food Model Amulets', classification: 'Amulets' }],
  ['amulet', { title: 'Food Model Amulet: Trussed Duck', classification: 'Amulets' }],
  ['sample', { name: 'Shell' }],
  ['metalwork', { title: 'Bronze Mount from a "Shawabty Bundle": Head', classification: 'Metalwork' }],
  ['inlay', { name: 'Mount' }],
  // A gloss in brackets is no term (the Walters).
  ['clothing', { name: 'roundels (circular panels); garment' }],
  ['textile', { name: 'roundels (circular panels); textile', classification: 'Textiles' }],
  ['woodwork', { name: 'Panel' }],
  // A cartouche on a piece of a statue, and a cartouche on a ring (the Met, the Walters).
  ['statue', { name: 'Akhenaten torso, Aten cartouches', title: 'Torso of Akhenaten' }],
  ['statue', { name: 'Upper left arm and elbow, Aten cartouches' }],
  ['statue', { name: 'Nefertiti, breast and shoulder, cartouche' }],
  ['statue', { name: 'Forearm against support, Aten cartouche' }],
  ['inscription', { name: 'Inscribed fragment, Aten cartouche' }],
  ['inscription', { name: 'Cartouche of Nefertiti' }],
  ['jewellery', { name: 'cartouches; finger rings', title: 'Finger Ring with Names of Amun-Re in a Cartouche' }],
  // Paper money (the Smithsonian).
  ['banknote', { name: 'Legal Tender Note', title: '10 Piastres', classification: 'Legal Tender Note' }],
  ['banknote', { name: 'note', title: '25 Piastres, Egypt, 1985-2008', classification: 'note', collection: 'Work and Industry: National Numismatic Collection' }],
  ['banknote', { name: 'Specimen note', title: 'Egyptian 25 Pound' }],
  ['coin', { name: 'Coin', title: '10 Piastres', collection: 'Work and Industry: National Numismatic Collection' }],
  ['artefact', { name: 'Note', title: 'note' }],
  // Pipes for smoke and pipes for music (the Smithsonian).
  ['artefact', { name: 'Pipe', title: 'Burnt Clay Pipes 5', classification: 'Pipes (smoking equipment)' }],
  ['musical-instrument', { name: 'Pipe', title: "Double Pipe (Zoomma'rah Arboouia)", classification: 'Pipes (smoking equipment)' }],
  ['musical-instrument', { name: 'Panpipes', title: "Pan's-Pipes (Safa Fir)", classification: 'Panpipes' }],
];

for (const [want, text] of cases) {
  test(`kind ${want}: ${JSON.stringify(text)}`, () => assert.equal(objectKind(text), want));
}

test('every kind that the classifier can give is an object kind of the schema', () => {
  const kinds = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'schema', 'kinds.json'), 'utf8')).kinds.object;
  const source = readFileSync(join(import.meta.dirname, '..', 'tools', 'ingest', 'lib', 'object-kind.ts'), 'utf8');
  const named = [...source.matchAll(/\['([a-z-]+)',\s*\//g)].map((m) => m[1]);
  assert.ok(named.length > 30, 'the rules were not found in the source');
  for (const k of [...named, 'artefact', 'statue', 'amulet']) assert.ok(kinds[k], `"${k}" is not in schema/kinds.json`);
});

test('a boat from a tomb is a model, and what stands after "with" does not name the thing', () => {
  assert.equal(objectKind({ name: 'Travelling boat, Meketre, music, harp;', title: 'Travelling Boat being Rowed' }), 'model');
  assert.equal(objectKind({ name: 'Arch', title: 'Arch with Running Vines, Leaves, and Fruit' }), 'architectural-element');
});
