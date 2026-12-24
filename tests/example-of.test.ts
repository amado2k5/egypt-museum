// An object leads to the page that explains the thing it is (tools/ingest/lib/example-of.ts), by a sure word of its own museum only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exampleEdges, exampleOf } from '../tools/ingest/lib/example-of.ts';

const thing = (kind: string, label: string, medium?: string, more: object = {}) =>
  exampleOf({ kind, label, facts: medium ? [{ k: 'medium', v: medium, s: 0 }] : [], ...more } as never).map(([, id]) => id);

test('a shabti is a shabti by its title, and a box, a mould or a viscera figure is none', () => {
  for (const label of ['Shabti of Paser', 'Shawabty of Ditamenpaankh', 'Worker ushabti', 'Ushebti']) assert.deepEqual(thing('shabti', label), ['topic/ushabti'], label);
  assert.deepEqual(thing('figurine', 'Shabti Figurine'), ['topic/ushabti']);
  assert.deepEqual(thing('shabti', 'Viscera Figure of Imseti'), []);
  assert.deepEqual(thing('box', 'Shabti Box of Khonsu'), []);
  assert.deepEqual(thing('mould', 'Shawabti Mold'), []);
  assert.deepEqual(thing('model', 'Model Basket for a Shabti'), []);
  assert.deepEqual(thing('statue', 'Head with tripartite wig, probably from a shabti'), []);
});

test('a canopic jar, a senet board and a tiraz need the word', () => {
  assert.deepEqual(thing('canopic-jar', 'Canopic Jar of Senbi'), ['topic/canopic-jar']);
  assert.deepEqual(thing('box', 'Box for Ushabtis or Canopic Jars'), []);
  assert.deepEqual(thing('box', 'Game Box for Playing Senet and Twenty Squares'), ['topic/senet']);
  assert.deepEqual(thing('model', 'Dummy Jar Inscribed for Sennefer and Senetnay'), []);
  assert.deepEqual(thing('painting', 'Queen Nefertari Playing Senet'), []);
  assert.deepEqual(thing('textile', 'Tiraz Fragment'), ['topic/tiraz']);
  assert.deepEqual(thing('textile', 'Fragment of a Tiraz-Style Textile'), []);
});

test('faience is Egyptian faience when the piece is ancient and the source has no doubt', () => {
  const old = { start: { y: -1550, p: 'year' }, end: { y: -1295, p: 'year' } };
  assert.deepEqual(thing('amulet', 'Amulet', 'Faience, blue', old), ['topic/egyptian-faience']);
  assert.deepEqual(thing('amulet', 'Amulet', 'Faience (uncertain)', old), []);
  assert.deepEqual(thing('vessel', 'Vessel Fragments', 'Earthenware, glazed (faience)', old), []);
  assert.deepEqual(thing('bead', 'String of Beads', 'Carnelian, faience', { start: { y: 1800, p: 'year' }, end: { y: 1940, p: 'year' } }), []);
  assert.deepEqual(thing('amulet', 'Amulet', 'Faience'), ['topic/egyptian-faience'], 'an amulet without a date');
  assert.deepEqual(thing('vessel', 'Sherd', 'Faience'), [], 'an undated sherd can be glazed pottery of any time');
});

test('no edge is made to a page that is not there', () => {
  const it = { kind: 'shabti', label: 'Shabti', facts: [{ k: 'medium', v: 'Faience', s: 0 }] } as never;
  assert.deepEqual(exampleEdges(it, (id) => id === 'topic/ushabti'), [['example_of', 'topic/ushabti', { s: 0, by: 'text' }]]);
});
