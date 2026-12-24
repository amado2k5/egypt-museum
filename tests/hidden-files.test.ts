import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hiddenBases } from '../tools/media/hidden-files.ts';

test('the files to remove are those of hidden Commons records and of pictures that a look flagged or dropped', () => {
  const media = [
    { id: 'media/commons-1', flags: ['prophet-depiction'], x: { base: 'commons/1' } },
    { id: 'media/commons-2', flags: ['human-remains'], file: { base: 'commons/2', w: [400], fmt: 'avif' } },
    { id: 'media/commons-3', file: { base: 'commons/3', w: [400], fmt: 'avif' } },
    // The pictures of a museum are not this tool's to remove.
    { id: 'media/met-4', flags: ['prophet-depiction'], x: { base: 'met/4' } },
  ];
  const entries = [
    { id: 'media/commons-5', list: 'flag', flag: 'prophet-depiction' }, { id: 'media/commons-6', list: 'flag', flag: 'human-remains' },
    { id: 'media/met-7', list: 'flag', flag: 'prophet-depiction' }, { id: 'media/commons-8', list: 'clear', flag: 'prophet-depiction' },
    { id: 'media/commons-9', list: 'drop' }, { id: 'object/met-7', list: 'drop' },
  ];
  assert.deepEqual([...hiddenBases(media, entries)].sort(), ['commons/1', 'commons/5', 'commons/9']);
});
