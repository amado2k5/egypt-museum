// Reading and writing JSON Lines, plain and gzipped, and the canonical form of a record line.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { linkBooks } from './book-authors.ts';
import { guardEarlyYears } from './early-years.ts';
import { englishTitle } from './english-titles.ts';
import { formerIdsOfFixes, withFormer } from './fixes.ts';
import { stripHonorifics } from './formulas.ts';
import { houseStyle } from './house-style.ts';
import { guardLiving } from './living.ts';
import { rankByHand } from './rank.ts';
import { guardNames } from './names-guard.ts';
import { DATA } from './paths.ts';
import { plainLabel } from './plain-names.ts';
import type { Rec } from './types.ts';

export function* readJsonl<T = unknown>(file: string): Generator<T> {
  let text: string;
  const buf = readFileSync(file);
  text = file.endsWith('.gz') ? gunzipSync(buf).toString('utf8') : buf.toString('utf8');
  let start = 0;
  while (start < text.length) {
    let end = text.indexOf('\n', start);
    if (end === -1) end = text.length;
    const line = text.slice(start, end).trim();
    start = end + 1;
    if (line) yield JSON.parse(line) as T;
  }
}

// Keys of a record in the order they are written. Any other key follows in alphabetical order.
const ORDER = ['id', 'kind', 'label', 'names', 'desc', 'start', 'end', 'geo', 'geop', 'rel', 'facts', 'ext', 'img',
  'file', 'play', 'lic', 'credit', 'page', 'x', 'src', 'prov', 'own', 'imp', 'flags', 'aliases'];

const LOOKALIKE: Record<string, string> = {
  '\u0391': 'A', '\u0392': 'B', '\u0395': 'E', '\u0396': 'Z', '\u0397': 'H', '\u0399': 'I', '\u039a': 'K',
  '\u039c': 'M', '\u039d': 'N', '\u039f': 'O', '\u03a1': 'P', '\u03a4': 'T', '\u03a5': 'Y', '\u03a7': 'X',
};

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** The few character references that some sources leave in their text: "Sinai &amp; Plain" gives "Sinai & Plain". */
export function entities(text: string): string {
  return text.replace(/&(?:#(\d{1,6})|#x([0-9a-f]{1,5})|(amp|lt|gt|quot|apos|nbsp));/gi, (whole, dec, hex, name) => {
    if (name) return ENTITY[name.toLowerCase()];
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 31 && code < 0x110000 ? String.fromCodePoint(code) : whole;
  });
}

/**
 * Tidies a string from a source: NFC, no bidirectional control characters (the templates isolate foreign-script
 * text themselves), no control characters, single spaces, no space at either end. Line ends are kept.
 */
export function tidy(text: string): string {
  return entities(text).normalize('NFC')
    .replace(/[\u202a-\u202e\u2066-\u2069\u200e\u200f\ufeff\ufffd]/g, '')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, ' ')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .trim();
}

/**
 * Tidies a label, a name or a description: tidy(), and two slips of typing that sources carry.
 * - An Arabic vowel mark (with or without the dotted circle that shows it) that follows no Arabic letter and
 *   stands before a Latin letter or at the end: "\u25cc\u0650Abdul" becomes "Abdul".
 * - A Greek capital that looks like a Latin one, before Latin small letters: "\u039ffficer" becomes "Officer".
 * - A typed honorific ("… عليه السلام" in a Wikidata alias): the museum types none, the builder adds them.
 * File names and other identifiers never pass through here: they must stay as the source has them.
 */
export function tidyText(text: string): string {
  return tidy(stripHonorifics(text)
    .replace(/(^|[^\u0600-\u06ff\u0750-\u077f])\u25cc?[\u064b-\u065f\u0670]+(?=[A-Za-z]|\s*$)/g, '$1')
    .replace(/[\u0391\u0392\u0395\u0396\u0397\u0399\u039a\u039c\u039d\u039f\u03a1\u03a4\u03a5\u03a7](?=[a-z])/g, (c) => LOOKALIKE[c]));
}

// Keys whose value is text for a reader, and keys whose value is an identifier that must stay exactly as it is
// (a file name on Wikimedia Commons is one: a changed character is another file).
const TEXT_KEYS = new Set(['label', 'desc', 't']);
const VERBATIM_KEYS = new Set(['p18', 'f', 'file', 'folder', 'pdf']);

/**
 * The names of a record after the cleaning: a name that is equal to an earlier one (the same text in the same
 * language) is left out. Where the two differ in their type, the earlier name takes the type that says more:
 * "ancient" or "official" says more than "variant" or nothing.
 */
function uniqueNames(names: unknown[]): unknown[] {
  type N = { t: string; lang?: string; type?: string };
  const first = new Map<string, N>();
  return names.filter((n) => {
    if (!n || typeof n !== 'object' || typeof (n as N).t !== 'string') return true;
    const name = n as N;
    const key = `${name.t}|${name.lang ?? ''}`;
    const kept = first.get(key);
    if (!kept) { first.set(key, name); return true; }
    if (name.type && name.type !== 'variant' && (!kept.type || kept.type === 'variant')) kept.type = name.type;
    return false;
  });
}

function clean(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined || v === null) continue;
      if (Array.isArray(v) && v.length === 0) continue;
      if (k === 'names' && Array.isArray(v)) { out[k] = uniqueNames(v.map(clean)); continue; }
      if (typeof v === 'string') {
        const n = VERBATIM_KEYS.has(k) ? v : TEXT_KEYS.has(k) ? tidyText(v) : tidy(v);
        if (n !== '') out[k] = n;
        continue;
      }
      out[k] = clean(v);
    }
    return out;
  }
  if (typeof value === 'string') return tidy(value);
  return value;
}

/**
 * True for a description that the museum does not show: one that is only a year or a number (the page prints the dates of the
 * record), one that is written in Arabic letters (the museum is in English, and nobody checks these lines at
 * the source: one of them insulted a whole quarter of Greater Cairo), and one that calls the home of people a slum.
 */
export function unfitDescription(id: string, desc: string): boolean {
  if (/^(?:media|source)\//.test(id)) return false;
  const arabic = desc.match(/[\u0600-\u06ff]/g)?.length ?? 0;
  const latin = desc.match(/[A-Za-z]/g)?.length ?? 0;
  return arabic > latin || onlyNumbers(desc) || (id.startsWith('place/') && /\bslums?\b/i.test(desc));
}

/** True for a line that is only a year, a span of years or a bare number: "1967–1975", "(1936-1995)", "29201251802071". */
const onlyNumbers = (desc: string): boolean => /\d/.test(desc) && !/\p{L}/u.test(desc.replace(/\b(?:BCE?|CE|AD|AH|c|ca|circa|b|d|r|or|born|died)\b/gi, ''));

/**
 * Two statements from the same page of the same source share one row in `src`. The number `s` of every name, fact and
 * relation that pointed to a second equal row moves to the first, and the numbers after it close up.
 */
export function oneRowPerSource(rec: Record<string, unknown>): void {
  const src = rec.src;
  if (!Array.isArray(src)) return;
  const kept: string[] = [];
  const to = src.map((row) => { const k = JSON.stringify(row); const at = kept.indexOf(k); return at >= 0 ? at : kept.push(k) - 1; });
  if (kept.length === src.length) return;
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (!v || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v)) {
      if (k === 's' && typeof x === 'number') (v as Record<string, unknown>).s = to[x] ?? x;
      else walk(x);
    }
  };
  for (const [k, v] of Object.entries(rec)) if (k !== 'src') walk(v);
  rec.src = kept.map((k) => JSON.parse(k));
}

/** One record as one line: fixed key order, no empty values, NFC. The same record always gives the same bytes. */
export function recordLine(rec: Rec): string {
  const c = clean(rec) as Record<string, unknown>;
  // The page writes a full stop and "See it at the source" after the note.
  if (Array.isArray(c.src)) for (const s of c.src as { note?: string; url?: string }[]) if (s.url && s.note) s.note = s.note.replace(/(?<!\.)\.$/, '');
  oneRowPerSource(c);
  guardNames(c);
  guardLiving(c);
  rankByHand(c);
  linkBooks(c);
  englishTitle(c);
  houseStyle(c);
  plainLabel(c);
  // "Tiraz, also written: Tiraz" says nothing. An ancient name that is spelled like the label stays: it says who used it.
  if (Array.isArray(c.names)) {
    const others = (c.names as { t?: string; lang?: string; type?: string }[]).filter((n) => !(n.t === c.label && n.lang === 'en' && (!n.type || n.type === 'variant' || n.type === 'native')));
    if (others.length) c.names = others; else delete c.names;
  }
  guardEarlyYears(c);
  if (typeof c.desc === 'string') c.desc = c.desc.replace(/[\s,;:]+$/, '');
  if (typeof c.desc === 'string' && unfitDescription(String(c.id), c.desc)) delete c.desc;
  const out: Record<string, unknown> = {};
  for (const k of ORDER) if (k in c) out[k] = c[k];
  for (const k of Object.keys(c).sort()) if (!(k in out)) out[k] = c[k];
  const line = JSON.stringify(out);
  // A scan folder must keep its exact Unicode bytes for the index, while the file in git must be NFC.
  // In the few lines where those bytes are not NFC, write every non-ASCII character as a JSON escape: the
  // file is ASCII (and so NFC), and JSON.parse gives the exact folder back.
  if (line.normalize('NFC') === line) return line;
  return line.replace(/[^\x00-\x7f]/g, (ch) => {
    const cp = ch.codePointAt(0)!;
    if (cp <= 0xffff) return '\\u' + cp.toString(16).padStart(4, '0');
    const n = cp - 0x10000;
    return '\\u' + (0xd800 + (n >> 10)).toString(16) + '\\u' + (0xdc00 + (n & 0x3ff)).toString(16);
  });
}

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

const SHARD_BYTES = 6 * 1024 * 1024;

/**
 * Writes all records of one class from one source as shards `data/<class>/<source>-<nn>.jsonl`, sorted by id.
 * Shards of that source that are no longer needed are removed. Returns the number of records written.
 * A record that a join made the heir of a former id (schema/record-fixes.json) gets that id among its aliases.
 */
export function writeShards(cls: string, source: string, recs: Rec[], shardsWanted?: number): number {
  const dir = join(DATA, cls);
  mkdirSync(dir, { recursive: true });
  const seen = new Set<string>();
  const lines: { id: string; line: string }[] = [];
  for (const r of recs) {
    if (!r.id.startsWith(cls + '/')) throw new Error(`Record ${r.id} is not of class ${cls}`);
    if (seen.has(r.id)) throw new Error(`Record ${r.id} appears twice in ${cls}/${source}`);
    seen.add(r.id);
    if (formerIdsOfFixes().has(r.id)) throw new Error(`Record ${r.id} has an id that schema/record-fixes.json (former) gives to ${formerIdsOfFixes().get(r.id)}`);
    const aliases = withFormer(r.id, r.aliases);
    lines.push({ id: r.id, line: recordLine({ ...r, aliases }) });
  }
  lines.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const bytes = lines.reduce((n, l) => n + Buffer.byteLength(l.line) + 1, 0);
  const count = shardsWanted ?? Math.max(1, Math.ceil(bytes / SHARD_BYTES));
  const buckets: string[][] = Array.from({ length: count }, () => []);
  for (const l of lines) buckets[count === 1 ? 0 : fnv1a(l.id) % count].push(l.line);
  const keep = new Set<string>();
  buckets.forEach((b, i) => {
    const name = `${source}-${String(i).padStart(2, '0')}.jsonl`;
    keep.add(name);
    writeFileSync(join(dir, name), b.length ? b.join('\n') + '\n' : '');
  });
  for (const f of readdirSync(dir)) {
    if (f.startsWith(source + '-') && /^-\d\d\.jsonl$/.test(f.slice(source.length)) && !keep.has(f)) rmSync(join(dir, f));
  }
  return lines.length;
}

/** Every record in `data/`, optionally of some classes only. */
export function* allRecords(classes?: string[]): Generator<Rec> {
  if (!existsSync(DATA)) return;
  for (const cls of readdirSync(DATA).sort()) {
    if (classes && !classes.includes(cls)) continue;
    const dir = join(DATA, cls);
    for (const f of readdirSync(dir).sort()) {
      if (f.endsWith('.jsonl')) yield* readJsonl<Rec>(join(dir, f));
    }
  }
}
