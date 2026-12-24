// The owner beside the number of a tomb: only what a record says, and nothing where no record names one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { R } from '../site/lib/store.ts';
import { nameTombs, ownerIn, ownersBeside, tombOf } from '../site/lib/tombs.ts';

const rec = (id: string, label: string, x: Record<string, unknown> = {}): R =>
  ({ id, cls: id.slice(0, id.indexOf('/')), slug: id.slice(id.indexOf('/') + 1), url: `/${id}/`, label, sort: label.toLowerCase(), inb: [], imp: 2, src: [], ...x }) as unknown as R;

test('the owner in another name or in the line of a tomb', () => {
  for (const [text, owner] of [['Tomb of Seti I', 'Seti I'], ['The tomb of the pharaoh Rameses II', 'Rameses II'], ['Tomb of Queen Tyti QV52', 'Queen Tyti'],
    ['Ancient Egyptian tomb for Thutmose III', 'Thutmose III'], ['Tomb QV43 of Setiherkepeshef', 'Setiherkepeshef'], ['Tomb of Yuya and Tjuyu in the Valley of Kings', 'Yuya and Tjuyu'],
    ['Tomb of the Three Princesses', 'the Three Princesses'], ['Tomb of unnamed queen QV40', ''], ['tomb of the unwnown person', ''], ['Ancient Egyptian tomb in the Valley of the Kings', ''], ['Ancient Egyptian tomb', '']]) assert.equal(ownerIn(text), owner, text);
});

test('the owner that a museum or the title of a picture writes beside the number', () => {
  assert.deepEqual(ownersBeside('From Egypt, Thebes, Valley of the Kings, Tomb of Haremhab (KV 57)'), [['kv57', 'Haremhab']]);
  assert.deepEqual(ownersBeside('Tomb of Senenmut (TT 71, MMA 71), hillside'), [['tt71', 'Senenmut'], ['mma71', 'Senenmut']]);
  assert.deepEqual(ownersBeside('Tomb of the king (north side)'), []);
});

test('a numbered tomb takes its owner from the records, and keeps the bare number where none names one', () => {
  const kings = [rec('person/setnakhte', 'Setnakhte'), rec('person/twosret', 'Twosret'), rec('person/horemheb', 'Horemheb', { names: [{ t: 'Haremhab', lang: 'en' }] }), rec('person/tiye', 'Tiye')];
  const cache = [1, 2, 3].map((i) => rec(`person/p${i}`, `Person ${i}`));
  const tombs = [
    rec('monument/kv10', 'KV10', { desc: 'Ancient Egyptian tomb', x: { p18: 'KV10 Amenmeses Schematic.jpg' } }),
    rec('monument/kv2', 'KV2', { desc: 'Tomb of Ramesses IV' }),
    rec('monument/kv14', 'KV14', { inb: [['buried_in', 'person/setnakhte'], ['buried_in', 'person/twosret']] }),
    // Queen Tiye was carried into the tomb of Amenhotep II: the name of the tomb is stronger than a burial.
    rec('monument/kv35', 'KV35', { ext: { enwiki: 'Tomb of Amenhotep II' }, inb: [['buried_in', 'person/tiye']] }),
    rec('monument/kv57', 'KV57'),
    rec('monument/tt320', 'TT320', { inb: cache.map((p) => ['buried_in', p.id]) }),
    rec('monument/karnak', 'Karnak', { names: [{ t: 'Tomb of Nobody', lang: 'en' }] }),
  ];
  const object = rec('object/met-1', 'The king and Horus', { facts: [{ k: 'place', v: 'Valley of the Kings, Tomb of Haremhab (KV 57)' }], rel: [['in_reign_of', 'person/horemheb']] });
  const byId = new Map([...kings, ...cache, ...tombs, object].map((r) => [r.id, r]));
  assert.equal(tombOf(tombs[0]!, byId), '');
  assert.equal(nameTombs(new Map([['monument', tombs], ['object', [object]]]), byId), 4);
  assert.deepEqual(tombs.map((r) => r.label), ['KV10', 'KV2, tomb of Ramesses IV', 'KV14, burial place of Setnakhte and Twosret', 'KV35, tomb of Amenhotep II', 'KV57, tomb of Horemheb', 'TT320', 'Karnak']);
  assert.ok(tombs[1]!.sort < tombs[0]!.sort, 'KV2 stands before KV10');
});
