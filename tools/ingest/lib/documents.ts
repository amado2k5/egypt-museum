// Source records for documents that are not scanned books: government reports, diplomatic papers, resolutions,
// laws and debates on modern Egypt. tools/library/modern-documents.json lists them; tools/ingest/library_export.py
// joins that list with the harvest manifest (public address, licence) and with the index (pages).
// Pure functions, so that the ingest tool and its tests share one definition.
import { normaliseLicence } from './licence.ts';
import { isSlug, slugify } from './slug.ts';
import type { Fact, Name, Rec } from './types.ts';

/** One line of scans.jsonl for a document (the lines of books have no `doc`). */
export interface DocScan {
  doc: string;
  cat: string;
  label: string;
  /** The Arabic title of the document, as its source gives it. */
  name_ar?: string;
  kind?: string;
  year?: number;
  year_end?: number;
  body?: string;
  author?: string;
  lang?: string;
  covers?: string;
  slug?: string;
  how?: string;
  /** The public address of the document, from the harvest manifest or the harvest list. */
  url?: string;
  /** The licence sentence of the harvest, and where it stands. */
  licence?: string;
  licence_from?: string;
  indexed: boolean;
  folder?: string;
  pages?: number;
  text_pages?: number;
}

/** What the page number of a marker means for each way of reading a document. */
export const LOCATOR: Record<string, string> = {
  pdf: 'the page of the PDF, counted from 1',
  frus: 'the printed page of the volume',
  hansard: 'the column of the printed volume of Hansard',
  html: 'the web page is one page: page 1',
};

export function isDocScan(s: object): s is DocScan {
  const doc = (s as { doc?: unknown }).doc;
  return typeof doc === 'string' && doc !== '';
}

/** The licence class of a document and the sentence it rests on. A sentence that maps to no class is `unknown`. */
export function documentLicence(s: DocScan, classes: Record<string, unknown>): { cls: string; basis: string } {
  if (!s.licence) return { cls: 'unknown', basis: 'no licence statement in the harvested material' };
  const cls = classes[s.licence] ? s.licence : normaliseLicence(s.licence).cls;
  return { cls: classes[cls] ? cls : 'unknown', basis: `${s.licence_from ?? 'harvest'}: ${s.licence}` };
}

/** The slugs to try for the id of a document, the best first. */
export function documentSlugs(s: DocScan): string[] {
  const own = s.slug && isSlug(s.slug) ? [s.slug] : [];
  const fromLabel = slugify(`${s.label} ${s.year ?? ''}`, 80);
  return [...own, fromLabel, slugify(s.doc)].filter((x, i, all) => x && all.indexOf(x) === i);
}

/**
 * The source record of a document. A document without a public address gets no record (undefined): the museum
 * never points a reader to a file on its own drive.
 */
export function documentRecord(s: DocScan, id: string, classes: Record<string, unknown>, by: string): Rec | undefined {
  if (!s.url || !/^https?:\/\//.test(s.url) || !s.label) return undefined;
  const lic = documentLicence(s, classes);
  const facts: Fact[] = [];
  if (s.author) facts.push({ k: 'author', v: s.author, s: 0 });
  if (s.year !== undefined) facts.push({ k: 'year', v: s.year_end !== undefined && s.year_end !== s.year ? `${s.year}–${s.year_end}` : s.year, s: 0 });
  if (s.body) facts.push({ k: 'publisher', v: s.body, s: 0 });
  if (s.lang) facts.push({ k: 'language', v: s.lang, s: 0 });
  if (s.how === 'pdf' && s.indexed && s.pages) facts.push({ k: 'pages', v: s.pages, s: 0 });
  const names: Name[] = s.name_ar ? [{ t: s.name_ar, lang: 'ar', s: 0 }] : [];
  const indexed = s.indexed && Boolean(s.folder);
  const x: Record<string, unknown> = {
    vols: [{ v: '1', ...(indexed ? { f: s.folder, n: s.text_pages ?? 0 } : {}) }],
    indexed,
    ...(indexed ? { pages: s.text_pages ?? 0 } : {}),
    ...(s.how && LOCATOR[s.how] ? { locator: LOCATOR[s.how] } : {}),
    basis: lic.basis,
  };
  return {
    id, kind: s.kind ?? 'document', label: s.label, names, desc: s.covers,
    ...(s.year !== undefined ? { start: { y: s.year, p: 'year' as const } } : {}),
    ...(s.year !== undefined && s.year_end !== undefined && s.year_end !== s.year ? { end: { y: s.year_end, p: 'year' as const } } : {}),
    facts, ext: { doc: s.doc }, lic: lic.cls, page: s.url, x,
    src: [{ id, url: s.url }], prov: { by, v: 1 }, imp: 3,
  };
}
