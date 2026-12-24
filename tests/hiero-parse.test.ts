// The parser of Unicode hieroglyphic text (site/lib/hiero/parse.ts).
// The sequences are those of the Unicode Standard 17.0, chapter 11, section 11.4, or are built from them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { depth, leaves, parseHiero, type Group, type Item } from '../site/lib/hiero/parse.ts';

const u = (...cps: number[]): string => String.fromCodePoint(...cps);

/** A group as short text: `v(…)` rows, `h(…)` side by side, `o(…)` overlay, `base[position:group]`. */
function shape(group: Group): string {
  if (group.type === 'vertical') return `v(${group.items.map(shape).join(' ')})`;
  if (group.type === 'horizontal') return `h(${group.items.map(shape).join(' ')})`;
  if (group.type === 'overlay') return `o(${group.items.map(shape).join(' ')})`;
  if (group.type === 'insertion') {
    return shape(group.base) + group.slots.map((slot) => `[${slot.position}:${shape(slot.group)}]`).join('');
  }
  return group.cp.toString(16).toUpperCase() + (group.mirror ? '~' : '');
}

function quadrats(text: string): string[] {
  const parsed = parseHiero(text);
  assert.deepEqual(parsed.problems, []);
  return parsed.items.map((item) => (item.type === 'quadrat' ? shape(item.group) : item.type));
}

test('a vertical joiner makes rows and a horizontal joiner makes a row', () => {
  assert.deepEqual(quadrats(u(0x13000, 0x13430, 0x13250)), ['v(13000 13250)']); // Figure 11-1
  assert.deepEqual(quadrats(u(0x133cc, 0x13431, 0x133f2)), ['h(133CC 133F2)']); // Figure 11-1
});

test('the horizontal joiner binds before the vertical joiner', () => {
  assert.deepEqual(quadrats(u(0x13000, 0x13431, 0x13001, 0x13430, 0x13002)), ['v(h(13000 13001) 13002)']);
});

test('begin segment and end segment bracket a nested group', () => {
  assert.deepEqual(
    quadrats(u(0x13000, 0x13431, 0x13437, 0x13001, 0x13430, 0x13002, 0x13438)),
    ['h(13000 v(13001 13002))'],
  );
});

test('each insertion control gives its position', () => {
  // Figure 11-2 of the Unicode Standard.
  const cases: [number[], string][] = [
    [[0x13102, 0x13432, 0x133cf], '13102[ts:133CF]'],
    [[0x13193, 0x13433, 0x13000], '13193[bs:13000]'],
    [[0x13087, 0x13434, 0x133cf], '13087[te:133CF]'],
    [[0x1315c, 0x13435, 0x133cf], '1315C[be:133CF]'],
    [[0x13219, 0x13439, 0x13283], '13219[m:13283]'],
    [[0x13093, 0x1343a, 0x1340d], '13093[t:1340D]'],
    [[0x13098, 0x1343b, 0x1339b], '13098[b:1339B]'],
  ];
  for (const [cps, expected] of cases) assert.deepEqual(quadrats(u(...cps)), [expected]);
});

test('the overlay control puts one sign over another', () => {
  assert.deepEqual(quadrats(u(0x1309d, 0x13436, 0x1339b)), ['o(1309D 1339B)']);
});

test('an insertion binds before a joiner, and takes a bracketed group', () => {
  // Figure 11-5: three rows, the last with an insertion.
  assert.deepEqual(
    quadrats(u(0x13191, 0x13430, 0x13216, 0x13430, 0x13113, 0x13433, 0x13000)),
    ['v(13191 13216 13113[bs:13000])'],
  );
  assert.deepEqual(
    quadrats(u(0x1314a, 0x13434, 0x13437, 0x1320c, 0x13430, 0x1320c, 0x13438)),
    ['1314A[te:v(1320C 1320C)]'],
  );
});

test('signs with no joiner between them are separate quadrats', () => {
  assert.deepEqual(quadrats(u(0x13000, 0x13001)), ['13000', '13001']);
});

test('the mirror control, a rotation and a damage mark belong to the sign before them', () => {
  const parsed = parseHiero(u(0x13399, 0xfe00, 0x13440, 0x13447));
  assert.deepEqual(parsed.problems, []);
  assert.equal(parsed.items.length, 1);
  const item = parsed.items[0] as Extract<Item, { type: 'quadrat' }>;
  assert.deepEqual(item.group, { type: 'sign', cp: 0x13399, index: 0, mirror: true, rotation: 0xfe00, damage: 0x13447 });
  assert.deepEqual([item.start, item.end], [0, 4]);
});

test('a cartouche holds its quadrats, and the signs of the ring stay in the item', () => {
  // <begin cartouche> <begin enclosure> three signs <end enclosure> <end cartouche>
  const parsed = parseHiero(u(0x13379, 0x1343c, 0x131f3, 0x133e0, 0x131a3, 0x1343d, 0x1337a));
  assert.deepEqual(parsed.problems, []);
  assert.equal(parsed.items.length, 1);
  const ring = parsed.items[0] as Extract<Item, { type: 'enclosure' }>;
  assert.equal(ring.kind, 'cartouche');
  assert.deepEqual([ring.opener, ring.closer], [0x13379, 0x1337a]);
  assert.deepEqual([ring.start, ring.innerStart, ring.innerEnd, ring.end], [0, 2, 5, 7]);
  assert.equal(ring.items.length, 3);
});

test('the serekh and the Hwt enclosure are recognised by their signs', () => {
  const serekh = parseHiero(u(0x13258, 0x1343c, 0x13000, 0x1343d, 0x13282)).items[0] as Extract<Item, { type: 'enclosure' }>;
  assert.equal(serekh.kind, 'serekh');
  const hwt = parseHiero(u(0x13258, 0x1343c, 0x13000, 0x1343d, 0x1325c)).items[0] as Extract<Item, { type: 'enclosure' }>;
  assert.equal(hwt.kind, 'hwt');
});

test('a fault of the text is reported and no character is dropped', () => {
  const stray = parseHiero(u(0x13430, 0x13000));
  assert.deepEqual(stray.items.map((item) => item.type), ['stray', 'quadrat']);
  assert.match(stray.problems[0], /U\+13430 has no sign before it/);

  const dangling = parseHiero(u(0x13000, 0x13430));
  assert.match(dangling.problems[0], /a sign is missing after a format control/);

  const open = parseHiero(u(0x13379, 0x1343c, 0x13000));
  assert.match(open.problems[0], /an enclosure is not closed/);
  const ring = open.items[0] as Extract<Item, { type: 'enclosure' }>;
  assert.equal(ring.closer, 0);

  // Every code point lies in exactly one item.
  for (const parsed of [stray, dangling, open]) {
    const covered = parsed.items.reduce((sum, item) => sum + (item.end - item.start), 0);
    assert.equal(covered, parsed.cps.length);
  }
});

test('other text and line breaks pass through', () => {
  const parsed = parseHiero(`a ${u(0x13000)}\n${u(0x13001)}`);
  assert.deepEqual(parsed.items.map((item) => item.type), ['text', 'quadrat', 'break', 'quadrat']);
  assert.deepEqual(parsed.problems, []);
});

test('leaves and depth describe a group', () => {
  const parsed = parseHiero(u(0x13000, 0x13431, 0x13437, 0x13001, 0x13430, 0x13002, 0x13438));
  const group = (parsed.items[0] as Extract<Item, { type: 'quadrat' }>).group;
  assert.deepEqual(leaves(group).map((leaf) => leaf.cp), [0x13000, 0x13001, 0x13002]);
  assert.deepEqual(leaves(group).map((leaf) => leaf.index), [0, 3, 5]);
  assert.equal(depth(group), 2);
});
