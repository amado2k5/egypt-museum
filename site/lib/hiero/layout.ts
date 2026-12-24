// Computes a box for every sign of a group inside its quadrat, from the glyph metrics of the font.
//
// Units are ems. A quadrat is one em high. x grows toward the end of the line and y grows downward.
// The rules (see docs/engineering/05-hieroglyphs.md, section 4):
// - A sign keeps its natural size. A group is scaled down only when it does not fit.
// - A horizontal group puts its parts side by side and centres each on the height of the group.
// - A vertical group stacks its rows and centres each on the width of the group. A row wider than one em is
//   scaled to one em. Spare height is shared between the rows, up to a limit.
// - An insertion puts the inserted group into an empty rectangle of the base sign (a "zone" of metrics.json),
//   scaled to fit. Where the base sign has no zone at that position, the two are put side by side and the
//   layout notes it.
// - An overlay centres its parts on each other.
// - A quadrat higher than one em is scaled to one em and centred on the line.
import {
  FULL_BLANK, HALF_BLANK, HALF_LOST_SIGN, LOST_SIGN, TALL_LOST_SIGN, WIDE_LOST_SIGN, hex, type Position,
} from './chars.ts';
import { tables, type Zone } from './data.ts';
import type { Group, Leaf } from './parse.ts';

/** Space between the parts of a horizontal group. */
export const GAP_H = 0.06;
/** The least and the most space between the rows of a vertical group. */
export const GAP_V_MIN = 0.05;
export const GAP_V_MAX = 0.13;
/** The widest row of a vertical group. */
export const ROW_MAX = 1;
/** Clear space kept between an inserted group and the edge of its zone. */
export const ZONE_PAD = 0.025;
/** An inserted group smaller than this share of its natural size is not readable. */
export const MIN_INSERT_SCALE = 0.25;
/** The widest quadrat. A wider group is scaled down to it. The stylesheet has position classes up to here. */
export const MAX_WIDTH = 2;

/** One sign in its quadrat: the top left corner of its ink box, its scale and its size after scaling. */
export type Placed = { leaf: Leaf; x: number; y: number; scale: number; w: number; h: number };
export type Note = { kind: 'insertion-side-by-side' | 'no-glyph' | 'rotation-unknown'; detail: string };
export type QuadratLayout = {
  width: number;
  placed: Placed[];
  notes: Note[];
  /** Why the group needs the SVG fallback, or null when positioned text can show it. */
  svg: string | null;
};

type Block = { w: number; h: number; parts: Placed[] };

function moved(block: Block, dx: number, dy: number): Block {
  return { w: block.w, h: block.h, parts: block.parts.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) };
}

function scaled(block: Block, s: number): Block {
  return {
    w: block.w * s,
    h: block.h * s,
    parts: block.parts.map((p) => ({ ...p, x: p.x * s, y: p.y * s, scale: p.scale * s, w: p.w * s, h: p.h * s })),
  };
}

/** The angle in degrees that a variation selector asks for (Unicode 17.0, 11.4.3, Rotation), or null. */
export function rotationAngle(selector: number): number | null {
  switch (selector) {
    case 0xfe00: return 90;
    case 0xfe01: return 180;
    case 0xfe02: return 270;
    case 0xfe03: return 45;
    case 0xfe06: return 315;
    default: return null;
  }
}

const BLANK_SIZE: ReadonlyMap<number, [number, number]> = new Map([
  [FULL_BLANK, [1, 1]],
  [HALF_BLANK, [0.5, 0.5]],
  [LOST_SIGN, [1, 1]],
  [HALF_LOST_SIGN, [0.5, 0.5]],
  [TALL_LOST_SIGN, [0.5, 1]],
  [WIDE_LOST_SIGN, [1, 0.5]],
]);

/** The natural size of a leaf: the ink box of its glyph, or the box of a blank or a lost sign. */
export function leafSize(leaf: Leaf, notes: Note[]): { w: number; h: number } {
  if (leaf.type !== 'sign') {
    const [w, h] = BLANK_SIZE.get(leaf.cp)!;
    return { w, h };
  }
  const glyph = tables().glyphs.get(leaf.cp);
  if (!glyph) {
    notes.push({ kind: 'no-glyph', detail: hex(leaf.cp) });
    return { w: 1, h: 1 };
  }
  if (!leaf.rotation) return { w: glyph.w, h: glyph.h };
  const angle = rotationAngle(leaf.rotation);
  if (angle === null) {
    notes.push({ kind: 'rotation-unknown', detail: `${hex(leaf.cp)} ${hex(leaf.rotation)}` });
    return { w: glyph.w, h: glyph.h };
  }
  const r = (angle * Math.PI) / 180;
  const c = Math.abs(Math.cos(r));
  const s = Math.abs(Math.sin(r));
  return { w: glyph.w * c + glyph.h * s, h: glyph.w * s + glyph.h * c };
}

const ZONE_ORDER: Readonly<Record<Position, Position[]>> = {
  ts: ['ts'],
  bs: ['bs'],
  te: ['te'],
  be: ['be'],
  t: ['t', 'ts', 'te'],
  b: ['b', 'bs', 'be'],
  m: ['m', 't', 'b'],
};
const MIRRORED: Readonly<Record<Position, Position>> = { ts: 'te', te: 'ts', bs: 'be', be: 'bs', t: 't', b: 'b', m: 'm' };

/**
 * The best empty rectangle of a base sign for an inserted group of the given natural size, and the scale at
 * which the group fits it. `exact` is false when the sign has no zone of that very position and a
 * neighbouring one is used ("t" falls back to the top corners, "m" to "t" and "b"). Null when the sign has
 * no usable zone or the group would be too small to read.
 */
export function fitInsertion(
  base: number,
  position: Position,
  inner: { w: number; h: number },
  mirror = false,
): { zone: Zone; scale: number; exact: boolean } | null {
  const all = tables().zones.get(base);
  const glyph = tables().glyphs.get(base);
  if (!all || !glyph) return null;
  for (const candidate of ZONE_ORDER[position]) {
    const rects = all[mirror ? MIRRORED[candidate] : candidate];
    if (!rects) continue;
    let found: { zone: Zone; scale: number; exact: boolean } | null = null;
    for (const rect of rects) {
      const zone = mirror ? { ...rect, x: glyph.w - rect.x - rect.w } : rect;
      const scale = Math.min(1, (zone.w - 2 * ZONE_PAD) / inner.w, (zone.h - 2 * ZONE_PAD) / inner.h);
      if (!found || scale > found.scale + 1e-9) found = { zone, scale, exact: candidate === position };
    }
    return found && found.scale >= MIN_INSERT_SCALE ? found : null;
  }
  return null;
}

function layoutLeaf(leaf: Leaf, notes: Note[]): Block {
  const { w, h } = leafSize(leaf, notes);
  return { w, h, parts: [{ leaf, x: 0, y: 0, scale: 1, w, h }] };
}

function layoutHorizontal(blocks: Block[]): Block {
  const h = Math.max(...blocks.map((b) => b.h));
  let x = 0;
  const parts: Placed[] = [];
  for (const block of blocks) {
    parts.push(...moved(block, x, (h - block.h) / 2).parts);
    x += block.w + GAP_H;
  }
  return { w: x - GAP_H, h, parts };
}

function layoutVertical(blocks: Block[]): Block {
  const rows = blocks.map((b) => (b.w > ROW_MAX ? scaled(b, ROW_MAX / b.w) : b));
  const w = Math.max(...rows.map((b) => b.w));
  const ink = rows.reduce((sum, b) => sum + b.h, 0);
  const tight = ink + GAP_V_MIN * (rows.length - 1);
  // Spare height of the quadrat is shared between the rows and the two ends, up to the largest gap.
  const gap = tight < 1 ? Math.min(GAP_V_MAX, GAP_V_MIN + (1 - tight) / (rows.length + 1)) : GAP_V_MIN;
  let y = 0;
  const parts: Placed[] = [];
  for (const row of rows) {
    parts.push(...moved(row, (w - row.w) / 2, y).parts);
    y += row.h + gap;
  }
  return { w, h: y - gap, parts };
}

function layoutOverlay(blocks: Block[]): Block {
  const w = Math.max(...blocks.map((b) => b.w));
  const h = Math.max(...blocks.map((b) => b.h));
  return { w, h, parts: blocks.flatMap((b) => moved(b, (w - b.w) / 2, (h - b.h) / 2).parts) };
}

function layoutInsertion(group: Extract<Group, { type: 'insertion' }>, notes: Note[]): Block {
  let block = layoutGroup(group.base, notes);
  const base = group.base;
  const side: Block[] = [];
  for (const slot of group.slots) {
    const inner = layoutGroup(slot.group, notes);
    const fit =
      base.type === 'sign' && !base.rotation ? fitInsertion(base.cp, slot.position, inner, base.mirror) : null;
    if (!fit) {
      const what = base.type === 'sign' ? hex(base.cp) : 'a group';
      notes.push({ kind: 'insertion-side-by-side', detail: `${what} has no free space at "${slot.position}"` });
      side.push(inner);
      continue;
    }
    const fitted = scaled(inner, fit.scale);
    const x = fit.zone.x + (fit.zone.w - fitted.w) / 2;
    const y = fit.zone.y + (fit.zone.h - fitted.h) / 2;
    block = { w: block.w, h: block.h, parts: [...block.parts, ...moved(fitted, x, y).parts] };
  }
  return side.length ? layoutHorizontal([block, ...side]) : block;
}

function layoutGroup(group: Group, notes: Note[]): Block {
  switch (group.type) {
    case 'horizontal':
      return layoutHorizontal(group.items.map((g) => layoutGroup(g, notes)));
    case 'vertical':
      return layoutVertical(group.items.map((g) => layoutGroup(g, notes)));
    case 'overlay':
      return layoutOverlay(group.items.map((g) => layoutGroup(g, notes)));
    case 'insertion':
      return layoutInsertion(group, notes);
    default:
      return layoutLeaf(group, notes);
  }
}

/** The size of a group before any scaling to its quadrat. */
export function naturalSize(group: Group): { w: number; h: number } {
  const block = layoutGroup(group, []);
  return { w: block.w, h: block.h };
}

function svgReason(placed: Placed[]): string | null {
  for (const { leaf } of placed) {
    if (leaf.damage) return 'a damage mark';
    if (leaf.type === 'lost') return 'a lost sign';
    if (leaf.rotation) return 'a rotated sign';
  }
  return null;
}

/** Lays out one top-level group. The quadrat is one em high; its width is the width of the group. */
export function layoutQuadrat(group: Group): QuadratLayout {
  const notes: Note[] = [];
  let block = layoutGroup(group, notes);
  const fit = Math.min(1, 1 / block.h, MAX_WIDTH / block.w);
  if (fit < 1) block = scaled(block, fit);
  block = moved(block, 0, (1 - block.h) / 2);
  // Parts in the order of the text, so the renderer can walk the characters and the boxes together.
  const placed = [...block.parts].sort((a, b) => a.leaf.index - b.leaf.index);
  return { width: block.w, placed, notes, svg: svgReason(placed) };
}

/**
 * The same quadrat for a line that runs from right to left: every position is mirrored and every sign faces
 * the other way (The Unicode Standard, section 11.4: "the glyphs should be mirrored").
 */
export function mirrored(layout: QuadratLayout): QuadratLayout {
  return {
    ...layout,
    placed: layout.placed.map((p) => ({
      ...p,
      x: layout.width - p.x - p.w,
      leaf: { ...p.leaf, mirror: !p.leaf.mirror },
    })),
  };
}
