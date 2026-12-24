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
