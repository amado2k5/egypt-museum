// The stage copy of the documents on modern Egypt: what the library index gets of them.
//
//   node tools/library/modern-stage.ts --stage <folder> [--books <folder>] [--report <file>]
//
// Input: the text that tools/library/modern-text.py wrote ($EGYPT_WORK/library/ocr/books/egypt-modern/<key>/) and
// the list tools/library/modern-documents.json. Output: <folder>/egypt-modern/<key>/pages.json and meta.json for
// each document of the list that has a label. scripts/build_index.py is then run on <folder>, never on the folder
// that the text tool writes to.
//
// The content-safety rule (04-architecture.md; tools/safety/blocked.ts) is applied page by page:
//   - A page whose text names a listed organisation does not go to the index. Its text is replaced by one
//     sentence that says so. The search helper cannot show such a page, the citation checker cannot verify a
//     marker on it, and "In the library" cannot take a passage from it.
//   - A document of which half the pages or more are such pages is mostly about a listed organisation. It must
//     have no label in the list (then it gets no source record and is not staged). The tool stops with exit
//     code 1 when such a document still has a label.
// The report names the pages by number only.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBlocked } from '../safety/blocked.ts';

/** The text of a page that is kept out of the index. */
export const WITHHELD = '[This page is not in the index: the content-safety rule. Do not cite it.]';
/** A document is "mostly about" a listed organisation from this share of its pages with text. */
export const MOSTLY = 0.5;

export interface Page { page: number; text: string; source?: string; withheld?: boolean }
export interface Staged { pages: Page[]; withheld: number[]; textPages: number; mostly: boolean }

/** The pages as the index gets them. `blocked` says if a text names a listed organisation. */
export function stagePages(pages: Page[], blocked: (text: string) => boolean = (t) => findBlocked(t).length > 0): Staged {
  const withheld: number[] = [];
  let textPages = 0;
  const out = pages.map((p) => {
    const text = p.text ?? '';
    if (!text.trim()) return p;
    textPages += 1;
    if (!blocked(text)) return p;
    withheld.push(p.page);
    return { ...p, text: WITHHELD, withheld: true };
  });
  return { pages: out, withheld, textPages, mostly: textPages > 0 && withheld.length >= textPages * MOSTLY };
}

interface Doc { key: string; label?: string }

function writeIfChanged(path: string, text: string): boolean {
  if (existsSync(path) && readFileSync(path, 'utf8') === text) return false;
  writeFileSync(path, text);
  return true;
}

function main(argv: string[]): number {
  const arg = (name: string): string | undefined => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const work = process.env.EGYPT_WORK;
  const books = arg('--books') ?? (work ? join(work, 'library', 'ocr', 'books', 'egypt-modern') : undefined);
  const stage = arg('--stage');
  if (!stage || !books) {
    console.error('usage: node tools/library/modern-stage.ts --stage <folder> [--books <folder>] [--report <file>]');
    return 2;
  }
  const docs = (JSON.parse(readFileSync(join(root, 'tools', 'library', 'modern-documents.json'), 'utf8')).documents as Doc[]);
  const want = new Set(docs.filter((d) => d.label).map((d) => d.key));
  const out = join(stage, 'egypt-modern');
  mkdirSync(out, { recursive: true });
  const report = {
    staged: 0, written: 0, pages: 0, withheld_pages: 0,
    withheld: {} as Record<string, number[]>, not_done: [] as string[], mostly: [] as string[], removed: [] as string[],
  };
  for (const key of [...want].sort()) {
    const from = join(books, key);
    if (!existsSync(join(from, 'pages.json')) || !existsSync(join(from, 'meta.json'))) {
      report.not_done.push(key);
      continue;
    }
    const s = stagePages(JSON.parse(readFileSync(join(from, 'pages.json'), 'utf8')) as Page[]);
    if (s.mostly) {
      report.mostly.push(key);
      continue;
    }
    const meta = { ...JSON.parse(readFileSync(join(from, 'meta.json'), 'utf8')), withheld_pages: s.withheld };
    mkdirSync(join(out, key), { recursive: true });
    const a = writeIfChanged(join(out, key, 'pages.json'), JSON.stringify(s.pages));
    const b = writeIfChanged(join(out, key, 'meta.json'), JSON.stringify(meta));
    // An earlier stage copy may hold the whole text beside pages.json: it must not stay.
    if (existsSync(join(out, key, 'book.txt'))) rmSync(join(out, key, 'book.txt'));
    report.staged += 1;
    report.written += a || b ? 1 : 0;
    report.pages += s.textPages;
    report.withheld_pages += s.withheld.length;
    if (s.withheld.length) report.withheld[key] = s.withheld;
  }
  for (const name of readdirSync(out)) {
    if (name.startsWith('.') || want.has(name) && !report.mostly.includes(name)) continue;
    rmSync(join(out, name), { recursive: true });
    report.removed.push(name);
  }
  const file = arg('--report');
  if (file) writeFileSync(file, JSON.stringify(report, null, 1) + '\n');
  console.log(`${report.staged} documents in the stage folder of ${want.size} with a label (${report.written} written now); `
    + `${report.pages} pages with text, ${report.withheld_pages} of them withheld in ${Object.keys(report.withheld).length} documents`);
  for (const key of report.not_done) console.log(`not done, left out: ${key}`);
  for (const key of report.removed) console.log(`removed from the stage folder: ${key}`);
  for (const key of report.mostly) {
    console.error(`${key}: half its pages or more fall under the content-safety rule. Take its label out of the list; it gets no source record.`);
  }
  return report.mostly.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
