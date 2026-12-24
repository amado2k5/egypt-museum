// Citation markers in prose: finding them, reading them, and the hash of the sentence that a marker supports.
// tools/cite/citelib.py does the same in Python for the citation checker. The two must agree: both are tested
// against tests/cite/vectors.json. See docs/engineering/10-library-and-citations.md.
import { createHash } from 'node:crypto';

export type Marker = {
  /** The marker as written, with its braces. */
  raw: string;
  /** The line of the marker in the file, counted from 1. */
  line: number;
  /** The slug of the source: the record is `source/<slug>`. */
  slug: string;
  /** The volume label of a book, as the source record names it. */
  volume?: string;
  /** The page as the library index counts it: the scan leaf, counted from 1. */
  page?: number;
  /** A locator that is not a page: an object number, a Wikidata id. */
  locator?: string;
  /** Words that the page must show, given by the writer. */
  hint?: string[];
  /** The locator in one fixed form: `v.2 p.121`, `p.121`, `v.2`, the free locator, or the empty string. */
  loc: string;
  /** The sentence that the marker supports. */
  sentence: string;
  /** The first 16 hexadecimal digits of the SHA-256 of the sentence. */
  hash: string;
  /** Why the marker cannot be used, when it cannot. */
  error?: string;
};

const MARKER = /\{cite:([^{}\n]*)\}/g;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VOLUME = /^v\.([0-9A-Za-z][0-9A-Za-z-]{0,23})$/;
const PAGE = /^p\.([1-9][0-9]{0,4})$/;
// A line that starts a list item, a heading, a quotation or a table row starts a new sentence.
const LINE_START = /^ *(?:[-*+] +|[0-9]{1,3}[.)] +|#{1,6} +|> ?|\|)/;
// Words that end with a full stop without ending the sentence.
const ABBREVIATIONS = new Set(['ca', 'cf', 'st', 'dr', 'mr', 'mrs', 'ms', 'prof', 'vol', 'vols', 'no', 'nos', 'pp',
  'fig', 'figs', 'pl', 'pls', 'ed', 'eds', 'ibid', 'approx', 'mt', 'ft', 'col', 'capt', 'gen', 'viz', 'vs']);
const CLOSERS = '"\'\u201d\u2019)]\u00bb';
const OPENERS = '"\'\u201c\u2018([\u00ab';

/** The hash that ties a stored result to the sentence it was made for. */
export function sentenceHash(sentence: string): string {
  return createHash('sha256').update(sentence.normalize('NFC'), 'utf8').digest('hex').slice(0, 16);
}

/** Removes plain spaces at both ends. The Python twin does the same; `trim()` would also remove other characters. */
const strip = (s: string): string => s.replace(/^ +| +$/g, '');
const isLetter = (ch: string): boolean => ch.toLowerCase() !== ch.toUpperCase();
const isLower = (ch: string): boolean => ch !== ch.toUpperCase() && ch === ch.toLowerCase();

/** Reads the inside of a marker (the text between `{cite:` and `}`). */
export function parseMarker(body: string): Pick<Marker, 'slug' | 'volume' | 'page' | 'locator' | 'hint' | 'loc' | 'error'> {
  let rest = strip(body);
  let hint: string[] | undefined;
  const quoted = /^(.*?) *["\u201c]([^"\u201c\u201d]*)["\u201d]$/.exec(rest);
  if (quoted) {
    rest = strip(quoted[1]);
    hint = quoted[2].split('|').map(strip).filter(Boolean);
    if (hint.length === 0) return { slug: '', loc: '', error: 'the hint is empty' };
  } else if (/["\u201c\u201d]/.test(rest)) {
    return { slug: '', loc: '', error: 'a quotation mark is not closed' };
  }
  const parts = rest.split(' ').filter(Boolean);
  const slug = parts[0] ?? '';
  if (!SLUG.test(slug)) return { slug, loc: '', error: `"${slug}" is not the slug of a source` };
  const more = parts.slice(1);
  const out: ReturnType<typeof parseMarker> = { slug, loc: '' };
  if (hint) out.hint = hint;
  if (more.length === 0) return out;
  if (/^[vp]\./.test(more[0])) {
    const v = VOLUME.exec(more[0]);
    const p = PAGE.exec(more[v ? 1 : 0] ?? '');
    if (more.length !== (v ? 1 : 0) + (p ? 1 : 0)) {
      return { ...out, error: `"${more.join(' ')}" is not a volume and a page: write v.2 p.121, p.121 or v.2` };
    }
    if (v) out.volume = v[1];
    if (p) out.page = Number(p[1]);
    out.loc = more.join(' ');
    return out;
  }
  out.locator = more.join(' ');
  out.loc = out.locator;
  return out;
}

/** Puts spaces in place of the characters from `from` to `to`, and keeps the line ends, so offsets stay true. */
function blank(text: string, from: number, to: number): string {
  return text.slice(0, from) + text.slice(from, to).replace(/[^\n]/g, ' ') + text.slice(to);
}

/**
 * The text with everything that is not prose made blank: the front matter, fenced code, inline code and HTML
 * comments. A marker in one of these is an example, not a citation. Every space character becomes a plain space.
 */
export function proseOnly(source: string): string {
  let text = source.normalize('NFC').replace(/\r\n?/g, '\n')
    .replace(/[\t\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, ' ');
  const lines = text.split('\n');
  let offset = 0;
  let fence = '';
  let front = lines[0] === '---';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const end = offset + line.length;
    const mark = /^ {0,3}(```|~~~)/.exec(line);
    if (front) {
      text = blank(text, offset, end);
      if (i > 0 && line === '---') front = false;
    } else if (fence) {
      text = blank(text, offset, end);
      if (mark && mark[1] === fence) fence = '';
    } else if (mark) {
      fence = mark[1];
      text = blank(text, offset, end);
    }
    offset = end + 1;
  }
  for (const pattern of [/<!--[^]*?-->/g, /`[^`\n]*`/g]) {
    text = text.replace(pattern, (m) => m.replace(/[^\n]/g, ' '));
  }
  return text;
}

/** The sentence that ends where a marker stands. `before` is the text of the block up to the marker. */
export function sentenceBefore(before: string): string {
  const lines = before.split('\n');
  let first = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (LINE_START.test(lines[i])) { first = i; break; }
  }
  lines[first] = lines[first].replace(LINE_START, '');
  const text = strip(lines.slice(first).join(' ').replace(MARKER, ' ').replace(/ +/g, ' ')
    .replace(/ ([.,;:!?])/g, '$1'));
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch !== '.' && ch !== '!' && ch !== '?' && ch !== '\u2026') continue;
    let j = i + 1;
    while (j < text.length && CLOSERS.includes(text[j])) j++;
    if (text[j] !== ' ') continue;
    let k = j + 1;
    while (k < text.length && OPENERS.includes(text[k])) k++;
    if (k >= text.length || isLower(text[k])) continue;
    if (ch === '.') {
      let w = i;
      while (w > 0 && isLetter(text[w - 1])) w--;
      const word = text.slice(w, i);
      if (word.length === 1 || ABBREVIATIONS.has(word.toLowerCase())) continue;
    }
    if (!/[\p{L}\p{N}]/u.test(text.slice(j + 1))) continue;
    start = j + 1;
  }
  return strip(text.slice(start));
}

/** Every citation marker of a prose file, in the order of the file. */
export function findMarkers(source: string): Marker[] {
  const text = proseOnly(source);
  const out: Marker[] = [];
  const lines = text.split('\n');
  let offset = 0;
  let blockStart = -1;
  const blocks: [number, number][] = [];
  for (const line of lines) {
    if (strip(line) === '') {
      if (blockStart >= 0) blocks.push([blockStart, offset]);
      blockStart = -1;
    } else if (blockStart < 0) {
      blockStart = offset;
    }
    offset += line.length + 1;
  }
  if (blockStart >= 0) blocks.push([blockStart, text.length]);
  for (const [from, to] of blocks) {
    const block = text.slice(from, to);
    for (const m of block.matchAll(MARKER)) {
      const parsed = parseMarker(m[1]);
      const sentence = sentenceBefore(block.slice(0, m.index));
      const marker: Marker = {
        raw: m[0],
        line: text.slice(0, from + m.index).split('\n').length,
        ...parsed,
        sentence,
        hash: sentenceHash(sentence),
      };
      if (!marker.error && !/[\p{L}\p{N}]/u.test(sentence)) marker.error = 'the marker follows no sentence';
      out.push(marker);
    }
  }
  return out;
}

/** The text of a prose file without its markers: what a reader sees before the generator adds the notes. */
export function withoutMarkers(source: string): string {
  return source.replace(/ ?\{cite:[^{}\n]*\}/g, '');
}
