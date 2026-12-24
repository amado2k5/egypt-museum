// The sign records: pure functions that turn the lines of Unikemet.txt into records of the class `sign`.
// tools/ingest/signs.ts reads the file and writes the shard. See docs/engineering/05-hieroglyphs.md, section 10.
import type { Fact, Rec, Src } from './types.ts';

/** The first block of Egyptian hieroglyphs in Unicode. */
export const BASIC_FIRST = 0x13000;
export const BASIC_LAST = 0x1342f;

/** The values of one sign in Unikemet.txt, by tag (`kEH_Desc`, `kEH_FVal` and the others). */
export type Unikemet = Map<number, Record<string, string>>;

/** What the header of the file says about itself: "Unikemet-18.0.0.txt" and "2026-05-19". */
export type UnikemetFile = { name: string; date: string; signs: Unikemet };

/**
 * Reads Unikemet.txt. Each data line has three fields with a tab between them: the code point as U+xxxxx, a
 * tag, and the value. A line that starts with "#" is a comment; the first two comments name the file and its
 * date. A tag that comes twice for one sign is a fault of the file, and the function stops.
 */
export function parseUnikemet(text: string): UnikemetFile {
  const signs: Unikemet = new Map();
  let name = '';
  let date = '';
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim()) continue;
    if (line.startsWith('#')) {
      const n = /^# (Unikemet-[0-9.]+\.txt)\s*$/.exec(line);
      if (n && !name) name = n[1];
      const d = /^# Date: (\d{4}-\d{2}-\d{2})/.exec(line);
      if (d && !date) date = d[1];
      continue;
    }
    const parts = line.split('\t');
    const cp = /^U\+([0-9A-F]{4,6})$/.exec(parts[0] ?? '');
    if (parts.length !== 3 || !cp || !/^kEH_[A-Za-z]+$/.test(parts[1])) throw new Error(`Unikemet: the line "${line}" is not "U+xxxxx, tag, value"`);
    const at = parseInt(cp[1], 16);
    let values = signs.get(at);
    if (!values) { values = {}; signs.set(at, values); }
    if (parts[1] in values) throw new Error(`Unikemet: U+${cp[1]} has the tag ${parts[1]} twice`);
    values[parts[1]] = parts[2];
  }
  return { name, date, signs };
}

/**
 * The code of a sign from its catalogue value: the padding zeros go, and the category "AA" is written "Aa".
 * "A001" gives "A1", "AA001" gives "Aa1", "NL005A" gives "NL5A". The same rule is in tools/hiero/tables.py.
 */
export function shortCode(catalogue: string): string {
  const m = /^([A-Z]{1,2})(\d{3})([A-Z]*)$/.exec(catalogue);
  if (!m) throw new Error(`"${catalogue}" is not a catalogue value such as A001`);
  return `${m[1] === 'AA' ? 'Aa' : m[1]}${Number(m[2])}${m[3]}`;
}

/** The category of a code: the letters before the number. "A1" gives "A", "Aa1" gives "Aa", "NL5A" gives "NL". */
export function categoryOf(code: string): string {
  const m = /^([A-Z][A-Za-z]?)\d/.exec(code);
  if (!m) throw new Error(`"${code}" is not a sign code`);
  return m[1];
}

/** The slug of a sign record: the code in small letters. "Aa1" gives "aa1". */
export function signSlug(code: string): string {
  return code.toLowerCase();
}

/** "U+13000". */
export function codePointLabel(cp: number): string {
  return `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
}

/** The order of the categories in a list: the order of the first sign of each category in the Unicode block. */
export function categoryOrder(signs: { cat: string; cp: number }[]): string[] {
  const first = new Map<string, number>();
  for (const s of signs) if (!first.has(s.cat) || s.cp < first.get(s.cat)!) first.set(s.cat, s.cp);
  return [...first].sort((a, b) => a[1] - b[1]).map(([cat]) => cat);
}

// The tags that become facts, with the key of each fact. The words of the keys follow the header of Unikemet.txt.
const FACTS: [string, string][] = [
  ['kEH_Func', 'function'],
  ['kEH_FVal', 'phonetic value'],
  ['kEH_Cat', 'catalogue value of Unicode'],
  ['kEH_JSesh', 'code in JSesh'],
  ['kEH_HG', 'code in Hieroglyphica'],
  ['kEH_IFAO', 'number in the IFAO catalogue'],
];

/** The source reference of one sign: the file, the place in it, the address, the month of the harvest. */
export type SignSource = { url: string; at?: string; file: string; date: string };

/**
 * One sign record. `values` are the Unikemet values of the code point. The record holds only what the file
 * gives: a sign with no `kEH_Desc` gets no description, and a sign with no `kEH_FVal` gets no value.
 */
export function signRecord(cp: number, values: Record<string, string>, id: string, source: SignSource): Rec {
  const catalogue = values.kEH_UniK;
  if (!catalogue) throw new Error(`Unikemet has no kEH_UniK for ${codePointLabel(cp)}`);
  const code = shortCode(catalogue);
  const facts: Fact[] = [{ k: 'code point', v: codePointLabel(cp), s: 0 }];
  for (const [tag, key] of FACTS) if (values[tag]) facts.push({ k: key, v: values[tag], s: 0 });
  const src: Src[] = [{
    id: 'source/unikemet', loc: `${codePointLabel(cp)} in ${source.file} of ${source.date}`, url: source.url,
    ...(source.at ? { at: source.at } : {}),
  }];
  const x: Record<string, unknown> = { cp: cp.toString(16).toUpperCase(), cat: categoryOf(code), unik: catalogue };
  if (values.kEH_Core) x.core = values.kEH_Core;
  if (values.kEH_AltSeq) x.alt = values.kEH_AltSeq;
  if (values.kEH_NoMirror === 'Y') x.noMirror = true;
  if (values.kEH_NoRotate === 'Y') x.noRotate = true;
  // The description is the text of the source, so the page credits it (x.ds is the index of that source).
  if (values.kEH_Desc) x.ds = 0;
  return {
    id, kind: 'hieroglyph', label: code,
    names: [{ t: String.fromCodePoint(cp), lang: 'egy', s: 0 }],
    ...(values.kEH_Desc ? { desc: values.kEH_Desc } : {}),
    facts,
    ext: { unicode: cp.toString(16).toUpperCase() },
    lic: 'open-attribution',
    x, src,
    prov: { by: 'ingest/signs', v: 1 },
    imp: 3,
  };
}
