// The code points of Egyptian hieroglyphic text, and what each one is.
// Source: the Unicode Standard 17.0, section 11.4 (Egyptian Hieroglyphs), and UnicodeData.txt.

export const VERTICAL_JOINER = 0x13430;
export const HORIZONTAL_JOINER = 0x13431;
export const INSERT_TOP_START = 0x13432;
export const INSERT_BOTTOM_START = 0x13433;
export const INSERT_TOP_END = 0x13434;
export const INSERT_BOTTOM_END = 0x13435;
export const OVERLAY_MIDDLE = 0x13436;
export const BEGIN_SEGMENT = 0x13437;
export const END_SEGMENT = 0x13438;
export const INSERT_MIDDLE = 0x13439;
export const INSERT_TOP = 0x1343a;
export const INSERT_BOTTOM = 0x1343b;
export const BEGIN_ENCLOSURE = 0x1343c;
export const END_ENCLOSURE = 0x1343d;
export const BEGIN_WALLED_ENCLOSURE = 0x1343e;
export const END_WALLED_ENCLOSURE = 0x1343f;
export const MIRROR = 0x13440;
export const FULL_BLANK = 0x13441;
export const HALF_BLANK = 0x13442;
export const LOST_SIGN = 0x13443;
export const HALF_LOST_SIGN = 0x13444;
export const TALL_LOST_SIGN = 0x13445;
export const WIDE_LOST_SIGN = 0x13446;
export const DAMAGE_FIRST = 0x13447;
export const DAMAGE_LAST = 0x13455;

/** Where an insertion control puts the group that follows it. */
export type Position = 'ts' | 'bs' | 'te' | 'be' | 'm' | 't' | 'b';

export const INSERTION_OF: ReadonlyMap<number, Position> = new Map([
  [INSERT_TOP_START, 'ts'],
  [INSERT_BOTTOM_START, 'bs'],
  [INSERT_TOP_END, 'te'],
  [INSERT_BOTTOM_END, 'be'],
  [INSERT_MIDDLE, 'm'],
  [INSERT_TOP, 't'],
  [INSERT_BOTTOM, 'b'],
]);

export const CONTROL_OF: Readonly<Record<Position, number>> = {
  ts: INSERT_TOP_START,
  bs: INSERT_BOTTOM_START,
  te: INSERT_TOP_END,
  be: INSERT_BOTTOM_END,
  m: INSERT_MIDDLE,
  t: INSERT_TOP,
  b: INSERT_BOTTOM,
};

/** The kinds of enclosure that the engine draws. */
export type EnclosureKind = 'cartouche' | 'hwt' | 'serekh' | 'walled';

/** The signs that open an enclosure, with the kind of ring that each one starts. */
export const ENCLOSURE_OPENERS: ReadonlyMap<number, EnclosureKind> = new Map([
  [0x13379, 'cartouche'], // V11A, the round begin
  [0x1342f, 'cartouche'], // V11D, the begin with the bar (a reversed cartouche)
  [0x13258, 'hwt'], // O6A, the plain begin; with the end O33A it is a serekh
  [0x13259, 'hwt'], // O6B, begin with the small square at the bottom
  [0x1325a, 'hwt'], // O6C, begin with the small square at the top
  [0x13286, 'walled'], // O36A
  [0x13288, 'walled'], // O36C
]);

/** The signs that close an enclosure. */
export const ENCLOSURE_CLOSERS: ReadonlySet<number> = new Set([
  0x1337a, // V11B, the end with the bar
  0x1337b, // V11C, the round end
  0x1325b, // O6D, end with the small square at the top
  0x1325c, // O6E, end with the small square at the bottom
  0x1325d, // O6F, the plain end
  0x13282, // O33A, the palace front that ends a serekh
  0x13287, // O36B
  0x13289, // O36D
]);

export const SEREKH_END = 0x13282;

/** True for a hieroglyph of the basic list or of Extended-A. The format controls and marks are not signs. */
export function isSign(cp: number): boolean {
  return (cp >= 0x13000 && cp <= 0x1342f) || (cp >= 0x13460 && cp <= 0x143ff);
}

/** True for the format controls that join, insert, overlay, bracket or enclose (U+13430 to U+1343F). */
export function isJoinControl(cp: number): boolean {
  return cp >= 0x13430 && cp <= 0x1343f;
}

export function isBlank(cp: number): boolean {
  return cp === FULL_BLANK || cp === HALF_BLANK;
}

export function isLostSign(cp: number): boolean {
  return cp >= LOST_SIGN && cp <= WIDE_LOST_SIGN;
}

export function isDamage(cp: number): boolean {
  return cp >= DAMAGE_FIRST && cp <= DAMAGE_LAST;
}

/** Variation selectors 1 to 7 ask for a rotated form of the sign before them. */
export function isRotation(cp: number): boolean {
  return cp >= 0xfe00 && cp <= 0xfe06;
}

/** True for every code point that belongs to hieroglyphic text: signs, controls, blanks and marks. */
export function isHieroglyphic(cp: number): boolean {
  return (cp >= 0x13000 && cp <= 0x13455) || (cp >= 0x13460 && cp <= 0x143ff) || isRotation(cp);
}

export function codePoints(text: string): number[] {
  return Array.from(text, (ch) => ch.codePointAt(0)!);
}

export function hex(cp: number): string {
  return 'U+' + cp.toString(16).toUpperCase().padStart(4, '0');
}
