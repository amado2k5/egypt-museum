// The tables of the hieroglyph engine, read once from the JSON files beside this module.
// signs.json and phonemes.json are made by tools/hiero/tables.py; metrics.json by tools/hiero/metrics.py.
import { readFileSync } from 'node:fs';
import type { Position } from './chars.ts';

type SignsFile = {
  codes: Record<string, string>;
  jsesh: Record<string, string>;
  wikihiero: Record<string, string>;
  insertions: Record<string, string>;
  noMirror: string[];
};
type PhonemesFile = { phonemes: Record<string, string> };
type MetricsFile = {
  font: { family: string; version: string; unitsPerEm: number };
  glyphs: Record<string, number[]>;
  zones: Record<string, Partial<Record<Position, number[][]>>>;
};
type OutlinesFile = { unitsPerEm: number; paths: Record<string, string> };

function load<T>(name: string): T {
  return JSON.parse(readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')) as T;
}

/** A rectangle in em units: x grows to the end of the line, y grows downward from the top of the ink box. */
export type Zone = { x: number; y: number; w: number; h: number };
/** The ink of one glyph in em units. `left` and `top` place the ink box relative to the glyph origin. */
export type Glyph = { advance: number; w: number; h: number; left: number; top: number };

export type Tables = {
  /** Gardiner or catalogue code to code point, for every sign. */
  codes: ReadonlyMap<string, number>;
  /** Code point to its one canonical code. */
  codeOf: ReadonlyMap<number, string>;
  /** JSesh codes that differ from the canonical code. */
  jsesh: ReadonlyMap<string, number>;
  /** The codes that only WikiHiero uses. */
  wikihiero: ReadonlyMap<string, number>;
  /** Phonetic code to Gardiner code. */
  phonemes: ReadonlyMap<string, string>;
  /** The positions at which a base sign takes an insertion, by code point. */
  insertions: ReadonlyMap<number, Position[]>;
  /** The signs whose meaning changes when the mirror control U+13440 turns them (Unikemet, kEH_NoMirror). */
  noMirror: ReadonlySet<number>;
  glyphs: ReadonlyMap<number, Glyph>;
  zones: ReadonlyMap<number, Partial<Record<Position, Zone[]>>>;
  font: { family: string; version: string };
};

let cached: Tables | undefined;

export function tables(): Tables {
  if (cached) return cached;
  const signs = load<SignsFile>('signs.json');
  const phonemes = load<PhonemesFile>('phonemes.json');
  const metrics = load<MetricsFile>('metrics.json');
  const upm = metrics.font.unitsPerEm;

  const codes = new Map<string, number>();
  const codeOf = new Map<number, string>();
  for (const [code, hexCp] of Object.entries(signs.codes)) {
    const cp = parseInt(hexCp, 16);
    codes.set(code, cp);
    codeOf.set(cp, code);
  }
  const jsesh = new Map(Object.entries(signs.jsesh).map(([code, hexCp]) => [code, parseInt(hexCp, 16)]));
  const wikihiero = new Map(Object.entries(signs.wikihiero).map(([code, hexCp]) => [code, parseInt(hexCp, 16)]));
  const insertions = new Map<number, Position[]>();
  for (const [code, list] of Object.entries(signs.insertions)) {
    insertions.set(codes.get(code)!, list.split(' ') as Position[]);
  }

  const glyphs = new Map<number, Glyph>();
  for (const [hexCp, [advance, x0, y0, x1, y1]] of Object.entries(metrics.glyphs)) {
    // The subsets set the ascent to one em and the descent to zero, so the origin is one em below the line top.
    glyphs.set(parseInt(hexCp, 16), {
      advance: advance / upm,
      w: (x1 - x0) / upm,
      h: (y1 - y0) / upm,
      left: x0 / upm,
      top: 1 - y1 / upm,
    });
  }
  const zones = new Map<number, Partial<Record<Position, Zone[]>>>();
  for (const [hexCp, byPosition] of Object.entries(metrics.zones)) {
    const cp = parseInt(hexCp, 16);
    const [, gx0, , , gy1] = metrics.glyphs[hexCp];
    const out: Partial<Record<Position, Zone[]>> = {};
    for (const [position, rects] of Object.entries(byPosition) as [Position, number[][]][]) {
      out[position] = rects.map(([x0, y0, x1, y1]) => ({
        x: (x0 - gx0) / upm,
        y: (gy1 - y1) / upm,
        w: (x1 - x0) / upm,
        h: (y1 - y0) / upm,
      }));
    }
    zones.set(cp, out);
  }
  cached = {
    codes,
    codeOf,
    jsesh,
    wikihiero,
    phonemes: new Map(Object.entries(phonemes.phonemes)),
    insertions,
    noMirror: new Set(signs.noMirror.map((code) => codes.get(code)!)),
    glyphs,
    zones,
    font: { family: metrics.font.family, version: metrics.font.version },
  };
  return cached;
}

let cachedOutlines: { unitsPerEm: number; paths: ReadonlyMap<number, string> } | undefined;

/** The outlines of the signs that the SVG fallback draws (made by tools/hiero/outlines.py). */
export function outlines(): { unitsPerEm: number; paths: ReadonlyMap<number, string> } {
  if (cachedOutlines) return cachedOutlines;
  const file = load<OutlinesFile>('outlines.json');
  cachedOutlines = {
    unitsPerEm: file.unitsPerEm,
    paths: new Map(Object.entries(file.paths).map(([hexCp, path]) => [parseInt(hexCp, 16), path])),
  };
  return cachedOutlines;
}
