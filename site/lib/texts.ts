// The index of the texts of the museum: every passage of prose, so that a visitor finds a subject that is not the
// name of a record ("clover", "ransom", "strike"). The search script loads only the files for the words that the
// visitor typed. Design: docs/engineering/11-search.md, section 7.
import type { Out } from './out.ts';
import type { Store } from './store.ts';
import { fileOf } from '../scripts/search-keys.js';
import { wordsOf, type Passage } from '../scripts/search-text.js';
import { FORMULA } from './honorific.ts';

/** One page with prose, as a template hands it in while it makes the page. */
export type TextPage = {
  url: string; title: string;
  /** What kind of page it is, in words: "chapter", "story", "village". */
  kind: string;
  /** The passages: the anchor on the page ("" for the top of the page), the heading ("" for the opening), the HTML. */
  parts: { id: string; heading: string; html: string }[];
};

/** The passages in one file. A result list shows ten passages, so a visitor loads a few of these files. */
export const PASSAGES_PER_FILE = 16;

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** The words that a reader sees in a piece of HTML, without the numbers of the notes. */
export function plainOf(html: string): string {
  return html
    .replace(/<sup class="cite">[\s\S]*?<\/sup>/g, '')
    .replace(/<(?:br|\/p|\/li|\/h[1-6]|\/td|\/th|\/tr|\/blockquote|\/figcaption|\/caption|\/dt|\/dd)\b[^>]*>/g, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (m, hex?: string, dec?: string, name?: string) =>
      (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : ENTITY[name!.toLowerCase()] ?? m))
    .replace(/\s+/g, ' ').trim();
}

/** Cuts the HTML of a text at its headings that have an anchor (site/lib/prose.ts gives each heading one). */
export function partsOf(html: string, top = ''): TextPage['parts'] {
  const out: TextPage['parts'] = [];
  let id = top, heading = '', from = 0;
  const push = (to: number) => { const piece = html.slice(from, to); if (plainOf(piece)) out.push({ id, heading, html: piece }); };
  for (const m of html.matchAll(/<h([2-6]) id="([^"]+)">([\s\S]*?)<\/h\1>/g)) {
    push(m.index);
    id = m[2];
    heading = plainOf(m[3]);
    from = m.index + m[0].length;
  }
  push(html.length);
  return out;
}

/** What a formula of honour adds is on the page, but a visitor who looks for "pleased" does not look for it. */
const HONOUR = new RegExp([/\uFDFA/.source, ...Object.values(FORMULA).map((f) => f.replace(/[()]/g, '\\$&'))].join('|'), 'g');

/** Writes the index. Returns counts for the build report. */
export function emitTexts(store: Store, out: Out): { pages: number; passages: number; words: number; files: number; bytes: number } {
  const passages: Passage[] = [];
  const len: number[] = [];
  const page: number[] = [];
  const words = new Map<string, Map<number, number>>();
  const pages = [...store.texts].sort((a, b) => (a.url < b.url ? -1 : 1));
  pages.forEach((p, at) => {
    if (at > 0 && pages[at - 1].url === p.url) throw new Error(`text index: ${p.url} hands in its text twice`);
    for (const part of p.parts) {
      const text = plainOf(part.html);
      if (!text) continue;
      const n = passages.length;
      passages.push([p.url + (part.id ? `#${part.id}` : ''), p.title, p.kind, part.heading, text]);
      page.push(at);
      const own = wordsOf(text.replace(HONOUR, ' '));
      len.push(own.length);
      const add = (list: string[], times: number) => {
        for (const w of list) {
          let at = words.get(w);
          if (!at) { at = new Map(); words.set(w, at); }
          at.set(n, (at.get(n) ?? 0) + times);
        }
      };
      add(own, 1);
      // A word of the title or of the heading says what the passage is about.
      add(wordsOf(p.title), 2);
      add(wordsOf(part.heading), 3);
    }
  });
  let files = 0;
  let bytes = 0;
  const write = (path: string, value: unknown) => {
    const body = JSON.stringify(value);
    out.write(path, body);
    files++;
    bytes += Buffer.byteLength(body);
  };
  const byFile = new Map<string, Record<string, number[]>>();
  for (const w of [...words.keys()].sort()) {
    const f = fileOf([...w].slice(0, 2).join(''));
    let file = byFile.get(f);
    if (!file) { file = Object.create(null) as Record<string, number[]>; byFile.set(f, file); }
    file[w] = [...words.get(w)!].sort((a, b) => a[0] - b[0]).flat();
  }
  for (const [f, w] of [...byFile].sort((a, b) => (a[0] < b[0] ? -1 : 1))) write(`search/text/w/${f}.json`, { v: 1, w });
  for (let i = 0; i < passages.length; i += PASSAGES_PER_FILE) write(`search/text/p/${i / PASSAGES_PER_FILE}.json`, { v: 1, p: passages.slice(i, i + PASSAGES_PER_FILE) });
  const total = len.reduce((a, b) => a + b, 0);
  write('search/text/index.json', { v: 1, n: passages.length, per: PASSAGES_PER_FILE, pages: pages.length, avg: passages.length ? Math.round((total / passages.length) * 10) / 10 : 1, len, page });
  return { pages: pages.length, passages: passages.length, words: words.size, files, bytes };
}
