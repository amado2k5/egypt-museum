// The hieroglyphic names of kings for the generator. tools/ingest/royal-names.ts makes the file
// derived/names/royal-00.jsonl; this module reads it and answers two questions: which names does a record
// have, and which records use a sign in their names.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import type { RoyalLine } from '../../tools/ingest/lib/royal-names.ts';
import { ENCLOSURE_CLOSERS, ENCLOSURE_OPENERS } from './hiero/chars.ts';
import { layoutQuadrat } from './hiero/layout.ts';
import { parseHiero, type Item } from './hiero/parse.ts';
import { signsIn } from './hiero/render.ts';

export const ROYAL_DIR = 'derived/names';

/** Reads the text of a names file: one JSON object on each line, keyed by the id of the record. */
export function parseRoyal(text: string): Map<string, RoyalLine> {
  const out = new Map<string, RoyalLine>();
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const o = JSON.parse(line) as Partial<RoyalLine> & { id: string };
    if (out.has(o.id)) throw new Error(`${ROYAL_DIR}: ${o.id} has two lines`);
    out.set(o.id, { id: o.id, article: o.article!, revision: o.revision!, date: o.date!, names: o.names ?? [], ...(o.read ? { read: o.read } : {}), refused: o.refused ?? [], skipped: o.skipped ?? [] });
  }
  return out;
}

/**
 * The records that use each sign in a name: code point to record ids, in the order of the ids. The signs of a
 * ring (the two ends of a cartouche, of a serekh, of an enclosure) are the frame of a name and not a sign of
 * it, so they are left out.
 */
export function usersOfSigns(lines: Iterable<RoyalLine>): Map<number, string[]> {
  const out = new Map<number, Set<string>>();
  for (const line of lines) {
    for (const name of line.names) {
      for (const cp of signsIn(name.text)) {
        if (ENCLOSURE_OPENERS.has(cp) || ENCLOSURE_CLOSERS.has(cp)) continue;
        const set = out.get(cp);
        if (set) set.add(line.id); else out.set(cp, new Set([line.id]));
      }
    }
  }
  return new Map([...out].sort((a, b) => a[0] - b[0]).map(([cp, ids]) => [cp, [...ids].sort()]));
}

/**
 * The width in ems of the widest part of a text that a line can not break: one group, or a whole ring with
 * its signs. The name plate uses it to make a long cartouche smaller on a narrow screen. The numbers follow
 * site/lib/hiero/css.ts: a group has a margin of 0.05 em on each side; the signs of a ring are set at 0.8 of
 * the size, and the ring adds its border, its padding, its margins and, for a serekh, the palace front.
 */
export function widestUnit(text: string): number {
  const width = (items: Item[]): number => items.reduce((sum, item) => sum + one(item), 0);
  const one = (item: Item): number => {
    if (item.type === 'quadrat') return layoutQuadrat(item.group).width + 0.1;
    if (item.type === 'enclosure') return 0.8 * (width(item.items) + (item.kind === 'serekh' ? 2 : 1.2));
    return 0;
  };
  return parseHiero(text).items.reduce((max, item) => Math.max(max, one(item)), 0);
}

let cache: { names: Map<string, RoyalLine>; users: Map<number, string[]> } | undefined;

function read(): NonNullable<typeof cache> {
  if (cache) return cache;
  const dir = join(ROOT, ROYAL_DIR);
  const names = new Map<string, RoyalLine>();
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => /^royal-\d+\.jsonl$/.test(f)).sort() : [];
  for (const f of files) {
    for (const [id, line] of parseRoyal(readFileSync(join(dir, f), 'utf8'))) {
      if (names.has(id)) throw new Error(`${ROYAL_DIR}: ${id} is in two files`);
      names.set(id, line);
    }
  }
  cache = { names, users: usersOfSigns(names.values()) };
  return cache;
}

/** The hieroglyphic names of a record, or undefined. */
export function royalOf(id: string): RoyalLine | undefined {
  return read().names.get(id);
}

/** Every record that has hieroglyphic names. */
export function royalIds(): string[] {
  return [...read().names.keys()];
}

/** How many names the plates show (one for each person and kind of name), and how many of them have a reading in English letters. */
export function royalCounts(): { kinds: number; readings: number } {
  let kinds = 0;
  let readings = 0;
  for (const line of read().names.values()) {
    for (const kind of new Set(line.names.map((n) => n.kind))) { kinds++; if (line.read?.[kind]?.say) readings++; }
  }
  return { kinds, readings };
}

/** The ids of the records whose names use the sign. */
export function usersOf(cp: number): string[] {
  return read().users.get(cp) ?? [];
}
