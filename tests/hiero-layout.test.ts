// The layout of one quadrat (site/lib/hiero/layout.ts): a box for each sign, from the measures of the font.
// Lengths are in ems. x grows to the end of the line, y grows downward from the top of the quadrat.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tables } from '../site/lib/hiero/data.ts';
import {
  GAP_H, MAX_WIDTH, MIN_INSERT_SCALE, fitInsertion, layoutQuadrat, mirrored, naturalSize, rotationAngle,
  type Placed, type QuadratLayout,
} from '../site/lib/hiero/layout.ts';
import { mdcToUnicode } from '../site/lib/hiero/mdc.ts';
import { parseHiero, type Item } from '../site/lib/hiero/parse.ts';
import { readTestSet } from '../tools/check/hiero-set.ts';

const u = (...cps: number[]): string => String.fromCodePoint(...cps);
const near = (actual: number, expected: number, message?: string): void => {
  assert.ok(Math.abs(actual - expected) < 0.0006, `${message ?? 'value'}: ${actual} is not ${expected}`);
};

function layoutOf(text: string): QuadratLayout {
  const parsed = parseHiero(text);
  assert.deepEqual(parsed.problems, []);
  assert.equal(parsed.items.length, 1);
  return layoutQuadrat((parsed.items[0] as Extract<Item, { type: 'quadrat' }>).group);
}

const overlap = (a: Placed, b: Placed): boolean =>
  a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9;

function insideQuadrat(layout: QuadratLayout): void {
  for (const p of layout.placed) {
    assert.ok(p.x >= -1e-9 && p.x + p.w <= layout.width + 1e-9, 'inside the width');
    assert.ok(p.y >= -1e-9 && p.y + p.h <= 1 + 1e-9, 'inside the height');
  }
}

test('a single sign keeps the size of its glyph and stands in the middle of the height', () => {
  const glyph = tables().glyphs.get(0x131f3)!; // N5
  const layout = layoutOf(u(0x131f3));
  assert.equal(layout.placed.length, 1);
  const [sun] = layout.placed;
  assert.equal(sun.scale, 1);
  near(sun.w, glyph.w);
  near(sun.h, glyph.h);
  near(layout.width, glyph.w);
  near(sun.y, (1 - glyph.h) / 2);
  assert.equal(layout.svg, null);
});

test('a group that fits is not scaled: the signs keep their relative sizes', () => {
  // X1 above N35, from the name of Thutmose III in the test set ("sw-t:n").
  const layout = layoutOf(mdcToUnicode('t:n').text);
  const [bread, water] = layout.placed;
  assert.equal(bread.scale, 1);
  assert.equal(water.scale, 1);
  near(layout.width, tables().glyphs.get(0x13216)!.w);
  // The narrow sign is in the middle of the width, above the wide sign.
  near(bread.x + bread.w / 2, layout.width / 2);
  assert.ok(bread.y + bread.h < water.y);
  insideQuadrat(layout);
});

test('a group that is too high is scaled as a whole (Unicode Figure 11-1)', () => {
  const layout = layoutOf(u(0x13000, 0x13430, 0x13250));
  const [man, house] = layout.placed;
  assert.ok(man.scale < 1);
  assert.equal(man.scale, house.scale);
  near(man.scale, 0.6954);
  near(man.y, 0);
  near(house.y + house.h, 1);
  assert.ok(!overlap(man, house));
  insideQuadrat(layout);
});

test('signs side by side have the gap between them and share the middle line', () => {
  const layout = layoutOf(u(0x133cc, 0x13431, 0x133f2)); // Unicode Figure 11-1
  const [pot, coil] = layout.placed;
  assert.equal(pot.scale, 1);
  near(coil.x - (pot.x + pot.w), GAP_H);
  near(pot.y + pot.h / 2, coil.y + coil.h / 2);
  near(layout.width, pot.w + GAP_H + coil.w);
});

test('a quadrat is never wider than the limit', () => {
  const layout = layoutOf(mdcToUnicode('A1*A1*A1*A1*A1').text);
  near(layout.width, MAX_WIDTH);
  assert.ok(layout.placed.every((p) => p.scale < 1 && p.scale === layout.placed[0].scale));
  insideQuadrat(layout);
});

test('an inserted sign lies in the free corner of its base sign', () => {
  // Unicode Figure 11-2: I10 with A1 at the bottom start corner.
  const layout = layoutOf(u(0x13193, 0x13433, 0x13000));
  const [cobra, man] = layout.placed;
  assert.equal(cobra.scale, 1);
  assert.ok(man.scale < 1 && man.scale >= MIN_INSERT_SCALE);
  // Inside the box of the base, in its lower half and its start half.
  assert.ok(man.x >= cobra.x && man.x + man.w <= cobra.x + cobra.w);
  assert.ok(man.y >= cobra.y && man.y + man.h <= cobra.y + cobra.h + 1e-9);
  assert.ok(man.x + man.w / 2 < cobra.x + cobra.w / 2);
  assert.ok(man.y + man.h / 2 > cobra.y + cobra.h / 2);
  assert.deepEqual(layout.notes, []);
});

test('every insertion of the test set finds a zone', () => {
  const ids = ['insert-top-start', 'insert-bottom-start', 'insert-top-end', 'insert-bottom-end', 'insert-middle',
    'insert-top', 'insert-bottom', 'cluster-1', 'cluster-2'];
  const strings = readTestSet().strings;
  for (const id of ids) {
    const s = strings.find((one) => one.id === id)!;
    for (const item of parseHiero(s.text).items) {
      if (item.type !== 'quadrat') continue;
      const layout = layoutQuadrat(item.group);
      assert.deepEqual(layout.notes, [], id);
      insideQuadrat(layout);
    }
  }
});

test('fitInsertion gives a zone and a scale, or null when the sign has no free space there', () => {
  const man = naturalSize((parseHiero(u(0x13000)).items[0] as Extract<Item, { type: 'quadrat' }>).group);
  const fit = fitInsertion(0x13193, 'bs', man, false);
  assert.ok(fit && fit.exact && fit.scale > MIN_INSERT_SCALE && fit.scale < 1);
  // N5, the sun disc, has no free corner.
  assert.equal(fitInsertion(0x131f3, 'ts', man, false), null);
});

test('an overlay puts the centres of the two signs on one point (Unicode Figure 11-2)', () => {
  const layout = layoutOf(u(0x1309d, 0x13436, 0x1339b));
  const [arm, wick] = layout.placed;
  near(arm.x + arm.w / 2, wick.x + wick.w / 2);
  near(arm.y + arm.h / 2, wick.y + wick.h / 2);
});

test('a line from right to left mirrors the positions and the signs', () => {
  const layout = layoutOf(u(0x133cc, 0x13431, 0x133f2));
  const flipped = mirrored(layout);
  for (const [i, p] of layout.placed.entries()) {
    near(flipped.placed[i].x, layout.width - p.x - p.w);
    assert.equal(flipped.placed[i].y, p.y);
    assert.equal(flipped.placed[i].leaf.mirror, !p.leaf.mirror);
  }
});

test('a lost sign, a damage mark and a rotation need the SVG fallback', () => {
  assert.equal(layoutOf(u(0x13443)).svg, 'a lost sign');
  assert.equal(layoutOf(u(0x13000, 0x13455)).svg, 'a damage mark');
  assert.equal(layoutOf(u(0x13399, 0xfe00)).svg, 'a rotated sign');
  assert.equal(layoutOf(u(0x13000, 0x13440)).svg, null);
  assert.equal(rotationAngle(0xfe00), 90);
  assert.equal(rotationAngle(0xfe01), 180);
  assert.equal(rotationAngle(0xfe02), 270);
});

test('the parts come back in the order of the text', () => {
  const layout = layoutOf(u(0x13191, 0x13430, 0x13216, 0x13430, 0x13113, 0x13433, 0x13000));
  const indexes = layout.placed.map((p) => p.leaf.index);
  assert.deepEqual(indexes, [...indexes].sort((a, b) => a - b));
  assert.deepEqual(layout.placed.map((p) => p.leaf.cp), [0x13191, 0x13216, 0x13113, 0x13000]);
});
